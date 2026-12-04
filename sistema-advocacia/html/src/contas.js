/* Contas de acesso: cada pessoa entra com o próprio e-mail e senha.
   Como funciona (sem servidor): a chave mestra que cifra os dados é guardada uma vez para cada pessoa, "embrulhada" pela senha dela.
   Quem digita e-mail e senha certos abre a chave; o nome, o perfil e o estado da conta ficam cifrados com a chave mestra.
   O e-mail não fica gravado em claro: o endereço do registro é um resumo (hash) dele. */
const Contas = (() => {
  const COL = 'config', te = new TextEncoder();
  const PAPEIS = { admin: 'Administrador(a)', advogado: 'Advogado(a)', estagiario: 'Estagiário(a)' };
  const norm = (e) => String(e || '').trim().toLowerCase();
  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 160;
  const id = async (email) => 'u-' + (await Cofre.sha256(te.encode('adv:' + norm(email)))).slice(0, 24);
  const falha = (msg, code) => { const e = new Error(msg); e.code = code || 'conta'; return e; };

  const slots = async (b) => (await b.listar(COL)).filter((d) => /^u-[0-9a-f]{24}$/.test(d.id));
  const temContas = async (b) => (await slots(b)).length > 0;

  function validarNovaSenha(s, email) {
    const e = Cofre.avaliarSenhaConta(s); if (e) throw falha(e, 'senha_fraca');
    if (email && String(s).toLowerCase().includes(norm(email).split('@')[0]) && norm(email).split('@')[0].length >= 3) throw falha('A senha não deve conter o seu e-mail.', 'senha_fraca');
  }
  async function escrever(b, master, ident, perfil, senha) {
    const slot = perfil.ativo === false || senha == null ? { wrapped: null, salt: null, iter: null } : await Cofre.criarSlot(master, senha);
    await b.definir(COL, ident, { ...slot, perfil: await Cofre.campo(master, perfil) });
  }

  // ---- antes de entrar ----
  async function entrar(b, email, senha) {
    const ident = await id(email), slot = await b.obter(COL, ident);
    const master = slot && await Cofre.abrirSlot(slot, senha);
    if (!master) return { erro: 'E-mail ou senha incorretos.' };
    let perfil; try { perfil = await Cofre.lerCampo(master, slot.perfil); } catch { return { erro: 'E-mail ou senha incorretos.' }; }
    if (perfil.ativo === false) return { erro: 'Esta conta está desativada. Peça a um administrador.' };
    return { master, perfil: { ...perfil, id: ident } };
  }
  async function retomar(b, master, ident) {                                 // sessão lembrada: confere se a conta ainda existe e está ativa
    const slot = await b.obter(COL, ident); if (!slot || !slot.wrapped) return null;
    try { const perfil = await Cofre.lerCampo(master, slot.perfil); return perfil.ativo === false ? null : { ...perfil, id: ident }; } catch { return null; }
  }
  // primeiro administrador: sistema novo (master nova) ou sistema que ainda usava a senha única (master já aberta)
  async function criarPrimeiro(b, { nome, email, senha, master = null, meta = null, desativarSenhaUnica = true }) {
    nome = String(nome || '').trim().slice(0, 120); email = norm(email);
    if (!nome) throw falha('Informe o seu nome.'); if (!emailOk(email)) throw falha('Informe um e-mail válido.'); validarNovaSenha(senha, email);
    if (await temContas(b)) throw falha('Já existe uma conta de acesso. Recarregue a página e entre com o seu e-mail.');
    if (!master) {
      if (await b.obter(COL, 'seguranca')) throw falha('O sistema já foi iniciado. Recarregue a página.');
      const c = await Cofre.criarSemSenha(); master = c.master; meta = c.meta; await b.definir(COL, 'seguranca', meta);
    }
    const perfil = { nome, email, papel: 'admin', ativo: true, trocar: false, criado_em: new Date().toISOString().slice(0, 19).replace('T', ' ') };
    const ident = await id(email); await escrever(b, master, ident, perfil, senha);
    if (meta && desativarSenhaUnica) { const { wrapped, salt, iter, ...resto } = meta; await b.definir(COL, 'seguranca', resto); }
    return { master, perfil: { ...perfil, id: ident } };
  }

  // ---- depois de entrar (precisam da chave mestra aberta em Dados) ----
  const M = () => { if (!Dados.master) throw falha('Faça login primeiro.'); return Dados.master; };
  async function listar() {
    const l = [];
    for (const d of await slots(Dados.backend)) { try { l.push({ ...(await Cofre.lerCampo(M(), d.data.perfil)), id: d.id }); } catch { /* registro de outra chave: ignora */ } }
    return l.sort((a, b) => (b.ativo !== false) - (a.ativo !== false) || a.nome.localeCompare(b.nome));
  }
  const ativosAdmin = (l) => l.filter((u) => u.papel === 'admin' && u.ativo !== false);
  async function adicionar({ nome, email, papel = 'advogado', senha = Cofre.SENHA_PADRAO }, por) {
    nome = String(nome || '').trim().slice(0, 120); email = norm(email);
    if (!nome) throw falha('Informe o nome.'); if (!emailOk(email)) throw falha('Informe um e-mail válido.'); if (!PAPEIS[papel]) throw falha('Escolha o perfil.');
    validarNovaSenha(senha, email);
    const ident = await id(email); if (await Dados.backend.obter(COL, ident)) throw falha('Já existe uma conta com este e-mail.');
    const perfil = { nome, email, papel, ativo: true, trocar: true, criado_em: new Date().toISOString().slice(0, 19).replace('T', ' '), criado_por: por || '' };
    await escrever(Dados.backend, M(), ident, perfil, senha); return { ...perfil, id: ident };
  }
  async function atual(ident) {
    const slot = await Dados.backend.obter(COL, ident); if (!slot) throw falha('A conta não existe mais.');
    return { slot, perfil: await Cofre.lerCampo(M(), slot.perfil) };
  }
  // o administrador define uma senha temporária; a pessoa é obrigada a trocá-la ao entrar
  async function redefinir(ident, senha = Cofre.SENHA_PADRAO) {
    const { perfil } = await atual(ident); validarNovaSenha(senha, perfil.email);
    if (perfil.ativo === false) throw falha('A conta está desativada. Reative-a primeiro.');
    await escrever(Dados.backend, M(), ident, { ...perfil, trocar: true }, senha); return { nome: perfil.nome, email: perfil.email, senha };
  }
  async function alterar(ident, { papel, ativo }, eu) {
    const { perfil } = await atual(ident), todos = await listar(), novo = { ...perfil };
    if (papel !== undefined) { if (!PAPEIS[papel]) throw falha('Perfil inválido.'); novo.papel = papel; }
    if (ativo !== undefined) novo.ativo = !!ativo;
    const virariaSemAdmin = perfil.papel === 'admin' && perfil.ativo !== false && ativosAdmin(todos).filter((u) => u.id !== ident).length === 0 && (novo.papel !== 'admin' || novo.ativo === false);
    if (virariaSemAdmin) throw falha('É preciso manter pelo menos um(a) administrador(a) ativo(a).');
    if (eu && ident === eu && (novo.ativo === false)) throw falha('Você não pode desativar a sua própria conta.');
    if (ativo === true && perfil.ativo === false) { novo.trocar = true; await escrever(Dados.backend, M(), ident, novo, Cofre.SENHA_PADRAO); return { ...novo, id: ident, reativada: true }; }   // volta com senha temporária
    if (novo.ativo === false) { await escrever(Dados.backend, M(), ident, novo, null); return { ...novo, id: ident }; }                                    // remove o acesso à chave
    await Dados.backend.atualizar(COL, ident, { perfil: await Cofre.campo(M(), novo) }); return { ...novo, id: ident };                                      // só muda o perfil: a senha continua
  }
  async function trocarPropria(ident, atualSenha, nova) {
    const slot = await Dados.backend.obter(COL, ident), m = slot && await Cofre.abrirSlot(slot, atualSenha);
    if (!m) throw falha('A senha atual está incorreta.');
    const perfil = await Cofre.lerCampo(M(), slot.perfil); validarNovaSenha(nova, perfil.email);
    if (nova === atualSenha) throw falha('Escolha uma senha diferente da atual.'); if (perfil.trocar && nova === Cofre.SENHA_PADRAO) throw falha('Escolha uma senha própria: a senha padrão é só temporária.');
    await escrever(Dados.backend, M(), ident, { ...perfil, trocar: false }, nova); return true;
  }
  // esqueceu a senha: a chave de recuperação do escritório (opcional) abre a chave mestra e permite criar nova senha para o e-mail informado
  async function redefinirComChave(b, email, chave, nova) {
    const meta = await b.obter(COL, 'seguranca'), master = await Cofre.abrirComRecuperacao(meta, chave);
    if (!master) throw falha('Chave de recuperação incorreta.');
    const ident = await id(email), slot = await b.obter(COL, ident); if (!slot) throw falha('Não há conta com este e-mail.');
    let perfil; try { perfil = await Cofre.lerCampo(master, slot.perfil); } catch { throw falha('Não há conta com este e-mail.'); }
    if (perfil.ativo === false) throw falha('Esta conta está desativada. Peça a um administrador.'); validarNovaSenha(nova, email);
    await escrever(b, master, ident, { ...perfil, trocar: false }, nova); return { master, perfil: { ...perfil, trocar: false, id: ident } };
  }
  return { PAPEIS, norm, emailOk, id, temContas, entrar, retomar, criarPrimeiro, listar, adicionar, redefinir, alterar, trocarPropria, redefinirComChave };
})();

/* Login por e-mail e senha, primeiro acesso, migração do sistema antigo, "Esqueci a senha", Minha conta e Equipe */
'use strict';

// ---------- proteção contra tentativas em sequência (neste aparelho) ----------
const Tentativas = {
  ler() { try { return JSON.parse(localStorage.getItem('loginTent') || '{}'); } catch { return {}; } },
  falhou() { const t = this.ler(); t.n = (t.n || 0) + 1; t.ate = t.n >= 4 ? Date.now() + Math.min(2 ** (t.n - 3), 60) * 1000 : 0; try { localStorage.setItem('loginTent', JSON.stringify(t)); } catch { /* ok */ } },
  zerar() { try { localStorage.removeItem('loginTent'); } catch { /* ok */ } },
  espera() { const t = this.ler(); return Math.max(0, Math.ceil(((t.ate || 0) - Date.now()) / 1000)); },
};
const campoL = (id, rot, tipo = 'text', extra = '', dica = '') => `<div style="margin-bottom:12px"><label for="${id}">${rot}</label><input id="${id}" type="${tipo}" ${extra}>${dica ? `<div class="small muted" style="margin-top:4px">${dica}</div>` : ''}</div>`;

// arquivo aberto em um visualizador que não guarda dados (pré-visualização de chat, janela anônima bloqueada…)
const avisoSemGravar = () => (B && B.tipo === 'local' && B.persistente === false ? '<div class="note" id="semGravar" style="margin:12px 0;border-color:var(--err)"><b>Atenção: aqui nada fica salvo.</b> Este visualizador não permite guardar dados. Baixe o arquivo e abra-o no Chrome ou no Edge antes de cadastrar qualquer coisa.</div>' : '');

function telaLogin({ modo, meta, mensagem = '', email = '', podeVoltar = false }) {
  const f = S.firma, criar = modo === 'criar', login = modo === 'login', legado = modo === 'abrir', aguardar = modo === 'aguardar', semAcesso = modo === 'sem-acesso';
  const titulo = criar ? 'Primeiro acesso' : login ? 'Entrar' : legado ? 'Acesso restrito' : aguardar ? 'Sistema ainda não iniciado' : 'Sem acesso aos dados';
  const sub = criar ? 'Crie a conta do administrador. Depois, cada pessoa da equipe entra com o próprio e-mail e senha.'
    : login ? 'Entre com o seu e-mail e a sua senha.' : legado ? 'Digite a senha do escritório. Em seguida você criará a sua conta pessoal.'
      : aguardar ? 'O administrador do escritório ainda não iniciou o sistema. Peça a ele para abrir este endereço primeiro.' : 'Abra esta página pelo Claude, logado na sua conta, e peça ao administrador para convidar você como Editor.';
  const botao = criar ? 'Criar conta e entrar' : 'Entrar';
  $('#app').innerHTML = `<div class="login"><div class="login-tema">${botaoTema()}</div><form class="login-card" id="lf" autocomplete="on" novalidate>
    ${logoImg('logo', f.nome)}
    <h2>${titulo}</h2><p class="sub">${sub}</p>${avisoSemGravar()}<div id="le" role="alert">${mensagem ? `<div class="err-msg">${esc(mensagem)}</div>` : ''}</div>
    ${criar ? campoL('nome', 'Seu nome', 'text', 'autocomplete="name" maxlength="120"') : ''}
    ${criar || login ? campoL('email', 'E-mail', 'email', `autocomplete="username" inputmode="email" maxlength="160" value="${esc(email)}"`) : ''}
    ${criar || login || legado ? campoL('senha', legado ? 'Senha do escritório' : 'Senha', 'password', `autocomplete="${criar ? 'new-password' : 'current-password'}"`, criar ? 'Mínimo de 8 caracteres, com letras e números.' : '') : ''}
    ${criar ? campoL('senha2', 'Repita a senha', 'password', 'autocomplete="new-password"') : ''}
    ${aguardar || semAcesso ? '' : `<label class="chk small" style="margin-bottom:14px"><input type="checkbox" id="lembrar" checked> Manter aberto enquanto esta aba estiver aberta</label>
      <button class="btn gold" style="width:100%;justify-content:center;padding:11px" id="lb" type="submit">${botao}</button>`}
    ${login ? '<button type="button" class="linkbtn" id="esqueci">Esqueci a senha</button>' : ''}
    ${login && meta && meta.wrapped ? '<button type="button" class="linkbtn" id="unica">Entrar com a senha única do escritório</button>' : ''}
    ${legado && podeVoltar ? '<button type="button" class="linkbtn" id="voltar">Voltar para o login por e-mail</button>' : ''}
    <div class="login-foot">Conteúdo protegido por sigilo profissional · ${esc(f.nome)}</div></form></div>`;
  ligarTema();
  if ($('#esqueci')) $('#esqueci').onclick = () => esqueciASenha(meta);
  if ($('#unica')) $('#unica').onclick = () => telaLogin({ modo: 'abrir', meta, podeVoltar: true });
  if ($('#voltar')) $('#voltar').onclick = () => telaLogin({ modo: 'login', meta });
  if (!$('#lb')) return;
  ($('#nome') || $('#email') || $('#senha')).focus();
  let aviso = null; const tick = () => { const s = Tentativas.espera(), bt = $('#lb'); if (!bt) return; if (s > 0) { bt.disabled = true; bt.textContent = `Aguarde ${s}s para tentar de novo`; aviso = setTimeout(tick, 500); } else { bt.disabled = false; bt.textContent = botao; } };
  tick();
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const bt = $('#lb'), erro = (m, conta = false) => { $('#le').innerHTML = `<div class="err-msg">${esc(m)}</div>`; if (conta) Tentativas.falhou(); bt.disabled = false; bt.textContent = botao; tick(); };
    if (Tentativas.espera() > 0) return tick();
    bt.disabled = true; bt.textContent = 'Verificando…'; $('#le').innerHTML = '';
    try {
      let master, perfil = null;
      if (criar) {
        const nome = $('#nome').value, em = $('#email').value, s = $('#senha').value;
        if (!String(nome).trim()) return erro('Informe o seu nome.'); if (!Contas.emailOk(Contas.norm(em))) return erro('Informe um e-mail válido.');
        const m = Cofre.avaliarSenhaConta(s); if (m) return erro(m); if (s !== $('#senha2').value) return erro('As duas senhas não são iguais.');
        ({ master, perfil } = await Contas.criarPrimeiro(B, { nome, email: em, senha: s }));
      } else if (login) {
        const em = $('#email').value, s = $('#senha').value; if (!em.trim() || !s) return erro('Informe o e-mail e a senha.');
        const r = await Contas.entrar(B, em, s); if (r.erro) return erro(r.erro, true); ({ master, perfil } = r); Tentativas.zerar();
      } else {
        master = await Cofre.abrir(meta, $('#senha').value); if (!master) return erro('Senha incorreta.', true); Tentativas.zerar();
        perfil = { id: 'legado', nome: B.usuario.nome || 'Administrador', email: '', papel: B.podeAdmin ? 'admin' : 'advogado', legado: true };
      }
      guardaSessao.gravar($('#lembrar').checked ? await Cofre.exportar(master) : null, perfil.id);
      await entrar(master, perfil, meta);
    } catch (err) { erro(err && err.code === 'invalid_argument' ? 'Sem permissão para gravar: só o dono ou um Editor pode.' : (err.message || 'Falha ao entrar.')); }
  };
}

// ---------- esqueci a senha ----------
function esqueciASenha(meta) {
  const comChave = !!(meta && meta.rec);
  modal({ titulo: 'Esqueci a senha', tamanho: 'sm', corpo: `<p style="margin-top:0">Por segurança, o sistema <b>não envia senha por e-mail</b>: os dados são criptografados com a sua senha.</p>
    <p><b>Peça a um(a) administrador(a)</b> para abrir <i>Equipe</i> e usar <b>Redefinir senha</b> na sua conta. Você entrará com a senha temporária informada por ele(a) e escolherá uma nova em seguida.</p>
    ${comChave ? `<hr style="border:0;border-top:1px solid var(--line);margin:14px 0"><p><b>Tenho a chave de recuperação do escritório</b></p>
      <form class="f" onsubmit="return false"><div class="c6"><label for="rce">E-mail da conta</label><input id="rce" type="email" autocomplete="username"></div>
      <div class="c6"><label for="rck">Chave de recuperação</label><input id="rck" type="text" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" style="font-family:ui-monospace,Menlo,Consolas,monospace"></div>
      <div class="c6"><label for="rcs">Nova senha</label><input id="rcs" type="password" autocomplete="new-password"></div></form>` : '<p class="small muted">Se nenhum administrador consegue entrar, só uma chave de recuperação (gerada antes, em <i>Segurança e backup</i>) ou uma cópia de segurança permite recuperar o acesso.</p>'}`,
    botoes: [{ texto: comChave ? 'Cancelar' : 'Entendi' }, ...(comChave ? [{ texto: 'Criar nova senha', classe: 'gold', acao: async (ov) => {
      if (Tentativas.espera() > 0) throw new Error(`Aguarde ${Tentativas.espera()}s para tentar de novo.`);
      let r; try { r = await Contas.redefinirComChave(B, $('#rce', ov).value, $('#rck', ov).value, $('#rcs', ov).value); } catch (e) { if (/incorreta/.test(e.message)) Tentativas.falhou(); throw e; }
      Tentativas.zerar(); guardaSessao.gravar(await Cofre.exportar(r.master), r.perfil.id);
      for (const o of $$('.overlay')) if (o !== ov && o.parentNode) o.parentNode.removeChild(o);
      await entrar(r.master, r.perfil, meta); toast('Nova senha criada. Você já está dentro.'); } }] : [])] });
}

// ---------- troca obrigatória (senha temporária) e criação da conta no sistema antigo ----------
function pedirNovaSenha(perfil, { obrigatoria = false } = {}) {
  const m = modal({ titulo: obrigatoria ? 'Escolha a sua senha' : 'Trocar a minha senha', tamanho: 'sm', corpo: `${obrigatoria ? '<p style="margin-top:0">Você entrou com uma <b>senha temporária</b>. Escolha uma senha só sua para continuar.</p>' : ''}
    <form class="f" onsubmit="return false"><div class="c6"><label for="ns0">Senha atual</label><input id="ns0" type="password" autocomplete="current-password" ${obrigatoria ? 'value=""' : ''}></div>
    <div class="c6"><label for="ns1">Nova senha</label><input id="ns1" type="password" autocomplete="new-password"><div class="small muted">Mínimo de 8 caracteres, com letras e números.</div></div>
    <div class="c6"><label for="ns2">Repita a nova senha</label><input id="ns2" type="password" autocomplete="new-password"></div></form>`,
    botoes: [...(obrigatoria ? [{ texto: 'Sair', acao: () => { bloquear(); } }] : [{ texto: 'Cancelar' }]), { texto: 'Salvar nova senha', classe: 'gold', acao: async (ov) => {
      const a = $('#ns0', ov).value, n = $('#ns1', ov).value; if (n !== $('#ns2', ov).value) throw new Error('As duas senhas não são iguais.');
      await Contas.trocarPropria(perfil.id, a, n); S.usuario.trocar = false; await LocalAPI.auditar('senha_alterada', 'contas', null, perfil.email); toast('Senha alterada.');
    } }] });
  if (obrigatoria) { m.el.dataset.travar = '1'; const x = $('.x', m.el); if (x) x.hidden = true; }
  return m;
}
function criarContaNoSistemaAntigo(meta) {
  const m = modal({ titulo: 'Crie a sua conta pessoal', tamanho: 'sm', corpo: `<p style="margin-top:0">O sistema agora tem <b>login por e-mail e senha</b>. Crie a sua conta de administrador(a); depois você cadastra a equipe em <i>Equipe</i>.</p>
    <form class="f" onsubmit="return false"><div class="c6"><label for="cn">Seu nome</label><input id="cn" type="text" autocomplete="name" value="${esc(S.usuario.nome === 'Colega' ? '' : S.usuario.nome)}"></div>
    <div class="c6"><label for="ce">E-mail</label><input id="ce" type="email" autocomplete="username"></div>
    <div class="c6"><label for="cs">Senha</label><input id="cs" type="password" autocomplete="new-password"><div class="small muted">Mínimo de 8 caracteres, com letras e números.</div></div>
    <div class="c6"><label for="cs2">Repita a senha</label><input id="cs2" type="password" autocomplete="new-password"></div>
    <div class="c6"><label class="chk"><input type="checkbox" id="cu" checked> Desativar a senha única do escritório (recomendado)</label><div class="small muted">Com ela desativada, só quem tem conta própria abre os dados.</div></div></form>`,
    botoes: [{ texto: 'Criar conta', classe: 'gold', acao: async (ov) => {
      if ($('#cs', ov).value !== $('#cs2', ov).value) throw new Error('As duas senhas não são iguais.');
      const r = await Contas.criarPrimeiro(B, { nome: $('#cn', ov).value, email: $('#ce', ov).value, senha: $('#cs', ov).value, master: Dados.master, meta, desativarSenhaUnica: $('#cu', ov).checked });
      S.usuario = { ...S.usuario, ...r.perfil, legado: false }; LocalAPI.definirUsuario(S.usuario); guardaSessao.gravar(await Cofre.exportar(r.master), r.perfil.id);
      await LocalAPI.auditar('conta_criada', 'contas', null, r.perfil.email); renderShell(); rotear(); toast('Conta criada. Da próxima vez, entre com o seu e-mail e senha.');
    } }] });
  m.el.dataset.travar = '1'; const x = $('.x', m.el); if (x) x.hidden = true;
}

// ---------- chave de recuperação do escritório (opcional) ----------
function mostrarChaveRecuperacao(chave) {
  const m = modal({ titulo: 'Guarde a chave de recuperação', tamanho: 'sm',
    corpo: `<p style="margin-top:0">Se todos os administradores esquecerem a senha, <b>esta chave</b> permite criar uma nova senha <b>sem perder nenhum dado</b>. Ela <b>não será mostrada de novo</b>.</p>
      <div style="background:var(--gold-soft);border-radius:8px;padding:14px;text-align:center;font:600 18px/1.4 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;user-select:all;word-break:break-all">${esc(chave)}</div>
      <p class="note small">Anote no papel e guarde em local seguro, <b>separado das senhas</b>. Quem tiver esta chave consegue abrir os dados.</p><label class="chk"><input type="checkbox" id="anotei"> Já guardei a chave em local seguro</label>`,
    botoes: [{ texto: 'Copiar chave', acao: async () => { try { await copiarTexto(chave); toast('Chave copiada.'); } catch { toast('Não foi possível copiar: selecione o texto e copie.', true); } return false; } },
      { texto: 'Concluir', classe: 'gold', acao: async (ov) => { if (!$('#anotei', ov).checked) throw new Error('Marque que guardou a chave antes de concluir.'); } }] });
  m.el.dataset.travar = '1'; const x = $('.x', m.el); if (x) x.hidden = true;
}

// ======================= EQUIPE (administração das contas) =======================
async function pageEquipe() {
  if (S.usuario.papel !== 'admin') { location.hash = '#/painel'; return; }
  const us = await Contas.listar(), eu = S.usuario.id, adminAtivos = us.filter((u) => u.papel === 'admin' && u.ativo !== false).length;
  view(`<div class="page-h"><div><h1>Equipe</h1><div class="sub">Quem tem acesso ao sistema, com e-mail e senha próprios</div></div><div class="actions"><button class="btn gold" id="eNovo">${ico('plus')} Nova conta</button></div></div>
    ${S.usuario.legado ? '<div class="note" style="margin-bottom:14px">Você ainda não tem conta pessoal. Saia e entre de novo para criá-la.</div>' : ''}
    <div class="card tbl fixa"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th></th></tr></thead><tbody>${us.map((u) => `<tr><td><b>${esc(u.nome)}</b>${u.id === eu ? ' <span class="badge gold">você</span>' : ''}</td><td>${esc(u.email)}</td>
      <td><select data-papel="${u.id}" aria-label="Perfil de ${esc(u.nome)}">${Object.entries(Contas.PAPEIS).map(([k, l]) => `<option value="${k}" ${u.papel === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td>${u.ativo === false ? '<span class="badge">Desativada</span>' : u.trocar ? '<span class="badge warn">Senha temporária</span>' : '<span class="badge ok">Ativa</span>'}</td>
      <td style="text-align:right;white-space:nowrap">${u.ativo === false ? `<button class="btn sm" data-reat="${u.id}">Reativar</button>` : `<button class="btn sm" data-redef="${u.id}">Redefinir senha</button> ${u.id === eu ? '' : `<button class="btn sm ghost danger" data-desat="${u.id}">Desativar</button>`}`}</td></tr>`).join('')}</tbody></table></div>
    <div class="card" style="margin-top:18px"><div class="card-b"><p style="margin:0 0 8px"><b>Perfis:</b> Administrador(a) gerencia a equipe, vê a auditoria e restaura cópias · Advogado(a) tem acesso completo aos dados · Estagiário(a) não pode excluir registros.</p>
      <p class="small muted" style="margin:0">Os perfis controlam o que cada pessoa vê e faz <b>neste sistema</b>. Desativar uma conta bloqueia a entrada dela; quem já tiver copiado os dados antes continua com a cópia. Para encerrar de vez o acesso de alguém que saiu do escritório, desative a conta <b>e</b> remova o convite dessa pessoa no menu Compartilhar do Claude.</p></div></div>`);
  const temporaria = (nome, email, senha, titulo) => modal({ titulo, tamanho: 'sm', corpo: `<p style="margin-top:0">Passe estes dados a <b>${esc(nome)}</b> (pessoalmente ou por mensagem). Na primeira entrada ele(a) será obrigado(a) a escolher uma senha própria.</p>
    <div style="background:var(--gold-soft);border-radius:8px;padding:12px;font:600 14px/1.6 ui-monospace,Menlo,Consolas,monospace;user-select:all">E-mail: ${esc(email)}<br>Senha temporária: ${esc(senha)}</div>`, botoes: [{ texto: 'Copiar', acao: async () => { try { await copiarTexto(`Acesso ao sistema do escritório\nE-mail: ${email}\nSenha temporária: ${senha}\nVocê escolherá uma nova senha ao entrar.`); toast('Copiado.'); } catch { toast('Não foi possível copiar.', true); } return false; } }, { texto: 'Fechar', classe: 'gold' }] });
  $('#eNovo').onclick = () => modal({ titulo: 'Nova conta', tamanho: 'sm', corpo: `<form class="f" onsubmit="return false"><div class="c6"><label for="an">Nome</label><input id="an" type="text" maxlength="120"></div><div class="c6"><label for="ae">E-mail</label><input id="ae" type="email" maxlength="160"></div>
      <div class="c6"><label for="ap">Perfil</label><select id="ap">${Object.entries(Contas.PAPEIS).map(([k, l]) => `<option value="${k}" ${k === 'advogado' ? 'selected' : ''}>${l}</option>`).join('')}</select></div></form><p class="small muted">A conta começa com a senha temporária <b>${Cofre.SENHA_PADRAO}</b>, que precisa ser trocada na primeira entrada.</p>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Criar conta', classe: 'gold', acao: async (ov) => { const nome = $('#an', ov).value, email = $('#ae', ov).value; const u = await Contas.adicionar({ nome, email, papel: $('#ap', ov).value }, S.usuario.nome); await LocalAPI.auditar('conta_criada', 'contas', null, u.email); setTimeout(() => { temporaria(u.nome, u.email, Cofre.SENHA_PADRAO, 'Conta criada'); pageEquipe(); }, 250); } }] });
  $$('[data-redef]').forEach((b) => (b.onclick = async () => { const u = us.find((x) => x.id === b.dataset.redef); if (!(await confirmar(`Redefinir a senha de ${u.nome}? Ela passa a ser a senha temporária e terá de escolher uma nova ao entrar.`, { texto: 'Redefinir' }))) return; try { const r = await Contas.redefinir(u.id); await LocalAPI.auditar('senha_redefinida', 'contas', null, r.email); temporaria(r.nome, r.email, r.senha, 'Senha redefinida'); pageEquipe(); } catch (e) { falha(e); } }));
  $$('[data-desat]').forEach((b) => (b.onclick = async () => { const u = us.find((x) => x.id === b.dataset.desat); if (!(await confirmar(`Desativar a conta de ${u.nome}? A pessoa deixa de conseguir entrar.`, { texto: 'Desativar', perigo: true }))) return; try { await Contas.alterar(u.id, { ativo: false }, eu); await LocalAPI.auditar('conta_desativada', 'contas', null, u.email); toast('Conta desativada.'); pageEquipe(); } catch (e) { falha(e); } }));
  $$('[data-reat]').forEach((b) => (b.onclick = async () => { const u = us.find((x) => x.id === b.dataset.reat); try { await Contas.alterar(u.id, { ativo: true }, eu); await LocalAPI.auditar('conta_reativada', 'contas', null, u.email); temporaria(u.nome, u.email, Cofre.SENHA_PADRAO, 'Conta reativada'); pageEquipe(); } catch (e) { falha(e); } }));
  $$('[data-papel]').forEach((s) => (s.onchange = async () => { try { await Contas.alterar(s.dataset.papel, { papel: s.value }, eu); await LocalAPI.auditar('perfil_alterado', 'contas', null, `${us.find((x) => x.id === s.dataset.papel).email} → ${s.value}`); toast('Perfil atualizado.'); if (s.dataset.papel === eu) { S.usuario.papel = s.value; renderShell(); rotear(); } else pageEquipe(); } catch (e) { falha(e); pageEquipe(); } }));
}

// ======================= MINHA CONTA =======================
function minhaConta() {
  const u = S.usuario;
  modal({ titulo: 'Minha conta', tamanho: 'sm', corpo: `<dl class="kv"><dt>Nome</dt><dd>${esc(u.nome)}</dd><dt>E-mail</dt><dd>${esc(u.email || '—')}</dd><dt>Perfil</dt><dd>${esc(Contas.PAPEIS[u.papel] || u.papel)}</dd></dl>
    ${u.legado ? '<p class="note small">Você entrou com a senha única do escritório e ainda não tem conta pessoal.</p>' : ''}`,
    botoes: [{ texto: 'Fechar' }, ...(u.legado ? [] : [{ texto: 'Trocar minha senha', classe: 'gold', acao: () => { setTimeout(() => pedirNovaSenha(u), 150); } }])] });
}

/* Início: entrada (login), estrutura do sistema e rotas */
'use strict';
let B = null;                                   // backend em uso (Claude ou este aparelho)

const guardaSessao = {
  ler() { try { return sessionStorage.getItem('adv_k'); } catch { return null; } },
  lerConta() { try { return sessionStorage.getItem('adv_u'); } catch { return null; } },
  gravar(v, uid) { try { if (v) { sessionStorage.setItem('adv_k', v); sessionStorage.setItem('adv_u', uid || ''); } else { sessionStorage.removeItem('adv_k'); sessionStorage.removeItem('adv_u'); } } catch { /* sem armazenamento */ } },
};

const telaCofre = (o) => telaLogin(o);

async function entrar(master, perfil, meta) {
  ultimaAtividade = Date.now();
  await Dados.abrir(master, B, B.usuario.id);
  S.usuario = { id: perfil.id, nome: perfil.nome, papel: perfil.papel || 'advogado', email: perfil.email || '', trocar: !!perfil.trocar, legado: !!perfil.legado };
  LocalAPI.definirUsuario(S.usuario);
  Dados.aoMudar(aoMudarDados); Dados.aoErro((er) => registrarFalhaSync(er && er.message));
  renderShell(); await carregarOpcoes().catch(() => {});
  if (!location.hash || location.hash === '#') location.hash = '#/painel'; else rotear();
  LocalAPI.auditar('entrar', 'contas', null, S.usuario.email || 'senha única');
  if (S.usuario.trocar) pedirNovaSenha(perfil, { obrigatoria: true });
  else if (S.usuario.legado && S.usuario.papel === 'admin') criarContaNoSistemaAntigo(meta || await B.obter('config', 'seguranca'));
}
function bloquear(mensagem) {
  const aviso = typeof mensagem === 'string' ? mensagem : '';
  for (const o of $$('.overlay')) o.parentNode.removeChild(o);          // nenhuma janela com dados fica aberta sobre a tela de senha
  guardaSessao.gravar(null); Dados.fechar(); S.usuario = null; S.opcoes = null; cache.clientes = null; location.hash = '';
  $('#app').innerHTML = '<div class="splash"></div>';
  B.obter('config', 'seguranca').then(async (meta) => telaLogin({ modo: (await Contas.temContas(B)) ? 'login' : 'abrir', meta, mensagem: aviso })).catch((e) => telaCofre({ modo: 'sem-acesso', mensagem: e.message }));
}

// ---------- bloqueio automático: sem uso por um tempo, volta a pedir a senha ----------
const INATIVIDADE_MIN = 30;
let ultimaAtividade = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { ultimaAtividade = Date.now(); }, { capture: true, passive: true }));
function conferirInatividade() {
  if (S.usuario && Date.now() - ultimaAtividade > INATIVIDADE_MIN * 60000) bloquear(`Bloqueado após ${INATIVIDADE_MIN} minutos sem uso. Digite a senha para continuar.`);
}
setInterval(conferirInatividade, 20000);
setInterval(async () => {                                                  // conta desativada ou removida: a sessão aberta é encerrada
  if (!S.usuario || S.usuario.legado || !Dados.master) return;
  try { if (!(await Contas.retomar(B, Dados.master, S.usuario.id))) bloquear('A sua conta foi desativada. Fale com um administrador.'); } catch { /* sem conexão: mantém */ }
}, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirInatividade(); });

// ---------- estrutura ----------
// Menu em grupos recolhíveis (só aparece o que existe e funciona)
const GRUPOS_MENU = (u) => [
  { id: 'visao', t: 'Visão geral', itens: [['#/painel', 'Painel', 'home'], ['#/notificacoes', 'Notificações', 'bell'], ['#/agenda', 'Agenda de prazos', 'clock']] },
  { id: 'gestao', t: 'Gestão jurídica', itens: [['#/cadastro', 'Cadastro', 'plus'], ['#/clientes', 'Clientes', 'users'], ['#/processos', 'Casos e processos', 'scale'], ['#/atendimentos', 'Atendimentos', 'chat'], ['#/pendencias', 'Pendências', 'check']] },
  { id: 'docs', t: 'Documentos', itens: [['#/documentos', 'Central de documentos', 'file']] },
  ...(COM_IA ? [{ id: 'ia', t: 'Inteligência artificial', itens: [['#/assistente', (S.firma.assistenteNome || 'Assistente jurídico'), 'spark']] }] : []),
  { id: 'sistema', t: 'Sistema', itens: [['#/aparencia', 'Aparência', 'palette'], ['#/usuarios', 'Segurança e backup', 'shield'], ...(u.papel === 'admin' ? [['#/equipe', 'Equipe e acessos', 'users'], ['#/auditoria', 'Auditoria', 'log']] : [])] },
];
const menuAbertos = () => { try { return JSON.parse(localStorage.getItem('menuGrupos') || '{}'); } catch { return {}; } };
function htmlMenu(u) {
  const ab = menuAbertos();
  return GRUPOS_MENU(u).map((g) => { const aberto = ab[g.id] !== false;
    return `<div class="grupo${aberto ? '' : ' fechado'}" data-g="${g.id}"><button type="button" class="grp-b" aria-expanded="${aberto}" aria-controls="gi-${g.id}"><span>${g.t}</span>${ico('chevron')}</button>
      <div class="grp-itens" id="gi-${g.id}"><div>${g.itens.map(([h, t, i]) => `<a href="${h}" data-h="${h}" title="${esc(t)}">${ico(i)}<span class="t">${esc(t)}</span>${h === '#/notificacoes' ? '<span class="cont-notif" id="contNotif" hidden></span>' : ''}</a>`).join('')}</div></div></div>`; }).join('');
}
function renderShell() {
  const u = S.usuario, f = S.firma;
  $('#app').innerHTML = `<div class="shell"><aside class="side" id="side">
      <div class="brand">${logoImg('', f.nome)}</div>
      <nav class="nav" aria-label="Menu principal">${htmlMenu(u)}</nav>
      <div class="side-foot"><button type="button" class="btn-compacta" id="menuCompacto" title="Recolher ou expandir o menu" aria-label="Recolher ou expandir o menu">${ico('panel')}<span class="t">Recolher menu</span></button><span class="side-txt">Dados criptografados<br>${esc(f.nome)}</span></div></aside>
    <div class="main"><header class="top"><button class="burger" id="burger" aria-label="Menu">${ico('menu').replace('<svg', '<svg width="24" height="24"')}</button>
      <div class="search">${ico('search')}<input id="gs" type="search" placeholder="Buscar clientes, casos, documentos…  (Ctrl+K)" autocomplete="off"><div class="search-res" id="gr" hidden></div></div>
      <button class="btn sm gold" id="novidades" hidden>↻ Há novidades de colegas — atualizar</button>
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center"><button type="button" class="tema-btn sino" id="sino" aria-label="Notificações" title="Notificações">${ico('bell')}<span class="cont-notif" id="contSino" hidden></span></button>${botaoTema()}</div>
      <div style="position:relative"><button class="userbtn" id="ub"><span class="avatar">${esc(iniciais(u.nome))}</span><span class="small" style="font-weight:600">${esc(primeiroNome(u.nome))}</span></button>
        <div class="menu" id="um" hidden><div class="who"><b>${esc(u.nome)}</b><div class="small muted">${esc(Contas.PAPEIS[u.papel] || u.papel)}${u.email ? ' · ' + esc(u.email) : ''}</div></div><button id="mconta">Minha conta</button><button id="msair">Bloquear (sair)</button></div></div></header>
      ${B.podeGravar === false ? '<div class="note" style="margin:12px 28px 0">Você está com acesso <b>somente leitura</b>: peça ao dono para convidar você como Editor para poder lançar dados.</div>' : ''}
      ${avisoSemGravar()}
      <main class="content" id="view"></main></div></div>`;
  ligarTema(); Aparencia.aplicar();
  $$('.grp-b').forEach((b) => (b.onclick = () => { const g = b.closest('.grupo'), fechou = g.classList.toggle('fechado'); b.setAttribute('aria-expanded', String(!fechou)); const ab = menuAbertos(); ab[g.dataset.g] = !fechou; try { localStorage.setItem('menuGrupos', JSON.stringify(ab)); } catch { /* ok */ } }));
  $('#menuCompacto').onclick = () => { Aparencia.salvar({ menuCompacto: !Aparencia.ler().menuCompacto }); };
  $('#sino').onclick = () => { location.hash = '#/notificacoes'; };
  atualizarContadorNotif();
  $('#burger').onclick = () => $('#side').classList.toggle('open');
  $('#ub').onclick = (e) => { e.stopPropagation(); $('#um').hidden = !$('#um').hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('#um')) $('#um') && ($('#um').hidden = true); if (!e.target.closest('.search')) $('#gr') && ($('#gr').hidden = true); });
  $('#msair').onclick = () => bloquear();
  $('#mconta').onclick = () => { $('#um').hidden = true; minhaConta(); };
  $('#novidades').onclick = () => { $('#novidades').hidden = true; rotear(); };
  const buscar = debounce(async () => {
    const q = $('#gs').value.trim(), box = $('#gr'); if (q.length < 2) { box.hidden = true; return; }
    try {
      const r = await api('/busca' + qs({ q }));
      const sec = (t, a, fn) => (a.length ? `<h4>${t}</h4>${a.map(fn).join('')}` : '');
      const html = sec('Clientes', r.clientes, (x) => `<a href="#/clientes/${x.id}">${esc(x.nome)} <span class="muted small">${esc(x.documento || '')}</span></a>`) +
        sec('Casos', r.processos, (x) => `<a href="#/processos/${x.id}">${esc(x.titulo)} <span class="muted small">${esc(x.cliente)}</span></a>`) +
        sec('Atendimentos', r.atendimentos, (x) => `<a href="#/atendimentos/${x.id}">${esc(x.assunto)} <span class="muted small">${esc(x.cliente)} · ${fData(x.data_hora)}</span></a>`) +
        sec('Documentos', r.documentos, (x) => `<a href="#/documentos?q=${encodeURIComponent(q)}">${esc(x.titulo)}</a>`);
      box.innerHTML = html || '<div class="empty small">Nada encontrado.</div>'; box.hidden = false;
    } catch { /* ignora */ }
  }, 250);
  $('#gs').oninput = buscar; $('#gr').onclick = () => { $('#gr').hidden = true; $('#gs').value = ''; };
}

// Quando outra pessoa grava: telas sem filtros atualizam sozinhas; as demais avisam (para não perder o que a pessoa está fazendo)
let tAtualiza = null;
const atualizarNotifSuave = debounce(() => atualizarContadorNotif(), 600);
function aoMudarDados(colecao, info = {}) {
  if (S.usuario && colecao !== 'conversas') atualizarNotifSuave();
  if (!S.usuario || colecao === 'auditoria' || colecao === 'conversas' || info.propria) return;
  clearTimeout(tAtualiza);
  tAtualiza = setTimeout(() => {
    const h = location.hash || '#/painel', ocupado = $('.overlay') || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.closest('#view'));
    if (h.startsWith('#/assistente')) return;
    if (/^#\/(painel|agenda|cadastro|clientes\/\d|processos\/\d|atendimentos\/\d)/.test(h) && !ocupado) rotear();
    else if ($('#novidades')) $('#novidades').hidden = false;
  }, 500);
}

// ---------- rotas ----------
async function rotear() {
  if (!S.usuario) return;
  const [caminho, query = ''] = (location.hash || '#/painel').slice(1).split('?');
  const partes = caminho.split('/').filter(Boolean), params = Object.fromEntries(new URLSearchParams(query));
  const base = '#/' + (partes[0] || 'painel');
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.h === base));
  $('#side') && $('#side').classList.remove('open');
  if ($('#novidades')) $('#novidades').hidden = true;
  const id = partes[1]; atualizarNotifSuave();
  if (Aparencia.emPrevia && partes[0] !== 'aparencia') Aparencia.previa(null);
  try {
    switch (partes[0] || 'painel') {
      case 'painel': return await pagePainel();
      case 'atendimentos': return id ? await pageAtendimento(id) : await pageAtendimentos(params);
      case 'clientes': return id ? await pageCliente(id) : await pageClientes(params);
      case 'processos': return id ? await pageProcesso(id) : await pageProcessos(params);
      case 'documentos': return await pageDocumentos(params);
      case 'pendencias': return await pagePendencias(params);
      case 'assistente': return COM_IA ? await pageAssistente() : (location.hash = '#/painel');
      case 'cadastro': return await pageCadastro();
      case 'agenda': return await pageAgenda();
      case 'usuarios': return await pageAcesso();
      case 'aparencia': return pageAparencia();
      case 'equipe': return await pageEquipe();
      case 'notificacoes': return await pageNotificacoes();
      case 'auditoria': return S.usuario.papel === 'admin' ? await pageAuditoria() : (location.hash = '#/painel');
      default: location.hash = '#/painel';
    }
  } catch (e) { if (S.usuario) view(`<div class="card"><div class="empty">${esc(e.message)}<br><br><a class="btn" href="#/painel">Voltar ao painel</a></div></div>`); }
}

// ---------- download dos links internos (/api/documentos/ID/arquivo) ----------
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="/api/documentos/"]'); if (!a) return;
  e.preventDefault(); const id = +/\/documentos\/(\d+)\//.exec(a.getAttribute('href'))[1];
  LocalAPI.baixarDoc(id).then((ok) => ok && toast('Arquivo salvo.')).catch(falha);
});

// ---------- início ----------
async function iniciar() {
  document.title = `${S.firma.nome} — Sistema Interno`;
  $('#app').innerHTML = `<div class="splash"><div style="text-align:center"><img src="${EMBLEMA.claro}" alt="" style="width:120px"><p id="spmsg" style="color:#9aa3b5;margin-top:14px;font-size:13px">Conectando…</p></div></div>`;
  const limite = setTimeout(() => { const m = $('#spmsg'); if (m) m.textContent = 'Ainda conectando… se demorar, abra esta página pelo Claude, logado na sua conta.'; }, 8000);
  try {
    B = window.claude && !ARQUIVO_AVULSO ? BackendClaude : criarBackendLocal();
    await B.iniciar();
  } catch (e) { clearTimeout(limite); return telaCofre({ modo: 'sem-acesso', mensagem: e.code === 'sem-db' ? '' : e.message }); }
  clearTimeout(limite);
  let meta;
  try { meta = await B.obter('config', 'seguranca'); } catch (e) { return telaCofre({ modo: 'sem-acesso', mensagem: e.message || 'Não foi possível ler os dados.' }); }
  if (!meta) return telaLogin({ modo: B.podeAdmin ? 'criar' : 'aguardar' });
  const comContas = await Contas.temContas(B).catch(() => false), modoTela = comContas ? 'login' : 'abrir';
  const salva = guardaSessao.ler();
  if (salva) {
    const m = await Cofre.abrirComChaveSalva(meta, salva), uid = guardaSessao.lerConta();
    const perfil = m && (comContas ? (uid ? await Contas.retomar(B, m, uid) : null) : { id: 'legado', nome: B.usuario.nome || 'Administrador', email: '', papel: B.podeAdmin ? 'admin' : 'advogado', legado: true });
    if (perfil) return entrar(m, perfil, meta).catch((e) => telaLogin({ modo: modoTela, meta, mensagem: e.message }));
  }
  telaLogin({ modo: modoTela, meta });
}
window.addEventListener('hashchange', rotear);
iniciar().catch((e) => { $('#app').innerHTML = `<div class="login"><div class="login-card"><h2>Não foi possível carregar</h2><p class="sub">${esc(e.message)}</p></div></div>`; });

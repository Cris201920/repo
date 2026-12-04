/* Início: tela da senha do escritório (cofre), estrutura do sistema e rotas */
'use strict';
let B = null;                                   // backend em uso (Claude ou este aparelho)

const guardaSessao = {
  ler() { try { return sessionStorage.getItem('adv_k'); } catch { return null; } },
  gravar(v) { try { v ? sessionStorage.setItem('adv_k', v) : sessionStorage.removeItem('adv_k'); } catch { /* sem armazenamento */ } },
};

// ---------- tela do cofre ----------
function telaCofre({ modo, meta, mensagem = '' }) {
  const f = S.firma;
  const criar = modo === 'criar', aguardar = modo === 'aguardar', semAcesso = modo === 'sem-acesso';
  const titulo = criar ? 'Primeiro acesso' : aguardar ? 'Sistema ainda não iniciado' : semAcesso ? 'Sem acesso aos dados' : 'Acesso restrito';
  const sub = criar ? 'Os dados do escritório serão protegidos com a senha padrão. Depois disso, todos entram com ela.'
    : aguardar ? 'O administrador do escritório ainda não iniciou o sistema. Peça a ele para abrir este endereço primeiro.'
      : semAcesso ? 'Abra esta página pelo Claude, logado na sua conta, e peça ao administrador para convidar você como Editor.'
        : 'Sistema interno do escritório. Digite a senha.';
  $('#app').innerHTML = `<div class="login"><div class="login-tema">${botaoTema()}</div><form class="login-card" id="lf" autocomplete="off">
    ${logoImg('logo', f.nome)}
    <h2>${titulo}</h2><p class="sub">${sub}</p><div id="le">${mensagem ? `<div class="err-msg">${esc(mensagem)}</div>` : ''}</div>
    ${modo === 'abrir' ? '<div style="margin-bottom:12px"><label for="senha">Senha</label><input id="senha" type="password" required autocomplete="current-password"></div>' : ''}
    ${aguardar || semAcesso ? '' : `<label class="chk small" style="margin-bottom:14px"><input type="checkbox" id="lembrar" checked> Manter aberto enquanto esta aba estiver aberta</label>
      <button class="btn gold" style="width:100%;justify-content:center;padding:11px" id="lb">${criar ? 'Iniciar o sistema' : 'Entrar'}</button>`}
    <div class="login-foot">Conteúdo protegido por sigilo profissional · ${esc(f.nome)}</div></form></div>`;
  ligarTema();
  if (!$('#lb')) return;
  if ($('#senha')) $('#senha').focus();
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const bt = $('#lb'), erro = (m) => { $('#le').innerHTML = `<div class="err-msg">${esc(m)}</div>`; bt.disabled = false; bt.textContent = criar ? 'Iniciar o sistema' : 'Entrar'; };
    bt.disabled = true; bt.textContent = 'Verificando…'; $('#le').innerHTML = '';
    try {
      let master;
      if (criar) {
        if (await B.obter('config', 'seguranca')) return erro('Outra pessoa acabou de iniciar o sistema. Recarregue a página e entre com a senha.');
        const c = await Cofre.criar(Cofre.SENHA_PADRAO); master = c.master;
        await B.definir('config', 'seguranca', c.meta);
      } else {
        master = await Cofre.abrir(meta, $('#senha').value);
        if (!master) return erro('Senha incorreta.');
      }
      if ($('#lembrar').checked) guardaSessao.gravar(await Cofre.exportar(master)); else guardaSessao.gravar(null);
      await entrar(master);
    } catch (err) { erro(err && err.code === 'invalid_argument' ? 'Sem permissão para iniciar o sistema: só o dono ou um Editor pode.' : (err.message || 'Falha ao entrar.')); }
  };
}

async function entrar(master) {
  ultimaAtividade = Date.now();
  await Dados.abrir(master, B, B.usuario.id);
  S.usuario = { id: B.usuario.id, nome: B.usuario.nome, papel: B.podeAdmin ? 'admin' : 'advogado', email: '' };
  LocalAPI.definirUsuario(S.usuario);
  Dados.aoMudar(aoMudarDados); Dados.aoErro((er) => registrarFalhaSync(er && er.message));
  renderShell(); await carregarOpcoes().catch(() => {});
  if (!location.hash || location.hash === '#') location.hash = '#/painel'; else rotear();
}
function bloquear(mensagem) {
  const aviso = typeof mensagem === 'string' ? mensagem : '';
  for (const o of $$('.overlay')) o.parentNode.removeChild(o);          // nenhuma janela com dados fica aberta sobre a tela de senha
  guardaSessao.gravar(null); Dados.fechar(); S.usuario = null; S.opcoes = null; cache.clientes = null; location.hash = '';
  $('#app').innerHTML = '<div class="splash"></div>';
  B.obter('config', 'seguranca').then((meta) => telaCofre({ modo: 'abrir', meta, mensagem: aviso })).catch((e) => telaCofre({ modo: 'sem-acesso', mensagem: e.message }));
}

// ---------- bloqueio automático: sem uso por um tempo, volta a pedir a senha ----------
const INATIVIDADE_MIN = 30;
let ultimaAtividade = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { ultimaAtividade = Date.now(); }, { capture: true, passive: true }));
function conferirInatividade() {
  if (S.usuario && Date.now() - ultimaAtividade > INATIVIDADE_MIN * 60000) bloquear(`Bloqueado após ${INATIVIDADE_MIN} minutos sem uso. Digite a senha para continuar.`);
}
setInterval(conferirInatividade, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirInatividade(); });

// ---------- estrutura ----------
// Menu em grupos recolhíveis (só aparece o que existe e funciona)
const GRUPOS_MENU = (u) => [
  { id: 'visao', t: 'Visão geral', itens: [['#/painel', 'Painel', 'home'], ['#/notificacoes', 'Notificações', 'bell'], ['#/agenda', 'Agenda de prazos', 'clock']] },
  { id: 'gestao', t: 'Gestão jurídica', itens: [['#/cadastro', 'Cadastro', 'plus'], ['#/clientes', 'Clientes', 'users'], ['#/processos', 'Casos e processos', 'scale'], ['#/atendimentos', 'Atendimentos', 'chat'], ['#/pendencias', 'Pendências', 'check']] },
  { id: 'docs', t: 'Documentos', itens: [['#/documentos', 'Central de documentos', 'file']] },
  ...(COM_IA ? [{ id: 'ia', t: 'Inteligência artificial', itens: [['#/assistente', (S.firma.assistenteNome || 'Assistente jurídico'), 'spark']] }] : []),
  { id: 'sistema', t: 'Sistema', itens: [['#/aparencia', 'Aparência', 'palette'], ['#/usuarios', 'Segurança e backup', 'shield'], ...(u.papel === 'admin' ? [['#/auditoria', 'Auditoria', 'log']] : [])] },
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
        <div class="menu" id="um" hidden><div class="who"><b>${esc(u.nome)}</b><div class="small muted">${B.tipo === 'claude' ? (u.papel === 'admin' ? 'Editor / dono' : 'Colaborador') : 'Neste aparelho'}</div></div><button id="msair">Bloquear (sair)</button></div></div></header>
      ${B.podeGravar === false ? '<div class="note" style="margin:12px 28px 0">Você está com acesso <b>somente leitura</b>: peça ao dono para convidar você como Editor para poder lançar dados.</div>' : ''}
      <main class="content" id="view"></main></div></div>`;
  ligarTema(); Aparencia.aplicar();
  $$('.grp-b').forEach((b) => (b.onclick = () => { const g = b.closest('.grupo'), fechou = g.classList.toggle('fechado'); b.setAttribute('aria-expanded', String(!fechou)); const ab = menuAbertos(); ab[g.dataset.g] = !fechou; try { localStorage.setItem('menuGrupos', JSON.stringify(ab)); } catch { /* ok */ } }));
  $('#menuCompacto').onclick = () => { Aparencia.salvar({ menuCompacto: !Aparencia.ler().menuCompacto }); };
  $('#sino').onclick = () => { location.hash = '#/notificacoes'; };
  atualizarContadorNotif();
  $('#burger').onclick = () => $('#side').classList.toggle('open');
  $('#ub').onclick = (e) => { e.stopPropagation(); $('#um').hidden = !$('#um').hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('#um')) $('#um') && ($('#um').hidden = true); if (!e.target.closest('.search')) $('#gr') && ($('#gr').hidden = true); });
  $('#msair').onclick = bloquear;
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
    B = window.claude ? BackendClaude : criarBackendLocal();
    await B.iniciar();
  } catch (e) { clearTimeout(limite); return telaCofre({ modo: 'sem-acesso', mensagem: e.code === 'sem-db' ? '' : e.message }); }
  clearTimeout(limite);
  let meta;
  try { meta = await B.obter('config', 'seguranca'); } catch (e) { return telaCofre({ modo: 'sem-acesso', mensagem: e.message || 'Não foi possível ler os dados.' }); }
  if (!meta) return telaCofre({ modo: B.podeAdmin ? 'criar' : 'aguardar' });
  const salva = guardaSessao.ler();
  if (salva) { const m = await Cofre.abrirComChaveSalva(meta, salva); if (m) return entrar(m).catch((e) => telaCofre({ modo: 'abrir', meta, mensagem: e.message })); }
  telaCofre({ modo: 'abrir', meta });
}
window.addEventListener('hashchange', rotear);
iniciar().catch((e) => { $('#app').innerHTML = `<div class="login"><div class="login-card"><h2>Não foi possível carregar</h2><p class="sub">${esc(e.message)}</p></div></div>`; });

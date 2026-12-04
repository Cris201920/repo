/* Aparência: 15 temas, cores livres, fonte, densidade, cartões, sombras, animações e menu compacto.
   Tudo é guardado neste aparelho (localStorage). Sem escolha, vale o visual original (claro/escuro/automático + paletas). */
'use strict';

const TEMAS_PRO = [
  { id: 'executive-gold', nome: 'Executive Gold', desc: 'Dourado e grafite', modo: 'light', bg: '#f4f2ed', surface: '#ffffff', ink: '#1b2029', accent: '#b88a44', nav: '#11161f' },
  { id: 'midnight-black', nome: 'Midnight Black', desc: 'Preto sofisticado', modo: 'dark', bg: '#0a0a0c', surface: '#141418', ink: '#ececf1', accent: '#9aa8cf', nav: '#050506' },
  { id: 'royal-blue', nome: 'Royal Blue', desc: 'Azul institucional', modo: 'light', bg: '#eef2f8', surface: '#ffffff', ink: '#14202f', accent: '#1f4e9c', nav: '#0f2547' },
  { id: 'emerald-office', nome: 'Emerald Office', desc: 'Verde esmeralda', modo: 'light', bg: '#edf4f1', surface: '#ffffff', ink: '#13231d', accent: '#1a7a5a', nav: '#0e2a22' },
  { id: 'burgundy-law', nome: 'Burgundy Law', desc: 'Vinho jurídico', modo: 'light', bg: '#f6eff0', surface: '#ffffff', ink: '#2a1519', accent: '#8d2a43', nav: '#2a0f17' },
  { id: 'platinum-silver', nome: 'Platinum Silver', desc: 'Prata e cinza', modo: 'light', bg: '#eceef1', surface: '#ffffff', ink: '#1d232b', accent: '#5b6b80', nav: '#dfe3e9' },
  { id: 'ivory-classic', nome: 'Ivory Classic', desc: 'Marfim e bege', modo: 'light', bg: '#f7f1e3', surface: '#fffdf6', ink: '#2b2417', accent: '#a8793a', nav: '#eee5ce' },
  { id: 'obsidian', nome: 'Obsidian', desc: 'Preto e metálico', modo: 'dark', bg: '#0e0f12', surface: '#181a1f', ink: '#e9e9ec', accent: '#b9bec9', nav: '#08090b' },
  { id: 'ocean-professional', nome: 'Ocean Professional', desc: 'Azul profundo', modo: 'dark', bg: '#0b1c2c', surface: '#112a40', ink: '#e6f0f8', accent: '#3aa0d8', nav: '#071522' },
  { id: 'amethyst', nome: 'Amethyst', desc: 'Roxo elegante', modo: 'light', bg: '#f3f0f8', surface: '#ffffff', ink: '#1f1830', accent: '#6d4aa8', nav: '#231640' },
  { id: 'copper-luxury', nome: 'Copper Luxury', desc: 'Cobre', modo: 'light', bg: '#f7f0ea', surface: '#ffffff', ink: '#2a1a12', accent: '#b5613a', nav: '#2b1810' },
  { id: 'minimal-white', nome: 'Minimal White', desc: 'Minimalista branco', modo: 'light', bg: '#fafafa', surface: '#ffffff', ink: '#131316', accent: '#2f3138', nav: '#ffffff' },
  { id: 'forest-dark', nome: 'Forest Dark', desc: 'Verde escuro', modo: 'dark', bg: '#0d1a14', surface: '#14261d', ink: '#e3efe8', accent: '#4caf7d', nav: '#08120d' },
  { id: 'sandstone', nome: 'Sandstone', desc: 'Tons terrosos', modo: 'light', bg: '#f2ebe0', surface: '#fbf7ef', ink: '#33291d', accent: '#9c6b3c', nav: '#3a2d20' },
  { id: 'neon-modern', nome: 'Neon Modern', desc: 'Moderno com brilho', modo: 'dark', bg: '#0b0d1a', surface: '#131630', ink: '#eaf0ff', accent: '#00d9b8', destaque: '#7c5cff', nav: '#070816' },
];
const FONTES = { inter: ['Inter', 'Inter'], manrope: ['Manrope', 'Manrope'], dmsans: ['DM Sans', 'DM Sans'] };
const APARENCIA_PADRAO = { tema: 'padrao', custom: {}, fonte: 'inter', escala: 100, densidade: 'confortavel', cartoes: 'sombra', sombra: 100, menuCompacto: false, animacoes: 'on' };

const Aparencia = (() => {
  const raiz = document.documentElement, KEY = 'aparencia';
  const hex = (c) => /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : null;
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ler = () => {
    let o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { o = {}; }
    const a = { ...APARENCIA_PADRAO, ...o, custom: { ...(o.custom || {}) } };
    if (a.tema !== 'padrao' && !TEMAS_PRO.some((t) => t.id === a.tema)) a.tema = 'padrao';
    a.escala = Math.min(130, Math.max(85, +a.escala || 100)); a.sombra = Math.min(200, Math.max(0, +a.sombra >= 0 ? +a.sombra : 100));
    if (!FONTES[a.fonte]) a.fonte = 'inter';
    if (!['compacta', 'confortavel', 'espacosa'].includes(a.densidade)) a.densidade = 'confortavel';
    if (!['sombra', 'plano', 'vidro'].includes(a.cartoes)) a.cartoes = 'sombra';
    if (!['on', 'reduzida', 'off'].includes(a.animacoes)) a.animacoes = 'on';
    for (const k of Object.keys(a.custom)) if (!hex(a.custom[k])) delete a.custom[k];
    return a;
  };
  const gravar = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* sem armazenamento */ } };
  const VARS = ['--bg', '--surface', '--surface-2', '--ink', '--ink-2', '--ink-3', '--line', '--line-2', '--pa', '--pb', '--pc', '--pd', '--pt', '--px', '--gold-soft', '--gold-dark', '--link', '--nav', '--nav-2', '--nav-ink', '--nav-line', '--side-line', '--brand-bg', '--login-card', '--login-line',
    '--field', '--code-bg', '--row-hover', '--btn-primary', '--btn-primary-h', '--bubble-user', '--viewer-bg', '--page-glow', '--page-glow-2', '--ok', '--ok-soft', '--warn', '--warn-soft', '--err', '--err-soft', '--info', '--info-soft', '--sec', '--note-ink', '--mark-bg', '--mark-ink'];

  // calcula as variáveis de cor de um tema (com as cores livres por cima)
  function calcular(t, custom = {}) {
    const c = { ...t, ...(custom.principal ? { accent: custom.principal } : {}), ...(custom.destaque ? { destaque: custom.destaque } : {}), ...(custom.menu ? { nav: custom.menu } : {}), ...(custom.fundo ? { bg: custom.fundo } : {}), ...(custom.cartoes ? { surface: custom.cartoes } : {}) };
    const escuro = c.modo === 'dark', navEscuro = lum(c.nav) < 0.4, mix = (a, p, b) => `color-mix(in srgb, ${a} ${p}%, ${b})`;
    const v = {
      '--bg': c.bg, '--surface': c.surface, '--ink': c.ink, '--surface-2': mix('var(--surface)', 62, 'var(--bg)'),
      '--ink-2': mix('var(--ink)', 78, 'var(--surface)'), '--ink-3': mix('var(--ink)', 54, 'var(--surface)'), '--line': mix('var(--ink)', 13, 'var(--surface)'), '--line-2': mix('var(--ink)', 23, 'var(--surface)'),
      '--pa': c.accent, '--pb': c.destaque || mix(c.accent, 72, '#ffffff'), '--pc': mix(c.accent, 70, '#000000'), '--pd': mix(c.accent, 52, '#ffffff'), '--pt': lum(c.accent) > 0.4 ? '#1b1406' : '#ffffff', '--px': mix('var(--pb)', 60, '#ffffff'),
      '--gold-soft': mix('var(--pa)', 17, 'var(--surface)'), '--gold-dark': escuro ? 'var(--pd)' : 'var(--pc)', '--link': escuro ? 'var(--pd)' : 'var(--pc)',
      '--nav': c.nav, '--nav-2': navEscuro ? mix(c.nav, 86, '#ffffff') : mix(c.nav, 92, '#000000'), '--nav-ink': navEscuro ? '#c9ced8' : '#2b3340', '--nav-line': navEscuro ? mix(c.nav, 88, '#ffffff') : mix(c.nav, 90, '#000000'), '--side-line': navEscuro ? mix(c.nav, 80, '#000000') : mix(c.nav, 88, '#000000'),
      '--brand-bg': escuro ? c.nav : (navEscuro ? mix('var(--bg)', 45, '#ffffff') : c.nav), '--login-card': escuro ? 'var(--surface)' : mix('var(--bg)', 45, '#ffffff'), '--login-line': 'var(--line)',
      '--field': escuro ? mix('var(--surface)', 78, '#000000') : 'var(--surface)', '--code-bg': mix('var(--ink)', 7, 'var(--surface)'), '--row-hover': mix('var(--pa)', 6, 'var(--surface)'),
      '--btn-primary': navEscuro ? c.nav : c.accent, '--btn-primary-h': mix(navEscuro ? c.nav : c.accent, 82, '#ffffff'), '--bubble-user': navEscuro ? c.nav : c.accent, '--viewer-bg': 'var(--surface-2)',
      '--page-glow': mix(c.nav, 80, '#ffffff'), '--page-glow-2': mix(c.accent, 35, c.nav),
      '--ok': escuro ? '#62c28f' : '#2f7a55', '--ok-soft': escuro ? 'rgba(47,122,85,.22)' : '#e3f2ea', '--warn': escuro ? '#e0a24a' : '#a86a10', '--warn-soft': escuro ? 'rgba(168,106,16,.24)' : '#fbefd9',
      '--err': escuro ? '#ef7d73' : '#b0372f', '--err-soft': escuro ? 'rgba(176,55,47,.24)' : '#fbe6e3', '--info': escuro ? '#7fb0e6' : '#2f5f94', '--info-soft': escuro ? 'rgba(47,95,148,.28)' : '#e4edf7',
      '--sec': c.destaque || (escuro ? '#7fb0e6' : '#2f5f94'), '--note-ink': escuro ? '#e9d3a6' : '#5b4416', '--mark-bg': escuro ? '#5d4a10' : '#fff1a8', '--mark-ink': escuro ? '#fff3c4' : 'inherit',
    };
    return { v, escuro, navClaro: !navEscuro };
  }

  let previa = null;                                           // tema em pré-visualização (ainda não aplicado)
  function aplicar(a = ler(), tema = previa) {
    const id = tema ? tema.id : a.tema, t = TEMAS_PRO.find((x) => x.id === id);
    for (const k of VARS) raiz.style.removeProperty(k);
    raiz.removeAttribute('data-navclaro');
    if (t) {
      const r = calcular(t, tema ? (tema.custom || {}) : a.custom);
      for (const [k, val] of Object.entries(r.v)) raiz.style.setProperty(k, val);
      raiz.setAttribute('data-theme', r.escuro ? 'dark' : 'light'); raiz.style.colorScheme = r.escuro ? 'dark' : 'light'; raiz.setAttribute('data-temapro', t.id);
      raiz.removeAttribute('data-paleta'); if (r.navClaro) raiz.setAttribute('data-navclaro', '1');
    } else {                                                    // visual original: claro/escuro/automático + paletas
      raiz.removeAttribute('data-temapro'); raiz.style.colorScheme = ''; raiz.removeAttribute('data-theme'); Tema.aplicar(); Tema.aplicarPaleta();
      if (a.custom.principal) { raiz.style.setProperty('--pa', a.custom.principal); raiz.style.setProperty('--pc', `color-mix(in srgb, ${a.custom.principal} 70%, #000)`); raiz.style.setProperty('--pd', `color-mix(in srgb, ${a.custom.principal} 52%, #fff)`); raiz.style.setProperty('--pb', a.custom.destaque || `color-mix(in srgb, ${a.custom.principal} 72%, #fff)`); raiz.style.setProperty('--pt', lum(a.custom.principal) > 0.4 ? '#1b1406' : '#fff'); }
    }
    raiz.style.setProperty('--sans', `"${FONTES[a.fonte][0]}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`);
    raiz.style.setProperty('--fs', String(a.escala / 100)); raiz.style.setProperty('--sh', String(a.sombra / 100));
    raiz.dataset.dens = a.densidade; raiz.dataset.cartoes = a.cartoes; raiz.dataset.anim = a.animacoes;
    const sh = document.querySelector('.shell'); if (sh) sh.classList.toggle('compacto', !!a.menuCompacto);
  }
  const salvar = (mud) => { const a = { ...ler(), ...mud }; gravar(a); aplicar(a); return a; };
  return {
    ler, aplicar, salvar, calcular, lum,
    definirCustom(chave, valor) { const a = ler(); const c = { ...a.custom }; if (valor) c[chave] = valor; else delete c[chave]; return salvar({ custom: c, tema: a.tema === 'padrao' && valor && chave !== 'principal' && chave !== 'destaque' ? 'executive-gold' : a.tema }); },
    previa(t) { previa = t; aplicar(); }, get emPrevia() { return !!previa; },
    restaurar() { try { localStorage.removeItem(KEY); localStorage.removeItem('paleta'); } catch { /* ok */ } previa = null; Tema.set('auto'); aplicar(ler()); },
  };
})();
const SEM_MOVIMENTO = () => { try { return document.documentElement.dataset.anim === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

// ======================= PÁGINA: PERSONALIZAÇÃO =======================
function miniTema(t, ativo) {
  const r = Aparencia.calcular(t).v, cor = (k) => (/^#/.test(r[k]) ? r[k] : t.accent);
  const nav = t.nav, bg = t.bg, sf = t.surface, ac = t.destaque ? `linear-gradient(90deg,${t.accent},${t.destaque})` : t.accent;
  return `<button type="button" class="tema-card${ativo ? ' on' : ''}" data-t="${t.id}" aria-pressed="${ativo}" title="${esc(t.nome)} — ${esc(t.desc)}">
    <span class="tema-mini" style="background:${bg}"><i class="tm-nav" style="background:${nav}"></i><i class="tm-top" style="background:${sf}"></i><i class="tm-card" style="background:${sf};border-color:${t.ink}22"><b style="background:${ac}"></b><u style="background:${t.ink}33"></u><u style="background:${t.ink}22"></u></i><i class="tm-btn" style="background:${ac}"></i></span>
    <span class="tema-nome">${esc(t.nome)}</span><span class="small muted">${esc(t.desc)} · ${t.modo === 'dark' ? 'escuro' : 'claro'}</span></button>`;
}
function pageAparencia() {
  const a = Aparencia.ler(), pad = a.tema === 'padrao';
  const corAtual = (k, fallback) => a.custom[k] || fallback;
  const base = TEMAS_PRO.find((t) => t.id === (pad ? 'executive-gold' : a.tema)) || TEMAS_PRO[0];
  const seg = (nome, op, atual) => `<div class="seg" role="group" aria-label="${nome}">${op.map(([v, l]) => `<button type="button" data-seg="${nome}" data-v="${v}" aria-pressed="${String(v) === String(atual)}">${l}</button>`).join('')}</div>`;
  view(`<div class="page-h"><div><h1>Aparência</h1><div class="sub">Temas, cores, fonte e animações. As escolhas valem para este aparelho.</div></div>
      <div class="actions"><button class="btn" id="apRest">${ico('trash')} Restaurar aparência padrão</button></div></div>
    <div id="apBarra" class="ap-barra" hidden><span id="apBarraTxt"></span><span><button class="btn sm" id="apDesfazer">Desfazer</button> <button class="btn sm gold" id="apAplicar">Aplicar este tema</button></span></div>
    <div class="card"><div class="card-h"><h3>Temas</h3><span class="small muted">Clique para pré-visualizar. Só vale depois de “Aplicar”.</span></div><div class="card-b">
      <div class="temas-grid"><button type="button" class="tema-card${pad ? ' on' : ''}" data-t="padrao" aria-pressed="${pad}"><span class="tema-mini" style="background:linear-gradient(90deg,#f4f2ed 50%,#0e1218 50%)"><i class="tm-nav" style="background:#11161f"></i><i class="tm-top" style="background:#fff"></i><i class="tm-card" style="background:#fff"><b style="background:#b88a44"></b><u></u><u></u></i><i class="tm-btn" style="background:#b88a44"></i></span><span class="tema-nome">Padrão do sistema</span><span class="small muted">Claro, escuro ou automático + paletas</span></button>
      ${TEMAS_PRO.map((t) => miniTema(t, a.tema === t.id)).join('')}</div></div></div>
    <div class="grid g2" style="margin-top:18px">
      <div class="card"><div class="card-h"><h3>Cores personalizadas</h3>${Object.keys(a.custom).length ? '<button class="btn sm ghost" id="apLimpaCores">Limpar</button>' : ''}</div><div class="card-b"><div class="cores-grid">
        ${[['principal', 'Cor principal', base.accent], ['destaque', 'Cor de destaque', base.destaque || base.accent], ['menu', 'Menu lateral', base.nav], ['fundo', 'Fundo', base.bg], ['cartoes', 'Cartões', base.surface]].map(([k, l, d]) => `<label class="cor-in"><span>${l}</span><input type="color" data-cor="${k}" value="${corAtual(k, d)}"></label>`).join('')}</div>
        <p class="small muted" style="margin-bottom:0">As cores se combinam sozinhas (hover, bordas, gráficos e botões). Em tema claro, prefira cores principais com bom contraste.</p></div></div>
      <div class="card"><div class="card-h"><h3>Texto, espaçamento e movimento</h3></div><div class="card-b ap-opcoes">
        <div><label>Fonte</label>${seg('fonte', [['inter', 'Inter'], ['manrope', 'Manrope'], ['dmsans', 'DM Sans']], a.fonte)}</div>
        <div><label for="apEscala">Tamanho do conteúdo: <b id="apEscalaV">${a.escala}%</b></label><input type="range" id="apEscala" min="85" max="130" step="5" value="${a.escala}"></div>
        <div><label>Densidade</label>${seg('densidade', [['compacta', 'Compacta'], ['confortavel', 'Confortável'], ['espacosa', 'Espaçosa']], a.densidade)}</div>
        <div><label>Estilo dos cartões</label>${seg('cartoes', [['sombra', 'Com sombra'], ['plano', 'Plano'], ['vidro', 'Vidro']], a.cartoes)}</div>
        <div><label for="apSombra">Intensidade das sombras: <b id="apSombraV">${a.sombra}%</b></label><input type="range" id="apSombra" min="0" max="200" step="10" value="${a.sombra}"></div>
        <div><label>Animações</label>${seg('animacoes', [['on', 'Ligadas'], ['reduzida', 'Reduzidas'], ['off', 'Desligadas']], a.animacoes)}</div>
        <div><label class="chk"><input type="checkbox" id="apCompacto" ${a.menuCompacto ? 'checked' : ''}> Menu lateral compacto (só ícones)</label></div>
      </div></div></div>
    <p class="note small" style="margin-top:14px">Quem usa o sistema em outro aparelho mantém a própria aparência. “Animações: reduzidas” mantém só as entradas curtas; o sistema também respeita a opção de reduzir movimento do aparelho.</p>`);
  let escolhido = null;
  const barra = (id) => { const t = id === 'padrao' ? { nome: 'Padrão do sistema' } : TEMAS_PRO.find((x) => x.id === id); $('#apBarra').hidden = false; $('#apBarraTxt').innerHTML = `Pré-visualizando <b>${esc(t.nome)}</b>`; };
  $$('.tema-card').forEach((b) => (b.onclick = () => {
    const id = b.dataset.t; escolhido = id; $$('.tema-card').forEach((x) => x.classList.toggle('prev', x === b));
    Aparencia.previa({ id, custom: {} }); barra(id);
  }));
  $('#apAplicar').onclick = () => { Aparencia.previa(null); Aparencia.salvar({ tema: escolhido, custom: escolhido === 'padrao' ? Aparencia.ler().custom : {} }); toast('Tema aplicado.'); pageAparencia(); };
  $('#apDesfazer').onclick = () => { Aparencia.previa(null); pageAparencia(); };
  if (Aparencia.emPrevia) Aparencia.previa(null);
  $$('[data-cor]').forEach((i) => (i.oninput = debounce(() => { Aparencia.definirCustom(i.dataset.cor, i.value); }, 60)));
  if ($('#apLimpaCores')) $('#apLimpaCores').onclick = () => { Aparencia.salvar({ custom: {} }); pageAparencia(); };
  $$('[data-seg]').forEach((b) => (b.onclick = () => { Aparencia.salvar({ [b.dataset.seg]: b.dataset.v }); $$(`[data-seg="${b.dataset.seg}"]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }));
  $('#apEscala').oninput = (e) => { $('#apEscalaV').textContent = e.target.value + '%'; Aparencia.salvar({ escala: +e.target.value }); };
  $('#apSombra').oninput = (e) => { $('#apSombraV').textContent = e.target.value + '%'; Aparencia.salvar({ sombra: +e.target.value }); };
  $('#apCompacto').onchange = (e) => Aparencia.salvar({ menuCompacto: e.target.checked });
  $('#apRest').onclick = async () => { if (await confirmar('Voltar ao visual original (tema, cores, fonte, densidade e animações)?', { texto: 'Restaurar' })) { Aparencia.restaurar(); toast('Aparência restaurada.'); pageAparencia(); } };
}

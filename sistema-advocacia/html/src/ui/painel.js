/* Painel: indicadores, gráficos (SVG) e cartões que cada pessoa pode ocultar e reordenar */
'use strict';

// ---------- gráficos ----------
const CORES_GRAF = ['var(--pa)', 'var(--sec)', 'var(--ok)', 'var(--warn)', 'var(--err)', 'var(--pb)', 'var(--ink-3)'];
function grafBarras(serie, { titulo = '', cor = 'var(--pa)' } = {}) {
  const max = Math.max(1, ...serie.map((s) => s.v)), W = 100 / serie.length, total = serie.reduce((n, s) => n + s.v, 0);
  if (!total) return `<div class="graf-vazio">Ainda não há registros neste período.</div>`;
  return `<div class="graf" role="img" aria-label="${esc(titulo)}: ${serie.map((s) => `${s.rotulo} ${s.v}`).join(', ')}"><div class="graf-barras">${serie.map((s, i) => `<div class="gb" style="width:${W}%" title="${esc(s.rotulo)}: ${s.v}"><span class="gb-v">${s.v || ''}</span><span class="gb-b" style="height:${(s.v / max) * 100}%;background:${cor};animation-delay:${i * 35}ms"></span><span class="gb-r">${esc(s.rotulo)}</span></div>`).join('')}</div></div>`;
}
function grafRosca(dados, { titulo = '', centro = '', rotulos = (k) => k } = {}) {
  const total = dados.reduce((n, d) => n + d.v, 0); if (!total) return `<div class="graf-vazio">Ainda não há registros.</div>`;
  const R = 15.9155, partes = []; let acc = 0;
  dados.forEach((d, i) => { const p = (d.v / total) * 100; partes.push(`<circle class="rosca-seg" r="${R}" cx="21" cy="21" fill="none" stroke="${d.cor || CORES_GRAF[i % CORES_GRAF.length]}" stroke-width="5.5" stroke-dasharray="${Math.max(p - 0.8, 0.1)} ${100 - Math.max(p - 0.8, 0.1)}" stroke-dashoffset="${25 - acc}" style="animation-delay:${i * 90}ms"><title>${esc(rotulos(d.k))}: ${d.v}</title></circle>`); acc += p; });
  return `<div class="rosca-wrap"><svg viewBox="0 0 42 42" class="rosca" role="img" aria-label="${esc(titulo)}"><circle r="${R}" cx="21" cy="21" fill="none" stroke="var(--line)" stroke-width="5.5"/>${partes.join('')}<text x="21" y="21.5" text-anchor="middle" class="rosca-n">${esc(centro || String(total))}</text></svg>
    <ul class="legenda">${dados.map((d, i) => `<li><i style="background:${d.cor || CORES_GRAF[i % CORES_GRAF.length]}"></i><span>${esc(rotulos(d.k))}</span><b>${d.v}</b></li>`).join('')}</ul></div>`;
}
function grafHBarras(dados, { rotulos = (k) => k } = {}) {
  const max = Math.max(1, ...dados.map((d) => d.v)); if (!dados.length) return `<div class="graf-vazio">Ainda não há registros.</div>`;
  return `<div class="hbarras">${dados.map((d, i) => `<div class="hb"><span class="hb-r" title="${esc(rotulos(d.k))}">${esc(rotulos(d.k))}</span><span class="hb-t"><i style="width:${(d.v / max) * 100}%;background:${CORES_GRAF[i % CORES_GRAF.length]};animation-delay:${i * 60}ms"></i></span><b>${d.v}</b></div>`).join('')}</div>`;
}
const STATUS_ROT = { consultivo: 'Consultivo', em_andamento: 'Em andamento', suspenso: 'Suspenso', encerrado: 'Encerrado' };
const COR_STATUS = { consultivo: 'var(--sec)', em_andamento: 'var(--ok)', suspenso: 'var(--warn)', encerrado: 'var(--ink-3)' };
const CANAL_ROT = (k) => (typeof L !== 'undefined' && L.canal && L.canal[k]) || k;

// ---------- cartões do painel ----------
const WIDGETS = [
  { id: 'kpis', nome: 'Indicadores principais', cheio: true },
  { id: 'hoje', nome: 'Agenda de hoje' }, { id: 'prazos', nome: 'Prazos e providências' }, { id: 'pendencias', nome: 'Pendências urgentes' },
  { id: 'evolucao', nome: 'Gráfico: clientes e atendimentos por mês', cheio: true }, { id: 'areas', nome: 'Gráfico: casos por área' }, { id: 'situacao', nome: 'Gráfico: situação dos casos' },
  { id: 'pendGraf', nome: 'Gráfico: pendências por urgência' }, { id: 'atividade', nome: 'Gráfico: atividade mensal' },
  { id: 'atendimentos', nome: 'Últimos atendimentos' }, { id: 'casos', nome: 'Últimos casos atualizados' }, { id: 'clientesRec', nome: 'Últimos clientes cadastrados' },
  { id: 'aniversarios', nome: 'Aniversariantes' }, { id: 'documentos', nome: 'Documentos recentes' }, { id: 'atalhos', nome: 'Atalhos rápidos' },
];
const prefPainel = () => { let p = {}; try { p = JSON.parse(localStorage.getItem('painelWidgets') || '{}') || {}; } catch { p = {}; } const ids = WIDGETS.map((w) => w.id); const ordem = [...(p.ordem || []).filter((i) => ids.includes(i)), ...ids.filter((i) => !(p.ordem || []).includes(i))]; return { ordem, ocultos: (p.ocultos || []).filter((i) => ids.includes(i)) }; };
const gravarPainel = (p) => { try { localStorage.setItem('painelWidgets', JSON.stringify(p)); } catch { /* ok */ } };

function cartao(titulo, corpo, { link = '', extra = '', id = '' } = {}) { return `<div class="card pn-w" data-w="${id}"><div class="card-h"><h3>${titulo}</h3>${extra}${link}</div>${corpo}</div>`; }
function renderWidget(id, d, e) {
  const t = e.totais, hoje = e.hoje;
  const vazioC = (m, i) => vazio(m, i);
  switch (id) {
    case 'kpis': return `<div class="kpis">${[
      ['Clientes ativos', t.clientesAtivos, `${t.clientes} no total`, '#/clientes'], ['Casos em andamento', t.emAndamento, `${t.processos} cadastrados`, '#/processos'], ['Casos encerrados', t.encerrados, `${t.suspensos} suspenso(s)`, '#/processos'],
      ['Atendimentos', t.atendimentos, `${d.totais.atendimentosMes} neste mês`, '#/atendimentos'], ['Documentos', t.documentos, 'arquivados', '#/documentos'], ['Pendências abertas', t.pendenciasAbertas, `${t.pendenciasConcluidas} concluída(s)`, '#/pendencias'],
      ['Prazos em 7 dias', t.prazosProximos7, `${t.prazosVencidos} vencido(s)`, '#/agenda'], ['Prazos futuros', t.prazosFuturos, 'em aberto', '#/agenda']].map(([l, n, s, h]) => `<a class="card stat kpi" href="${h}"><div class="n">${n}</div><div class="l">${l}</div><div class="s">${s}</div></a>`).join('')}</div>`;
    case 'hoje': {
      const ats = d.atendimentos.filter((a) => String(a.data_hora).slice(0, 10) === hoje), pz = d.prazos.filter((p) => p.prazo === hoje);
      return cartao('Agenda de hoje', ats.length || pz.length ? [...ats.map((a) => `<div class="list-item"><div class="d"><b>${String(a.data_hora).slice(11, 16) || '—'}</b>hora</div><div style="flex:1;min-width:0"><a href="#/atendimentos/${a.id}"><b>${esc(a.assunto)}</b></a><div class="small muted">${esc(a.cliente)} · ${esc(CANAL_ROT(a.canal))}</div></div></div>`),
        ...pz.map((p) => `<div class="list-item"><div class="d"><b>hoje</b>prazo</div><div style="flex:1;min-width:0"><a href="#/atendimentos/${p.id}"><b>${esc(p.assunto)}</b></a><div class="small muted">${esc(p.cliente)}${p.providencias ? ' · ' + esc(p.providencias.slice(0, 80)) : ''}</div></div></div>`)].join('') : vazioC('Nada marcado para hoje.', 'clock'), { id, link: '<a class="small" href="#/agenda">agenda</a>' });
    }
    case 'prazos': return cartao('Prazos e providências pendentes', d.prazos.length ? d.prazos.map((p) => `<div class="list-item"><div class="d"><b>${p.prazo.slice(8, 10)}</b>${MESES_ABREV[+p.prazo.slice(5, 7) - 1]}</div>
        <div style="flex:1;min-width:0"><a href="#/atendimentos/${p.id}"><b>${esc(p.assunto)}</b></a><div class="small muted">${esc(p.cliente)}${p.providencias ? ' · ' + esc(p.providencias.slice(0, 90)) : ''}</div></div>
        <div>${badgePrazo(p.prazo)}</div><button class="btn sm ghost" data-conc="${p.id}" title="Marcar como concluído">${ico('check')}</button></div>`).join('') : vazioC('Nenhum prazo pendente. Ao registrar um atendimento, informe o prazo para que ele apareça aqui.', 'clock'), { id, link: '<a class="small" href="#/agenda">abrir agenda</a>' });
    case 'pendencias': return cartao('Pendências — o que falta', d.pendencias.lista.length ? d.pendencias.lista.map((p) => `<div class="list-item"><div style="flex:1;min-width:0"><a href="#/clientes/${p.cliente_id}"><b>${esc(p.titulo)}</b></a><div class="small muted">${esc(p.cliente)}${p.tipo === 'tarefa' ? ' · tarefa' : ''}</div></div><div>${p.prazo ? badgePrazo(p.prazo) : ''}</div></div>`).join('') : vazioC('Nenhuma pendência em aberto. Use “Aplicar modelo” na página de um cliente para criar o checklist.', 'check'),
      { id, extra: `<span class="badge ${d.pendencias.vencidas ? 'err' : d.pendencias.abertas ? 'warn' : 'ok'}">${d.pendencias.abertas} em aberto${d.pendencias.vencidas ? ` · ${d.pendencias.vencidas} vencida(s)` : ''}</span>`, link: '<a class="small" href="#/pendencias">ver todas</a>' });
    case 'evolucao': return cartao('Clientes e atendimentos por mês', `<div class="card-b graf-2"><div><div class="graf-t">Clientes cadastrados</div>${grafBarras(e.series.clientesPorMes, { titulo: 'Clientes cadastrados por mês', cor: 'var(--pa)' })}</div><div><div class="graf-t">Atendimentos</div>${grafBarras(e.series.atendimentosPorMes, { titulo: 'Atendimentos por mês', cor: 'var(--sec)' })}</div></div>`, { id, extra: '<span class="small muted">últimos 12 meses</span>' });
    case 'areas': return cartao('Casos por área jurídica', `<div class="card-b">${grafHBarras(e.processosPorArea)}</div>`, { id });
    case 'situacao': return cartao('Situação dos casos', `<div class="card-b">${grafRosca(e.situacaoProcessos.map((s) => ({ ...s, cor: COR_STATUS[s.k] })), { titulo: 'Situação dos casos', rotulos: (k) => STATUS_ROT[k] || k })}</div>`, { id });
    case 'pendGraf': return cartao('Pendências por urgência', `<div class="card-b">${grafRosca(e.pendenciasPorUrgencia.map((p) => ({ k: p.k, v: p.v, cor: { err: 'var(--err)', warn: 'var(--warn)', info: 'var(--sec)', mut: 'var(--ink-3)' }[p.cor] })).filter((p) => p.v), { titulo: 'Pendências por urgência', centro: String(t.pendenciasAbertas) })}</div>`, { id, extra: '<span class="small muted">pela data do prazo</span>' });
    case 'atividade': return cartao('Atividade registrada por mês', `<div class="card-b">${grafBarras(e.series.atividadesPorMes, { titulo: 'Atividades registradas por mês', cor: 'var(--ok)' })}</div>`, { id, extra: '<span class="small muted">cadastros, edições e conclusões</span>' });
    case 'atendimentos': return cartao('Últimos atendimentos', d.atendimentos.length ? d.atendimentos.map((a) => `<div class="list-item"><div style="flex:1;min-width:0"><a href="#/atendimentos/${a.id}"><b>${esc(a.assunto)}</b></a><div class="small muted">${esc(a.cliente)} · ${esc(CANAL_ROT(a.canal))}</div></div><div class="small muted">${fData(a.data_hora)}</div></div>`).join('') : vazioC('Nenhum atendimento registrado ainda.', 'chat'), { id, link: '<a class="small" href="#/atendimentos">ver todos</a>' });
    case 'casos': return cartao('Últimos casos atualizados', e.recentes.processos.length ? e.recentes.processos.map((p) => `<div class="list-item"><div style="flex:1;min-width:0"><a href="#/processos/${p.id}"><b>${esc(p.titulo)}</b></a><div class="small muted">${esc(p.cliente || '')}</div></div><span class="badge">${esc(STATUS_ROT[p.status] || p.status)}</span></div>`).join('') : vazioC('Nenhum caso cadastrado.', 'scale'), { id, link: '<a class="small" href="#/processos">ver todos</a>' });
    case 'clientesRec': return cartao('Últimos clientes cadastrados', e.recentes.clientes.length ? e.recentes.clientes.map((c) => `<div class="list-item"><div class="avatar-sm">${esc(iniciais(c.nome))}</div><div style="flex:1;min-width:0"><a href="#/clientes/${c.id}"><b>${esc(c.nome)}</b></a></div><div class="small muted">${fUTC(c.criado_em).slice(0, 10)}</div></div>`).join('') : vazioC('Nenhum cliente cadastrado.', 'users'), { id, link: '<a class="small" href="#/clientes">ver todos</a>' });
    case 'aniversarios': return d.aniversarios.length ? cartao('Aniversariantes', d.aniversarios.map((n) => `<div class="list-item"><div class="d"><b>${n.dia.slice(0, 2)}</b>${MESES_ABREV[+n.dia.slice(3, 5) - 1]}</div><div style="flex:1;min-width:0"><a href="#/clientes/${n.id}"><b>${esc(n.nome)}</b></a><div class="small muted">${n.idade} anos${n.telefone ? ' · ' + esc(n.telefone) : ''}${linkWhats(n.telefone)}</div></div><div><span class="badge ${n.em === 0 ? 'gold' : 'info'}">${n.em === 0 ? 'Hoje' : n.em === 1 ? 'Amanhã' : `em ${n.em} dias`}</span></div></div>`).join(''), { id, extra: '<span class="small muted">próximos 30 dias</span>' }) : '';
    case 'documentos': return cartao('Documentos recentes', d.documentos.length ? d.documentos.map((x) => `<div class="list-item"><div style="flex:1;min-width:0"><b>${esc(x.titulo)}</b><div class="small muted">${esc(x.cliente || 'Sem cliente')} · ${L.categoria[x.categoria] || x.categoria}</div></div><div class="small muted">${fUTC(x.criado_em).slice(0, 10)}</div></div>`).join('') : vazioC('Nenhum documento enviado ainda.'), { id, link: '<a class="small" href="#/documentos">ver todos</a>' });
    case 'atalhos': return cartao('Atalhos rápidos', `<div class="card-b atalhos"><a class="btn" href="#/cadastro">${ico('plus')} Cadastro</a><a class="btn" href="#/agenda">${ico('clock')} Agenda</a><a class="btn" href="#/pendencias">${ico('check')} Pendências</a><a class="btn" href="#/documentos">${ico('file')} Documentos</a><button class="btn" id="atCk">${ico('search')} Busca rápida <kbd>Ctrl K</kbd></button></div>`, { id });
    default: return '';
  }
}
function skeletonPainel() { return `<div class="page-h"><div><div class="sk sk-t"></div><div class="sk sk-s"></div></div></div><div class="kpis">${'<div class="card stat"><div class="sk sk-n"></div><div class="sk sk-s"></div></div>'.repeat(8)}</div><div class="pn-grid">${'<div class="card"><div class="card-b"><div class="sk sk-l"></div><div class="sk sk-l"></div><div class="sk sk-l short"></div></div></div>'.repeat(4)}</div>`; }

async function pagePainel() {
  if (!$('#view').querySelector('.pn-grid')) $('#view').innerHTML = skeletonPainel();
  const [d, e] = await Promise.all([api('/painel'), api('/painel/estatisticas')]);
  const h = new Date().getHours(), saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite', pref = prefPainel();
  const visiveis = pref.ordem.filter((i) => !pref.ocultos.includes(i));
  const blocos = visiveis.map((id) => { const w = WIDGETS.find((x) => x.id === id), html = renderWidget(id, d, e); return html ? `<div class="pn-item${w.cheio ? ' cheio' : ''}">${html}</div>` : ''; }).join('');
  view(`
  <div class="page-h"><div><h1>${S.usuario.compartilhado ? saud : saud + ', ' + esc(primeiroNome(S.usuario.nome))}</h1><div class="sub">${new Date().toLocaleDateString('pt-BR', { dateStyle: 'full' })}</div></div>
    <div class="actions">
      <button class="btn gold" id="aNovoAt">${ico('plus')} Novo atendimento</button>
      <button class="btn" id="aNovoCli">${ico('users')} Novo cliente</button>
      <button class="btn" id="aUp">${ico('upload')} Enviar documento</button>
      ${COM_IA ? `<a class="btn" href="#/assistente">${ico('spark')} Assistente IA</a>` : ''}
      <button class="btn ghost" id="aPers" title="Escolher e ordenar os cartões do painel">${ico('chart')} Personalizar painel</button>
    </div></div>
  ${e.totais.clientes === 0 ? `<div class="card" style="margin-bottom:18px"><div class="card-h"><h3>Primeiros passos</h3></div><div class="card-b">
      <ol style="margin:0;padding-left:20px;line-height:1.7"><li><a href="#/cadastro"><b>Cadastre o primeiro cliente</b></a> e, se houver, o caso dele.</li>
      <li>Registre os atendimentos e informe o <b>prazo</b> das providências: eles aparecem na <a href="#/agenda">Agenda de prazos</a>.</li>
      <li>Envie ou escaneie os documentos na página do cliente.</li>
      <li>De tempos em tempos, baixe uma <a href="#/usuarios"><b>cópia de segurança</b></a>.</li></ol></div></div>` : ''}
  <div class="pn-grid">${blocos || vazio('Todos os cartões estão ocultos. Use “Personalizar painel” para escolher o que mostrar.', 'chart')}</div>`);
  $('#aNovoAt').onclick = () => abrirAtendimento({}, pagePainel);
  $('#aNovoCli').onclick = () => abrirCliente({}, () => { location.hash = '#/clientes'; });
  $('#aUp').onclick = () => abrirUpload({}, () => { location.hash = '#/documentos'; });
  $('#aPers').onclick = personalizarPainel;
  if ($('#atCk')) $('#atCk').onclick = abrirPaleta;
  $$('[data-conc]').forEach((b) => (b.onclick = async () => { try { await api(`/atendimentos/${b.dataset.conc}/concluir`, { method: 'POST', body: { concluido: true } }); toast('Marcado como concluído.'); pagePainel(); } catch (er) { falha(er); } }));
}

function personalizarPainel() {
  let p = prefPainel();
  const lista = () => p.ordem.map((id, i) => { const w = WIDGETS.find((x) => x.id === id), on = !p.ocultos.includes(id); return `<div class="pers-it"><label class="chk"><input type="checkbox" data-v="${id}" ${on ? 'checked' : ''}> ${esc(w.nome)}</label><span><button type="button" class="btn sm ghost" data-m="${id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Mover para cima">↑</button><button type="button" class="btn sm ghost" data-m="${id}" data-d="1" ${i === p.ordem.length - 1 ? 'disabled' : ''} aria-label="Mover para baixo">↓</button></span></div>`; }).join('');
  const m = modal({ titulo: 'Personalizar painel', tamanho: 'sm', corpo: `<p style="margin-top:0" class="small muted">Marque o que deseja ver e use as setas para mudar a ordem. Vale só para este aparelho.</p><div id="persL">${lista()}</div>`,
    botoes: [{ texto: 'Restaurar padrão', acao: () => { p = { ordem: WIDGETS.map((w) => w.id), ocultos: [] }; gravarPainel(p); pagePainel(); } }, { texto: 'Pronto', classe: 'gold', acao: () => { pagePainel(); } }] });
  const ligar = () => {
    $$('[data-v]', m.el).forEach((c) => (c.onchange = () => { p.ocultos = c.checked ? p.ocultos.filter((i) => i !== c.dataset.v) : [...new Set([...p.ocultos, c.dataset.v])]; gravarPainel(p); }));
    $$('[data-m]', m.el).forEach((b) => (b.onclick = () => { const i = p.ordem.indexOf(b.dataset.m), j = i + +b.dataset.d; if (j < 0 || j >= p.ordem.length) return; [p.ordem[i], p.ordem[j]] = [p.ordem[j], p.ordem[i]]; gravarPainel(p); $('#persL', m.el).innerHTML = lista(); ligar(); }));
  };
  ligar();
}

/* Central de notificações: lembretes internos gerados dos dados do sistema.
   NÃO são movimentações, intimações nem avisos oficiais de tribunais: nada aqui vem de fora do sistema. */
'use strict';

const NOTIF_CATS = { prazos: 'Prazos e compromissos', atividade: 'Atividade da equipe', sistema: 'Sistema e segurança' };
const lerJSON = (k, pad) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? pad : v; } catch { return pad; } };
const gravarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };
const notifPrefs = () => ({ prazos: true, atividade: true, sistema: true, ...lerJSON('notifPrefs', {}) });
const notifLidas = () => lerJSON('notifLidas', {});
const marcarLidas = (ids) => { const l = notifLidas(), t = Date.now(); for (const i of ids) l[i] = t; const k = Object.keys(l); if (k.length > 800) k.sort((a, b) => l[a] - l[b]).slice(0, k.length - 800).forEach((x) => delete l[x]); gravarJSON('notifLidas', l); };

// avisos do próprio navegador: falhas de gravação/sincronização e a data do último backup
const sistemaNotif = { falhas: () => lerJSON('notifFalhas', []), backup: () => lerJSON('ultimoBackup', null) };
function registrarFalhaSync(msg) { const l = sistemaNotif.falhas(); l.unshift({ id: 'sf-' + Date.now(), quando: new Date().toISOString().slice(0, 19).replace('T', ' '), msg: String(msg || '').slice(0, 200) }); gravarJSON('notifFalhas', l.slice(0, 15)); atualizarContadorNotif(); }
function registrarBackupFeito() { gravarJSON('ultimoBackup', Date.now()); }
let contasTemporarias = null;                                              // contas que ainda usam a senha temporária (verificado uma vez por sessão)
async function verificarSenhaPadrao() {
  if (contasTemporarias !== null || !S.usuario || S.usuario.papel !== 'admin' || S.usuario.legado) return;
  contasTemporarias = [];
  try { contasTemporarias = (await Contas.listar()).filter((u) => u.ativo !== false && u.trocar).map((u) => u.nome); } catch { /* sem leitura: não avisa */ }
}
function notifSistema() {
  const l = [], ub = sistemaNotif.backup(), dias = ub ? Math.floor((Date.now() - ub) / 864e5) : null;
  if (S.usuario && S.usuario.papel === 'admin') {
    if (ub == null) l.push({ id: 'bk-nunca', cat: 'sistema', tipo: 'Backup necessário', nivel: 'warn', titulo: 'Nenhuma cópia de segurança foi baixada neste aparelho', detalhe: 'Baixe uma cópia em Segurança e backup.', quando: '', link: '#/usuarios', icone: 'down' });
    else if (dias >= 7) l.push({ id: 'bk-' + new Date(ub).toISOString().slice(0, 10), cat: 'sistema', tipo: 'Backup necessário', nivel: 'warn', titulo: `A última cópia de segurança foi há ${dias} dias`, detalhe: 'Recomenda-se uma cópia por semana, no mínimo.', quando: '', link: '#/usuarios', icone: 'down' });
    if (contasTemporarias && contasTemporarias.length) l.push({ id: 'seg-temp-' + contasTemporarias.join('|').length, cat: 'sistema', tipo: 'Aviso de segurança', nivel: 'warn', titulo: `${contasTemporarias.length} conta(s) ainda com senha temporária`, detalhe: `${contasTemporarias.slice(0, 4).join(', ')}${contasTemporarias.length > 4 ? '…' : ''} ainda não escolheu(escolheram) uma senha própria. A senha temporária é curta e previsível.`, quando: '', link: '#/equipe', icone: 'shield' });
    if (S.usuario.legado) l.push({ id: 'seg-legado', cat: 'sistema', tipo: 'Aviso de segurança', nivel: 'warn', titulo: 'O sistema ainda usa a senha única do escritório', detalhe: 'Saia e entre de novo para criar a sua conta pessoal e passar a usar e-mail e senha.', quando: '', link: '', icone: 'shield' });
  }
  for (const f of sistemaNotif.falhas()) l.push({ id: f.id, cat: 'sistema', tipo: 'Falha ao gravar/sincronizar', nivel: 'err', titulo: 'Uma gravação não foi concluída', detalhe: f.msg, quando: f.quando, link: '', icone: 'shield' });
  return l;
}
async function carregarNotificacoes() {
  await verificarSenhaPadrao();
  const r = await api('/notificacoes'), prefs = notifPrefs(), lidas = notifLidas();
  const itens = [...notifSistema(), ...r.itens].filter((n) => prefs[n.cat]).map((n) => ({ ...n, lida: !!lidas[n.id] }));
  return itens.sort((a, b) => (a.lida - b.lida) || String(b.quando || '9').localeCompare(String(a.quando || '9')));
}
async function atualizarContadorNotif() {
  try {
    const n = (await carregarNotificacoes()).filter((x) => !x.lida).length;
    for (const id of ['contNotif', 'contSino']) { const el = document.getElementById(id); if (el) { el.textContent = n > 99 ? '99+' : String(n); el.hidden = !n; } }
  } catch { /* sem sessão */ }
}

async function pageNotificacoes(filtro = 'todas') {
  const itens = await carregarNotificacoes(), prefs = notifPrefs();
  const naoLidas = itens.filter((n) => !n.lida).length;
  const filtros = [['todas', 'Todas', itens.length], ['naolidas', 'Não lidas', naoLidas], ...Object.entries(NOTIF_CATS).filter(([k]) => prefs[k]).map(([k, l]) => [k, l, itens.filter((n) => n.cat === k).length])];
  const vis = itens.filter((n) => filtro === 'todas' || (filtro === 'naolidas' ? !n.lida : n.cat === filtro));
  const quando = (q) => { if (!q) return ''; if (q.length <= 10) return fData(q); const d = new Date(q.replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
  view(`<div class="page-h"><div><h1>Notificações</h1><div class="sub">Lembretes internos gerados pelos dados do sistema</div></div>
      <div class="actions"><button class="btn" id="nTodas" ${naoLidas ? '' : 'disabled'}>${ico('check')} Marcar todas como lidas</button><button class="btn ghost" id="nPref">${ico('palette')} Preferências</button></div></div>
    <div class="note small" style="margin-bottom:14px"><b>Importante:</b> estas notificações são lembretes do próprio escritório. Elas <b>não</b> trazem movimentações processuais, intimações ou informações oficiais dos tribunais. Confira sempre os prazos nos sistemas oficiais.</div>
    <div class="seg notif-filtros" role="group" aria-label="Filtrar notificações">${filtros.map(([k, l, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === filtro}">${esc(l)} <span class="badge">${n}</span></button>`).join('')}</div>
    <div class="card" style="margin-top:14px" id="nLista">${vis.length ? vis.map((n) => `<div class="notif${n.lida ? ' lida' : ''} nv-${n.nivel}" data-id="${esc(n.id)}"><div class="notif-i">${ico(n.icone || 'bell')}</div>
        <div class="notif-t"><div class="notif-tipo"><span class="badge ${n.nivel === 'err' ? 'err' : n.nivel === 'warn' ? 'warn' : 'info'}">${esc(n.tipo)}</span>${n.lida ? '' : '<i class="ponto" title="Não lida"></i>'}</div><b>${esc(n.titulo)}</b><div class="small muted">${esc(n.detalhe)}${quando(n.quando) ? ' · ' + quando(n.quando) : ''}</div></div>
        <div class="notif-a">${n.link ? `<a class="btn sm" href="${esc(n.link)}" data-ab="${esc(n.id)}">Abrir</a>` : ''}${n.lida ? '' : `<button class="btn sm ghost" data-ml="${esc(n.id)}">Marcar como lida</button>`}</div></div>`).join('')
      : vazio(filtro === 'naolidas' ? 'Você está em dia: nenhuma notificação não lida.' : 'Nenhuma notificação por enquanto. Prazos próximos, pendências vencidas e a atividade da equipe aparecem aqui.', 'bell')}</div>`);
  $$('[data-f]').forEach((b) => (b.onclick = () => pageNotificacoes(b.dataset.f)));
  $$('[data-ml]').forEach((b) => (b.onclick = () => { marcarLidas([b.dataset.ml]); pageNotificacoes(filtro); atualizarContadorNotif(); }));
  $$('[data-ab]').forEach((a) => a.addEventListener('click', () => { marcarLidas([a.dataset.ab]); atualizarContadorNotif(); }));
  $('#nTodas').onclick = () => { marcarLidas(itens.filter((n) => !n.lida).map((n) => n.id)); pageNotificacoes(filtro); atualizarContadorNotif(); toast('Todas marcadas como lidas.'); };
  $('#nPref').onclick = () => {
    const p = notifPrefs();
    modal({ titulo: 'Preferências de notificações', tamanho: 'sm', corpo: `<p class="small muted" style="margin-top:0">Escolha quais lembretes aparecem e entram no contador. Vale para este aparelho.</p>${Object.entries(NOTIF_CATS).map(([k, l]) => `<label class="chk" style="margin:8px 0"><input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}`,
      botoes: [{ texto: 'Cancelar' }, { texto: 'Salvar', classe: 'gold', acao: (ov) => { gravarJSON('notifPrefs', lerForm(ov)); pageNotificacoes(filtro); atualizarContadorNotif(); } }] });
  };
}

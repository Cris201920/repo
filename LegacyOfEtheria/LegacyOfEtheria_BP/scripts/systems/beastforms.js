// systems/beastforms.js - 7.x: TRANSFORMAÇÕES DA RAÇA BEASTKIN (Carrion, o Rei Besta): Forma Fera, Rei Besta e Besta Real.
// São habilidades ativas (itens na hotbar como as outras), executor "beastform": custo de mana (cobrado pelo sistema de habilidades) + stamina,
// duração e recarga próprias. Só uma forma por vez (a nova substitui a anterior). Liberadas pelo nível + estágio da raça (syncBeastForms).
// 9.7: cada forma troca o CORPO do jogador (propriedade numérica etheria:bform 1..3) e aumenta um pouco a hitbox (eventos etheria:bform_N).
// 10.x: ESPÉCIE pela linhagem (etheria:bsp: leão de Carrion / lobo / tigre -> modelos próprios de tools/beast_species.py, mesmo esqueleto)
//       e TRANSIÇÕES de verdade no modelo (etheria:btr): os traços surgem aos poucos (orelhas/garras -> focinho/presas/cauda/pelagem ->
//       juba/chifres/espinhos), postura muda, e tudo termina numa MANIFESTAÇÃO DE PODER (pose de rugido). Os efeitos daqui (energia, garras,
//       ondas de impacto, rugido, dano do rugido) usam os MESMOS tempos das animações (data/beastforms.js BEAST_TR). Retorno animado à forma
//       humana (fim do tempo = exausto; desfazer pelo menu = suave), evolução de forma quando a raça evolui, poeira ao correr e onda no pouso.
//       Partículas: fxlib (orçamento por tick) + fumaça/energia por emitMany com o teto de partículas vivas (particlewings.liveBudget) e os
//       níveis 100/55/25% do ajuste de efeitos. Tudo o que o cliente desenha vem de propriedades client_sync: todo jogador vê igual.
import { world, system } from "@minecraft/server";
import { getData, markDirty } from "../core/db.js";
import { registerExec, grantSkill } from "./skills.js";
import { addBuff, hasBuff } from "./effects.js";
import { applyDerivedStats, dropStats } from "./stats.js";
import { ctx, burst, ringFlat, column, implode, emitMany, T } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { tierOf } from "./raceparts.js";
import { sageText } from "./voice.js";
import { addHudLine } from "./hudhooks.js";
import { toast, isValid } from "../core/utils.js";
import { BEAST_FORMS, BEAST_FORM_IDS, BEAST_SPECIES, BEAST_TR, speciesOf } from "../data/beastforms.js";
import { RACES } from "../data/races.js";

const BUFF = "beastform";
const live = new Map();        // playerId -> { id, end, sp, ret, air }
const trTok = new Map();       // playerId -> token da transição em curso (uma nova cancela os passos da anterior)
const showcase = new Set();    // evolução de forma mostrada fora de uma transformação (corpo temporário)
const lastTier = new Map();
const BODY_PROP = "etheria:bform", SP_PROP = "etheria:bsp", TR_PROP = "etheria:btr";
const FXK = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25 };   // níveis de efeito 100/55/25%

const getP = (p, k) => { try { return p.getProperty(k) ?? 0; } catch { return 0; } };
const setP = (p, k, v) => { try { if (p.getProperty(k) !== v) p.setProperty(k, v); return true; } catch { return false; } };
/** troca o corpo do jogador (0 = normal, 1 Fera, 2 Rei Besta, 3 Besta Real) + hitbox; só mexe se mudou. */
export function setBeastBody(p, n) {
  try { if ((p.getProperty(BODY_PROP) ?? 0) === n) return; p.setProperty(BODY_PROP, n); } catch { return; }
  try { p.triggerEvent(`etheria:bform_${n}`); } catch { /* BP antigo */ }
}
/** espécie desenhada (0 leão, 1 lobo, 2 tigre) */
export const setBeastSpecies = (p, sp) => setP(p, SP_PROP, BEAST_SPECIES[sp]?.n ?? 0);
/** transição em curso (0 nenhuma; 1..6 = BEAST_TR). Repetir o mesmo valor reinicia a animação (passa por 0 no tick anterior). */
function setTr(p, n) {
  if (n && getP(p, TR_PROP) === n) { setP(p, TR_PROP, 0); system.runTimeout(() => { try { if (isValid(p)) setP(p, TR_PROP, n); } catch { /* ignore */ } }, 1); return; }
  setP(p, TR_PROP, n);
}
const endBody = (p) => { try { if (isValid(p)) { setBeastBody(p, 0); setP(p, TR_PROP, 0); } } catch { /* ignore */ } };
const depthOf = (d) => { const R = RACES[d.race]; let n = 0; for (let c = R?.stages?.[d.raceStage]; c?.from; c = R.stages[c.from]) n++; return n; };
export const beastFormOf = (p) => { const x = live.get(p?.id); return x && x.end > system.currentTick ? x.id : null; };
/** estado para testes/menus: { id, sp, ret } ou null */
export const beastStateOf = (p) => { const x = live.get(p?.id); return x ? { id: x.id, sp: x.sp, ret: !!x.ret } : null; };
export { speciesOf };

/** concede as formas que o nível/estágio já liberam (só Beastkin). Devolve as novas. */
export function syncBeastForms(player, quiet = false) {
  let d; try { d = getData(player); } catch { return []; }
  if (!d.raceChosen || d.race !== "beastkin") return [];
  const got = [], depth = depthOf(d);
  for (const id of BEAST_FORM_IDS) {
    const f = BEAST_FORMS[id];
    if (d.unlockedSkills.includes(id) || d.level < f.level || depth < f.depth) continue;
    grantSkill(player, id); got.push(id);
  }
  if (got.length && !quiet) { try { toast(player, "§6§lTRANSFORMAÇÃO", `§f${BEAST_FORMS[got[got.length - 1]].name}`); } catch { /* ignore */ } }
  return got;
}
/** requisito exibido (menu/teste) */
export function formLockReason(d, id) {
  const f = BEAST_FORMS[id]; if (!f) return "Forma inválida.";
  if (d.race !== "beastkin") return "Só a raça Beastkin (a raça de Carrion) pode assumir esta forma.";
  if (d.level < f.level) return `Requer nível ${f.level}.`;
  if (depthOf(d) < f.depth) return `Requer evoluir a raça (estágio ${f.depth + 1}).`;
  return null;
}

// ---------------------------------------------------------------- efeitos
function fxc(p, power = 1) { const c = ctx(p, power); c.pid = p.id; c.f = FXK[c.lv] ?? c.k; return c; }
/** fumaça/energia da espécie (1 spawn = muitas partículas; teto de partículas vivas compartilhado com asas/aura) */
function energy(p, sp, power, want) {
  const c = fxc(p); if (c.k <= 0) return;
  const S = BEAST_SPECIES[sp] ?? BEAST_SPECIES.leao, [a, b] = S.rgb, life = 0.8 + 0.35 * power;
  const n = liveBudget(c, system.currentTick, Math.max(1, Math.round(want * c.f)), life, 1); if (!n) return;
  emitMany(c, "etheria:aurasmoke", p.location, { count: n, life, hgt: 0.5 + 0.9 * power, rise: 0.45 + 0.7 * power, rad: 0.45 + 0.35 * power, sz: 0.13 + 0.07 * power,
    grow: 1, swl: 60 + 50 * power, a: Math.min(0.7, 0.4 + 0.15 * power), cr: a[0] * 0.4, cg: a[1] * 0.4, cb: a[2] * 0.4,
    vein: 0.35, vw: 0.06, vh: 0.1 + 0.08 * power, vr: a[0], vg: a[1], vb: a[2], va: 1, vu: 32, vv: 16,
    ring: power >= 1 ? 0.14 : 0.05, ry: 0.15, rr: 0.6 + 0.5 * power, rs: 0.16 + 0.05 * power, gr: b[0], gg: b[1], gb: b[2], ra: 0.85, ru: 48, rv: 0, dvx: 0, dvz: 0 });
}
function hands(p) {   // posição aproximada das mãos (para os brilhos das garras)
  const L = p.location; let v = { x: 0, z: 1 }; try { v = p.getViewDirection(); } catch { /* ignore */ }
  const h = Math.hypot(v.x, v.z) || 1, fx = v.x / h, fz = v.z / h, rx = -fz, rz = fx;
  return [1, -1].map((s) => ({ x: L.x + fx * 0.45 + rx * 0.55 * s, y: L.y + 0.95, z: L.z + fz * 0.45 + rz * 0.55 * s }));
}
function shake(p, k, sec) { try { p.runCommand(`camerashake add @s ${k.toFixed(2)} ${sec} positional`); } catch { /* ignore */ } }
function sound(p, id, vol, pitch) { try { p.dimension.playSound(id, p.location, { volume: vol, pitch }); } catch { try { p.playSound(id, { volume: vol, pitch }); } catch { /* ignore */ } } }

/** Roda uma transição: propriedade + efeitos nos tempos da animação. o: { power, onPeak, onEnd } */
function runTr(p, kind, sp, o = {}) {
  const TR = BEAST_TR[kind]; if (!TR) return;
  const S = BEAST_SPECIES[sp] ?? BEAST_SPECIES.leao, pid = p.id, tok = {}, power = o.power ?? 1; trTok.set(pid, tok);
  const ok = () => { try { return isValid(p) && trTok.get(pid) === tok; } catch { return false; } };
  const at = (sec, fn) => system.runTimeout(() => { if (ok()) { try { fn(); } catch { /* ignore */ } } }, Math.max(1, Math.round(sec * 20)));
  const [c1, c2] = S.col;
  setTr(p, TR.n);
  if (kind === "back" || kind === "tired") {   // traços recolhem: vapor/poeira e respiração pesada
    const c = fxc(p, 0.6), L = p.location;
    burst(c, { x: L.x, y: L.y + 1, z: L.z }, { col: "dust", tile: T.smoke, n: kind === "tired" ? 14 : 8, spd: 0.8, up: 0.6, size: 0.4, life: 0.9 });
    energy(p, sp, 0.3, 18);
    sound(p, kind === "tired" ? "mob.wolf.panting" : "random.fizz", 0.7, kind === "tired" ? 0.8 : 1.4);
    at(TR.dur * 0.5, () => { const L2 = p.location; ringFlat(fxc(p, 0.5), { x: L2.x, y: L2.y + 0.1, z: L2.z }, { col: "white", tile: T.smoke, n: 10, radius: 1.4, life: 0.5, size: 0.3 }); });
    at(TR.dur, () => { trTok.delete(pid); o.onEnd?.(); });
    return;
  }
  // 1) energia reunindo (implosão + fumaça da espécie)
  { const c = fxc(p, 1), L = p.location; implode(c, { x: L.x, y: L.y + 1, z: L.z }, { col: c1, tile: T.claw, n: 16, radius: 3, life: 0.5 }); energy(p, sp, 0.6, 40); }
  sound(p, S.growl, 0.8, S.pitch);
  if (kind === "wake" || kind === "evo") { shake(p, 0.18, 1.2); sound(p, "beacon.activate", 0.8, 0.7); }
  // 2) forma PARCIAL: orelhas e garras surgem (brilho nas mãos)
  at(kind === "up" ? 0.3 : 0.45, () => { const c = fxc(p, 0.8); for (const h of hands(p)) burst(c, h, { col: c2, tile: T.claw, n: 5, spd: 1.2, life: 0.35, size: 0.22 }); energy(p, sp, 0.8, 30); });
  // 3) focinho/presas/cauda/pelagem: coluna de energia ao redor do corpo
  at(kind === "up" ? 0.8 : 1.0, () => { const L = p.location; column(fxc(p, 1), L, { col: c2, tile: T.fang, n: 12 + 4 * power, h: 3 + power * 1.5, r: 0.9 }); energy(p, sp, 1, 50); });
  // 4) MANIFESTAÇÃO DE PODER (pose de rugido): rugido, ondas de impacto, poeira, tremor e o dano do rugido
  at(TR.peak, () => {
    const L = p.location, c = fxc(p, 1.2), big = kind === "wake" || kind === "evo";
    sound(p, S.roar, 1, S.pitch * (big ? 0.85 : 1)); if (big || power >= 2) sound(p, "random.explode", 0.6, 0.7);
    shake(p, 0.22 + 0.1 * power + (big ? 0.15 : 0), 0.6);
    burst(c, { x: L.x, y: L.y + 1.2, z: L.z }, { col: c1, tile: T.chunk, n: 18 + 6 * power, spd: 4, up: 1.3 });
    burst(c, { x: L.x, y: L.y + 0.2, z: L.z }, { col: "dust", tile: T.smoke, n: 10, spd: 2.4, up: 0.2, size: 0.5, life: 0.8 });
    const waves = 2 + power + (big ? 1 : 0);
    for (let w = 0; w < waves; w++) at(TR.peak + w * 0.18, () => { const L2 = p.location; ringFlat(fxc(p, 1), { x: L2.x, y: L2.y + 0.1, z: L2.z }, { col: w % 2 ? c2 : c1, tile: T.ring, n: 22, radius: 2 + w * 1.8, life: 0.6 }); });
    if (big) column(c, L, { col: "white", tile: T.spark, n: 14, h: 8, r: 0.4, life: 0.6 });
    energy(p, sp, 1.4, 70);
    o.onPeak?.();
  });
  at(TR.dur, () => { setP(p, TR_PROP, 0); trTok.delete(pid); o.onEnd?.(); });
}

// ---------------------------------------------------------------- ativação / retorno / evolução
function activate(player, sk, s, d, tools) {
  const id = sk.exec.form, f = BEAST_FORMS[id];
  const why = formLockReason(d, id); if (why) return why;
  if ((sk.stamina ?? 0) > 0 && d.stamina < sk.stamina) return "Stamina insuficiente.";
  const now = system.currentTick, prev = live.get(player.id), active = prev && prev.end > now && !prev.ret ? prev : null;
  const sp = speciesOf(d), S = BEAST_SPECIES[sp];
  d.stamina = Math.max(0, d.stamina - (sk.stamina ?? 0));
  addBuff(player, BUFF, f.sec, { name: f.short, stats: f.stats, vanilla: f.vanilla });
  live.set(player.id, { id, end: now + f.sec * 20, sp, ret: false, air: 0 });
  showcase.delete(player.id);
  dropStats(player.id); applyDerivedStats(player); markDirty(player);
  // transição: humanoide -> forma (grow) | forma ativa -> forma maior (up) | Besta Real (wake)
  const kind = f.body === 3 ? "wake" : (active && active.id !== id ? "up" : "grow");
  setBeastSpecies(player, sp);
  runTr(player, kind, sp, { power: f.depth, onPeak: () => {
    // rugido / pisada de guerra NO INSTANTE da pose de rugido: dano + arremesso ao redor (pelo motor de dano das habilidades)
    if (!f.roar || !tools?.around || !tools?.hitOne) return;
    const P = player.location, ex = { ...sk.exec, kind: "aoe_self", radius: f.roar.radius, power: f.roar.power, stat: "strength", knock: f.roar.knock };
    for (const e of tools.around(player.dimension, P, f.roar.radius, player)) { try { tools.hitOne(player, e, { ...sk, exec: ex }, s); tools.push?.(e, P, f.roar.knock); } catch { /* ignore */ } }
  } });
  setBeastBody(player, f.body ?? 0);   // mesmo tick da transição: o corpo novo já nasce com os traços recolhidos
  if (f.depth >= 1) shake(player, 0.15 + f.depth * 0.08, 0.4);
  if (sp === "leao" && f.body === 3) { try { player.sendMessage("§6[Besta Real] §7Suas asas voam: toque §fpular§7 duas vezes no ar para decolar, §fagachar§7 para descer."); } catch { /* ignore */ } }
  try { toast(player, `§6§l${f.name.toUpperCase()}`, `§7${S.short} · ${f.sec}s · recarga ${f.cd}s`); } catch { /* ignore */ }
  try { sageText(player, f.msg, { pri: 4, key: `beast.${id}`, cd: 200 }); } catch { /* ignore */ }
  return true;
}
registerExec("beastform", activate);

function finish(p, x, quiet) {
  const pid = p.id; live.delete(pid); endBody(p); dropStats(pid);
  try { applyDerivedStats(p); } catch { /* ignore */ }
  system.runTimeout(() => { try { if (isValid(p)) applyDerivedStats(p); } catch { /* ignore */ } }, 12);
  if (!quiet && x) { try { sageText(p, `${BEAST_FORMS[x.id]?.name ?? "Forma"} encerrada.`, { pri: 6, key: `beast.end.${x.id}`, cd: 100 }); } catch { /* ignore */ } }
}
/** volta à forma humana com animação. kind: "tired" (fim do tempo) | "back" (desfazer). */
function startReturn(p, kind) {
  const x = live.get(p.id); if (!x || x.ret) return false;
  x.ret = true;
  if (kind === "back") {   // desfazer: o bônus acaba já
    try { addBuff(p, BUFF, 0.05, { name: "", stats: {} }); } catch { /* ignore */ }
    for (const [vid] of BEAST_FORMS[x.id]?.vanilla ?? []) { try { p.removeEffect(vid); } catch { /* ignore */ } }
  }
  runTr(p, kind, x.sp, { onEnd: () => finish(p, x, kind === "back") });
  return true;
}
/** Desfaz a transformação ativa (menu). Devolve true se havia forma. */
export function cancelBeastForm(player) {
  if (!beastFormOf(player)) return false;
  const ok = startReturn(player, "back");
  if (ok) { try { sageText(player, "Você retoma a forma humana.", { pri: 6, key: "beast.cancel", cd: 40 }); } catch { /* ignore */ } }
  return ok;
}
/** escolhe a fera (leao | lobo | tigre) no menu; vale já se houver forma ativa. Devolve o nome da fera ou null. */
export function chooseBeastSpecies(player, sp) {
  if (!BEAST_SPECIES[sp]) return null;
  const d = getData(player); if (d.race !== "beastkin") return null;
  d.beastSp = sp; markDirty(player); lastTier.set(player.id, tierOf(d));
  const x = live.get(player.id); if (x && !x.ret && x.sp !== sp) { x.sp = sp; setBeastSpecies(player, sp); runTr(player, "evo", sp, { power: 1 }); }
  return BEAST_SPECIES[sp].name;
}
/** EVOLUÇÃO DE FORMA: a raça evoluiu (nova linhagem/estágio). Em forma: o corpo vira o da nova espécie com a animação de evolução.
 *  Fora de forma: mostra a fera completa da nova espécie por ~3 s e volta à forma humana. */
export function playBeastEvolution(p) {
  let d; try { d = getData(p); } catch { return false; }
  if (d.race !== "beastkin") return false;
  const sp = speciesOf(d), x = live.get(p.id);
  setBeastSpecies(p, sp);
  if (x && !x.ret) { x.sp = sp; runTr(p, "evo", sp, { power: 2 }); return true; }
  showcase.add(p.id);
  runTr(p, "evo", sp, { power: 2, onEnd: () => runTr(p, "back", sp, { onEnd: () => { showcase.delete(p.id); if (!live.has(p.id)) endBody(p); } }) });
  setBeastBody(p, 2);
  try { sageText(p, `Seu sangue de fera evoluiu: ${BEAST_SPECIES[sp].name}.`, { pri: 4, key: "beast.evo", cd: 100 }); } catch { /* ignore */ }
  return true;
}

// ---------------------------------------------------------------- laços
const byId = (pid) => { for (const q of world.getAllPlayers()) if (q.id === pid) return q; return null; };
function aura() {   // a cada 10 ticks: fim do tempo, buff limpo (morte), energia da espécie enquanto dura
  const now = system.currentTick;
  for (const [pid, x] of live) {
    const p = byId(pid); if (!p) { live.delete(pid); continue; }
    try {
      if (x.ret) continue;
      if (!hasBuff(p, BUFF) && x.end > now + 10) { finish(p, x, true); continue; }   // buff limpo (morte etc.): sem animação
      if (x.end - now <= BEAST_TR.tired.dur * 20 + 4) { startReturn(p, "tired"); continue; }
      const f = BEAST_FORMS[x.id];
      if (!trTok.has(pid)) energy(p, x.sp, 0.35 + 0.25 * f.depth, 6 + 4 * f.depth);
      if (x.end - now <= 100 && (x.end - now) % 20 < 10) ringFlat(fxc(p, 0.6), { x: p.location.x, y: p.location.y + 0.1, z: p.location.z }, { col: "white", tile: T.ring, n: 12, radius: 1.2, life: 0.4 });
    } catch { /* ignore */ }
  }
}
function feet() {   // a cada 2 ticks: poeira da corrida e ONDA DE IMPACTO no pouso (quanto mais alto, mais forte)
  const now = system.currentTick;
  for (const [pid, x] of live) {
    if (x.ret) continue;
    const p = byId(pid); if (!p) continue;
    try {
      const g = p.isOnGround;
      if (!g) { x.air = (x.air ?? 0) + 2; continue; }
      const air = x.air ?? 0; x.air = 0; const L = p.location, S = BEAST_SPECIES[x.sp] ?? BEAST_SPECIES.leao;
      if (air >= 8) {
        const k = Math.min(1, air / 30), c = fxc(p, 0.8 + k);
        ringFlat(c, { x: L.x, y: L.y + 0.05, z: L.z }, { col: "dust", tile: T.smoke, n: 10 + Math.round(10 * k), radius: 1.4 + 2.2 * k, life: 0.5, size: 0.4 });
        if (air >= 16) { ringFlat(c, { x: L.x, y: L.y + 0.1, z: L.z }, { col: S.col[0], tile: T.ring, n: 16, radius: 2 + 2 * k, life: 0.45 }); shake(p, 0.12 + 0.2 * k, 0.25); sound(p, "mob.ravager.step", 0.9, 0.7); }
        burst(c, { x: L.x, y: L.y + 0.1, z: L.z }, { col: "earth", tile: T.chunk, n: 4 + Math.round(6 * k), spd: 1.6, up: 1, size: 0.2 });
      } else if (p.isSprinting && now % 6 === 0) {
        burst(fxc(p, 0.4), { x: L.x, y: L.y + 0.1, z: L.z }, { col: "dust", tile: T.smoke, n: 3, spd: 0.6, up: 0.4, size: 0.3, life: 0.5 });
      }
    } catch { /* ignore */ }
  }
}
export function startBeastForms() {
  system.runInterval(aura, 10);
  system.runInterval(feet, 2);
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      try { syncBeastForms(p); } catch { /* ignore */ }
      try {   // saiu/recarregou no meio da forma: corpo e transição voltam ao normal
        if (!beastFormOf(p) && !showcase.has(p.id) && !live.has(p.id)) { if (getP(p, BODY_PROP) !== 0) setBeastBody(p, 0); if (getP(p, TR_PROP) !== 0) setP(p, TR_PROP, 0); }
      } catch { /* ignore */ }
      try {   // evolução da raça (fim da cinemática): mostra a evolução de forma
        const d = getData(p); if (!d.raceChosen || d.race !== "beastkin") { lastTier.delete(p.id); continue; }
        const t = tierOf(d), was = lastTier.get(p.id);
        if (was === undefined) { lastTier.set(p.id, t); continue; }
        if (t > was && !p.hasTag("etheria_cine") && (p.getProperty("etheria:tfx") ?? "none") === "none") { lastTier.set(p.id, t); playBeastEvolution(p); }
        else if (t < was) lastTier.set(p.id, t);
      } catch { /* ignore */ }
    }
  }, 200);
  try { world.afterEvents.playerSpawn.subscribe((ev) => { if (!beastFormOf(ev.player)) { live.delete(ev.player.id); endBody(ev.player); } }); } catch { /* ignore */ }
  addHudLine((p) => {
    const id = beastFormOf(p); if (!id) return ""; const x = live.get(p.id);
    return x.ret ? `§7✦ ${BEAST_FORMS[id].short} §8(voltando)` : `§6✦ ${BEAST_FORMS[id].short} §7${BEAST_SPECIES[x.sp]?.short ?? ""} §6${Math.ceil((x.end - system.currentTick) / 20)}s`;
  });
  try { world.afterEvents.playerLeave.subscribe((ev) => { live.delete(ev.playerId); trTok.delete(ev.playerId); showcase.delete(ev.playerId); lastTier.delete(ev.playerId); }); } catch { /* ignore */ }
}

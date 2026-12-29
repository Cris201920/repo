// systems/resistances.js - 8.31: RESISTÊNCIAS E ANULAÇÕES aprendidas apanhando (dados e regra do guia em data/resistances.js).
//   aprender: cada golpe recebido soma pontos no tipo dele -> resistência -> (mais pontos) -> anulação. Raças trazem as suas de nascença.
//   proteger: habilidade de jogador -> corta ANTES do dano (combat.dealDamage); golpe do mundo/mob -> devolve na hora (combat.onHurt), porque
//   a API estável não deixa mudar o dano antes de acontecer. Limite real: um golpe do mundo que mata de uma vez não dá tempo de devolver.
//   8.31.1: habilidade de JOGADOR em jogador entra inteira (combat.js hitFull): ensina a resistência, mas não é cortada por ela.
//   efeitos: resistência = metade da duração; anulação = o efeito não pega (effects.addBuff) e os efeitos do jogo daquele tipo são retirados.
//   atacante de classe S ou maior reduz as defesas (regra "EP para reduzir resistências" do guia): anulação age como resistência, resistência corta metade.
// Salvo em d.resist = { p: { tipo: pontos }, r: { tipo: 1|2 } }.
import { world, system, Player } from "@minecraft/server";
import { getData, markDirty, saveNow } from "../core/db.js";
import { isValid, healthComp, say, playSound, bar } from "../core/utils.js";
import { SOUNDS } from "../config.js";
import { RESIST, RES_IDS, RES_LEVELS, NULL_MULT, HIGH_RANK, CAUSE_RES, ELEM_RES, BYID_RES, DEBUFF_RES, MOB_RES, RACE_RES } from "../data/resistances.js";
import { setBuffGuard, setDotHook, PRESETS } from "./effects.js";
import { setResist, pvpFull, dotFull } from "./combat.js";
import { entityRank, raceDepth } from "./power.js";
import { announceInfo } from "./sageannounce.js";
import { checkAchievements } from "./achievements.js";

export const resStats = { blocked: 0, halved: 0, learned: 0, nulled: 0 };
const isPl = (e) => { try { return e instanceof Player || e?.typeId === "minecraft:player"; } catch { return false; } };
const box = (d) => { const r = (d.resist ??= {}); r.p ??= {}; r.r ??= {}; return r; };
/** resistências de nascença da raça atual: { tipo: 1|2 } */
export function raceRes(d) {
  const f = RACE_RES[d.race]; if (!f) return {};
  const st = d.raceStage ?? ""; try { return f(raceDepth(d), /_ld$|^demon_4$/.test(st), st) ?? {}; } catch { return {}; }
}
/** grau do jogador no tipo: 0 nada, 1 resistência, 2 anulação (o maior entre aprendido e raça) */
export function resGrade(d, id, race = raceRes(d)) { return Math.max(box(d).r[id] ?? 0, race[id] ?? 0); }
export const resCount = (d) => { const rc = raceRes(d); let r = 0, n = 0; for (const id of RES_IDS) { const g = resGrade(d, id, rc); if (g >= 1) r++; if (g >= 2) n++; } return { r, n }; };
export const resNeed = (id, grade) => RES_LEVELS[RESIST[id].lv].pts * (grade >= 1 ? NULL_MULT : 1);

// ------------------------------------------------------------------ de que tipo é o golpe
const hint = new Map();   // id do alvo -> { types, tick, pre }: quem aplica o dano avisa o tipo (magia, veneno do addon, habilidade de chefe)
export function hintHurt(e, types, pre = false) { if (types?.length && isPl(e)) { if (hint.size > 200) hint.clear(); hint.set(e.id, { types, pre, tick: system.currentTick }); } }
function takeHint(id) { const h = hint.get(id); if (!h) return null; hint.delete(id); return system.currentTick - h.tick <= 1 ? h : null; }
export function skillTypes(sk) {
  let t = null; for (const [re, list] of BYID_RES) if (list && re.test(sk?.id ?? "")) { t = list; break; }
  t = [...(t ?? ELEM_RES[sk?.element] ?? ["physical"])];
  if (sk?.cat === "Magia" && !t.includes("magic")) t.push("magic");
  return t;
}
export function mobTypes(e) { const id = String(e?.typeId ?? ""); for (const [re, t] of MOB_RES) if (re.test(id)) return t; return ["magic", "physical"]; }
const has = (e, fx) => { try { return e.getEffect(fx); } catch { return undefined; } };
function causeTypes(p, cause) {
  if (cause === "magic") { if (has(p, "poison") || has(p, "fatal_poison")) return ["poison", "abnormal"]; return ["magic"]; }
  return CAUSE_RES[cause] ?? ["physical"];
}

// ------------------------------------------------------------------ aprender
const MAXP = 1, GAP = 9;   // teto por golpe: 1 ponto (guia); o mesmo tipo só conta de novo depois de GAP ticks (campos e auras contínuas)
const lastGain = new Map();
export function learnRes(p, types, dmg, k = 1) {
  const d = getData(p), b = box(d), race = raceRes(d);
  types.forEach((id, i) => {
    const def = RESIST[id]; if (!def || resGrade(d, id, race) >= 2) return;
    const key = p.id + id, now = system.currentTick; if (now - (lastGain.get(key) ?? -99) < GAP) return;
    if (lastGain.size > 2000) lastGain.clear(); lastGain.set(key, now);
    const lv = RES_LEVELS[def.lv], g = resGrade(d, id, race);
    b.p[id] = Math.round(((b.p[id] ?? 0) + Math.min(MAXP, dmg / lv.dmg) * k * (i ? 0.5 : 1)) * 1000) / 1000;
    if (b.p[id] >= resNeed(id, g)) { b.p[id] = 0; b.r[id] = g + 1; gain(p, id, g + 1); }
  });
  markDirty(p);
}
function gain(p, id, g) {
  const def = RESIST[id], nm = g >= 2 ? def.nul : def.name;
  g >= 2 ? resStats.nulled++ : resStats.learned++;
  try { announceInfo(p, g >= 2 ? "ANULAÇÃO ADQUIRIDA" : "RESISTÊNCIA ADQUIRIDA", nm, "", "resistance"); } catch { /* ignore */ }
  say(p, `${def.col}§l[${g >= 2 ? "Anulação" : "Resistência"}] §r§f${nm} §7${g >= 2 ? "— esse tipo de dano não o fere mais." : "— só o golpe maior que metade da sua vida atual machuca, e pela metade."}`);
  playSound(p, g >= 2 ? SOUNDS.mythic : SOUNDS.learn, 1, 1);
  try { checkAchievements(p); } catch { /* ignore */ }
  saveNow(p);
}
/** concede direto (comando de criativo, testes) */
export function grantRes(p, id, g = 1) { if (!RESIST[id]) return false; const b = box(getData(p)); b.r[id] = Math.max(b.r[id] ?? 0, g); b.p[id] = 0; markDirty(p); return true; }

// ------------------------------------------------------------------ proteger
/** dano que passa pelas resistências: anulação 0; resistência só o que passa de metade da vida atual, pela metade */
export function through(p, types, dmg, hpNow, attacker) {
  const d = getData(p), race = raceRes(d); let g = 0;
  for (const id of types) g = Math.max(g, resGrade(d, id, race));
  if (!g) return dmg;
  let strong = false; if (attacker) { try { strong = entityRank(attacker) >= HIGH_RANK; } catch { /* ignore */ } }
  if (g >= 2 && !strong) { resStats.blocked++; return 0; }
  if (g === 1 && strong) { resStats.halved++; return dmg / 2; }
  if (dmg > hpNow / 2) { resStats.halved++; return dmg / 2; }
  resStats.blocked++; return 0;
}
const hpOf = (p) => healthComp(p)?.currentValue ?? 20;
/** antes do dano (habilidade de jogador ou aliado em outro jogador): devolve o dano que sobra */
function pre(p, dmg, attacker, o) {
  const types = o?.types ?? (o?.sk ? skillTypes(o.sk) : isPl(attacker) ? ["physical"] : mobTypes(attacker));
  learnRes(p, types, dmg);
  const left = through(p, types, dmg, hpOf(p), attacker);
  if (left > 0) hintHurt(p, types, true);
  return left;
}
/** depois do dano (mundo e mobs): devolve quanto do que sobrou da defesa também deve voltar */
function post(p, left, cause, src, raw) {
  const h = takeHint(p.id); if (h?.pre) return 0;   // já descontado antes de bater
  const att = src?.damagingEntity, types = h?.types ?? causeTypes(p, cause);
  learnRes(p, types, raw);
  if (!(left > 0)) return 0;
  return Math.max(0, left - through(p, types, left, hpOf(p) + raw, att && !isPl(att) ? att : null));
}
const KEY = { fire: "fire", heat: "fire", cold: "ice", electricity: "lightning", space: "void", magic: "magic", dark: "shadow", holy: "light", light: "light", water: "water", wind: "wind", earth: "earth", spiritual: "spiritual", poison: "poison" };
/** chave de res_* do golpe já anunciado (magia/chefe), sem consumir o aviso */
function keyOf(p) { const h = hint.get(p.id); return h && system.currentTick - h.tick <= 1 ? KEY[h.types[0]] : undefined; }
/** efeito negativo do addon: devolve o multiplicador da duração (0 = não pega) */
function buffGuard(e, id, sec, o) {
  if (!isPl(e)) return 1;
  const types = DEBUFF_RES[id]; if (!types?.length) return 1;
  learnRes(e, types, 99); if ((o?.dot ?? PRESETS[id]?.dot) && pvpFull(o?.src, e)) return 1;   // 8.31.1: o dano por segundo da magia de um jogador também entra inteiro
  const d = getData(e), race = raceRes(d); let g = 0; for (const t of types) g = Math.max(g, resGrade(d, t, race));
  return g >= 2 ? 0 : g ? 0.5 : 1;
}

// anulação também tira os efeitos do próprio jogo (senão a tela piscaria a cada segundo sem ferir)
const VAN = { poison: ["poison", "fatal_poison"], abnormal: ["wither", "weakness", "nausea", "blindness", "darkness", "hunger", "mining_fatigue"] };
function sweep(p) {
  const d = getData(p), race = raceRes(d), G = (id) => resGrade(d, id, race);
  for (const [id, list] of Object.entries(VAN)) if (G(id) >= 2) for (const fx of list) if (has(p, fx)) { try { p.removeEffect(fx); } catch { /* ignore */ } }
  if (G("dark") >= 2 && has(p, "wither")) { try { p.removeEffect("wither"); } catch { /* ignore */ } }
  const keep = (fx) => { try { p.addEffect(fx, 100, { amplifier: 0, showParticles: false }); } catch { /* ignore */ } };
  if (G("fire") >= 2 || G("heat") >= 2) keep("fire_resistance");
  if (G("water") >= 2) keep("water_breathing");
}

// ------------------------------------------------------------------ menu
/** linhas prontas para a tela de Resistências */
export function resRows(d) {
  const race = raceRes(d), b = box(d);
  return RES_IDS.map((id) => {
    const def = RESIST[id], g = resGrade(d, id, race), need = resNeed(id, g), cur = b.p[id] ?? 0, born = (race[id] ?? 0) >= g && g > 0;
    return { id, g, born, cur, need, def, name: g >= 2 ? def.nul : def.name, lv: RES_LEVELS[def.lv],
      line: `${g >= 2 ? "§d◆" : g ? "§a●" : "§8○"} ${g ? def.col : "§7"}${g >= 2 ? def.nul : def.name}${born ? " §8(da raça)" : ""}${g < 2 ? `\n  §8${g ? "Anulação" : "Resistência"} ${bar(cur, need, 12, g ? "§d" : "§a")} §7${Math.floor(cur)}/${need}` : ""}` };
  });
}

let started = false;
export function startResistances() {
  if (started) return; started = true;
  setResist({ pre, post, keyOf, learn: (p, dmg, o) => learnRes(p, o.types ?? skillTypes(o.sk), dmg), sure: (p) => hintHurt(p, ["physical"], true) });
  setBuffGuard(buffGuard);
  setDotHook((e, id, attacker, n) => { if (pvpFull(attacker, e)) { dotFull(attacker, e, n); return true; } const t = DEBUFF_RES[id]; if (t?.length && isPl(e)) hintHurt(e, t); return false; });
  system.runInterval(() => { for (const p of world.getAllPlayers()) { try { if (isValid(p)) sweep(p); } catch { /* ignore */ } } }, 40);
}

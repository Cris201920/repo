// systems/cmdimpl.js - 8.32: o que os comandos de administrador e de desempenho FAZEM (systems/commands.js só escolhe qual chamar).
// Cada função devolve o texto da resposta; nada aqui depende de como o comando chegou (/function, /scriptevent ou painel do Relógio).
import { world, system, ItemStack } from "@minecraft/server";
import { getData, saveNow, markDirty, createDefaultData } from "../core/db.js";
import { heal, healthComp, inventory, giveItem, dist } from "../core/utils.js";
import { tps, lowTps, fxGov } from "../core/tps.js";
import { SKILLS, SKILL_LIST } from "../data/skills.js";
import { tierOf } from "../data/skillfmt.js";
import { RACES, RACE_LIST, raceOf, stageOf, nextStages, isLordStage } from "../data/races.js";
import { CLASSES } from "../data/classes.js";
import { LINEAGES, isDragonFolk } from "../data/lineages.js";
import { RESIST, RES_IDS } from "../data/resistances.js";
import { ITEMS } from "../data/items.gen.js";
import { KITS } from "../data/commands.js";
import { MOBS } from "../data/mobs.gen.js";
import { grantSkill, forgetSkill, hasSkill, castSkill, resetCooldowns, setFree, isFree } from "./skills.js";
import { forceRace, evolve, refreshName } from "./race.js";
import { applyRaceLook } from "./raceparts.js";
import { applyDerivedStats, getStats, dropStats } from "./stats.js";
import { grantRes } from "./resistances.js";
import { clearDebuffs, clearBuffs } from "./effects.js";
import { syncLineage } from "./lineage.js";
import { cancelBeastForm } from "./beastforms.js";
import { checkAchievements } from "./achievements.js";
import { ensureLore } from "./items.js";
import { reconcile } from "./skillbar/sync.js";
import { isWild } from "./popcap.js";
import { fxStats } from "./fxlib.js";
import { genesisInfo, jobName } from "./genesis.js";
import { lairOf, lairDef, lairSites, lairKeys } from "./lairstore.js";

/** texto sem acento, minúsculo, com _ no lugar de espaço: "Gelo Eterno" = "gelo_eterno" */
export const norm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/§./g, "").replace(/etheria:/, "").replace(/[\s-]+/g, "_").replace(/[^a-z0-9_+]/g, "");
/** procura numa lista de {id,name}: id exato, nome exato, começo, pedaço. Devolve as candidatas (1 = achou). */
export function find(list, q) {
  const k = norm(q); if (!k) return [];
  const L = list.map((e) => ({ e, i: norm(e.id), n: norm(e.name) }));
  for (const t of [(x) => x.i === k, (x) => x.n === k, (x) => x.i.startsWith(k) || x.n.startsWith(k), (x) => x.i.includes(k) || x.n.includes(k)]) { const r = L.filter(t); if (r.length) return r.map((x) => x.e); }
  return [];
}
const one = (list, q, what) => {
  const r = find(list, q); if (r.length === 1 || (r.length && norm(r[0].id) === norm(q))) return { hit: r[0] };
  return { err: r.length ? `§eQual ${what}? §f${r.slice(0, 12).map((x) => `${x.name} §8(${norm(x.id)})§f`).join(", ")}${r.length > 12 ? "..." : ""}` : `§cNão achei ${what} "${q ?? ""}".` };
};
const refresh = (p) => { dropStats(p.id); applyDerivedStats(p); refreshName(p); saveNow(p); };

// ------------------------------------------------------------ personagem
export function cmdRace(p, q) {
  const r = one(RACE_LIST, q, "raça"); if (r.err) return r.err;
  try { cancelBeastForm(p); } catch { /* ignore */ }
  forceRace(p, r.hit.id); return `§aRaça: ${r.hit.color ?? "§f"}${r.hit.name}§a. §7Use §fevoluir§7 para subir de estágio.`;
}
export function cmdStage(p, q) {
  const R = raceOf(getData(p)), r = one(Object.values(R.stages), q, "estágio"); if (r.err) return r.err;
  forceRace(p, R.id, r.hit.id); return `§aEstágio: §f${r.hit.name}`;
}
export function cmdEvolve(p, q) {
  const d = getData(p), R = raceOf(d); if (!d.raceChosen) return "§cEscolha uma raça primeiro.";
  if (["maximo", "max", "fim"].includes(norm(q))) {
    let st = stageOf(d), n = 0; while (st.next?.length && n++ < 12) st = R.stages[st.next[0]];
    if (st.id === d.raceStage) return "§7Você já está no último estágio.";
    forceRace(p, R.id, st.id); return `§aEvolução máxima: §f${st.name}`;
  }
  const o = nextStages(d); if (!o.length) return "§7Você já está no último estágio.";
  const st = q ? one(o, q, "evolução") : { hit: o[0] }; if (st.err) return st.err;
  const r = evolve(p, st.hit.id, { free: true });
  return (r.ok ? "§a" : "§c") + r.msg + (r.ok && o.length > 1 && !q ? ` §7(a outra opção era §f${o.filter((x) => x.id !== st.hit.id).map((x) => x.name).join(", ")}§7)` : "");
}
export function cmdClass(p, q) {
  const r = one(Object.values(CLASSES), q, "classe"); if (r.err) return r.err;
  const d = getData(p); d.class = r.hit.id; for (const s of r.hit.skills ?? []) grantSkill(p, s, { silent: true }); refresh(p); return `§aClasse: §f${r.hit.name}`;
}
export function cmdLineage(p, q) {
  const r = one(Object.values(LINEAGES), q, "linhagem"); if (r.err) return r.err;
  const d = getData(p); if (!isDragonFolk(d)) forceRace(p, "dragonoid");
  d.lineage = r.hit.id; d.lform = "base"; d.lcool = 0; for (const t of r.hit.tiers) grantSkill(p, t.skill, { silent: true });
  syncLineage(p, true); refresh(p); try { applyRaceLook(p); } catch { /* ignore */ }
  return `§aLinhagem: ${r.hit.color}${r.hit.name}§a, com toda a árvore de habilidades.`;
}
export function cmdHeal(p) {
  const d = getData(p), s = getStats(p), h = healthComp(p); if (h) { try { h.resetToMaxValue(); } catch { heal(p, 1e6); } }
  d.mana = s.maxMana; d.stamina = s.maxStamina; clearDebuffs(p); markDirty(p);
  for (const e of ["poison", "wither", "weakness", "slowness", "blindness", "darkness", "nausea", "hunger", "mining_fatigue", "levitation", "fatal_poison"]) { try { p.removeEffect(e); } catch { /* ignore */ } }
  try { p.extinguishFire?.(); p.addEffect("saturation", 20, { amplifier: 9, showParticles: false }); } catch { /* ignore */ }
  return "§aVida, mana e vigor cheios. Efeitos ruins removidos.";
}
/** apaga TUDO do personagem (as configurações de tela ficam) */
export function cmdReset(p) {
  const d = getData(p), keep = d.settings; try { cancelBeastForm(p); } catch { /* ignore */ }
  for (const id of d.equippedSkills.slice()) forgetSkill(p, id);
  for (const k of Object.keys(d)) delete d[k];
  Object.assign(d, createDefaultData()); d.settings = keep; resetCooldowns(p); clearBuffs(p.id); setFree(p, false);
  refresh(p); try { applyRaceLook(p); } catch { /* ignore */ } reconcile(p, "reset", { force: true });
  return "§ePersonagem zerado. Abra o Relógio para escolher a raça de novo.";
}

// ------------------------------------------------------------ habilidades
const GROUPS = { todas: (k) => k.sp > 0, tudo: (k) => k.sp > 0, unicas: (k) => tierOf(k) === "unique", ultimates: (k) => tierOf(k) === "ultimate", magias: (k) => k.sp > 0 && k.cat === "Magia", passivas: (k) => k.sp > 0 && k.type === "passive" };
export function cmdLearn(p, q) {
  const g = GROUPS[norm(q)], d = getData(p);
  if (g) {
    let n = 0; for (const k of SKILL_LIST) if (g(k) && !hasSkill(d, k.id)) { grantSkill(p, k.id, { silent: true }); n++; }
    refresh(p); try { checkAchievements(p); } catch { /* ignore */ }
    return `§a${n} habilidades aprendidas. §7Equipe em Relógio > Habilidades (cabem 9 na hotbar).`;
  }
  const r = one(SKILL_LIST, q, "habilidade"); if (r.err) return r.err;
  if (hasSkill(d, r.hit.id)) return `§7Você já tem §f${r.hit.name}§7.`;
  grantSkill(p, r.hit.id); refresh(p); return `§aAprendeu §f${r.hit.name}§a!`;
}
export function cmdForget(p, q) {
  const d = getData(p);
  if (["todas", "tudo"].includes(norm(q))) { const l = d.unlockedSkills.slice(); for (const id of l) forgetSkill(p, id); refresh(p); return `§e${l.length} habilidades esquecidas.`; }
  const r = one(d.unlockedSkills.map((id) => SKILLS[id]).filter(Boolean), q, "habilidade sua"); if (r.err) return r.err;
  forgetSkill(p, r.hit.id); refresh(p); return `§eEsqueceu §f${r.hit.name}§e.`;
}
export function cmdUse(p, q) {
  const r = one(SKILL_LIST.filter((k) => k.type === "active"), q, "habilidade ativa"); if (r.err) return r.err;
  const c = castSkill(p, r.hit.id, { force: true, free: true }); return c.ok ? "" : `§c${r.hit.name}: ${c.msg}`;
}
let pump = 0;
export function cmdFree(p, q) {
  const on = q ? ["on", "sim", "ligar"].includes(norm(q)) : !isFree(p); setFree(p, on); if (on) resetCooldowns(p);
  if (on && !pump) pump = system.runInterval(() => {
    let any = false;
    for (const x of world.getAllPlayers()) if (isFree(x)) { any = true; try { const d = getData(x), s = getStats(x); if (d.mana < s.maxMana || d.stamina < s.maxStamina) { d.mana = s.maxMana; d.stamina = s.maxStamina; markDirty(x); } } catch { /* ignore */ } }
    if (!any) { system.clearRun(pump); pump = 0; }
  }, 10);
  return on ? "§aSem custo: LIGADO. §7Mana cheia e recarga de meio segundo, até você sair do mundo." : "§7Sem custo: desligado.";
}
export function cmdRes(p, q, grade) {
  const g = Math.max(1, Math.min(2, parseInt(grade) || 1));
  if (["todas", "tudo"].includes(norm(q))) { for (const id of RES_IDS) grantRes(p, id, g); refresh(p); return `§a${RES_IDS.length} ${g === 2 ? "anulações" : "resistências"} concedidas.`; }
  const r = one(RES_IDS.map((id) => ({ id, name: g === 2 ? RESIST[id].nul ?? RESIST[id].name : RESIST[id].name })), q, "resistência"); if (r.err) return r.err;
  grantRes(p, r.hit.id, g); refresh(p); return `§aConcedida: §f${r.hit.name}`;
}

// ------------------------------------------------------------ itens
export function giveOne(p, id, n = 1) {
  const full = id.includes(":") ? id : `etheria:${id}`, inf = ITEMS[full]; if (!inf) return null;
  if (["weapon", "armor", "accessory"].includes(inf.kind)) { const it = new ItemStack(full, 1); ensureLore(it); const c = inventory(p), rest = c?.addItem(it); if (rest) { try { p.dimension.spawnItem(rest, p.location); } catch { /* ignore */ } } }
  else giveItem(p, full, n);
  return inf;
}
export function cmdGive(p, q, n) {
  const r = one(Object.values(ITEMS), q, "item"); if (r.err) return r.err;
  const k = Math.max(1, Math.min(640, parseInt(n) || 1)); giveOne(p, r.hit.id, k); return `§aRecebeu §f${r.hit.name}${k > 1 && !["weapon", "armor", "accessory"].includes(r.hit.kind) ? ` x${k}` : ""}§a.`;
}
export function kitItems(k) {
  return KITS[k].items.flatMap((i) => (typeof i === "string" ? ["helmet", "chest", "legs", "boots"].map((s) => `${i.slice(1)}_${s}`).filter((s) => ITEMS[`etheria:${s}`]).map((s) => [s, 1]) : [i]));
}
export function cmdKit(p, q) {
  const r = one(Object.entries(KITS).map(([id, k]) => ({ id, name: k.name })), q, "kit"); if (r.err) return r.err;
  for (const [id, n] of kitItems(r.hit.id)) giveOne(p, id, n); return `§aKit §f${r.hit.name}§a entregue. §7${KITS[r.hit.id].desc}.`;
}

// ------------------------------------------------------------ mundo
export function cmdLair(p, q) {
  const all = lairKeys().map((k) => ({ id: k, name: lairDef(k).name })), r = one(all, q, "covil"); if (r.err) return r.err;
  const s = lairOf(r.hit.id); if (!s) return `§e${r.hit.name} ainda não foi erguido. §7Prontos: §f${lairSites().length}/${all.length}`;
  const d = lairDef(s.k), to = { x: s.x + d.entry[0] + 0.5, y: s.y + d.entry[1], z: s.z + d.entry[2] + 0.5 };
  try {
    p.teleport(to, { dimension: world.getDimension("minecraft:overworld"), facingLocation: { x: s.x + d.spawn[0], y: to.y + 1.5, z: s.z + d.spawn[2] } });
    p.addEffect("slow_falling", 100, { showParticles: false }); p.addEffect("resistance", 100, { amplifier: 4, showParticles: false });
  } catch { return "§cNão consegui te levar até lá. Tente de novo."; }
  return `§aVocê está na entrada: §f${d.name}§a (nível indicado ${d.lvl}).`;
}
export function cmdClean(p) {
  let mobs = 0, items = 0;
  for (const e of p.dimension.getEntities({ location: p.location, maxDistance: 96 })) {
    try { if (e.typeId === "minecraft:item" || e.typeId === "minecraft:xp_orb") { e.remove(); items++; } else if (isWild(e)) { e.remove(); mobs++; } } catch { /* ignore */ }
  }
  return `§aRemovidos: §f${mobs}§a criaturas comuns do addon e §f${items}§a itens soltos. §7Chefes, moradores, domados e nomeados ficaram.`;
}

// ------------------------------------------------------------ desempenho
export function cmdLight(p, q) {
  const st = getData(p).settings, on = q ? ["on", "sim", "ligar"].includes(norm(q)) : !st.light;
  if (on && !st.light) { st.light = { fx: st.fx, aura: st.aura ?? "auto", cine: st.cine ?? "max", autoFx: st.autoFx !== false }; Object.assign(st, { fx: "low", aura: "off", cine: "off", autoFx: true }); }
  else if (!on && st.light) { Object.assign(st, st.light); delete st.light; }
  markDirty(p); saveNow(p);
  return on ? "§aModo leve LIGADO§7: poucas partículas, sem aura e sem câmera de cinema. Vale só para você." : "§7Modo leve desligado: voltou ao que você usava.";
}
export function cmdLag(p) {
  const t = tps(), low = lowTps(), g = fxGov(), c = (v) => (v >= 18 ? "§a" : v >= 13 ? "§e" : "§c"), i = genesisInfo(); let all = 0, near = 0, ours = 0, items = 0;
  try { for (const e of p.dimension.getEntities()) { all++; if (e.typeId === "minecraft:item") items++; if (MOBS[e.typeId]) ours++; if (dist(e.location, p.location) < 64) near++; } } catch { /* ignore */ }
  return [`§6[Desempenho] §7Ritmo: ${c(t)}${t.toFixed(1)}§7/20 · pior: ${c(low)}${low.toFixed(1)}`,
    `§7Criaturas: §f${all}§7 (perto: §f${near}§7, do addon: §f${ours}§7) · itens soltos: §f${items}`,
    `§7Partículas/tick: §f${fxStats().perTick}§7 · efeitos em §f${Math.round(g * 100)}%${g < 1 ? " §e(reduzidos sozinhos)" : ""}`,
    i.finished ? "§7Mundo: §atodas as estruturas prontas" : `§7Mundo: §f${i.done}/${i.total}§7 estruturas${i.paused ? " §c(pausado)" : i.now ? `, agora §f${jobName(i.now)}` : ""}`,
    t < 15 || low < 12 ? "§eDicas: ligue o Modo leve, limpe as criaturas ou pause a geração do mundo em Relógio > Comandos." : "§aEstá tudo fluindo do lado do mundo. §7Se a tela ainda engasga, é o aparelho: use o Modo leve."].join("\n");
}

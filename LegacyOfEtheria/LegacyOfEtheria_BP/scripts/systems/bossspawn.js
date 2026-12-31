// systems/bossspawn.js - INVOCAÇÃO de chefes (Altar, sigilo, comando, Chronoa) e limpeza dos invocados que ficaram para trás.
// 8.32: chefe não nasce mais solto pelo mundo (o sorteio "errante" de 7.x saiu): cada um mora na própria construção (systems/lairs.js, erguida ao abrir
// o mundo) e a invocação paga coloca a arena dele perto do jogador. Os números da limpeza ficam em config.js (SPAWN).
import { world, system } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { MOBS } from "../data/mobs.gen.js";
import { getData } from "../core/db.js";
import { say, toast, playSound, isValid, rand } from "../core/utils.js";
import { SPAWN } from "../config.js";
import { placeArenaNear, keyOfBoss } from "./arenas.js";
import { groundAt } from "./worldgen.js";
import { BOSS_BY_TYPE } from "../data/bosses.js";
import { auditCmd } from "./bossreg.js";
import { menu } from "./ui/forms.js";
import { markDirty } from "../core/db.js";

const TAG = "etheria_roam_boss", PAID = "etheria_paid_boss";   // PAID (8.32): invocado por moedas/sigilo — a limpeza de abandonados espera 20 min
const PAID_ABANDON = 24000;
const MIN_LEVEL = { special: 5, rare: 1, legendary: 15, boss: 25 };
const EXCLUDE = /(^feldway_angel|_royal_beast|_\d)$/;   // 8.7: só a forma angelical do Feldway (o Anjo Caído entra)   // 6.26: variantes Kumo voltam ao sorteio (antes eram inalcançáveis); formas _angel/_royal_beast são transformações do original
const POOL = Object.entries(MOBS).filter(([id, m]) => MIN_LEVEL[m.rar] && m.rar !== "rare" && !EXCLUDE.test(id.replace(/^etheria:/, ""))).map(([id, m]) => ({ id: id.replace(/^etheria:/, ""), name: m.name, rar: m.rar, hp: m.hp, region: m.region ?? "overworld", minLv: m.minLv }));
const DIM_REGION = { "minecraft:the_end": "end", "minecraft:nether": "nether" };
const RAR_COLOR = { special: "§b", legendary: "§6", boss: "§c" };
const spawnedAt = new Map(); // entityId -> tick

// 6.55: nível mínimo próprio (Altar)
const LATE = { yuuki_kagurazaka: 75 };
// 6.99: cada chefe tem um nível mínimo por faixa de vida.
export function reqLevel(b) {
  if (b.minLv) return b.minLv;
  if (LATE[b.id]) return LATE[b.id];
  if (b.rar !== "boss") return MIN_LEVEL[b.rar] ?? 1;
  return b.hp <= 3000 ? 25 : b.hp <= 15000 ? 45 : b.hp <= 26000 ? 60 : b.hp <= 38000 ? 72 : 85;
}
/** 8.7: ponto de aparição — Inferno: chão livre perto da altura do jogador (o teto de rocha engana o "topo"); demais: topo do terreno (sem líquido) */
function regionSpot(p, region) {
  if (region !== "nether") return surfaceSpot(p);
  const dim = p.dimension;
  for (let i = 0; i < 10; i++) {
    const a = rand(0, Math.PI * 2), d = rand(30, 56), x = Math.floor(p.location.x + Math.cos(a) * d), z = Math.floor(p.location.z + Math.sin(a) * d);
    try {
      const y0 = Math.floor(p.location.y);
      for (let dy = 0; dy <= 12; dy++) for (const y of [y0 + dy, y0 - dy]) {
        const f = dim.getBlock({ x, y: y - 1, z }), a1 = dim.getBlock({ x, y, z }), a2 = dim.getBlock({ x, y: y + 1, z });
        if (f && a1 && a2 && f.isSolid && !f.isLiquid && a1.isAir && a2.isAir) return { x: x + 0.5, y: y + 0.1, z: z + 0.5 };
      }
    } catch { /* chunk não carregado */ }
  }
  return null;
}
/** ponto livre no CHÃO (8.32: antes era o topo das árvores: o chefe nascia na copa e a arena flutuava) com 3 de ar */
function surfaceSpot(p, near = 40, far = 70) {
  const dim = p.dimension;
  for (let i = 0; i < 12; i++) {
    const a = rand(0, Math.PI * 2), d = rand(near, far), x = Math.floor(p.location.x + Math.cos(a) * d), z = Math.floor(p.location.z + Math.sin(a) * d);
    try {
      const b = groundAt(dim, x, z); if (!b || b.isLiquid || b.location.y < -60) continue;
      const y = b.location.y; if (i < 9 && [1, 2, 3].some((k) => { const q = dim.getBlock({ x, y: y + k, z }); return q && !q.isAir; })) continue;
      return { x: x + 0.5, y: y + 1.2, z: z + 0.5 };
    } catch { /* chunk não carregado: tenta outro ponto */ }
  }
  return null;
}

const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];
const roaming = () => { const out = []; for (const d of DIMS) { try { out.push(...world.getDimension(d).getEntities({ tags: [TAG] }).filter(isValid)); } catch { /* ignore */ } } return out; };

/** faz o chefe nascer em `at` e avisa; devolve a entidade ou null */
function bringBoss(p, def, at, paid) {
  let e; try { e = p.dimension.spawnEntity(def.type ?? "etheria:" + def.id, at); } catch { return null; }
  try { e.addTag(TAG); if (paid) e.addTag(PAID); } catch { /* ignore */ }
  if (paid) try { e.triggerEvent("etheria:keep"); } catch { /* chefe já é persistente */ }   // 8.32: seis chefes sumiam sozinhos (minecraft:despawn) depois de pagos
  spawnedAt.set(e.id, system.currentTick);
  const c = RAR_COLOR[def.rar] ?? "§c"; say(p, `${c}§l⚠ ${def.name} §r§7surgiu por perto! Prepare-se.`); toast(p, `${c}${def.name}`, "§7Um inimigo poderoso apareceu"); playSound(p, "mob.wither.spawn", 0.6, 1.3);
  return e;
}
/** motivo para não poder invocar aqui (conferido ANTES de cobrar), ou null */
export function summonBlock(p) {
  if (p.dimension.id === "minecraft:nether") return null;
  const g = groundAt(p.dimension, Math.floor(p.location.x), Math.floor(p.location.z));
  if (!g) return "O terreno ainda está carregando. Tente de novo em alguns segundos.";
  if (g.location.y - p.location.y > 7) return "Você está no subsolo. Suba para a superfície para invocar um chefe.";
  return null;
}
const pending = new Set();
/**
 * 8.32: INVOCAÇÃO ÚNICA (altar, sigilo, comando, Chronoa). Procura um terreno bom, coloca a arena do chefe (se ele tiver) e o faz nascer nela;
 * sem terreno, ele nasce no chão livre mais próximo. cb({ok, entity, arena, why}) é SEMPRE chamado uma vez (quem cobrou devolve se !ok).
 */
export function summonBoss(p, id, cb = () => {}, { paid = true } = {}) {
  const bare = String(id).replace(/^etheria:/, ""), known = (t) => MOBS[t] || BOSS_BY_TYPE[t], type = known("etheria:" + bare) ? "etheria:" + bare : "etheria:boss_" + bare;
  if (!known(type)) return cb({ ok: false, why: `Chefe "${bare}" não existe.` });
  const def = POOL.find((b) => "etheria:" + b.id === type) ?? { id: type.slice(8), type, name: MOBS[type]?.name ?? BOSS_BY_TYPE[type].name, rar: "boss" };
  if (pending.has(p.id)) return cb({ ok: false, why: "Já existe uma invocação sua em andamento." });
  const block = summonBlock(p); if (block) return cb({ ok: false, why: block });
  pending.add(p.id);
  const fin = (res) => { pending.delete(p.id); cb(res); };
  const free = (r) => {
    const loc = regionSpot(p, DIM_REGION[p.dimension.id] ?? "overworld") ?? (p.dimension.id === "minecraft:nether" ? null : surfaceSpot(p, 12, 30));
    const e = loc && bringBoss(p, def, loc, paid);
    fin(e ? { ok: true, entity: e, arena: false, why: r?.err } : { ok: false, why: "Não achei um ponto livre perto. Vá para um campo aberto e tente de novo." });
  };
  const key = p.dimension.id === "minecraft:nether" ? null : keyOfBoss(def.id);
  if (!key) return free();
  placeArenaNear(p, key, (res) => {
    if (!isValid(p)) return fin({ ok: false, why: "jogador saiu" });
    const e = res.ok && bringBoss(p, def, res.spawn, paid);
    if (e) return fin({ ok: true, entity: e, arena: true });
    if (res.site) say(p, "§7Sem terreno livre para a arena por perto: o chefe vem sem ela.");
    free(res);
  });
}
/** remove os invocados abandonados (sem ninguém por perto há muito tempo) e os errantes que sobraram de versões antigas */
function cleanup() {
  const now = system.currentTick, live = roaming();
  for (const e of live) {
    const t0 = spawnedAt.get(e.id) ?? now; if (!spawnedAt.has(e.id)) spawnedAt.set(e.id, now);
    if (now - t0 < (e.hasTag(PAID) ? PAID_ABANDON : SPAWN.roamAbandon)) continue;
    let far = true; try { far = e.dimension.getPlayers({ location: e.location, maxDistance: SPAWN.roamAbandonDist }).length === 0; } catch { /* ignore */ }
    if (far) { try { e.remove(); } catch { /* ignore */ } spawnedAt.delete(e.id); }
  }
}

export function bossCmd(p, args) {
  if (!isAdmin(p)) return say(p, "§cSó administradores. §7Quem pode usar comandos do jogo digita §f/function etheria/admin§7 uma vez.");
  const q = (args[0] ?? "").toLowerCase();
  if (q === "auditar") return auditCmd(p);
  if (!q || q === "lista") return say(p, "§6[Etheria] §7Chefes: §f" + bossPool().map((b) => b.id).join(", ") + "§7. Use §f/function etheria/chefe/§7 e o nome, ou Relógio > Comandos > Chefes e estruturas.");
  const L = bossPool(), hit = L.find((b) => b.id === q) ?? L.find((b) => b.id.includes(q));
  if (!hit) return say(p, "§cNenhum chefe com esse nome. Veja a lista em Relógio > Comandos > Chefes e estruturas.");
  summonBoss(p, hit.id, (r) => { if (!r.ok) say(p, "§c" + r.why); });
}

export function startBossSpawn() { system.runInterval(cleanup, 100); }

/** 8.32: chefes que o comando/painel invoca: os do Altar + os três de sigilo */
export const bossPool = () => [...Object.values(BOSS_BY_TYPE).map((b) => ({ id: b.type.replace(/^etheria:/, ""), name: b.name, hp: b.hp })), ...POOL].filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i);


// ---------------------------------------------------------------- 6.99: ALTAR DE INVOCAÇÃO (Relógio > Altar de Invocação, ou /function etheria/altar)
// Paga moedas para chamar qualquer chefe já liberado pelo seu nível; ele nasce por perto (com a arena dele, se tiver).
export const summonCost = (b) => Math.max(200, Math.round((b.hp ?? 1000) / 8 / 50) * 50);
const lastSummon = new Map();
export function openSummonAltar(p, page = 0, onBack) {
  const d = getData(p), lv = d.level ?? 1, list = [...POOL].sort((a, b) => reqLevel(a) - reqLevel(b) || a.hp - b.hp);
  const per = 12, pages = Math.ceil(list.length / per), cur = list.slice(page * per, page * per + per);
  const btns = cur.map((b) => {
    const need = reqLevel(b), cost = summonCost(b), ok = lv >= need;
    return { text: `${ok ? (RAR_COLOR[b.rar] ?? "§c") : "§8"}§l${b.name}\n§r${ok ? `${(d.coins ?? 0) >= cost ? "§6" : "§c"}${cost} moedas §7· Nv ${need}` : `§8libera no nível ${need}`}`, icon: "boss_" + b.id, run: () => confirmSummon(p, b, page, onBack) };
  });
  if (page > 0) btns.push({ text: "§l« Anterior", icon: "menu_prev", run: () => openSummonAltar(p, page - 1, onBack) });
  if (page < pages - 1) btns.push({ text: "§lPróxima »", icon: "menu_next", run: () => openSummonAltar(p, page + 1, onBack) });
  if (onBack) btns.push({ text: "§7« Voltar", icon: "back", run: onBack });
  menu(p, "§l§cALTAR DE INVOCAÇÃO", `§7Pague moedas para invocar um chefe perto de você. A arena dele surge num terreno livre ao redor.\n§7Você tem §6${d.coins} moedas§7 · nível §e${lv}§7 · página ${page + 1}/${pages}`, btns);
}
function confirmSummon(p, b, page = 0, onBack) {
  const d = getData(p), need = reqLevel(b), cost = summonCost(b);
  if ((d.level ?? 1) < need) return say(p, `§c${b.name} só pode ser invocado a partir do nível ${need}.`);
  if (p.dimension.id !== "minecraft:overworld") return say(p, "§cO altar só funciona no mundo normal (Overworld).");
  if (system.currentTick - (lastSummon.get(p.id) ?? -99999) < 1200) return say(p, "§cO altar ainda está recarregando (1 minuto entre invocações).");
  if (roaming().filter((e) => { try { const dx = e.location.x - p.location.x, dz = e.location.z - p.location.z; return dx * dx + dz * dz < 150 * 150; } catch { return false; } }).length >= 2) return say(p, "§cJá há chefes demais por perto. Derrote-os primeiro.");
  if ((d.coins ?? 0) < cost) return say(p, `§cMoedas insuficientes: ${b.name} custa §6${cost}§c.`);
  menu(p, `§l§c${b.name}`, `§7Invocar §f${b.name}§7 por §6${cost} moedas§7?\n§7Vida: §c${b.hp}§7 · Raridade: §f${b.rar}`, [
    { text: "§l§aINVOCAR", icon: "boss_" + b.id, run: () => {
      const dd = getData(p); if ((dd.coins ?? 0) < cost) return say(p, "§cMoedas insuficientes.");
      const why = summonBlock(p); if (why) return say(p, "§c" + why);
      dd.coins -= cost; markDirty(p); say(p, `§7O altar procura um terreno para §f${b.name}§7...`);
      summonBoss(p, b.id, (r) => {   // 8.32: a arena é colocada em segundo plano; se algo falhar em qualquer etapa, as moedas voltam e não há recarga
        if (r.ok) { lastSummon.set(p.id, system.currentTick); return; }
        try { getData(p).coins += cost; markDirty(p); say(p, `§c${r.why} §7(§6${cost} moedas§7 devolvidas)`); } catch { /* jogador saiu */ }
      });
    } },
    { text: "§7« Voltar", icon: "back", run: () => openSummonAltar(p, page, onBack) },
  ]);
}

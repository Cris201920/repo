// systems/lairs.js - 8.32: a VIDA nos covis dos chefes (erguidos por systems/genesis.js). O chefe nasce no trono quando um jogador se aproxima, não
// some, volta ao covil se for arrastado para longe e renasce 20 min (tempo real) depois de derrotado. TODO chefe do addon mora em um covil
// (tools/boss_home.py confere); os divididos por um grupo (def.bosses: constelações, aranhas, Tempest...) revezam: cai um, o próximo chega em 5 min. Menu com rota, e guia na HUD ("Rastrear").
import { world, system } from "@minecraft/server";
import { say, toast, isValid } from "../core/utils.js";
import { getData } from "../core/db.js";
import { MOBS } from "../data/mobs.gen.js";
import { BOSS_BY_TYPE } from "../data/bosses.js";
import { addHudTop } from "./hudhooks.js";
import { chunkLoaded } from "./placer.js";
import { lairSites, lairDef, lairKeys, lairOf, lairCenter, saveLairs } from "./lairstore.js";
import { genesisInfo, jobName, ringOf } from "./genesis.js";
import { menu } from "./ui/forms.js";

const TAG = "etheria_lair", RESPAWN_MS = 20 * 60 * 1000, NEXT_MS = 5 * 60 * 1000, NEAR = 72, MISS = 3;
const tagOf = (k) => `${TAG}_${k}`;
const miss = new Map(), told = new Map(), track = new Map();   // covil -> faltas seguidas; jogador|covil -> tick; jogador -> chave rastreada
const ow = () => world.getDimension("minecraft:overworld");
const crew = (k) => lairDef(k).bosses ?? [lairDef(k).boss];
/** tipo do chefe que ocupa o trono agora (nos covis divididos, s.i = de quem é a vez) */
export const lairBoss = (s) => { const c = crew(s.k); return c[(s.i ?? 0) % c.length]; };
const typeName = (t) => MOBS[t]?.name ?? BOSS_BY_TYPE[t]?.name ?? t.replace("etheria:", "");
const bossName = (s) => typeName(lairBoss(s));
/** ponto de nascimento (mundo) */
export function lairSpawn(s) { const d = lairDef(s.k); return { x: s.x + d.spawn[0] + 0.5, y: s.y + d.spawn[1], z: s.z + d.spawn[2] + 0.5 }; }
const waitMs = (s) => (s.dead ? Math.max(0, s.dead + (crew(s.k).length > 1 ? NEXT_MS : RESPAWN_MS) - Date.now()) : 0);

function spawnBoss(dim, s) {
  const at = lairSpawn(s); let y = at.y;
  // bloco no ponto (trono/degrau): sobe até achar 3 de ar
  for (let n = 0; n < 6; n++) { const free = [0, 1, 2].every((q) => { try { const b = dim.getBlock({ x: Math.floor(at.x), y: Math.floor(y) + q, z: Math.floor(at.z) }); return b && b.isAir; } catch { return false; } }); if (free) break; y++; }
  let e; try { e = dim.spawnEntity(lairBoss(s), { ...at, y }); } catch { return null; }
  try { e.addTag(TAG); e.addTag(tagOf(s.k)); } catch { /* ignore */ }
  try { e.triggerEvent("etheria:keep"); } catch { /* já é persistente */ }
  return e;
}
function greet(p, s, alive) {
  const k = `${p.id}|${s.k}`, now = system.currentTick; if (now - (told.get(k) ?? -1e9) < 6000) return; told.set(k, now);
  const d = lairDef(s.k), lv = getData(p).level ?? 1, c = lv >= d.lvl ? "§a" : lv >= d.lvl - 10 ? "§e" : "§c";
  toast(p, `§6§l${d.name}`, alive ? `§f${bossName(s)} §7· nível indicado ${c}${d.lvl}` : `§7Vazio: ${bossName(s)} chega em ${Math.ceil(waitMs(s) / 60000)} min`);
}
function step() {
  const ps = world.getAllPlayers().filter((p) => p.dimension.id === "minecraft:overworld"); if (!ps.length) return;
  for (const s of lairSites()) {
    const def = lairDef(s.k), c = lairCenter(s), R = def.size[0] / 2; let bd = Infinity;
    for (const p of ps) bd = Math.min(bd, Math.hypot(p.location.x - c.x, p.location.z - c.z));
    if (bd > R + NEAR) { miss.delete(s.k); continue; }
    const dim = ow(), at = lairSpawn(s); if (!chunkLoaded(dim, at.x, at.z)) continue;
    let list = []; try { list = dim.getEntities({ tags: [tagOf(s.k)] }).filter(isValid); } catch { continue; }
    for (const x of list.slice(1)) { try { x.remove(); } catch { /* ignore */ } }   // nunca dois do mesmo covil
    const e = list[0];
    if (e) {
      miss.delete(s.k); if (s.dead) { delete s.dead; saveLairs(); }
      const l = e.location; if (Math.hypot(l.x - c.x, l.z - c.z) > R + 24 || l.y < s.y - 6) { try { e.teleport(at); } catch { /* ignore */ } }   // arrastado para fora: volta ao trono
    } else if (!waitMs(s)) {
      const n = (miss.get(s.k) ?? 0) + 1; miss.set(s.k, n);
      if (n >= MISS || !s.seen) { if (spawnBoss(dim, s)) { miss.delete(s.k); if (s.dead || !s.seen) { delete s.dead; s.seen = 1; saveLairs(); } } }
    }
    for (const p of ps) if (Math.abs(p.location.x - c.x) < R && Math.abs(p.location.z - c.z) < R) greet(p, s, !waitMs(s));
  }
}

// ------------------------------------------------------------ rota
const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"], POINTS = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
export const compass = (dx, dz) => POINTS[Math.round(((Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
/** seta relativa à visão do jogador */
export function arrowTo(p, x, z) {
  let v = { x: 0, z: -1 }; try { v = p.getViewDirection(); } catch { /* ignore */ }
  const a = Math.atan2(x - p.location.x, -(z - p.location.z)) - Math.atan2(v.x, -v.z);
  return ARROWS[Math.round((((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8];
}
function trackLine(p) {
  const k = track.get(p.id); if (!k) return "";
  const s = lairOf(k); if (!s) { track.delete(p.id); return ""; }
  if (p.dimension.id !== "minecraft:overworld") return "";
  const c = lairCenter(s), d = Math.hypot(c.x - p.location.x, c.z - p.location.z);
  if (d < 40) { track.delete(p.id); return ""; }
  return `§e${arrowTo(p, c.x, c.z)} §f${lairDef(k).name} §7${Math.round(d)} blocos`;
}
export function trackLair(p, k) { if (k) track.set(p.id, k); else track.delete(p.id); }

const lvCol = (p, lv) => { const l = getData(p).level ?? 1; return l >= lv ? "§a" : l >= lv - 10 ? "§6" : "§c"; };
function openLair(p, k, onBack) {
  const s = lairOf(k), d = lairDef(k), c = lairCenter(s), dx = c.x - p.location.x, dz = c.z - p.location.z, w = waitMs(s), on = track.get(p.id) === k, n = crew(k).length;
  const body = `§7Chefe: §f${bossName(s)}${n > 1 ? ` §8(${((s.i ?? 0) % n) + 1} de ${n}, revezam no trono)` : ""}\n§7Nível indicado: ${lvCol(p, d.lvl)}${d.lvl}§7 (você: §f${getData(p).level ?? 1}§7)\n§7Local: §e${c.x}, ${c.y}, ${c.z}\n§7Distância: §f${Math.round(Math.hypot(dx, dz))} blocos§7 ao §f${compass(dx, dz)}\n§7Situação: ${w ? `§cderrotado§7, volta em §f${Math.ceil(w / 60000)} min` : "§ano covil"}\n§7Baús de tesouro: §f${d.chests.length}`;
  menu(p, `§l§4${d.name.toUpperCase()}`, body, [
    { text: on ? "§lParar de rastrear" : "§lRastrear no caminho\n§r§8Seta e distância na tela", icon: on ? "menu_no" : "menu_now", run: () => { trackLair(p, on ? null : k); say(p, on ? "§7Rastreamento desligado." : `§6[Covis] §fSiga a seta até §e${d.name}§f.`); } },
    { text: "§7« Voltar", icon: "back", run: () => openLairs(p, onBack) }]);
}
/** menu "Covis dos Chefes" */
export function openLairs(p, onBack) {
  const i = genesisInfo(), sites = lairSites(), l = p.location;
  const list = sites.map((s) => { const c = lairCenter(s); return { s, d: Math.hypot(c.x - l.x, c.z - l.z), lv: lairDef(s.k).lvl }; }).sort((a, b) => a.lv - b.lv);
  const left = lairKeys().filter((k) => !lairOf(k)).length;
  const head = i.finished ? `§7Os §f${sites.length}§7 covis estão de pé. O número colorido é o nível indicado.` : `§6Erguendo o mundo: §f${i.done}/${i.total}§7${i.paused ? " §c(pausado)" : i.now ? `\n§7Agora: §f${jobName(i.now)}` : ""}${left ? `\n§7Faltam §f${left}§7 covis.` : ""}`;
  const open = list.map(({ s, d, lv }) => ({ text: `§l${lairDef(s.k).name}\n§r${lvCol(p, lv)}Nv ${lv} §7· ${Math.round(d)} blocos${waitMs(s) ? " · §cderrotado" : ""}`, icon: "lair_" + s.k, run: () => openLair(p, s.k, onBack) }));
  if (onBack) open.push({ text: "§7« Voltar", icon: "back", run: onBack });
  if (!open.length) open.push({ text: "§lAtualizar", icon: "menu_now", run: () => openLairs(p, onBack) });   // logo ao abrir o mundo ainda não há nenhum
  menu(p, "§l§4COVIS DOS CHEFES", head, open);
}
/** 8.32: covil recomendado ao jogador: o mais forte dentro do nível dele que ainda está vivo (o mais perto em caso de empate) */
export function lairFor(p) {
  const lv = getData(p).level ?? 1, l = p.location; let best = null;
  for (const s of lairSites()) { const f = lairDef(s.k); if (f.lvl > lv + 2 || waitMs(s)) continue; const c = lairCenter(s), d = Math.hypot(c.x - l.x, c.z - l.z); if (!best || f.lvl > best.lvl || (f.lvl === best.lvl && d < best.dist)) best = { name: f.name, lvl: f.lvl, dist: d, icon: "lair_" + s.k }; }
  return best && { ...best, dist: Math.round(best.dist) };
}
export const lairCount = () => `${lairSites().length}/${lairKeys().length}`;
/** covis em texto (comando) */
export function lairsText(p) {
  for (const s of lairSites().slice().sort((a, b) => lairDef(a.k).lvl - lairDef(b.k).lvl)) { const c = lairCenter(s); say(p, `§4${lairDef(s.k).name} §7Nv ${lairDef(s.k).lvl}: §e${c.x}, ${c.y}, ${c.z} §7(${Math.round(Math.hypot(c.x - p.location.x, c.z - p.location.z))} blocos)`); }
  const i = genesisInfo(); if (!i.finished) say(p, `§7Geração do mundo: §f${i.done}/${i.total}`);
}
export const lairDistance = (k) => ringOf(lairDef(k).lvl);
export function startLairs() {
  try {
    world.afterEvents.entityDie.subscribe((ev) => {
      let k; try { const t = ev.deadEntity.getTags().find((q) => q.startsWith(TAG + "_")); k = t?.slice(TAG.length + 1); } catch { return; }
      const s = k && lairOf(k); if (!s) return; const was = typeName(ev.deadEntity.typeId), c0 = crew(k); s.dead = Date.now(); if (c0.length > 1) s.i = ((s.i ?? 0) + 1) % c0.length; saveLairs(); miss.delete(k);
      for (const p of world.getAllPlayers()) { try { const c = lairCenter(s); if (p.dimension.id === "minecraft:overworld" && Math.hypot(p.location.x - c.x, p.location.z - c.z) < 160) say(p, `§6[Covis] §f${was} caiu! §7${c0.length > 1 ? `Em 5 minutos §f${bossName(s)}§7 assume o trono.` : `${lairDef(k).name} fica vazio por 20 minutos.`}`); } catch { /* ignore */ } }
    });
  } catch { /* evento indisponível */ }
  try { world.afterEvents.playerLeave.subscribe((ev) => { track.delete(ev.playerId); for (const k of told.keys()) if (k.startsWith(ev.playerId + "|")) told.delete(k); }); } catch { /* ignore */ }
  addHudTop(trackLine);
  system.runInterval(() => { try { step(); } catch (e) { console.warn(`[Etheria] covis: ${e}`); } }, 40);
}

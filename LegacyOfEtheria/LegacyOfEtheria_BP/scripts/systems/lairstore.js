// systems/lairstore.js - 8.32: registro dos COVIS dos chefes já erguidos no mundo (só dados; sem dependências, para o worldgen, as arenas e as
// cidades poderem consultar sem importação circular). Um covil = {k: chave, x, y, z: origem, t: locais tentados, fl: desnível, dead: hora da última morte}.
import { world } from "@minecraft/server";
import { LAIRS } from "../data/lairs.gen.js";

const KEY = "etheria:lairs";
let S = null;
function load() {
  if (S) return S;
  try { const r = JSON.parse(world.getDynamicProperty(KEY) ?? "[]"); S = Array.isArray(r) ? r.filter((s) => LAIRS["lair_" + s.k]) : []; } catch { S = []; }
  return S;
}
export function saveLairs() { try { world.setDynamicProperty(KEY, JSON.stringify(load())); } catch { /* ignore */ } }
export const lairSites = () => load();
export const lairDef = (k) => LAIRS["lair_" + k];
export const lairKeys = () => Object.keys(LAIRS).map((k) => k.slice(5));
export const lairOf = (k) => load().find((s) => s.k === k);
/** centro do piso do covil */
export function lairCenter(s) { const d = lairDef(s.k); return { x: s.x + (d.size[0] >> 1), y: s.y + d.floor + 1, z: s.z + (d.size[2] >> 1) }; }
export function addLair(s) { const l = load(), i = l.findIndex((q) => q.k === s.k); if (i >= 0) l[i] = s; else l.push(s); saveLairs(); }
/** a caixa (x0, z0, sx, sz) com folga `pad` encosta em algum covil? devolve o covil */
export function lairOverlap(x0, z0, sx, sz, pad = 0) {
  return load().find((s) => { const d = lairDef(s.k).size; return x0 - pad < s.x + d[0] && s.x < x0 + sx + pad && z0 - pad < s.z + d[2] && s.z < z0 + sz + pad; });
}
/** posição dentro de um covil (blocos protegidos contra o Predador / super voo) */
export function inLair(x, y, z) {
  return load().find((s) => { const d = lairDef(s.k).size; return x >= s.x && x < s.x + d[0] && z >= s.z && z < s.z + d[2] && y >= s.y && y < s.y + d[1]; });
}
export const __resetLairs = () => { S = null; };

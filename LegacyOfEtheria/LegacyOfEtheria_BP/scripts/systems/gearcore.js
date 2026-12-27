// systems/gearcore.js - 8.31: leitura/escrita do EP, do grau e das gravações NO ITEM (sem depender de outros sistemas: usado por stats.js e items.js).
// Fica na propriedade dinâmica "etheria:evo" do item: { e: EP, g: { gravação: nível }, c: [núcleos], o: dono, t: gravações da Transcendência }.
// Item novo (sem a propriedade) já nasce com o EP inicial da raridade e as gravações de fábrica.
import { ITEMS } from "../data/items.gen.js";
import { GRADES, START_EP, STAGES, STAGE_ATK, STAGE_DEF, STAGE_HP, GRAVINGS, FACTORY, CORES, gravCol } from "../data/gravings.js";

export const EVO = "etheria:evo";
export const EVO_KINDS = new Set(["weapon", "armor", "accessory"]);
export const gradeOf = (ep) => { let g = 0; for (let i = 1; i < GRADES.length; i++) if (ep >= GRADES[i].ep) g = i; return g; };
const clean = (o, inf) => {
  const g = {}; for (const [k, v] of Object.entries(o.g ?? {})) if (GRAVINGS[k] && v > 0) g[k] = Math.min(GRAVINGS[k].max, v | 0);
  return { e: Number.isFinite(o.e) ? o.e : START_EP[inf.rarity] ?? 2500, g, c: (o.c ?? []).filter((x) => CORES[x]).slice(0, 3), o: o.o, t: o.t | 0 };
};
/** evolução gravada no item (ou a inicial dele). null = item que não evolui */
export function evoOf(item, inf = item && ITEMS[item.typeId]) {
  if (!item || !inf || !EVO_KINDS.has(inf.kind)) return null;
  let raw; try { raw = item.getDynamicProperty(EVO); } catch { /* sem propriedades */ }
  if (typeof raw === "string") { try { return { ...clean(JSON.parse(raw), inf), saved: true }; } catch { /* estragado: volta ao inicial */ } }
  return clean({ g: FACTORY[inf.id] }, inf);
}
export function writeEvo(item, evo) {
  const o = { e: Math.round(evo.e), g: evo.g }; if (evo.c?.length) o.c = evo.c; if (evo.o) o.o = evo.o; if (evo.t) o.t = evo.t;
  try { item.setDynamicProperty(EVO, JSON.stringify(o)); return true; } catch { return false; }
}
/** vale para este item? (slot da gravação x tipo do item) */
export function fits(id, inf) {
  const s = GRAVINGS[id]?.slot; if (!s || !inf) return false;
  if (s === "any") return true;
  if (s === "w") return inf.kind === "weapon";
  if (s === "s") return inf.kind === "weapon" && ["staff", "tome"].includes(inf.wtype);
  if (s === "h") return inf.kind === "armor" && inf.slot === "Head";
  return inf.kind === "armor" || inf.kind === "accessory";
}
/** atributos que a evolução soma ao dono */
export function evoStats(inf, evo, ownerId) {
  const out = {}, add = (o, k = 1) => { for (const [a, v] of Object.entries(o ?? {})) out[a] = (out[a] ?? 0) + v * k; };
  if (!evo) return out;
  const start = START_EP[inf.rarity] ?? 0;
  STAGES.forEach((ep, i) => { if (evo.e < ep || start >= ep) return; if (inf.kind === "weapon") add({ atk: STAGE_ATK[i] }); else if (inf.kind === "armor") add({ defense: STAGE_DEF[i], hp: STAGE_HP[i] }); else add({ hp: STAGE_HP[i] }); });
  for (const [id, lv] of Object.entries(evo.g)) { const G = GRAVINGS[id]; add(inf.kind === "weapon" ? G.stats : G.astats ?? G.stats, lv); }
  for (const c of evo.c) add(CORES[c].stats);
  if (evo.g.tsukumogami && evo.o) add({ atk: (inf.stats?.atk ?? 0) * (evo.o === ownerId ? 0.15 : -0.6) });   // Tsukumogami: só o dono usa todo o potencial
  return out;
}
const num = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const epText = num;
/** linhas da descrição do item (grau, EP, gravações, núcleos) */
export function evoLore(item, inf) {
  const evo = evoOf(item, inf); if (!evo) return [];
  const gr = gradeOf(evo.e), names = Object.entries(evo.g);
  if (!evo.saved && !gr && !names.length) return [];
  const nx = GRADES[gr + 1], out = [`${GRADES[gr].col}${gr ? `◆ Grau ${GRADES[gr].name}` : "◇ Sem grau"} §8• §7${num(evo.e)}${nx ? `/${num(nx.ep)}` : ""} EP`];
  for (const [id, lv] of names) out.push(`${gravCol(id)}✧ ${GRAVINGS[id].name}${GRAVINGS[id].max > 1 ? " " + "I".repeat(lv) : ""}`);
  if (evo.c.length) out.push("§7Núcleos: " + evo.c.map((c) => CORES[c].col + CORES[c].name).join("§7, "));
  return out;
}

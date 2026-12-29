// systems/ui/evomenus.js - 8.31: telas de RESISTÊNCIAS E ANULAÇÕES e do EQUIPAMENTO QUE EVOLUI (grau, EP, gravações, núcleos).
import { menu } from "./forms.js";
import { getData, markDirty, saveNow } from "../../core/db.js";
import { bar, say, playSound, countItem, removeItem } from "../../core/utils.js";
import { SOUNDS } from "../../config.js";
import { ITEMS } from "../../data/items.gen.js";
import { resRows, resCount } from "../resistances.js";
import { RESIST, RES_LEVELS, NULL_MULT } from "../../data/resistances.js";
import { GRADES, GRAVINGS, CORES, INSCRIBE, REMOVE, POOL_NAME, gravCol, slotsOf } from "../../data/gravings.js";
import { evoOf, writeEvo, gradeOf, fits, epText } from "../gearcore.js";
import { worn, flushEp, epRate } from "../gearevo.js";
import { ensureLore, nameOf } from "../items.js";
import { applyDerivedStats } from "../stats.js";
import { checkAchievements } from "../achievements.js";

const back = (fn) => ({ text: "§7« Voltar", icon: "back", run: fn });
// ------------------------------------------------------------------ resistências
export function openResist(p, onBack) {
  const d = getData(p), rows = resRows(d), n = resCount(d);
  const L = [`§fResistências: §a${n.r}§7/22   §fAnulações: §d${n.n}§7/22`,
    "§7Aprende-se apanhando: cada golpe daquele tipo soma pontos.", "§a● Resistência§7: só o golpe maior que metade da sua vida atual machuca, e pela metade.", "§d◆ Anulação§7: esse tipo de dano é zerado.",
    "§8Inimigos de classe S ou maior reduzem as suas defesas.", "§8Magia e habilidade de outro jogador não são cortadas: só barreira segura.", ""];
  for (const lv of ["easy", "mid", "hard"]) { L.push(`§e§l${RES_LEVELS[lv].name}`); for (const r of rows) if (r.def.lv === lv) L.push(r.line); L.push(""); }
  menu(p, "§l§6RESISTÊNCIAS", L.join("\n"), [
    { text: "§lComo aprender cada uma", icon: "menu_skills", run: () => menu(p, "§l§6COMO APRENDER", rows.map((r) => `${r.def.col}${RESIST[r.id].name}\n §7${r.def.src} §8· ${RES_LEVELS[r.def.lv].pts} pontos, depois ${RES_LEVELS[r.def.lv].pts * NULL_MULT} para anular`).join("\n"), [back(() => openResist(p, onBack))]) },
    back(onBack ?? (() => {})),
  ]);
}

// ------------------------------------------------------------------ equipamento
const SLOT = { Mainhand: "Mão", Offhand: "Acessório", Head: "Cabeça", Chest: "Peito", Legs: "Pernas", Feet: "Pés" };
const matName = (id) => ITEMS[id]?.name ?? id;
const lvTxt = (id, lv) => (GRAVINGS[id].max > 1 ? " " + "I".repeat(lv) : "");
function save(p, slot, item, evo) { writeEvo(item, evo); ensureLore(item); try { p.getComponent("minecraft:equippable").setEquipment(slot, item); } catch { return false; } applyDerivedStats(p); saveNow(p); try { checkAchievements(p); } catch { /* ignore */ } return true; }
/** a peça ainda é a mesma? (o menu pode ficar aberto enquanto o jogador troca de item) */
function cur(p, slot, id) { const w = worn(p).find((x) => x.slot === slot); return w && w.item.typeId === id ? w : null; }
const lost = (p) => say(p, "§cA peça não está mais equipada.");

export function openGear(p, onBack) {
  flushEp(p, true);
  const list = worn(p);
  const b = list.map((w) => { const g = gradeOf(w.evo.e), nx = GRADES[g + 1]; return { text: `§l${w.inf.name}\n§r§8${SLOT[w.slot]} · ${g ? "Grau " + GRADES[g].name : "sem grau"} · ${epText(w.evo.e)}${nx ? "/" + epText(nx.ep) : ""} EP`, icon: `textures/items/etheria_${w.item.typeId.slice(8)}`, run: () => openPiece(p, w.slot, w.item.typeId, onBack) }; });
  b.push(back(onBack ?? (() => {})));
  menu(p, "§l§6EQUIPAMENTO", ["§7Cada inimigo derrotado dá §eEP§7 ao que você está usando (arma: tudo; armadura e acessório: metade).",
    `§bÚnico §7${epText(GRADES[1].ep)} EP  §6Lendário §7${epText(GRADES[2].ep)}  §dDivino §7${epText(GRADES[3].ep)}`, "§7Ao subir de grau o item pode ganhar uma gravação sozinho.", list.length ? "" : "\n§cNenhuma arma, armadura ou acessório Etheria em uso."].join("\n"), b);
}
export function openPiece(p, slot, id, onBack) {
  const w = cur(p, slot, id); if (!w) { lost(p); return openGear(p, onBack); }
  const { evo, inf } = w, g = gradeOf(evo.e), nx = GRADES[g + 1], n = Object.keys(evo.g).length, cap = slotsOf(g, evo.g);
  const L = [nameOf(id), `${GRADES[g].col}${g ? "◆ Grau " + GRADES[g].name : "◇ Sem grau"}`, nx ? `${bar(evo.e, nx.ep, 14, "§e")} §f${epText(evo.e)}§7/${epText(nx.ep)} EP` : `§f${epText(evo.e)} EP`, `§7Ganho de EP: §f${Math.round(epRate(evo) * (slot === "Mainhand" ? 100 : 50))}%`, "", `§6Gravações §7(${n}/${cap})`];
  if (!n) L.push("§8nenhuma");
  for (const [k, lv] of Object.entries(evo.g)) L.push(`${gravCol(k)}✧ ${GRAVINGS[k].name}${lvTxt(k, lv)}\n §7${GRAVINGS[k].desc}`);
  if (evo.g.slotting) L.push(`§7Núcleos: §f${evo.c.length}/${evo.g.slotting}${evo.c.length ? " §8· " + evo.c.map((c) => CORES[c].col + CORES[c].name).join("§8, ") : ""}`);
  const b = [];
  if (evo.g.sealing) L.push("", "§cMaldição do Selamento: nada pode ser posto ou tirado.");
  else {
    if (n < cap || Object.keys(GRAVINGS).some((k) => evo.g[k] && evo.g[k] < GRAVINGS[k].max)) b.push({ text: "§l§2Gravar\n§r§8escolha a gravação", icon: "menu_skills", run: () => openInscribe(p, slot, id, onBack) });
    if (evo.g.slotting && evo.c.length < evo.g.slotting) b.push({ text: "§l§1Inserir núcleo elemental", icon: "textures/items/etheria_storm_core", run: () => openCores(p, slot, id, onBack) });
    if (n) b.push({ text: "§l§4Remover gravação", icon: "menu_status", run: () => openRemove(p, slot, id, onBack) });
  }
  b.push(back(() => openGear(p, onBack)));
  menu(p, "§l§6" + inf.name.toUpperCase(), L.join("\n"), b);
}
const poolOf = (k) => GRAVINGS[k].pool.find((x) => INSCRIBE[x]);
/** por que não dá para gravar agora (null = pode) */
export function inscribeLock(p, evo, inf, k) {
  const I = INSCRIBE[poolOf(k)], d = getData(p), g = gradeOf(evo.e); if (!I || !fits(k, inf)) return "não vale para este item";
  if (evo.g.sealing) return "item selado"; if ((evo.g[k] ?? 0) >= GRAVINGS[k].max) return "nível máximo";
  if (!evo.g[k] && Object.keys(evo.g).length >= slotsOf(g, evo.g)) return "sem espaço";
  if (g < I.grade) return `requer Grau ${GRADES[I.grade].name}`;
  if ((d.coins ?? 0) < I.coins) return `${I.coins} moedas`;
  for (const [m, q] of I.mats) if (countItem(p, m) < q) return `${q}x ${matName(m)}`;
  return null;
}
export function inscribe(p, slot, id, k) {
  const w = cur(p, slot, id); if (!w) return "A peça não está mais equipada.";
  const why = inscribeLock(p, w.evo, w.inf, k); if (why) return `Não dá para gravar: ${why}.`;
  const I = INSCRIBE[poolOf(k)], d = getData(p); d.coins -= I.coins; for (const [m, q] of I.mats) removeItem(p, m, q); markDirty(p);
  w.evo.g[k] = (w.evo.g[k] ?? 0) + 1; (d.gear ??= { best: 0, grav: 0, curse: 0 }).grav++;
  if (!save(p, slot, w.item, w.evo)) return "Não foi possível gravar.";
  playSound(p, SOUNDS.forge, 1, 1.2); return null;
}
function openInscribe(p, slot, id, onBack) {
  const w = cur(p, slot, id); if (!w) { lost(p); return openGear(p, onBack); }
  const ks = Object.keys(GRAVINGS).filter((k) => poolOf(k) && fits(k, w.inf) && (w.evo.g[k] ?? 0) < GRAVINGS[k].max);
  const b = ks.map((k) => { const why = inscribeLock(p, w.evo, w.inf, k), I = INSCRIBE[poolOf(k)]; return { text: `${gravCol(k)}§l${GRAVINGS[k].name}${lvTxt(k, (w.evo.g[k] ?? 0) + 1)}\n§r${why ? "§4" + why : "§2" + I.coins + " moedas + " + I.mats.map(([m, q]) => `${q}x ${matName(m)}`).join(", ")}`, run: () => {
    menu(p, "§l§6GRAVAR", `${gravCol(k)}${GRAVINGS[k].name} §8(${POOL_NAME[poolOf(k)]})\n§7${GRAVINGS[k].desc}\n\n§7Custo: §f${I.coins} moedas§7, §f${I.mats.map(([m, q]) => `${q}x ${matName(m)}`).join(", ")}${I.grade ? `\n§7Grau mínimo do item: §f${GRADES[I.grade].name}` : ""}${why ? `\n\n§cFalta: ${why}` : ""}`,
      [...(why ? [] : [{ text: "§2§lGravar agora", run: () => { const r = inscribe(p, slot, id, k); say(p, r ? `§c${r}` : `§a${GRAVINGS[k].name} §7gravada em ${nameOf(id)}§7.`); openPiece(p, slot, id, onBack); } }]), back(() => openInscribe(p, slot, id, onBack))]); } }; });
  b.push(back(() => openPiece(p, slot, id, onBack)));
  menu(p, "§l§6GRAVAR", "§7Gravações que servem neste item. As comuns não pedem grau; incomuns e bênçãos pedem Único, raras Lendário e épicas Divino.", b);
}
export function insertCore(p, slot, id, c) {
  const w = cur(p, slot, id); if (!w) return "A peça não está mais equipada.";
  if (w.evo.g.sealing || w.evo.c.length >= (w.evo.g.slotting ?? 0)) return "Sem encaixe livre.";
  if (countItem(p, CORES[c].item) < 1) return `Requer 1x ${matName(CORES[c].item)}.`;
  removeItem(p, CORES[c].item, 1); w.evo.c.push(c); if (!save(p, slot, w.item, w.evo)) return "Não foi possível inserir.";
  playSound(p, SOUNDS.forge, 1, 1.4); return null;
}
function openCores(p, slot, id, onBack) {
  const b = Object.entries(CORES).map(([c, C]) => ({ text: `${C.col}§l${C.name}\n§r§8${matName(C.item)} · você tem ${countItem(p, C.item)}`, icon: `textures/items/etheria_${C.item.slice(8)}`, run: () => { const r = insertCore(p, slot, id, c); say(p, r ? `§c${r}` : `§aNúcleo de ${C.name} inserido.`); openPiece(p, slot, id, onBack); } }));
  b.push(back(() => openPiece(p, slot, id, onBack)));
  menu(p, "§l§1NÚCLEOS", "§7Cada núcleo soma +18% de dano do elemento e um efeito no golpe. O núcleo é gasto.", b);
}
export function removeGraving(p, slot, id, k) {
  const w = cur(p, slot, id); if (!w || !w.evo.g[k]) return "A gravação não está mais lá.";
  if (w.evo.g.sealing) return "Item selado: nada pode ser tirado.";
  const curse = GRAVINGS[k].pool[0] === "curse", cost = curse ? REMOVE.curse : REMOVE, d = getData(p);
  if ((d.coins ?? 0) < cost.coins) return `Requer ${cost.coins} moedas.`; for (const [m, q] of cost.mats ?? []) if (countItem(p, m) < q) return `Requer ${q}x ${matName(m)}.`;
  d.coins -= cost.coins; for (const [m, q] of cost.mats ?? []) removeItem(p, m, q); markDirty(p);
  delete w.evo.g[k]; if (k === "slotting") w.evo.c = []; if (!save(p, slot, w.item, w.evo)) return "Não foi possível remover.";
  playSound(p, SOUNDS.forge, 0.8, 0.8); return null;
}
function openRemove(p, slot, id, onBack) {
  const w = cur(p, slot, id); if (!w) { lost(p); return openGear(p, onBack); }
  const b = Object.keys(w.evo.g).map((k) => { const c = GRAVINGS[k].pool[0] === "curse" ? REMOVE.curse : REMOVE; return { text: `${gravCol(k)}§l${GRAVINGS[k].name}\n§r§8${c.coins} moedas${c.mats ? " + " + c.mats.map(([m, q]) => `${q}x ${matName(m)}`).join(", ") : ""}`, run: () => { const r = removeGraving(p, slot, id, k); say(p, r ? `§c${r}` : `§a${GRAVINGS[k].name} removida.`); openPiece(p, slot, id, onBack); } }; });
  b.push(back(() => openPiece(p, slot, id, onBack)));
  menu(p, "§l§4REMOVER", "§7A gravação removida se perde. Núcleos somem junto com a Inserção.", b);
}

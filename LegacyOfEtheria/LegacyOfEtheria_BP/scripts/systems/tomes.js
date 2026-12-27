// systems/tomes.js - 8.31: leitura dos tomos (data/tomes.js) e sorteio deles nos baús colocados por script (os das estruturas nativas estão nas loot tables, tools/tomes.py)
import { system, ItemStack } from "@minecraft/server";
import { getData, markDirty, bumpStat, saveNow } from "../core/db.js";
import { checkAchievements } from "./achievements.js";
import { playSound, removeItem } from "../core/utils.js";
import { SOUNDS } from "../config.js";
import { SKILLS } from "../data/skills.js";
import { TOMES, TOME_BY_ID, TOME_LOOT, TOME_AHEAD } from "../data/tomes.js";
import { grantSkill, hasSkill } from "./skills.js";
import { applyDerivedStats } from "./stats.js";
import { fxCtx } from "./guiafx.js";
import { KIT } from "./tensuramagic.js";

/** o que o tomo ainda pode ensinar a este jogador: {open: alcança agora, later: falta nível} */
export function tomePool(d, t) {
  const left = t.pool.map((id) => SKILLS[id]).filter((s) => s && !hasSkill(d, s.id));
  return { open: left.filter((s) => s.level <= d.level + TOME_AHEAD), later: left.filter((s) => s.level > d.level + TOME_AHEAD).sort((a, b) => a.level - b.level) };
}
/** Usa 1 tomo. Só gasta o item quando ensina alguma coisa. */
export function readTome(player, id) {
  const t = TOME_BY_ID[id], d = getData(player); if (!t) return { ok: false, msg: "Esse tomo está em branco." };
  const { open, later } = tomePool(d, t);
  if (!open.length) return { ok: false, msg: later.length ? `Você ainda não entende este tomo. A próxima magia dele abre no nível ${later[0].level - TOME_AHEAD}.` : `Você já aprendeu tudo o que o ${t.name} ensina. Dá para vendê-lo a um comerciante.` };
  if (!removeItem(player, id, 1)) return { ok: false, msg: "Você não tem esse item." };
  const sk = open[Math.floor(Math.random() * open.length)];
  grantSkill(player, sk.id); d.tomes = (d.tomes ?? 0) + 1; if (/manual/.test(id)) bumpStat(player, "manuals");
  applyDerivedStats(player); markDirty(player); try { checkAchievements(player); } catch { /* ignore */ } saveNow(player);
  playSound(player, "item.book.page_turn", 1, 0.8); playSound(player, SOUNDS.learn, 1, 1); pageFx(player, sk);
  return { ok: true, msg: `Você leu o ${t.name} e aprendeu ${sk.name}!` };
}
/** páginas de luz subindo em volta de quem lê */
function pageFx(player, sk) {
  try {
    const h = fxCtx(player, sk), K = KIT; if (!h) return; const p = player.location;
    K.tE(h, "ring", { x: p.x, y: p.y + 0.1, z: p.z }, { r: 1, g: 0.9, b: 0.6, r2: 0.6, g2: 0.5, b2: 1, a: 0.8, life: 0.9, s0: 0.6, s1: 4.5 }, 1);
    for (let i = 0; i < 3; i++) system.runTimeout(() => { try { K.tE(h, "shell", { x: p.x, y: p.y + 0.4 + i * 0.5, z: p.z }, { r: 1, g: 0.95, b: 0.75, r2: 0.7, g2: 0.55, b2: 1, a: 0.95, life: 1.1, r0: 1.5, r1: 0.8, b0: 90, b1: 90, sw: 300, rise: 1.2, rj: 0.1, size: 0.24, rr: 1 }, 10); } catch { /* ignore */ } }, i * 5);
  } catch { /* só visual */ }
}
const pick = (w) => { let x = Math.random() * Object.values(w).reduce((a, b) => a + b, 0); for (const [k, v] of Object.entries(w)) if ((x -= v) <= 0) return k; return ""; };
/** baús postos por script: key = estrutura (a torre arcana usa a tabela das Torres de Mago), tier = 1..3 */
export function rollTomes(inv, key, tier) {
  const L = TOME_LOOT[/torre/.test(key) ? "torre" : tier]; if (!inv || !L || Math.random() > L.chance) return 0;
  let n = L.rolls[0] + Math.floor(Math.random() * (L.rolls[1] - L.rolls[0] + 1)), ok = 0;
  while (n-- > 0) { const id = pick(L.w); if (id) { try { inv.addItem(new ItemStack("etheria:" + id, 1)); ok++; } catch { /* ignore */ } } }
  return ok;
}
/** chefes: chance de 30% de um tomo por jogador, melhor conforme a vida do chefe */
export function bossTome(hp) {
  if (Math.random() > 0.3) return null;
  return "etheria:" + pick(hp >= 6000 ? { magic_tome_adv: 4, magic_tome_rare: 4, magic_tome_epic: 3, battlewill_manual: 2 } : hp >= 1500 ? { magic_tome_basic: 3, magic_tome_adv: 5, magic_tome_rare: 2, battlewill_manual: 3 } : { magic_tome_basic: 6, magic_tome_adv: 2, battlewill_manual: 2 });
}
export { TOMES };

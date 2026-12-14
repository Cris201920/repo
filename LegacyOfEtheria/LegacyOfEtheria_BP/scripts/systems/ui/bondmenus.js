// systems/ui/bondmenus.js - 10.x: menu "Nomeação e Pactos" (Relógio > Nomeação e Pactos, ou !nomear sem argumentos).
// Só monta telas: as regras ficam em systems/naming.js, systems/soulcorridor.js e systems/demonsummon.js.
import { ModalFormData } from "@minecraft/server-ui";
import { NAMING, SOUL } from "../../config.js";
import { getData } from "../../core/db.js";
import { say, healthComp } from "../../core/utils.js";
import { menu, show } from "./forms.js";
import { canName, costFor, maxNamed, activeNamed, nearbyPlayers, nearbyMobs, requestPlayerNaming, nameMob, mobRefusal, exhaustedFor } from "../naming.js";
import { openSoul } from "../soulcorridor.js";
import { openRitual } from "../demonsummon.js";

const secs = (ms) => `${Math.ceil(ms / 1000)}s`;
export function openBonds(player, back) {
  const d = getData(player), why = canName(player), ex = exhaustedFor(player);
  const body = [
    `§7Nomeados: §f${activeNamed(d)}/${maxNamed(d)}§7 · Recarga: §f${(d.nameCd ?? 0) > Date.now() ? secs(d.nameCd - Date.now()) : "pronta"}`,
    ex > 0 ? `§cEsgotado por ${secs(ex)} (sem regeneração de mana, fraqueza e lentidão).` : "",
    d.givenName ? `§7Seu nome: §e${d.givenName}${d.namedBy ? `§7 (por ${d.namedBy.name})` : ""}` : "",
    why ? `§c${why}` : "§aVocê pode nomear agora.",
    "", "§8Regras provisórias (config.js NAMING/SOUL/DEMONS).",
  ].filter(Boolean).join("\n");
  menu(player, "§l§dNOMEAÇÃO E PACTOS", body, [
    { text: "§lNomear jogador\n§r§7o amigo aceita ou recusa", icon: "menu_race", run: () => pickPlayer(player, () => openBonds(player, back)) },
    { text: "§lNomear criatura\n§r§7pet, mob dócil ou monstro submisso", icon: "menu_race", run: () => pickMob(player, () => openBonds(player, back)) },
    { text: "§lCorredor da Alma\n§r§7teleporte, sussurro, vínculos", icon: "menu_quests", run: () => openSoul(player, () => openBonds(player, back)) },
    { text: "§l§4Ritual de Invocação\n§r§7demônios, contratos e Primordiais", icon: "menu_class", run: () => openRitual(player, () => openBonds(player, back)) },
    { text: "§lRegras da Nomeação", icon: "menu_status", run: () => rules(player, () => openBonds(player, back)) },
    ...(back ? [{ text: "§7« Voltar", icon: "back", run: back }] : []),
  ], "world");
}
function askName(player, label, cb) {
  show(player, new ModalFormData().title("§l§dNOMEAR").textField(`§7Nome para §f${label}§7 (até ${NAMING.nameMax} letras):`, "ex.: Benimaru"), (r) => cb(r.formValues?.[0]));
}
function pickPlayer(player, back) {
  const list = nearbyPlayers(player); const d = getData(player);
  if (!list.length) return say(player, `§d[Nomeação] §7Nenhum jogador a até ${NAMING.range} blocos.`);
  menu(player, "§l§dNOMEAR JOGADOR", "§7O alvo recebe um pedido e decide. Nada é gasto se ele recusar.", [
    ...list.map((o) => { const t = getData(o); return { text: `§l${o.name}\n§r${t.namedBy ? `§7já vinculado (${t.namedBy.name})` : `§7nv ${t.level} · custo ~§b${costFor(d, t.level ?? 1)}`}`, icon: "menu_race", run: () => askName(player, o.name, (n) => requestPlayerNaming(player, o, n)) }; }),
    { text: "§7« Voltar", icon: "back", run: back },
  ], "world");
}
function pickMob(player, back) {
  const list = nearbyMobs(player); const d = getData(player);
  if (!list.length) return say(player, "§d[Nomeação] §7Nenhuma criatura perto (até 12 blocos).");
  menu(player, "§l§dNOMEAR CRIATURA", "§7Monstros do addon precisam estar submissos (pouca vida). Pets, animais e demônios de pacto aceitam.", [
    ...list.map((e) => { const r = mobRefusal(player, e), mx = healthComp(e)?.effectiveMax ?? 20; let nm = e.typeId.split(":")[1]; try { if (e.nameTag) nm = e.nameTag.split("\n")[0]; } catch { /* ignore */ }
      return { text: `§l${nm}\n§r${r ? "§c" + r.slice(0, 40) : `§7custo ~§b${costFor(d, Math.round(mx / 10), NAMING.mobCostMult)}`}`, icon: "menu_race", run: () => askName(player, nm, (n) => nameMob(player, e, n)) }; }),
    { text: "§7« Voltar", icon: "back", run: back },
  ], "world");
}
function rules(player, back) {
  menu(player, "§l§dREGRAS DA NOMEAÇÃO", [
    `§7Quem nomeia: nível ${NAMING.minLevel}+${NAMING.lordFree ? " (Lord Demônio e Slime: qualquer nível)" : ""}, mana mínima ${NAMING.minMana}.`,
    `§7Custo: maior entre ${NAMING.costBase} + ${NAMING.costPerLevel}×nível do alvo e ${Math.round(NAMING.costFrac * 100)}% da mana atual.`,
    `§7Esgotamento: ${NAMING.exhaustBaseSec}s + ${NAMING.exhaustPerLevelSec}s por nível do alvo (máx. ${Math.round(NAMING.exhaustMaxSec / 60)} min).`,
    `§7Limite: ${NAMING.maxBase} + 1 a cada ${NAMING.maxPerLevels} níveis. Recarga: ${Math.round(NAMING.cooldownSec / 60)} min.`,
    `§7Nomeado: +${NAMING.bonusAttr} atributos, +${NAMING.bonusSkill} habilidades, até +${NAMING.bonusLevels} nível, evolução de raça se o nível permitir.`,
    `§7Corredor da Alma: ${Math.round(SOUL.shareMana * 100)}% da regeneração de mana do parceiro, +${SOUL.hpFlow} vida a cada ${SOUL.every / 20}s, bênção de até +${SOUL.blessMax}.`,
    "§8Base: docs/tensura_pesquisa.md — regras de memória, marcadas como provisórias.",
  ].join("\n"), [{ text: "§7« Voltar", icon: "back", run: back }], "world");
}

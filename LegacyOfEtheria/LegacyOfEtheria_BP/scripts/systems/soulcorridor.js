// systems/soulcorridor.js - 10.x: CORREDOR DA ALMA (vínculo nomeador <-> nomeado). Detalhes canônicos [incerto] (docs/tensura_pesquisa.md §3.5):
// aqui é uma regra de jogo PROVISÓRIA (config.js -> SOUL).
// Laço leve a cada SOUL.every ticks (2 s); jogador sem vínculo, sem efeito persistente e sem criatura nomeada sai na 1ª linha (sem custo fora de uso).
//  - Fluxo: cada parceiro online (mesma dimensão, até SOUL.maxDist) recebe SOUL.shareMana da regeneração de mana do outro e SOUL.hpFlow de vida
//    quando o outro está acima de 50%.
//  - Bênção: o nomeado ganha +floor(nívelDoNomeador/20) em Força/Defesa/Inteligência/Agilidade (máx. SOUL.blessMax), buff de 3 s renovado.
//  - Teleporte até o parceiro (recarga e mana), sussurro (!sussurro), linha na HUD com a vida do parceiro.
//  - Também reaplica os efeitos persistentes (esgotamento da Nomeação, marca do demônio, preço de pacto) e traz as criaturas nomeadas para perto.
import { world, system } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { SOUL, NAMING } from "../config.js";
import { getData, markDirty } from "../core/db.js";
import { on, EV } from "../core/bus.js";
import { say, isValid, dist, healthComp, heal } from "../core/utils.js";
import { getStats } from "./stats.js";
import { addBuff } from "./effects.js";
import { addHudLine } from "./hudhooks.js";
import { partners, applyPersist, breakBond, applyMobBond } from "./naming.js";
import { show, menu } from "./ui/forms.js";
import { ctx, streak, mote } from "./fxlib.js";

const P = "§d[Corredor da Alma] §7";
let loops = 0;
const hpFrac = (p) => { const h = healthComp(p); return h ? h.currentValue / Math.max(1, h.effectiveMax) : 1; };
const sameRoom = (a, b) => { try { return a.dimension.id === b.dimension.id && (!SOUL.maxDist || dist(a.location, b.location) <= SOUL.maxDist); } catch { return false; } };
export const blessOf = (namerLevel) => Math.min(SOUL.blessMax, Math.floor((namerLevel ?? 1) / 20) * SOUL.blessPer20);

function tickPlayer(p) {
  const d = getData(p);
  if (!d.namedBy && !d.named?.length && !d.persist?.length) return;   // sem vínculo: nada a fazer
  if (d.persist?.length) applyPersist(p, d);
  if (!d.namedBy && !d.named?.length) return;
  const s = getStats(p);
  for (const { player: o, role } of partners(p)) {
    if (!isValid(o) || !sameRoom(p, o)) continue;
    const so = getStats(o), od = getData(o);
    const gain = so.manaRegen * (SOUL.every / 20) * SOUL.shareMana;
    if (gain > 0 && d.mana < s.maxMana) { d.mana = Math.min(s.maxMana, d.mana + gain); markDirty(p); }
    if (SOUL.hpFlow > 0 && hpFrac(o) > 0.5 && hpFrac(p) < 1) heal(p, SOUL.hpFlow);
    if (role === "namer") {   // p é o nomeado: bênção do nomeador
      const b = blessOf(od.level);
      if (b > 0) addBuff(p, "soul_blessing", 3, { name: "Bênção do Nome", stats: { strength: b, defense: b, intelligence: b, agility: b } });
    }
    if (loops % 5 === 0) thread(p, o);
  }
  if (loops % 5 === 0) for (const x of d.named ?? []) if (x.kind === "entity") followMob(p, x);
}
/** fio fino de luz entre os dois (a cada 10 s, só no nível de efeitos de quem vê) */
function thread(a, b) {
  try {
    const c = ctx(a); if (c.k <= 0) return;
    const A = { x: a.location.x, y: a.location.y + 1, z: a.location.z }, B = { x: b.location.x, y: b.location.y + 1, z: b.location.z };
    if (dist(A, B) > 24) return;
    streak(c, A, B, { col: "violet", w: 0.05, life: 0.6, a: 0.5 });
    mote(c, A, { col: "pink", size: 0.18, life: 0.6, tile: 21 });
  } catch { /* ignore */ }
}
/** criatura nomeada: segue o dono e mantém nome/aliança */
function followMob(p, x) {
  let e; try { e = world.getEntity(x.id); } catch { return; }
  if (!e || !isValid(e)) return;
  try {
    if (e.dimension.id === p.dimension.id && dist(e.location, p.location) > NAMING.mobFollow) {
      const v = p.getViewDirection(); e.teleport({ x: p.location.x - v.x * 2, y: p.location.y + 0.2, z: p.location.z - v.z * 2 }, { dimension: p.dimension });
    }
    if (!e.hasTag("etheria_named")) applyMobBond(e, p, x.givenName);
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------- ações
export function soulTeleport(player, targetName) {
  const d = getData(player), list = partners(player);
  if (!list.length) return say(player, `${P}§cNenhum parceiro de alma online.`);
  const t = (targetName && list.find((x) => x.player.name.toLowerCase().startsWith(String(targetName).toLowerCase()))) ?? list[0];
  const left = (d.soulTpCd ?? 0) - Date.now();
  if (left > 0) return say(player, `${P}§cO corredor ainda se reestabiliza (${Math.ceil(left / 1000)}s).`);
  if ((d.mana ?? 0) < SOUL.tpMana) return say(player, `${P}§cMana insuficiente (${SOUL.tpMana}).`);
  try { const l = t.player.location; player.teleport({ x: l.x + 1, y: l.y, z: l.z + 1 }, { dimension: t.player.dimension, checkForBlocks: false }); }
  catch { return say(player, `${P}§cNão foi possível atravessar agora.`); }
  d.mana -= SOUL.tpMana; d.soulTpCd = Date.now() + SOUL.tpCooldownSec * 1000; markDirty(player);
  say(player, `${P}Você atravessou o corredor até §f${t.player.name}§7.`); say(t.player, `${P}§f${player.name}§7 chegou pelo Corredor da Alma.`);
  return true;
}
/** mensagem privada para todos os parceiros online (ou um, se o texto começar com @nome) */
export function whisper(player, text) {
  let msg = String(text ?? "").replace(/§./g, "").trim().slice(0, 200); if (!msg) return say(player, `${P}Escreva a mensagem em Relógio > Comandos > Sussurro da Alma (comece com @nome para escolher quem ouve)`);
  let list = partners(player);
  const m = msg.match(/^@(\S+)\s+(.*)$/); if (m) { list = list.filter((x) => x.player.name.toLowerCase().startsWith(m[1].toLowerCase())); msg = m[2]; }
  if (!list.length) return say(player, `${P}§cNenhum parceiro de alma online${m ? ` com "${m[1]}"` : ""}.`);
  for (const { player: o } of list) say(o, `§d✦ ${player.name} §7(pensamento)§d: §f${msg}`);
  say(player, `§d✦ você → ${list.map((x) => x.player.name).join(", ")}: §f${msg}`);
  return list.length;
}
export function openSoul(player, back) {
  const d = getData(player), list = partners(player);
  const lines = [];
  if (d.namedBy) lines.push(`§7Nomeado por §f${d.namedBy.name}§7 como §e${d.givenName ?? "?"}§7.`);
  for (const x of d.named ?? []) lines.push(`§7Você nomeou §e${x.givenName}§7 (${x.kind === "player" ? x.name : "criatura"}).`);
  if (!lines.length) lines.push("§7Sem vínculos de nome. Use Nomear jogador ou Nomear criatura.");
  lines.push("", `§7Online agora: §f${list.map((x) => `${x.player.name} §c${Math.round(hpFrac(x.player) * 100)}%`).join("§7, ") || "ninguém"}`);
  lines.push(`§8Fluxo: ${Math.round(SOUL.shareMana * 100)}% da regeneração de mana do parceiro e ${SOUL.hpFlow} de vida a cada ${SOUL.every / 20}s (até ${SOUL.maxDist || "∞"} blocos).`);
  menu(player, "§l§dCORREDOR DA ALMA", lines.join("\n"), [
    { text: "§lTeleportar ao parceiro\n§r§7" + `${SOUL.tpMana} de mana · recarga ${Math.round(SOUL.tpCooldownSec / 60)} min`, icon: "menu_race", run: () => soulTeleport(player) },
    { text: "§lSussurrar\n§r§7mensagem só para os vinculados", icon: "menu_quests", run: () => askWhisper(player) },
    { text: "§c§lRomper vínculo", icon: "menu_class", run: () => breakBond(player, "") },
    ...(back ? [{ text: "§7« Voltar", icon: "back", run: back }] : []),
  ]);
}
function askWhisper(player) {
  show(player, new ModalFormData().title("§l§dSUSSURRO").textField("§7Mensagem (vai só para os vinculados online):", "ex.: venha ao portão leste"), (r) => whisper(player, r.formValues?.[0]));
}

export function startSoulCorridor() {
  system.runInterval(() => {
    loops++;
    for (const p of world.getAllPlayers()) { try { tickPlayer(p); } catch (e) { if (loops % 30 === 1) console.warn(`[Etheria] corredor da alma: ${e}`); } }
  }, SOUL.every);
  if (SOUL.hud) addHudLine((p) => {
    const d = getData(p); if (!d.namedBy && !d.named?.length) return "";
    const list = partners(p); if (!list.length) return "";
    return "§d❖ " + list.slice(0, 2).map((x) => `${x.player.name} §c${Math.round(hpFrac(x.player) * 100)}%`).join(" §d❖ ");
  });
  if (SOUL.breakOnDeath) on(EV.PLAYER_DEATH, ({ player }) => { try { const d = getData(player); if (d.namedBy || d.named?.some((x) => x.kind === "player")) breakBond(player, ""); } catch { /* ignore */ } });
}

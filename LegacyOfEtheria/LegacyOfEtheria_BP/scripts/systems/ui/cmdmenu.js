// systems/ui/cmdmenu.js - 8.32: PAINEL DE COMANDOS (Relógio > Comandos). Mostra o catálogo data/commands.js em botões; os que pedem um valor abrem
// uma lista com busca ou uma caixa de texto. Categorias de administrador só aparecem para quem é administrador (core/perm.js).
import { world } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { CATS, CMDS, KITS } from "../../data/commands.js";
import { isAdmin, isCreative } from "../../core/perm.js";
import { getData } from "../../core/db.js";
import { say } from "../../core/utils.js";
import { SKILLS, SKILL_LIST } from "../../data/skills.js";
import { RACE_LIST, raceOf } from "../../data/races.js";
import { CLASS_LIST } from "../../data/classes.js";
import { LINEAGE_LIST } from "../../data/lineages.js";
import { RESIST, RES_IDS } from "../../data/resistances.js";
import { RARITY } from "../../config.js";
import { ITEMS } from "../../data/items.gen.js";
import { itemIcon } from "../../data/itemicons.gen.js";
import { NPC_NAMES } from "../npcs.js";
import { WAR_EVENTS } from "../worldwar.js";
import { bossPool } from "../bossspawn.js";
import { allStructures } from "../structcmd.js";
import { lairSites, lairDef } from "../lairstore.js";
import { menu, show } from "./forms.js";
import { find, norm } from "../cmdimpl.js";
import { runCommand } from "../commands.js";
import { openMain } from "./menus.js";

const rc = (r) => RARITY[r]?.color ?? "§f";
const sk = (k) => ({ id: k.id, name: k.name, sub: `Nv ${k.level} · ${k.cat}`, col: rc(k.rarity), icon: "skill_" + k.id });
const KIT_ICON = { guerreiro: "class_warrior", mago: "class_mage", rimuru: "boss_rimuru_tempest", milim: "boss_milim_nava", armas: "menu_combat", tomos: "menu_learn", pocoes: "menu_heal", materiais: "menu_shop", sigilos: "menu_boss" };
// ícone de cada comando: o da lista que ele abre, o da primeira palavra, ou o da categoria
const BY_PICK = { races: "menu_race", stages: "menu_tree", lineages: "lin_veldora", classes: "menu_class", skills: "menu_learn", known: "menu_no", actives: "menu_quick", resists: "menu_resist", items: "menu_items", kits: "menu_inventory", bosses: "menu_boss", lairs: "menu_portal", structs: "menu_struct", npcs: "menu_world_npc", wars: "menu_combat", players: "menu_friend", targets: "menu_friend" };
const BY_RUN = { menu: "menu_now", status: "menu_status", habilidades: "menu_skills", missoes: "menu_quests", raca: "menu_race", classe: "menu_class", covis: "menu_lairs", covil: "menu_lairs", altar: "menu_altar", config: "menu_settings", infusao: "menu_infuse", equipamento: "menu_gear", resistencias: "menu_resist", evoluir: "menu_tree", curar: "menu_heal", level: "attr_vitality", coins: "menu_shop", sp: "attr_intelligence", reset: "menu_no", aprender: "menu_learn", esquecer: "menu_no", livre: "menu_passive", recarga: "menu_quick", resistir: "menu_resist", limpar: "menu_clean", lag: "menu_perf", leve: "menu_agility", voo: "menu_flight", pvp: "menu_combat", equipe: "menu_friend", geracao: "menu_world", admin: "menu_admin", nucleo: "menu_altar", guerra: "menu_combat", ajuda: "menu_learn", ranking: "menu_ranking", conquistas: "menu_achieve" };
const iconOf = (c) => c.icon ?? (c.pick && BY_PICK[c.pick]) ?? BY_RUN[c.run.split(" ")[0]] ?? CATS[c.cat].icon;
/** listas de escolha: nome -> (jogador) => [{ id, name, sub?, icon?, col? }] */
export const PICKS = {
  races: () => RACE_LIST.map((r) => ({ id: r.id, name: r.name, col: r.color, icon: "race_" + r.id })),
  stages: (p) => { const d = getData(p), R = raceOf(d); return Object.values(R.stages).map((s) => ({ id: s.id, name: s.name, sub: s.id === d.raceStage ? "você está aqui" : `nível ${s.minLevel ?? 1}`, icon: "race_" + R.id })); },
  lineages: () => LINEAGE_LIST.map((l) => ({ id: l.id, name: l.name, sub: l.concept, col: l.color, icon: "lin_" + l.id })),
  classes: () => CLASS_LIST.map((c) => ({ id: c.id, name: c.name, icon: "class_" + c.id })),
  skills: (p) => { const d = getData(p); return SKILL_LIST.filter((k) => !d.unlockedSkills.includes(k.id)).map(sk); },
  known: (p) => getData(p).unlockedSkills.map((id) => SKILLS[id]).filter(Boolean).map(sk),
  actives: () => SKILL_LIST.filter((k) => k.type === "active").map(sk),
  resists: () => RES_IDS.flatMap((id) => [{ id: `${id} 1`, name: RESIST[id].name, col: RESIST[id].col, icon: "menu_resist" }, { id: `${id} 2`, name: RESIST[id].nul, sub: "grau máximo", col: RESIST[id].col, icon: "attr_defense" }]),
  items: () => Object.values(ITEMS).map((i) => ({ id: norm(i.id), name: i.name, sub: RARITY[i.rarity]?.name ?? i.rarity, col: rc(i.rarity), icon: itemIcon(i.id) ?? "menu_items" })),
  kits: () => Object.entries(KITS).map(([id, k]) => ({ id, name: k.name, sub: k.desc, icon: KIT_ICON[id] ?? "menu_items" })),
  bosses: () => bossPool().map((b) => ({ id: b.id, name: b.name, sub: `${b.hp ?? "?"} de vida`, icon: "boss_" + b.id })),
  lairs: () => lairSites().map((s) => ({ id: s.k, name: lairDef(s.k).name, sub: `nível indicado ${lairDef(s.k).lvl}`, icon: "lair_" + s.k })),
  structs: (p) => (isCreative(p) ? allStructures().map((e) => { const [t, k] = e.ref.split(":"); return { id: t === "arena" ? `arena ${k}` : k ?? t, name: e.name, sub: e.kind, icon: "menu_struct" }; }) : []),
  npcs: () => Object.entries(NPC_NAMES).map(([id, name]) => ({ id, name, icon: "menu_world_npc" })),
  wars: () => Object.values(WAR_EVENTS).map((e) => ({ id: e.id, name: e.name, icon: "menu_combat" })),
  players: () => world.getAllPlayers().map((q) => ({ id: `"${q.name}"`, name: q.name, icon: "menu_friend" })),
  targets: (p) => world.getAllPlayers().filter((q) => q.id !== p.id).map((q) => ({ id: `"${q.name}"`, name: q.name, icon: "menu_friend" })),
};
const EMPTY = { lairs: "Nenhum covil foi erguido ainda. Veja a situação em Mundo e viagem.", structs: "Mude para o modo criativo para gerar estruturas.", targets: "Não há outro jogador no mundo agora.", known: "Você ainda não tem habilidades." };
const PER = 12;
/** lista paginada com busca */
function pick(p, title, list, cb, onBack, page = 0, q = "") {
  const l = q ? find(list, q) : list, pages = Math.max(1, Math.ceil(l.length / PER)), pg = Math.min(page, pages - 1), B = [];
  if (list.length > PER) B.push({ text: q ? `§lBuscar de novo\n§r§8agora: ${q}` : "§lBuscar pelo nome", icon: "menu_search", run: () => {
    show(p, new ModalFormData().title(title).textField("Parte do nome (vazio mostra tudo)", "ex.: fogo", q), (r) => pick(p, title, list, cb, onBack, 0, String(r.formValues[0] ?? "").trim())); } });
  for (const e of l.slice(pg * PER, pg * PER + PER)) B.push({ text: `${e.col ?? ""}§l${e.name}${e.sub ? `\n§r§7${e.sub}` : ""}`, icon: e.icon, run: () => cb(e) });
  if (pg < pages - 1) B.push({ text: "Próxima página »", run: () => pick(p, title, list, cb, onBack, pg + 1, q) });
  if (pg > 0) B.push({ text: "« Página anterior", run: () => pick(p, title, list, cb, onBack, pg - 1, q) });
  B.push({ text: "§7« Voltar", icon: "back", run: onBack });
  menu(p, title, `${l.length ? `§7${l.length} opções${q ? ` com §f"${q}"` : ""}` : `§cNada encontrado com "${q}".`}${pages > 1 ? `\n§8Página ${pg + 1}/${pages}` : ""}`, B);
}
const split = (t) => t.match(/"[^"]*"|\S+/g).map((x) => x.replace(/^"|"$/g, ""));
const exec = (p, line, pre = null) => { const [c, ...a] = split(line); if (pre) return runCommand(p, "para", [pre, c, ...a]); runCommand(p, c, a); };
/** toca um comando do catálogo; `who` = nome do outro jogador (modo "usar em outro") */
function play(p, c, back, who = null) {
  const title = `§l${c.name.toUpperCase()}`;
  if (c.ok) return menu(p, title, `§c${c.ok}`, [{ text: "§l§cSim, fazer isso", icon: "menu_yes", run: () => exec(p, c.run, who) }, { text: "§lNão, voltar", icon: "menu_no", run: back }]);
  if (c.ask) return show(p, new ModalFormData().title(title).textField(c.ask[0], c.ask[1]), (r) => { const v = String(r.formValues[0] ?? "").trim(); if (!v) return say(p, "§7Nada digitado: nenhum comando foi usado."); exec(p, `${c.run} ${v}`, who); });
  if (c.pick) {
    const list = PICKS[c.pick](who ? world.getAllPlayers().find((q) => q.name === who) ?? p : p);
    if (!list.length) return menu(p, title, `§7${EMPTY[c.pick] ?? "Nada para escolher agora."}`, [{ text: "§7« Voltar", icon: "back", run: back }]);
    return pick(p, title, list, (e) => (c.run === "para" ? openFor(p, e.name) : exec(p, `${c.run} ${e.id}`, who)), back);
  }
  exec(p, c.run, who);
}
const visible = (p, cat) => CMDS.filter((c) => c.cat === cat && !c.quiet && (!c.adm || isAdmin(p)));
const row = (p, c, back, who) => ({ text: `§l${c.name}${c.desc ? `\n§r§7${c.desc}` : ""}`, icon: iconOf(c), run: () => play(p, c, back, who) });
function openCat(p, cat) {
  const back = () => openCat(p, cat), K = CATS[cat], L = visible(p, cat), fn = L.filter((c) => c.fn).slice(0, 4).map((c) => `§f${c.fn}`).join("§7, ");
  menu(p, `§l§6${K.name.toUpperCase()}`, `§7${K.sub[0].toUpperCase() + K.sub.slice(1)}.${fn ? `\n\n§8No chat: §7/function etheria/ §8e o nome, como ${fn}` : ""}`, [...L.map((c) => row(p, c, back)), { text: "§7« Voltar", icon: "back", run: () => openCommands(p) }]);
}
/** comandos de administrador aplicados a outro jogador */
function openFor(p, name) {
  const back = () => openFor(p, name), L = ["me", "skill", "item"].flatMap((c) => visible(p, c));
  menu(p, `§l§6${name.toUpperCase()}`, `§7O que fazer com §f${name}§7:`, [...L.map((c) => row(p, c, back, name)), { text: "§7« Voltar", icon: "back", run: () => openCat(p, "adm") }]);
}
export function openCommands(p) {
  const adm = isAdmin(p);
  menu(p, "§l§6COMANDOS", `§7Toque no que quer fazer.\n\n${adm ? "§aVocê é administrador: §7todas as categorias estão liberadas." : "§7Os de administrador aparecem para o dono do mundo ou para quem digitar §f/function etheria/admin§7."}\n\n§7No chat: §f/function etheria/§7 completa sozinho.`, [
    ...Object.entries(CATS).filter(([, c]) => adm || !c.admin).map(([id, c]) => ({ text: `§l${c.admin ? "§4" : ""}${c.name}\n§r§7${c.sub}`, icon: c.icon, run: () => openCat(p, id) })),
    { text: "§7« Voltar", icon: "back", run: () => openMain(p) }]);
}
/** lista em texto para o chat (comando ajuda) */
export function helpText(adm) {
  const L = ["§6[Etheria] §7No chat: §f/function etheria/§7 + nome. Com botões: §fRelógio > Comandos§7."];
  for (const [id, c] of Object.entries(CATS)) { if (c.admin && !adm) continue; const f = CMDS.filter((x) => x.cat === id && x.fn && (!x.adm || adm)).map((x) => x.fn), e = CMDS.filter((x) => x.cat === id && x.each).map((x) => `${x.each}/...`); L.push(`§e${c.name}: §7${[...f, ...e].join(", ")}`); }
  if (adm) L.push("§7Valor livre: §f/scriptevent etheria:cmd level 37§7 · em outro jogador: §f/scriptevent etheria:cmd para \"Nome\" level 37");
  return L.join("\n");
}

import { openSummonAltar } from "../bossspawn.js";
import { openInfusion } from "../infusion.js";
import { openResist, openGear } from "./evomenus.js";   // 8.31
import { dragonCubes, setDragonModel } from "../dragonmodel.js";
import { openBonds } from "./bondmenus.js";   // 10.x: Nomeação e Pactos
import { system } from "@minecraft/server";
// systems/ui/menus.js - Menus principais do jogador (celular: botões grandes, textos curtos, sempre com "Voltar")
import { ModalFormData } from "@minecraft/server-ui";
import { ATTRIBUTES, MAX_LEVEL, MAX_SLOTS, RARITY, RARITY_ORDER, STAT_LABELS, FX_LEVELS, FX_LABELS, xpToNext } from "../../config.js";
import { getData, markDirty, saveNow } from "../../core/db.js";
import { bar, fmt, say } from "../../core/utils.js";
import { SKILLS, SKILL_LIST } from "../../data/skills.js";
import { RACES, RACE_LIST, stageOf, raceOf, nextStages, isLordStage } from "../../data/races.js";
import { raceCardText, raceSheet, raceStyle, evoReqs, evoProgress, progressBar, reqLines, treeLines, RACE_LOOK, STAGE_LOOK } from "../../data/racecard.js";
import { CLASSES, CLASS_LIST } from "../../data/classes.js";
import { QUESTS } from "../../data/quests.js";
import { GUILD_RANKS, GUILD_REP, GUILD_REWARDS, ACHIEVEMENTS, ACH_CATS, RARITY as ACH_RARITY } from "../../data/misc.js";
import { sageStage } from "../voice.js";
import { playerPower, silverUnlocked, rankLabel } from "../power.js";
import { achProgress, nearestAchievements } from "../achievements.js";
import { getStats, getHealth, applyDerivedStats } from "../stats.js";
import { learnSkill, canLearn, castSlot, cdLeft, hasSkill, skillCost } from "../skills.js";
import { openHotbar, openSlotPick, hotbarSummary } from "../skillbar/ui.js";
import { HotbarLoadout } from "../skillbar/loadout.js";
import { chooseRace, evolve, evolveCheck, chooseClass, classCheck, refreshName } from "../race.js";
import { acceptQuest, abandonQuest, canAccept, describe, isDone } from "../quests.js";
import { joinGuild, claimRewards, claimable } from "../guild.js";
import { getRanking } from "../ranking.js";
import { listBuffs } from "../effects.js";
import { nameOf } from "../items.js";
import { menu, show, sageThemeOf } from "./forms.js";
import { skillCard, skillTags, skillLine, shortDesc, tierOf, tierCount, rarityTag, tierTag, modeOf, TIER_ORDER } from "../../data/skillfmt.js";
import { openPowers, openAgility } from "../powers.js";
import { FLIGHT } from "../../config.js";
import { flightOn, setFlightOn, flightRequirements } from "../flight.js";
import { ITEMS } from "../../data/items.gen.js";
import { inventory } from "../../core/utils.js";
import { applyConsumable } from "../use.js";
import { countItem } from "../../core/utils.js";
import { fx, ring } from "../fx.js";
import { LINEAGE_LIST, LINEAGES, LINEAGE_FORMS, isDragonFolk, lineageLock, tierState, formLock, lineageOf, formOfPlayer, raceDepth } from "../../data/lineages.js";
import { chooseLineage, setForm, endForm } from "../lineage.js";
import { openWorld } from "../worldnpc.js";
import { canBuild, canSpawnStructures } from "../../core/perm.js";
import { openRaceV2, openRacePickV2, openRaceIntro, openLevelV2, openLordV2, sheetHead, sheetStats } from "./racemenus.js";
import { openStructMenu } from "../structcmd.js";
import { openLairs, lairFor, lairCount } from "../lairs.js";   // 8.32
import { genesisInfo } from "../genesis.js";
import { openCommands } from "./cmdmenu.js";
import { cmdLight } from "../cmdimpl.js";

const R = (k) => RARITY[k];
const back = (fn) => ({ text: "§7« Voltar", icon: "back", run: fn });
const msg = (player, r) => say(player, `${r.ok ? "§a" : "§c"}${r.msg}`);

// ---------------------------------------------------------------- principal
// 8.32: o botão do topo diz O QUE FAZER AGORA (só o que está pronto de verdade, conferido pelas mesmas regras de cada tela) e cada opção mostra o que tem pendente.
/** o que está pendente para o jogador: { evo, attr, sp, learn, guild, quests } */
export function pending(player) {
  const d = getData(player), P = { evo: null, attr: d.attributePoints, sp: d.skillPoints, learn: 0, guild: 0, quests: Object.keys(d.quests.active).length };
  try { P.evo = (nextStages(d) ?? []).find((n) => !evolveCheck(player, n)) ?? null; } catch { /* raça sem próximo estágio */ }
  try { P.learn = SKILL_LIST.filter((k) => k.sp > 0 && !canLearn(d, k)).length; } catch { /* ignore */ }
  try { P.guild = d.guild.joined ? claimable(d).length : 0; } catch { /* ignore */ }
  return P;
}
const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/** próximo passo recomendado: { text, sub, icon, run } */
export function nextStep(player, P = pending(player)) {
  const d = getData(player);
  if (!d.raceChosen) return { text: "Escolher sua raça", sub: "é o começo de tudo", icon: "menu_race", run: () => openRace(player) };
  if (P.evo) return { text: `Evoluir: ${P.evo.name}`, sub: "requisitos completos", icon: "race_" + d.race, run: () => openRace(player) };
  if (P.attr > 0) return { text: "Distribuir atributos", sub: pl(P.attr, "ponto livre", "pontos livres"), icon: "attr_strength", run: () => openAttributes(player) };
  if (!d.class) return { text: "Escolher sua classe", sub: "é grátis e dá para trocar", icon: "menu_class", run: () => openClass(player) };
  if (P.guild) return { text: "Receber prêmios da Guilda", sub: pl(P.guild, "recompensa", "recompensas"), icon: "menu_guild", run: () => openGuild(player) };
  if (P.learn) return { text: "Aprender habilidade", sub: `${pl(P.learn, "liberada", "liberadas")} · ${pl(P.sp, "ponto", "pontos")}`, icon: "menu_learn", run: () => openLearnHub(player) };
  const q = Object.keys(d.quests.active)[0];
  if (q && QUESTS[q]) return { text: `Missão: ${QUESTS[q].name}`, sub: "em andamento", icon: "menu_quests", run: () => openQuests(player) };
  const L = lairFor(player);
  if (L) return { text: L.name, sub: `chefe nível ${L.lvl} · ${L.dist} blocos`, icon: L.icon, run: () => openLairs(player, () => openMain(player)) };
  return { text: "Pegar uma missão", sub: "XP, moedas e itens", icon: "menu_quests", run: () => openQuests(player) };
}
export function openMain(player) {
  const d = getData(player), P = pending(player), n = nextStep(player, P), G = genesisInfo(), hot = (c, t, normal) => `\n§r${c ? "§e" + t : "§7" + normal}`;
  // 8.24: o painel direito vira a FICHA do Sábio (nome, raça/classe, nível/XP, Vida/Mana/Stamina com números)
  const body = (compact) => [...sheetHead(player, d, compact), "", `§6${fmt(d.coins)} moedas`, `§aAtributos: §f${d.attributePoints} §7· §bHabilidades: §f${d.skillPoints}`, ...(G.finished ? [] : ["", `§7Mundo sendo erguido: §f${G.done}/${G.total}`])].join("\n");
  menu(player, "§l§6LEGACY OF ETHERIA", body, [
    { text: `§l§e${n.text}\n§r§7agora: ${n.sub}`, icon: n.icon, run: n.run },
    { text: `§lStatus e Nível${hot(P.attr > 0, pl(P.attr, "ponto para distribuir", "pontos para distribuir"), "marcos e atributos")}`, icon: "menu_status", run: () => openStatus(player) },
    { text: `§lHabilidades${hot(P.learn > 0, pl(P.learn, "liberada para aprender", "liberadas para aprender"), "magias, barra rápida, equipamento")}`, icon: "menu_skills", run: () => openSkills(player) },
    { text: `§lRaça e Evolução${hot(!!P.evo, "evolução pronta", "árvore, requisitos e Lord Demônio")}`, icon: d.raceChosen ? "race_" + d.race : "menu_race", run: () => openRace(player) },
    { text: `§lClasse${hot(!d.class, "escolha a sua", CLASSES[d.class]?.name ?? "")}`, icon: d.class ? "class_" + d.class : "menu_class", run: () => openClass(player) },
    { text: "§lChefes e Covis\n§r§7onde moram, Altar de Invocação", icon: "menu_lairs", run: () => openBosses(player) },
    { text: `§lMissões${hot(false, "", P.quests ? pl(P.quests, "em andamento", "em andamento") : "nenhuma em andamento")}`, icon: "menu_quests", run: () => openQuests(player) },
    { text: `§lGuilda${hot(P.guild > 0, "prêmios para receber", d.guild.joined ? GUILD_RANKS[d.guild.rank]?.name ?? "contratos e postos" : "contratos e postos")}`, icon: "menu_guild", run: () => openGuild(player) },
    { text: "§lInventário\n§r§7consumíveis e materiais", icon: "menu_inventory", run: () => openInventory(player) },
    { text: "§lMundo e Facções\n§r§7reputação, diplomacia e viagem", icon: "menu_world", run: () => openWorld(player) },
    { text: "§lNomeação e Pactos\n§r§7nomear amigos, Corredor da Alma, demônios", icon: "menu_bonds", run: () => openBonds(player, () => openMain(player)) },
    { text: "§lConquistas e Ranking\n§r§7medalhas, títulos e os melhores", icon: "menu_achieve", run: () => openFame(player) },
    { text: "§lComandos\n§r§7tudo por botão, sem digitar", icon: "menu_commands", run: () => openCommands(player) },
    { text: "§lConfigurações\n§r§7HUD, efeitos e modo leve", icon: "menu_settings", run: () => openSettings(player) },
  ], sageTh(d), { stats: sheetStats(player, d) });   // 8.25: cartão de status (barras gráficas) na janela do Sábio
}
/** 8.32: tudo de chefe num lugar só */
export function openBosses(player) {
  const d = getData(player), G = genesisInfo(), home = () => openMain(player), again = () => openBosses(player);
  menu(player, "§l§4CHEFES E COVIS", `§7Cada chefe tem um covil próprio no mundo e volta a nascer nele depois de derrotado. O Altar traz um chefe até você por moedas.\n\n§7Chefes derrotados: §f${fmt(Object.values(d.bossKills ?? {}).reduce((a, b) => a + b, 0))}\n§7Covis de pé: §f${lairCount()}${G.finished ? "" : `\n§7Mundo sendo erguido: §f${G.done}/${G.total}`}\n§7Moedas: §6${fmt(d.coins)}`, [
    { text: "§lCovis dos Chefes\n§r§7lista, distância e rota", icon: "menu_lairs", run: () => openLairs(player, again) },
    { text: "§lAltar de Invocação\n§r§7chame um chefe do seu nível", icon: "menu_altar", run: () => openSummonAltar(player, 0, again) },
    ...(canSpawnStructures(player) ? [{ text: "§lGerar Estrutura\n§r§7Tempest, Guy Crimson, reinos, arenas", icon: "menu_struct", run: () => openStructMenu(player) }] : []),
    back(home),
  ], sageTh(d));
}
function openFame(player) {
  const d = getData(player);
  menu(player, "§l§6CONQUISTAS E RANKING", `§7Título atual: §f${d.title}\n§7Títulos: §f${d.titles.length}\n§7Abates: §c${fmt(d.kills)}`, [
    { text: "§lConquistas\n§r§7por categoria, com progresso", icon: "menu_achieve", run: () => openAchievements(player) },
    { text: "§lTítulos\n§r§7troque o que aparece no seu nome", icon: "menu_title", run: () => openTitles(player) },
    { text: "§lRanking\n§r§7os melhores deste mundo", icon: "menu_ranking", run: () => openRanking(player) },
    back(() => openMain(player)),
  ], sageTh(d));
}

// ---------------------------------------------------------------- status / atributos
export function openStatus(player) {
  return openLevelV2(player, () => openMain(player));   // 6.34: tela nova (nível, marcos e atributos)
  const d = getData(player), s = getStats(player), hp = getHealth(player), st = stageOf(d), r = raceOf(d);
  const need = d.level >= MAX_LEVEL ? 0 : xpToNext(d.level);
  const attrs = Object.entries(ATTRIBUTES).map(([k, v]) => `§7${v.label}: §f${d.attributes[k]}${s[{ strength: "str", defense: "def", intelligence: "int", agility: "agi", vitality: "vit" }[k]] !== d.attributes[k] ? ` §8(total ${s[{ strength: "str", defense: "def", intelligence: "int", agility: "agi", vitality: "vit" }[k]]})` : ""}`).join("\n");
  const body =
    `§cHP ${bar(hp.cur, hp.max, 12, "§c")} §f${Math.ceil(hp.cur)}/${Math.ceil(hp.max)}\n§9MP ${bar(d.mana, s.maxMana, 12, "§9")} §f${Math.floor(d.mana)}/${s.maxMana}\n§aST ${bar(d.stamina, s.maxStamina, 12, "§a")} §f${Math.floor(d.stamina)}/${s.maxStamina}\n\n` +
    `§eNível ${d.level} §7(${d.level >= MAX_LEVEL ? "MAX" : `${fmt(d.xp)}/${fmt(need)} XP`})\n§7Título: §f${d.title}\n§7Raça: ${r.color}${st.name}  §7Classe: §f${d.class ? CLASSES[d.class].name : "—"}\n§7Moedas: §6${fmt(d.coins)}  §7Abates: §c${fmt(d.kills)}\n\n${attrs}\n\n` +
    `§7Ataque §f${s.atk.toFixed(1)} §7| Crítico §f${s.crit.toFixed(0)}% §7(x${(s.critDmg / 100).toFixed(2)})\n§7Redução de dano §f${(s.reduction * 100).toFixed(0)}% §7| Roubo de vida §f${s.lifesteal.toFixed(0)}%\n§7Recarga §f-${s.cdr.toFixed(0)}% §7| Custo de mana §f-${s.manaCost.toFixed(0)}%\n\n§aPontos de atributo: ${d.attributePoints}\n§bPontos de habilidade: ${d.skillPoints}`;
  menu(player, "§l§6STATUS", body, [
    { text: "§l+ Distribuir atributos", icon: "attr_strength", run: () => openAttributes(player) },
    { text: "Trocar título", icon: "menu_title", run: () => openTitles(player) },
    back(() => openMain(player)),
  ]);
}
const amount = new Map();
export function openAttributes(player) {
  const d = getData(player), n = amount.get(player.id) ?? 1;
  const keys = Object.keys(ATTRIBUTES);
  const b = keys.map((k) => ({ text: `${ATTRIBUTES[k].label}  §f${d.attributes[k]}  §a+${n}`, icon: "attr_" + k, run: () => {
    let spent = 0;
    for (let i = 0; i < n && d.attributePoints > 0; i++) { d.attributePoints--; d.attributes[k]++; spent++; }
    if (spent === 0) say(player, "§cSem pontos de atributo."); else { applyDerivedStats(player); saveNow(player); }
    openAttributes(player);
  } }));
  b.push({ text: `Pontos por toque: §ex${n}§r (alterar)`, icon: "menu_settings", run: () => { amount.set(player.id, n === 1 ? 5 : n === 5 ? 10 : 1); openAttributes(player); } });
  b.push(back(() => openStatus(player)));
  menu(player, "§l§aATRIBUTOS", `§7Pontos disponíveis: §a${d.attributePoints}\n\n§fForça §7mais ataque\n§fDefesa §7menos dano recebido\n§fInteligência §7mais mana\n§fAgilidade §7mais stamina e crítico\n§fVitalidade §7mais vida`, b);
}
export function openTitles(player) {
  const d = getData(player);
  const b = d.titles.map((t) => ({ text: (t === d.title ? "§a[x] " : "") + t, run: () => { d.title = t; markDirty(player); say(player, `§aTítulo: ${t}`); refreshName(player); openTitles(player); } }));
  b.push(back(() => openStatus(player)));
  menu(player, "§l§6TÍTULOS", `§7Desbloqueie títulos com conquistas. Atual: §f${d.title}`, b);
}

// ---------------------------------------------------------------- habilidades
const sageTh = (d) => sageThemeOf(sageStage(d));
export function openSkills(player) {
  const d = getData(player);
  menu(player, "§l§bHABILIDADES", `§a§l[Grande Sábio]§r §f${d.unlockedSkills.length} habilidade(s) registrada(s).\n${tierCount(d.unlockedSkills) || "§7Nenhuma ainda."}\n§bPontos de habilidade: ${d.skillPoints} §7· Equipadas: §f${d.equippedSkills.length}/${MAX_SLOTS}\n\n${hotbarSummary(player)}`, [
    { text: "§l§aRegistro do Sábio\n§r§7suas habilidades: raridade, tipo e números", icon: "menu_learn", run: () => openOwnedSkills(player, 0) },
    { text: "§lHotbar de habilidades", icon: "menu_hotbar", run: () => openHotbar(player, () => openSkills(player)) },
    { text: "§lLançar (toque rápido)", icon: "menu_quick", run: () => openQuickCast(player) },
    { text: "§lAprender habilidades", icon: "menu_skills", run: () => openLearnHub(player) },
    { text: "§lEquipar / guardar", icon: "menu_items", run: () => openEquip(player) },
    { text: "Passivas e raciais", icon: "menu_passive", run: () => openPassives(player) },
    { text: "§l§5Árvore de Poderes\n§r§7evoluções, requisitos e efeitos", icon: "menu_tree", run: () => openPowers(player, () => openSkills(player)) },
    { text: "§l§bAgilidades Supremas\n§r§7a linha de mobilidade da sua raça", icon: "menu_agility", run: () => openAgility(player, () => openSkills(player)) },
    { text: "§l§6Equipamento e Gravações\n§r§7grau, EP e as 34 gravações do que você usa", icon: "menu_gear", run: () => openGear(player, () => openSkills(player)) },
    { text: "§l§4Resistências e Anulações\n§r§7aprendidas apanhando", icon: "menu_resist", run: () => openResist(player, () => openSkills(player)) },
    { text: "§l§5Infusão da Espada\n§r§7grave uma habilidade na espada da mão", icon: "menu_infuse", run: () => openInfusion(player, () => openSkills(player)) },
    back(() => openMain(player)),
  ], sageTh(d));
}
/** Registro do Sábio: habilidades adquiridas, da classe mais alta (Ultimate) à Comum, no formato do Tensura */
const rank = (sk) => TIER_ORDER.indexOf(tierOf(sk)) * 10 - RARITY_ORDER.indexOf(sk.rarity);
export function openOwnedSkills(player, page = 0, onBack) {
  const d = getData(player), list = d.unlockedSkills.map((id) => SKILLS[id]).filter(Boolean).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const per = 8, pages = Math.max(1, Math.ceil(list.length / per)), pg = Math.max(0, Math.min(page, pages - 1));
  const again = (n) => openOwnedSkills(player, n, onBack);
  // 8.13: "Ability Archive" do vídeo: uma linha por habilidade, nome na cor da raridade e ★ nas Únicas/Ultimates (a ficha completa abre ao tocar)
  const star = (sk) => (["unique", "ultimate"].includes(tierOf(sk)) ? " §e★" : "");
  const b = list.slice(pg * per, pg * per + per).map((sk) => ({ text: `${R(sk.rarity).color}${sk.name}${star(sk)}`, icon: "skill_" + sk.id, run: () => openSkillDetail(player, sk.id, 0, () => again(pg)) }));
  if (pg > 0) b.push({ text: "« Página anterior", run: () => again(pg - 1) });
  if (pg < pages - 1) b.push({ text: "Próxima página »", run: () => again(pg + 1) });
  b.push(back(onBack ?? (() => openSkills(player))));
  const body = [`§a§l[Grande Sábio]§r §fRegistro de habilidades do hospedeiro.`, tierCount(d.unlockedSkills) || "§7Nenhuma habilidade registrada.",
    "", ...list.slice(pg * per, pg * per + per).map((sk) => `${R(sk.rarity).color}${sk.name}${star(sk)} §8— ${rarityTag(sk)} §8• ${tierTag(sk)} §8• §7${modeOf(sk)}`),
    "", "§8Toque numa habilidade para ver Mana, Recarga, Nível, Custo e requisito.", `§7Página ${pg + 1}/${pages}`].join("\n");
  menu(player, "Registro do Sábio", body, b, `arch:${sageTh(d)}`);
}
export function openQuickCast(player) {
  const d = getData(player);
  if (d.equippedSkills.length === 0) { say(player, "§cNenhuma habilidade equipada. Abra Habilidades > Equipar."); return; }
  const s = getStats(player);
  const b = d.equippedSkills.map((id, i) => {
    const sk = SKILLS[id], cd = cdLeft(player, id), cost = skillCost(player, sk, d, s).mana;
    return { text: `§l${sk.name}\n§r§9${cost} mana ${cd > 0 ? `§c(${cd.toFixed(0)}s)` : "§a(pronta)"}`, icon: "skill_" + id, run: () => { const r = castSlot(player, i); if (!r.ok) say(player, `§c${r.msg}`); } };
  });
  b.push({ text: "Fechar" });
  menu(player, "§l§bLANÇAR", `§9Mana: ${Math.floor(d.mana)}/${s.maxMana}`, b);
}
const TREE = () => SKILL_LIST.filter((s) => s.sp > 0).sort((a, b) => a.level - b.level);
// 8.31: são mais de 180 habilidades para aprender; a tela inicial separa por elemento/tipo (cada grupo continua por nível)
const LEARN_GROUPS = [
  ["now", "Posso aprender agora", "menu_skills", null],
  ["fire", "Fogo", "skill_fireball", ["fire"]], ["ice", "Água e gelo", "skill_ice_lance", ["water", "ice", "green"]], ["bolt", "Raio", "skill_lightning", ["lightning", "bolt"]],
  ["wind", "Vento", "skill_mg_wind_gust", ["wind"]], ["earth", "Terra", "skill_mg_earth_wall", ["earth"]], ["light", "Luz e cura", "skill_heal", ["light", "holy", "gold", "heal"]],
  ["dark", "Trevas, sangue e vazio", "skill_mg_dark_cube", ["shadow", "void", "blood"]], ["fight", "Artes de luta e combate", "skill_bw_aura_slash", null], ["arcane", "Arcano e utilidade", "skill_mg_reinforcement", null], ["passive", "Passivas", "skill_bw_battlewill", null],
];
const learnGroupOf = (k) => k.type === "passive" ? "passive" : k.art || k.cat === "Combate" || k.element === "physical" ? "fight" : LEARN_GROUPS.find((g) => g[3]?.includes(k.element))?.[0] ?? "arcane";
const learnSel = new Map();   // jogador -> grupo aberto
const learnList = (d, g) => { const t = TREE(); return !g ? t : g === "now" ? t.filter((k) => !canLearn(d, k)) : t.filter((k) => learnGroupOf(k) === g); };
export function openLearnHub(player) {
  const d = getData(player), all = TREE(), own = all.filter((k) => hasSkill(d, k.id)).length;
  const b = LEARN_GROUPS.map(([id, name, icon]) => {
    const l = learnList(d, id), free = id === "now" ? l.length : l.filter((k) => !canLearn(d, k)).length, got = l.filter((k) => hasSkill(d, k.id)).length;
    return { n: l.length, text: `§l${name}§r\n${id === "now" ? `§2${free} habilidade${free === 1 ? "" : "s"}` : `§8${got}/${l.length} aprendidas${free ? ` §8· §2${free} disponíve${free === 1 ? "l" : "is"}` : ""}`}`, icon, run: () => openLearn(player, 0, id) };
  }).filter((x) => x.n > 0);
  b.push({ text: "§lVer tudo por nível§r\n§8lista completa", icon: "menu_learn", run: () => openLearn(player, 0, "") });
  b.push(back(() => openSkills(player)));
  menu(player, "§l§bAPRENDER", `§a§l[Grande Sábio]§r §fEscolha um elemento ou tipo.\n§bPontos: ${d.skillPoints}   §7Aprendidas: ${own}/${all.length}\n§7Tomos Mágicos e o Manual de Espírito de Luta também ensinam, sem gastar pontos.`, b, "sage");
}
export function openLearn(player, page = 0, group) {
  if (group !== undefined) learnSel.set(player.id, group);
  const g = learnSel.get(player.id) ?? "";
  const d = getData(player), list = learnList(d, g), per = 7, pages = Math.max(1, Math.ceil(list.length / per)); page = Math.min(page, pages - 1);
  const gname = LEARN_GROUPS.find((x) => x[0] === g)?.[1];
  const slice = list.slice(page * per, page * per + per);
  const b = slice.map((sk) => {
    const why = canLearn(d, sk);
    const tag = hasSkill(d, sk.id) ? "§2✔" : !why ? "§2Aprender" : d.level < sk.level ? `§cNv.${sk.level}` : d.skillPoints < sk.sp ? `§c${sk.sp} pt` : `§c${why}`;
    return { text: `${R(sk.rarity).color}${sk.name}${sk.type === "passive" ? " §7(passiva)" : ""}\n§r${rarityTag(sk)} §8• ${tierTag(sk)} §8· ${tag}`, icon: "skill_" + sk.id, run: () => openSkillDetail(player, sk.id, page) };
  });
  if (page > 0) b.push({ text: "« Página anterior", run: () => openLearn(player, page - 1) });
  if (page < pages - 1) b.push({ text: "Próxima página »", run: () => openLearn(player, page + 1) });
  b.push(back(() => openLearnHub(player)));
  menu(player, "§l§bAPRENDER", `§a§l[Grande Sábio]§r §f${gname ? `${gname}.` : "Habilidades que você pode adquirir com pontos."}${list.length ? "" : "\n§7Nada aqui por enquanto: suba de nível, junte pontos ou use um tomo."}\n§bPontos: ${d.skillPoints}   §7Página ${page + 1}/${pages}`, b, "sage");   // Grande Sábio animado (fixo, não pelo estágio)
}
/** ficha da habilidade no formato do Sábio. onBack opcional (padrão: lista de aprender na página `page`) */
export function openSkillDetail(player, id, page = 0, onBack) {
  const d = getData(player), sk = SKILLS[id]; if (!sk) return;
  const own = hasSkill(d, id), why = own ? null : sk.sp > 0 ? canLearn(d, sk) : "Não é adquirida com pontos.";
  const body = ["§a§l[Grande Sábio]§r §aResultado da análise:", ...skillCard(sk, own), ...(why ? ["", `§c${why}`] : [])].join("\n");
  const b = [];
  if (!own && !why) b.push({ text: "§a§lAprender", icon: "skill_" + id, run: () => { msg(player, learnSkill(player, id)); (onBack ?? (() => openLearn(player, page)))(); } });
  b.push(back(onBack ?? (() => openLearn(player, page))));
  menu(player, `§l${sk.name}`, body, b, "sage");   // ficha no visual do Grande Sábio animado (fixo, não pelo estágio)
}
export function openEquip(player) {
  const d = getData(player);
  const list = d.unlockedSkills.map((id) => SKILLS[id]).filter((s) => s && s.type === "active");
  if (list.length === 0) { say(player, "§cVocê ainda não tem habilidades ativas."); return openSkills(player); }
  const b = list.map((sk) => {
    const eq = d.equippedSkills.includes(sk.id);
    return { text: `${eq ? `§a[${HotbarLoadout.label(d, sk.id)}] ` : "§7"}${sk.name}`, icon: "skill_" + sk.id, run: () => openSlotPick(player, sk.id, () => openEquip(player)) };
  });
  b.push(back(() => openSkills(player)));
  menu(player, "§l§bEQUIPAR / GUARDAR", `§7Toque numa habilidade para escolher o slot da hotbar ou guardá-la.\n§7Equipadas: §f${d.equippedSkills.length}/${MAX_SLOTS}  §8(habilidade guardada continua aprendida)`, b);
}
function openPassives(player) {
  const d = getData(player);
  const list = d.unlockedSkills.map((id) => SKILLS[id]).filter((s) => s && (s.type === "passive" || s.trigger));
  const lines = list.map((s) => `${skillLine(s)}\n §7${shortDesc(s)}`);
  const b = [];
  if (hasSkill(d, FLIGHT.skill)) {
    const on = flightOn(d);
    b.push({ text: `§lVoo Livre: ${on ? "§aATIVADO" : "§cDESATIVADO"}\n§r§7Toque para ${on ? "desativar" : "ativar"}`, icon: "skill_" + FLIGHT.skill, run: () => { say(player, setFlightOn(player, !on).msg); openPassives(player); } });
  } else {
    lines.push(`§8Voo Livre (bloqueado): nível 50 + 5 pontos + Teletransporte, ou progressão de raça/forma (${flightRequirements()}).`);
  }
  b.push(back(() => openSkills(player)));
  menu(player, "§l§bPASSIVAS", lines.length ? lines.join("\n") : "§7Nenhuma passiva ainda.", b);
}

// ---------------------------------------------------------------- inventário
export function openInventory(player) {
  const s = getStats(player);
  const names = { Mainhand: "Mão", Offhand: "Acessório", Head: "Cabeça", Chest: "Peito", Legs: "Pernas", Feet: "Pés" };
  const eq = s.eq.length ? s.eq.map((e) => `§7${names[e.slot]}: ${nameOf(e.info.id)}${e.forge ? ` §8+${e.forge}` : ""}`).join("\n") : "§7Nenhum equipamento Etheria equipado.";
  menu(player, "§l§6INVENTÁRIO", `${eq}\n\n§7Ataque §f${s.atk.toFixed(1)} §7| Def §f${(s.reduction * 100).toFixed(0)}% §7| Crít §f${s.crit.toFixed(0)}%`, [
    { text: "§lConsumíveis", icon: "menu_heal", run: () => openConsumables(player) },
    { text: "Itens e materiais", icon: "menu_items", run: () => openMaterials(player) },
    back(() => openMain(player)),
  ]);
}
function collect(player, kinds) {
  const c = inventory(player), map = new Map();
  if (c) for (let i = 0; i < c.size; i++) { const it = c.getItem(i), inf = it && ITEMS[it.typeId]; if (inf && kinds.includes(inf.kind)) map.set(it.typeId, (map.get(it.typeId) ?? 0) + it.amount); }
  return [...map.entries()];
}
function openConsumables(player) {
  const list = collect(player, ["consumable"]);
  const b = list.map(([id, n]) => ({ text: `${nameOf(id)} §7x${n}`, icon: "textures/items/" + id.replace("etheria:", "etheria_"), run: () => { const r = applyConsumable(player, id); if (r) msg(player, r); openConsumables(player); } }));
  b.push(back(() => openInventory(player)));
  menu(player, "§l§eCONSUMÍVEIS", list.length ? "§7Toque para usar." : "§7Você não tem consumíveis.", b);
}
function openMaterials(player) {
  const list = collect(player, ["material", "artifact", "quest"]);
  const b = list.map(([id, n]) => ({ text: `${nameOf(id)} §7x${n}`, icon: "textures/items/" + id.replace("etheria:", "etheria_"), run: () => {   // 8.32: com o ícone; tocar mostra para que serve
    const I = ITEMS[id]; menu(player, nameOf(id), [`${R(I.rarity).color}${R(I.rarity).name} §7· você tem §f${n}`, "", I.desc ? `§f${I.desc}` : "§7Usado em forja, evolução e encomendas.", I.sell ? `\n§7Vale §6${I.sell} moedas§7 no comerciante.` : ""].join("\n"), [back(() => openMaterials(player))]);
  } }));
  b.push(back(() => openInventory(player)));
  menu(player, "§l§6MATERIAIS", list.length ? "§7Toque para ver o que é." : "§7Nada por aqui.", b);
}

// ---------------------------------------------------------------- missões
export function openQuests(player) {
  const d = getData(player), ids = Object.keys(d.quests.active);
  // 8.13: mesma janela do "Ability Archive"/"Prestige Menu > QUESTS" do vídeo: missões à esquerda ("Nome [feitos/total]"), detalhes à direita
  const prog = (id) => { const q = QUESTS[id], st = d.quests.active[id]; return `[${q.objectives.filter((o, i) => (st?.p[i] ?? 0) >= o.n).length}/${q.objectives.length}]`; };
  const b = ids.map((id) => ({ text: `§a${QUESTS[id].name} §f${prog(id)}`, icon: "menu_quests", run: () => openQuestDetail(player, id) }));
  b.push(back(() => openMain(player)));
  const body = [`§7Ativas: ${ids.length}/6   Concluídas: ${d.quests.completed.length}`, "§8Aceite missões com o Viajante ou a Guilda.",
    ...ids.flatMap((id) => ["", `§a§l${QUESTS[id].name}`, ...describe(player, id)])].join("\n");
  menu(player, "Missões", body, b, "arch");
}
function openQuestDetail(player, id) {
  const q = QUESTS[id];
  menu(player, `§l${q.name}`, `§7${q.desc}\n\n${describe(player, id).join("\n")}`, [
    { text: "§cAbandonar missão", run: () => { abandonQuest(player, id); say(player, "§7Missão abandonada."); openQuests(player); } },
    back(() => openQuests(player)),
  ]);
}
export function openQuestBoard(player, giver) {
  const d = getData(player);
  const list = Object.values(QUESTS).filter((q) => q.giver === giver);
  const b = list.map((q) => {
    const why = canAccept(d, q);
    return { text: `§l${q.name}\n§r${why ? `§c${why}` : "§aDisponível"}`, icon: "menu_quests", run: () => openQuestOffer(player, q.id, giver) };
  });
  b.push({ text: "Fechar" });
  menu(player, giver === "guild" ? "§l§6QUADRO DA GUILDA" : "§l§6MISSÕES", "§7Toque numa missão para ver detalhes.", b);
}
function openQuestOffer(player, id, giver) {
  const d = getData(player), q = QUESTS[id], why = canAccept(d, q), r = q.reward ?? {};
  const rw = [r.xp && `${r.xp} XP`, r.coins && `${r.coins} moedas`, r.sp && `${r.sp} pt. habilidade`, r.rep && `${r.rep} reputação`, ...(r.items ?? []).map(([i, n]) => `${n}x ${nameOf(i)}`)].filter(Boolean).join("§7, §e");
  const b = [];
  if (!why) b.push({ text: "§a§lAceitar missão", icon: "menu_yes", run: () => { msg(player, acceptQuest(player, id)); openQuestBoard(player, giver); } });
  b.push(back(() => openQuestBoard(player, giver)));
  menu(player, `§l${q.name}`, `§7${q.desc}\n\n${q.objectives.map((o) => `§f• ${o.label ?? o.type} ×${o.n ?? 1}`).join("\n")}\n\n§7Recompensa: §e${rw}${why ? `\n\n§c${why}` : ""}`, b, sageTh(d));
}

// ---------------------------------------------------------------- raça
/** Feedback de toque antes da ação (botões de raça e evolução): o botão reage com som e anel de energia, e só então a tela seguinte abre. */
function pressFx(player, evo, after) {
  try {
    player.playSound(evo ? "random.levelup" : "random.click", { volume: 0.6, pitch: evo ? 1.2 : 1.5 });
    ring(player.dimension, player.location, evo ? 1.2 : 0.6, evo ? "transform" : "light", player);
  } catch { /* ignore */ }
  system.runTimeout(() => { try { after(); } catch (e) { console.warn(`[Etheria] feedback de botão: ${e}`); } }, evo ? 12 : 4);
}
export function openRacePick(player, idx) {
  if (idx === undefined) return openRaceIntro(player);   // 8.9: 1ª abertura da sessão = cena de abertura da reencarnação
  return openRacePickV2(player, idx);   // 6.34: tela nova
  // 6.14: ficha com barras comparativas (relativas à melhor raça), estilo de jogo, botões com o NOME da raça anterior/próxima e lista com estilo
  const n = RACE_LIST.length, i = ((idx % n) + n) % n, r = RACE_LIST[i], st = r.stages[r.root];
  const prev = RACE_LIST[(i - 1 + n) % n], nxt = RACE_LIST[(i + 1) % n];
  const evo = st.next.length ? `\n§7Evolui para: §f${st.next.map((x) => r.stages[x].name).join("§7, §f")}` : "";
  menu(player, `${r.color}§l${r.name} §r§8(${i + 1}/${n})`, `§e§lESCOLHA SUA RAÇA§r  §8(permanente)\n§f${r.desc}\n\n${raceSheet(RACE_LIST, r, st, (s) => SKILLS[s]?.name ?? s)}${evo}`, [
    { text: `§a§lEscolher ${r.name}`, icon: "race_" + r.id, run: () => pressFx(player, false, () => openRaceConfirm(player, r.id)) },
    { text: `§7« ${prev.name}`, run: () => openRacePick(player, i - 1) },
    { text: `§7${nxt.name} »`, run: () => openRacePick(player, i + 1) },
    { text: "§bVer todas as raças", run: () => openRaceList(player) },
  ]);
}
function openRaceList(player, view = false) {
  const b = RACE_LIST.map((r, i) => ({ text: `${r.color}§l${r.name} §r§8- ${raceStyle(RACE_LIST, r.stages[r.root])}\n§r§7${r.bonus}`, icon: "race_" + r.id, run: () => (view ? openRaceView(player, i) : openRacePick(player, i)) }));
  if (view) b.push(back(() => openRace(player)));
  menu(player, view ? "§l§6RAÇAS DO MUNDO" : "§l§6ESCOLHA SUA RAÇA", view ? "§7Compare as raças e veja as árvores de evolução. Sua raça já foi escolhida." : "§7Sua raça define atributos, habilidades raciais e caminhos de evolução. Toque numa raça para ver a ficha completa.\n§cA escolha é permanente. §7Logo depois você escolhe sua classe.", b);
}
/** Ficha somente leitura (depois que a raça já foi escolhida): barras + árvore completa com o nível de cada estágio. */
function openRaceView(player, idx) {
  const r = RACE_LIST[idx], st = r.stages[r.root], tree = [];
  const walk = (id, depth) => { const x = r.stages[id]; tree.push((depth ? "  ".repeat(depth - 1) + "§8|- " : "") + `§f${x.name}${x.minLevel > 1 ? ` §8(Nv.${x.minLevel}${x.cost ? `, ${x.cost} moedas` : ""})` : ""}`); for (const n of x.next) walk(n, depth + 1); };
  walk(r.root, 0);
  menu(player, `${r.color}§l${r.name}`, `§f${r.desc}\n\n${raceSheet(RACE_LIST, r, st, (s) => SKILLS[s]?.name ?? s)}\n\n§e§lÁrvore de evolução\n${tree.join("\n")}`, [back(() => openRaceList(player, true))]);
}
function openRaceConfirm(player, id) {
  const r = RACES[id], st = r.stages[r.root], idx = RACE_LIST.findIndex((x) => x.id === id);
  menu(player, `${r.color}§lConfirmar: ${r.name}`, `§f${r.desc}\n\n§7Estilo: ${raceStyle(RACE_LIST, st)}\n§a+ ${r.bonus}\n§c- ${r.penalty}\n\n§cEsta escolha é permanente.\n§7Em seguida você escolhe a sua classe inicial.`, [
    { text: "§a§lConfirmar raça", icon: "race_" + id, run: () => { if (chooseRace(player, id)) { say(player, `§aVocê agora é ${r.name}!`); system.runTimeout(() => openClass(player, true), 50); } } },
    { text: "§7« Voltar", run: () => openRacePick(player, idx) },
  ]);
}
export function openRace(player) {
  return openRaceV2(player, () => openMain(player));   // 6.34: tela nova (trilha da árvore, cartões com estado)
  const d = getData(player);
  if (!d.raceChosen) return openRacePick(player);
  const r = raceOf(d), st = stageOf(d), next = nextStages(d);
  const have = (id) => countItem(player, id);
  const info = next.map((n) => ({ n, prog: evoProgress(d, n, have), ready: !evolveCheck(player, n) }));
  const anyReady = info.some((x) => x.ready), best = info.slice().sort((a, b) => b.prog - a.prog)[0];
  const skills = st.skills.map((s) => SKILLS[s]?.name).filter(Boolean).join(", ") || "—";
  const look = RACE_LOOK[STAGE_LOOK[st.id] ?? r.id];
  const L = [
    `${r.color}§l${r.name} §r§7- estágio ${stageDepth(r, st)}/${stageMax(r)}   §eNv.${d.level}`,
    anyReady ? "§a§l>> EVOLUÇÃO DISPONÍVEL <<" : best ? `§7Próxima evolução: §f${next.length > 1 ? "escolha entre " + next.map((x) => x.name).join(" ou ") : best.n.name}` : "§6Você alcançou a forma suprema.",
    best ? `§eProgresso §r${progressBar(best.prog)}` : "",
    "",
    `§a+ ${r.bonus}`, `§c- ${r.penalty}`,
    look ? `§bAparência: §f${look}` : "",
    `§bHabilidades raciais: §f${skills}`,
    "", "§e§lÁrvore de evolução", ...treeLines(r, d, have),
  ].filter((x) => x !== undefined);
  const b = info.map(({ n, prog, ready }) => ({ text: ready ? `§a§l★ Evoluir: ${n.name}\n§r§aPronto! Toque para confirmar` : `§8§l${n.name}\n§r§c[BLOQUEADA] §7${Math.floor(prog * 100)}% - ver o que falta`, icon: "race_" + r.id, run: () => (ready ? pressFx(player, true, () => openEvolveConfirm(player, n.id)) : openEvolveConfirm(player, n.id)) }));
  b.push(lordButton(player, d));
  if (isDragonFolk(d)) { const L = lineageOf(d); b.push({ text: L ? `§l${L.color}Linhagem: ${L.name}\n§r§7${LINEAGE_FORMS[formOfPlayer(d)].name} - árvore, formas e trocar` : "§l§6ESCOLHA SUA LINHAGEM DRACÔNICA\n§r§eVeldora, Velzard, Velgrynd, Veldanava", icon: L ? `lin_${L.id}` : "race_dragonoid", run: () => openLineage(player) }); }
  b.push({ text: "§l§bFichas e comparação de raças\n§r§7Outras raças e seus traços", icon: "menu_friend", run: () => openRaceList(player, true) });
  b.push(back(() => openMain(player)));
  menu(player, anyReady ? `§a§l★ ${st.name}` : `${r.color}§l${st.name}`, L.join("\n"), b);
  if (anyReady) { try { player.playSound("random.levelup", { volume: 0.4, pitch: 1.4 }); fx(player.dimension, player.location, "transform", player, 1); } catch { /* ignore */ } }
}
/** Opções de Lord Demônio da raça do jogador que ainda estão à frente (ou no estágio atual): [{ld, from, ready_here}] */
function lordOptions(d) {
  const r = raceOf(d), cur = d.raceStage, out = [];
  for (const ld of Object.values(r.stages)) {
    if (!isLordStage(ld.id)) continue;
    let c = r.stages[ld.from], ok = false;
    while (c) { if (c.id === cur) { ok = true; break; } c = c.from ? r.stages[c.from] : null; }
    if (ok) out.push({ ld, from: r.stages[ld.from], here: ld.from === cur });
  }
  return out;
}
function lordButton(player, d) {
  const icon = "race_" + d.race;
  if (isLordStage(d.raceStage)) return { text: "§5§lLord Demônio\n§r§aVocê já é Lord Demônio", icon, run: () => openLordDemon(player) };
  const opts = lordOptions(d), have = (id) => countItem(player, id);
  if (!opts.length) return { text: "§5§lLord Demônio\n§r§7Indisponível para o seu estágio", icon, run: () => openLordDemon(player) };
  const here = opts.find((o) => o.here);
  if (here) { const ready = !evolveCheck(player, here.ld); return { text: ready ? "§5§lLord Demônio\n§r§aPronto! Toque para evoluir" : `§5§lLord Demônio\n§r§7${Math.floor(evoProgress(d, here.ld, have) * 100)}% - ver requisitos`, icon, run: () => openLordDemon(player) }; }
  return { text: "§5§lLord Demônio\n§r§7Evolua até o estágio final primeiro", icon, run: () => openLordDemon(player) };
}
export function openLordDemon(player) {
  return openLordV2(player, () => openMain(player));   // 6.34: tela nova
  const d = getData(player), r = raceOf(d), have = (id) => countItem(player, id);
  const b = [];
  let body;
  if (isLordStage(d.raceStage)) {
    body = ["§5§lLord Demônio", "", "§aVocê já alcançou esta forma.", "", `§7Habilidade: §f${SKILLS.lord_demon_dominion?.name ?? "Domínio do Lord Demônio"}`].join("\n");
  } else {
    const opts = lordOptions(d);
    if (!opts.length) body = "§5§lLord Demônio\n\n§7Sua raça chega ao Lord Demônio a partir do estágio final. Continue evoluindo.";
    else {
      const L = ["§5§lLord Demônio", "§7Todas as raças podem evoluir para Lord Demônio a partir do estágio final.", ""];
      for (const o of opts) {
        const ready = !evolveCheck(player, o.ld);
        L.push(`§e§l${o.from.name} §r§7→ §5§lLord Demônio`);
        if (o.here) { L.push(ready ? "§a§l>> PRONTO PARA EVOLUIR <<" : `§eProgresso §r${progressBar(evoProgress(d, o.ld, have))}`, ...reqLines(d, o.ld, have)); }
        else L.push(`§c[ ] §fEvolua primeiro até §l${o.from.name}`, `§7Depois: nível ${o.ld.minLevel}, ${o.ld.cost} moedas e ${o.ld.kills} abates.`);
        L.push("");
        if (o.here) b.push(ready ? { text: "§a§lEvoluir para Lord Demônio", icon: "race_" + d.race, run: () => pressFx(player, true, () => openEvolveConfirm(player, o.ld.id)) } : { text: "§8§lVer o que falta", icon: "race_" + d.race, run: () => openEvolveConfirm(player, o.ld.id) });
      }
      body = L.join("\n");
    }
  }
  b.push(back(() => openRace(player)));
  menu(player, "§5§lLORD DEMÔNIO", body, b);
}
function stageDepth(r, st) { let n = 1; for (let c = st; c.from; c = r.stages[c.from]) n++; return n; }
function stageMax(r) { let m = 1; for (const s of Object.values(r.stages)) m = Math.max(m, stageDepth(r, s)); return m; }
function openEvolveConfirm(player, id) {
  const d = getData(player), r = raceOf(d), n = r.stages[id];
  const attrs = Object.entries(n.attrs).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? "§a+" : "§c"}${v} ${ATTRIBUTES[k].label}`).join("§7, ");
  const have = (id) => countItem(player, id), prog = evoProgress(d, n, have), ready = !evolveCheck(player, n);
  const body = [
    ready ? "§a§l>> EVOLUÇÃO DISPONÍVEL <<" : `§eProgresso §r${progressBar(prog)}`,
    "", "§e§lRequisitos", ...(reqLines(d, n, have).length ? reqLines(d, n, have) : ["§a[x] §fNenhum"]),
    "", attrs, `§7Novas habilidades: §f${n.skills.map((s) => SKILLS[s]?.name).join(", ") || "—"}`,
    "§cOs bônus substituem os do estágio atual.",
  ].join("\n");
  const b = [];
  if (ready) b.push({ text: "§a§lEvoluir agora", icon: "race_" + d.race, run: () => pressFx(player, true, () => msg(player, evolve(player, id))) });
  b.push(back(() => openRace(player)));
  menu(player, `${ready ? "§a" : "§d"}§lEVOLUIR: ${n.name}`, body, b);
}

// ---------------------------------------------------------------- classe
export function openClass(player, first = false) {
  const d = getData(player);
  // disponíveis primeiro (ordem do jogo), bloqueadas depois com o requisito
  const rows = CLASS_LIST.map((c) => ({ c, why: d.class === c.id ? null : classCheck(player, c) }));
  const ok = rows.filter((x) => !x.why || d.class === x.c.id), locked = rows.filter((x) => x.why && d.class !== x.c.id);
  const mk = ({ c, why }) => ({ text: `${why ? "§8" : "§l"}${c.name}${d.class === c.id ? " §a(atual)" : ""}\n§r${why ? `§c${why}` : d.class === c.id ? "§7" + c.style : "§7" + c.style}`, icon: "class_" + c.id, run: () => openClassConfirm(player, c.id, first) });
  const b = [...ok.map(mk), ...locked.map(mk)];
  if (first) b.push({ text: "§7Decidir depois (Relógio > Classe)", run: () => say(player, "§7Você pode escolher a classe a qualquer momento no §fRelógio §7> §fClasse§7.") }); else b.push(back(() => openMain(player)));
  menu(player, first ? "§l§6ESCOLHA SUA CLASSE" : "§l§6CLASSE", `${first ? "§eAgora escolha a classe inicial. §7Todas as classes são gratuitas e liberadas desde o início; você pode trocar quando quiser.\n\n" : ""}§7Atual: §f${d.class ? CLASSES[d.class].name : "nenhuma"}\n§8Todas as classes estão liberadas, sem requisitos.`, b, sageTh(d));
}
function openClassConfirm(player, id, first = false) {
  const d = getData(player), c = CLASSES[id], why = classCheck(player, c);
  const attrs = Object.entries(c.attrs).map(([k, v]) => `${v > 0 ? "§a+" : "§c"}${v} ${ATTRIBUTES[k].label}`).join("§7, ");
  const stats = Object.entries(c.stats).map(([k, v]) => `§a+${v} ${STAT_LABELS[k] ?? k}`).join("§7, ");
  const b = [];
  if (!why) b.push({ text: `§a§lEscolher`, icon: "class_" + id, run: () => { msg(player, chooseClass(player, id)); } });
  b.push(back(() => openClass(player, first)));
  menu(player, `§l${c.name}`, `§f${c.style}\n\n${attrs}\n${stats}\n\n§7Habilidades: §b${c.skills.map((s) => SKILLS[s].name).join(", ")}${why ? `\n\n§c${why}` : ""}`, b, sageTh(d));
}

// ---------------------------------------------------------------- guilda
export function openGuild(player) {
  const d = getData(player), g = d.guild;
  if (!g.id) {
    return menu(player, "§l§6GUILDA", "§7Você ainda não é membro. Entre para receber missões, reputação e recompensas por rank (F até SSS).", [
      { text: "§a§lEntrar na Guilda", icon: "menu_guild", run: () => { msg(player, joinGuild(player)); openGuild(player); } },
      back(() => openMain(player)),
    ]);
  }
  const next = g.rank < GUILD_RANKS.length - 1 ? `${g.reputation}/${GUILD_REP[g.rank + 1]}` : "MAX";
  const pend = claimable(d).length;
  menu(player, "§l§6GUILDA", `§7Rank: §6§l${GUILD_RANKS[g.rank]}\n§7Reputação: §f${next}\n${pend ? `§a${pend} recompensa(s) para resgatar!` : ""}`, [
    { text: "§lQuadro de missões", icon: "menu_quests", run: () => openQuestBoard(player, "guild") },
    { text: `§lResgatar recompensas${pend ? ` §a(${pend})` : ""}`, icon: "menu_guild", run: () => { msg(player, claimRewards(player)); openGuild(player); } },
    back(() => openMain(player)),
  ]);
}

// ---------------------------------------------------------------- conquistas / ranking / config
export function openAchievements(player) {
  // 6.54: Grande Sábio 2.0 — categorias, raridade, progresso, dicas, recentes e recomendações (o nível de detalhe cresce com o estágio do Sábio)
  const d = getData(player), got = (a) => d.achievements.includes(a.id), st = sageStage(d);
  const b = ACH_CATS.map(([c, icon]) => {
    const list = ACHIEVEMENTS.filter((a) => a.cat === c), n = list.filter(got).length;
    return { text: `§l${c}\n§r${n === list.length ? "§a" : "§7"}${n}/${list.length} concluídas`, icon, run: () => openAchCat(player, c) };
  });
  b.unshift({ text: "§l§6Recentes\n§r§7ordem de desbloqueio", icon: "menu_now", run: () => openAchRecent(player) });
  if (st >= 2) b.unshift({ text: `§l§bRecomendações do ${st >= 4 ? "Ciel" : st >= 3 ? "Raphael" : "Grande Sábio"}\n§r§7objetivos mais próximos`, icon: "menu_skills", run: () => openAchAdvice(player) });
  b.push({ text: "Trocar título", icon: "menu_title", run: () => openTitles(player) }, back(() => openMain(player)));
  const total = ACHIEVEMENTS.length, n = ACHIEVEMENTS.filter(got).length, f = Math.round((n / total) * 20);
  const byR = Object.entries(ACH_RARITY).map(([k, R]) => { const l = ACHIEVEMENTS.filter((a) => a.rarity === k); return `${R.col}${R.name} ${l.filter(got).length}/${l.length}`; }).join("§8 · ");
  menu(player, "§l§6CONQUISTAS", `§7Progresso geral: §f${n}/${total}\n§a${"█".repeat(f)}§8${"█".repeat(20 - f)}\n${byR}\n\n§7Cada conquista registra um feito real, fica salva no seu personagem e dá moedas, XP e título.`, b);
}
const achBar = (cur, max, n = 10) => { const f = Math.max(0, Math.min(n, Math.round((cur / Math.max(1, max)) * n))); return `§a${"█".repeat(f)}§8${"█".repeat(n - f)} §7${cur}/${max}`; };
function achLine(d, a, st) {
  const R = ACH_RARITY[a.rarity] ?? ACH_RARITY.comum, rew = `${a.coins ? `§6${a.coins} moedas §8· ` : ""}§b${a.xp ?? R.xp} XP${a.title ? ` §8· §e"${a.title}"` : ""}`;
  if (d.achievements.includes(a.id)) {
    const log = (d.achLog ?? []).find((x) => x.id === a.id);
    return `§a✔ ${R.col}§l${a.name}§r §8[${R.name}]${log ? ` §8#${log.n}` : ""}\n   §7${a.desc}\n   ${rew}`;
  }
  const p = achProgress(d, a), hint = a.hint && st >= 1 ? `\n   §8Dica: §7${a.hint}` : "";
  return `§8✖ §7${a.name} ${R.col}[${R.name}]\n   §8${a.desc}${p ? `\n   ${achBar(p[0], p[1])}` : ""}${hint}\n   §8Recompensa: ${rew}`;
}
function openAchCat(player, c) {
  const d = getData(player), st = sageStage(d), list = ACHIEVEMENTS.filter((a) => a.cat === c)
    .sort((x, y) => (d.achievements.includes(y.id) - d.achievements.includes(x.id)) || ((ACH_RARITY[x.rarity]?.order ?? 0) - (ACH_RARITY[y.rarity]?.order ?? 0)));
  menu(player, `§l§6${c}`, list.map((a) => achLine(d, a, st)).join("\n"), [back(() => openAchievements(player))]);
}
function openAchRecent(player) {
  const d = getData(player), log = (d.achLog ?? []).slice().reverse().slice(0, 15);
  const when = (t) => { try { const x = new Date(t); return `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}`; } catch { return ""; } };
  const body = log.length ? log.map((x) => { const a = ACHIEVEMENTS.find((q) => q.id === x.id); const R = ACH_RARITY[a?.rarity] ?? ACH_RARITY.comum; return `§8#${x.n} ${R.col}${a?.name ?? x.id} §8[${R.name}] §7${when(x.t)}`; }).join("\n")
    : (d.achievements.length ? `§7${d.achievements.length} conquistas de antes do registro de ordem (6.54).` : "§7Nenhuma conquista ainda.");
  menu(player, "§l§6RECENTES", body, [back(() => openAchievements(player))]);
}
function openAchAdvice(player) {
  const d = getData(player), st = sageStage(d), near = nearestAchievements(d, st >= 4 ? 5 : st >= 3 ? 4 : 3);
  const who = st >= 4 ? "§e[Ciel]" : st >= 3 ? "§c[Raphael]" : "§b[Grande Sábio]";
  const lines = near.length ? near.map(({ a, p }) => `${(ACH_RARITY[a.rarity] ?? ACH_RARITY.comum).col}• ${a.name}\n   ${achBar(p[0], p[1])}${st >= 3 && a.hint ? `\n   §8${a.hint}` : ""}`) : ["§7Sem objetivos acumulativos em andamento. Explore, lute e conclua missões."];
  const extra = st >= 4 ? `\n\n§e[Ciel] §fPlano sugerido: concentre-se em §e${near[0]?.a.name ?? "explorar novas regiões"}§f; o restante virá no caminho.` : "";
  menu(player, "§l§bRECOMENDAÇÕES", `${who} §fObjetivos mais próximos de serem concluídos:\n\n${lines.join("\n")}${extra}`, [back(() => openAchievements(player))]);
}
export function openRanking(player) {
  const list = getRanking();
  const body = list.length ? list.map((e, i) => `§6${i + 1}. §f${e.n} §7- Nv.${e.l} §8(${e.r}) §c${e.k} abates §5${e.b} bosses`).join("\n") : "§7Ainda sem registros.";
  menu(player, "§l§6RANKING", body, [back(() => openFame(player))]);
}
export function openSettings(player) {
  const d = getData(player), st = d.settings, sb = st.skillbar;
  const f = new ModalFormData().title("§lCONFIGURAÇÕES")
    .toggle("HUD na tela", st.hud).toggle("HUD compacta (1 linha)", st.compact).toggle("Mostrar missão na HUD", st.tracker)
    .dropdown("Efeitos visuais (partículas)", FX_LEVELS.map((k) => FX_LABELS[k]), Math.max(0, FX_LEVELS.indexOf(st.fx)))
    .toggle("Modo leve (celular fraco: poucos efeitos, sem aura e sem cutscene)", !!st.light)
    .toggle("Diminuir os efeitos sozinho quando o jogo engasgar", st.autoFx !== false)
    .toggle("Habilidades: anunciar o uso por voz", sb.announce).toggle("Habilidades: som ao selecionar o slot", sb.selectSound)
    .toggle("Habilidades: mostrar custo ao selecionar", sb.selectInfo).toggle("Habilidades: faixa na HUD", sb.strip)
    .toggle("Habilidade na mão lança em vez de abrir baús (agache para abrir)", sb.blockInteract)
    .toggle("Magias em fases (formação, trajeto e impacto)", sb.staged !== false)
    .toggle("Interface temática animada (desligue para a interface clássica)", st.classicUi !== true)
    .toggle("Cerimônias em tela cheia (Voz do Mundo)", st.cinematic !== false)
    .toggle("Textos da Voz do Mundo em inglês (como no anime)", st.voiceLang === "en")
    .dropdown("Aura mágica (mostra sua classe de poder)", ["Automática (cor da raça)", "Brilho prateado (classe S+, habilidade Divina ou Ciel)", "Desligada"], Math.max(0, ["auto", "silver", "off"].indexOf(st.aura ?? "auto")))
    .dropdown("Cutscene de magias (câmera + espetáculo; agache 2x para pular)", ["Só Ultimate (tier máximo)", "Única e Ultimate", "Desligada"], Math.max(0, ["max", "all", "off"].indexOf(st.cine ?? "max")))
    .dropdown("Modelo dos dragões e das feras (se ficarem invisíveis, use Cubos)", ["Malha 3D (novo)", "Cubos (reserva)"], dragonCubes() ? 1 : 0);
  show(player, f, (r) => {
    const [hud, compact, tracker, fx, light, autoFx, announce, selSound, selInfo, strip, blockInteract, staged, themedUi, cine, en, aura, scine, dmodel] = r.formValues;
    if (typeof dmodel === "number" && (dmodel === 1) !== dragonCubes()) say(player, setDragonModel(player, dmodel === 1));
    st.cine = ["max", "all", "off"][scine] ?? "max";
    st.aura = ["auto", "silver", "off"][aura] ?? "auto";
    if (st.aura === "silver") { const pw = playerPower(player); if (!silverUnlocked(d, pw)) say(player, `§7Brilho prateado ainda bloqueado (sua classe: ${rankLabel(pw.rank)}§7). Requer classe S, uma habilidade Divina ou o Sábio Ciel; até lá a aura automática é usada.`); }
    st.classicUi = themedUi === false; st.cinematic = cine !== false; st.voiceLang = en ? "en" : "pt";
    st.hud = !!hud; st.compact = !!compact; st.tracker = !!tracker; st.fx = FX_LEVELS[fx] ?? "high";
    sb.announce = !!announce; sb.selectSound = !!selSound; sb.selectInfo = !!selInfo; sb.strip = !!strip; sb.blockInteract = !!blockInteract; sb.staged = staged !== false;
    st.autoFx = autoFx !== false;
    if (typeof light === "boolean" && light !== !!st.light) cmdLight(player, light ? "on" : "off");   // por último: guarda/devolve efeitos, aura e cutscene
    markDirty(player); saveNow(player); say(player, "§aConfigurações salvas.");
  });
}

// ---------------------------------------------------------------- linhagens dracônicas
const stars = (n) => "§6" + "★".repeat(n) + "§8" + "★".repeat(5 - n);
const skillName = (id) => SKILLS[id]?.name ?? id;
export function openLineage(player) {
  const d = getData(player), cur = lineageOf(d);
  const L = [
    "§6§lESCOLHA SUA LINHAGEM DRACÔNICA",
    cur ? `§7Linhagem atual: ${cur.color}§l${cur.name} §r§7- forma: §f${LINEAGE_FORMS[formOfPlayer(d)].name}` : "§7A linhagem define aparência, atributos, habilidades, evolução e estilo de combate.",
    !isDragonFolk(d) ? "§cDisponível para o povo dragão: Dragonoide, Dragonewt e Dragonato Celeste." : "",
  ].filter(Boolean);
  const b = LINEAGE_LIST.map((l) => {
    const lock = lineageLock(d, l);
    return { text: `${lock && d.lineage !== l.id ? "§8" : l.color}§l${l.name}§r §7- ${l.concept}\n${cur?.id === l.id ? "§a[x] Sua linhagem" : lock ? `§c[Bloqueada] ${lock}` : `${stars(l.difficulty)} §7toque para ver`}`, icon: `lin_${l.id}`, run: () => openLineageView(player, l.id) };
  });
  if (cur) b.push({ text: "§l§dFormas e transformação\n§r§7Forma Dracônica e Dragão Verdadeiro", icon: "menu_race", run: () => openForms(player) });
  b.push(back(() => openRace(player)));
  menu(player, "§6§lLinhagem Dracônica", L.join("\n"), b);
}
function openLineageView(player, id) {
  const d = getData(player), l = LINEAGES[id], lock = lineageLock(d, l), cur = d.lineage === id;
  const attrs = Object.entries(l.attrs).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? "§a+" : "§c"}${v} ${ATTRIBUTES[k].label}`).join("§7, ");
  const ts = tierState(d, l);
  const tree = ts.map((t, i) => `${t.ok && cur ? "§a[x]" : "§7[ ]"} §fNv.${t.lvl}${t.depth > 1 ? ` (estágio ${t.depth})` : ""}${t.bosses ? ` + ${t.bosses} chefes` : ""} §7→ §b${skillName(t.skill)}${SKILLS[t.skill]?.type === "passive" ? " §8(passiva)" : ""}`);
  const u = l.unlock ?? {};
  const body = [
    `${l.color}§l${l.name} §r§7- ${l.title}`, `§7Conceito: §f${l.concept}   §7Dificuldade: ${stars(l.difficulty)}`, "", `§f${l.desc}`, "",
    `§a+ ${l.pros}`, `§c- ${l.cons}`, "", `§bBônus: §f${attrs || "—"}`,
    "§e§lÁrvore de habilidades", `§7Inicial: §f${skillName(l.tiers[0].skill)}`, ...tree, "",
    "§e§lFormas", ...Object.entries(LINEAGE_FORMS).filter(([k]) => k !== "base").map(([k, f]) => `§7${f.name}: Nv.${f.lvl}, estágio ${f.depth}`),
    "", "§e§lRequisitos", `${d.level >= (u.lvl ?? 1) ? "§a[x]" : "§c[ ]"} §fNível ${u.lvl ?? 1} (${d.level})`,
    u.depth ? `${raceDepth(d) >= u.depth ? "§a[x]" : "§c[ ]"} §fEstágio ${u.depth} da raça (${raceDepth(d)})` : "", u.bosses ? `${lock && lock.includes("chefes") ? "§c[ ]" : "§a[x]"} §f${u.bosses} chefes derrotados` : "",
    d.lineage && !cur ? "§eTrocar de linhagem custa 10000 moedas." : "",
  ].filter((x) => x !== "");
  const b = [];
  if (!cur && !lock) b.push({ text: d.lineage ? "§l§aTrocar para esta linhagem\n§r§710000 moedas" : "§l§aSeguir esta linhagem\n§r§7Escolha gratuita", icon: "race_dragonoid", run: () => { msg(player, chooseLineage(player, id)); } });
  b.push(back(() => openLineage(player)));
  menu(player, `${l.color}§l${l.name}`, body.join("\n"), b);
}
function openForms(player) {
  const d = getData(player), l = lineageOf(d); if (!l) return openLineage(player);
  const cur = formOfPlayer(d), cool = Math.max(0, Math.ceil(((d.lcool ?? 0) - Date.now()) / 1000));
  const body = [`${l.color}§l${l.name} §r§7- forma atual: §f${LINEAGE_FORMS[cur].name}`, cool ? `§eRecarga: ${cool}s` : "", `§7Mana: §b${Math.floor(d.mana)}`, "",
    "§7Cada forma gasta mana por segundo e fortalece o corpo (Força, Defesa, Vitalidade, vida), com efeitos e aura da linhagem. O tamanho do jogador não muda (limite do Minecraft): o modelo da forma é maior, com asas, focinho e espinhos."].filter(Boolean);
  const b = [];
  for (const [k, f] of Object.entries(LINEAGE_FORMS)) {
    if (k === "base") continue;
    const lock = formLock(d, l, k);
    if (cur === k) b.push({ text: `§l§cEncerrar ${f.name}\n§r§7Voltar à forma humanoide`, icon: "back", run: () => { msg(player, endForm(player, true)); } });
    else b.push({ text: `${lock ? "§8" : "§a"}§l${f.name}\n§r${lock ? "§c[Bloqueada] " + lock : `§7Gasta ${f.drain} de mana/s`}`, icon: `form_${l.id}_${k}`, run: () => { msg(player, lock ? { ok: false, msg: lock } : setForm(player, k)); } });
  }
  b.push(back(() => openLineage(player)));
  menu(player, "§d§lFormas Dracônicas", body.join("\n"), b);
}

// ---------------------------------------------------------------- 7.x: TRANSFORMAÇÕES DA RAÇA BEASTKIN (Carrion)
import { BEAST_FORMS, BEAST_FORM_IDS, BEAST_SPECIES, SPECIES_IDS, speciesOf } from "../../data/beastforms.js";
import { formLockReason, syncBeastForms, beastFormOf, cancelBeastForm, chooseBeastSpecies } from "../beastforms.js";
export function openBeastForms(player, backFn) {
  syncBeastForms(player, true);
  const d = getData(player), cur = beastFormOf(player);
  const spId = speciesOf(d), SP = BEAST_SPECIES[spId];   // fera escolhida ou, sem escolha, a da linhagem
  const lines = ["§6§lTRANSFORMAÇÕES DO POVO FERA", "§7Formas da raça Beastkin. Cada uma vira um item na hotbar (Habilidades > Equipar); use para transformar.",
    `§eSua fera: §f${SP.name} §7(troque nos botões abaixo)`,
    "§7Forma Fera → Rei Besta → Besta Real.", ""];
  for (const id of BEAST_FORM_IDS) {
    const f = BEAST_FORMS[id], why = formLockReason(d, id), have = d.unlockedSkills.includes(id);
    lines.push(`${R(f.rarity)?.color ?? "§f"}§l${f.name}§r ${cur === id ? "§a(ATIVA)" : have ? "§a[x]" : "§8[ ]"}`, `§7${f.desc}`, `§e${SP.short}: §f${SP.forms[id]}`, `§9Mana ${f.mana} §a· Stamina ${f.stamina} §7· Duração ${f.sec}s · Recarga ${f.cd}s`, why && !have ? `§c${why}` : "", "");
  }
  menu(player, "§l§6TRANSFORMAÇÕES", lines.filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n"), [
    { text: "§lEquipar na hotbar", icon: "menu_hotbar", run: () => openEquip(player) },
    ...SPECIES_IDS.filter((x) => x !== spId).map((x) => ({ text: `§lTrocar para ${BEAST_SPECIES[x].short}\n§r§7${BEAST_SPECIES[x].forms.royal_beast.split(":")[0]}`, icon: "race_beastkin", run: () => { chooseBeastSpecies(player, x); openBeastForms(player, backFn); } })),
    ...(cur ? [{ text: "§lDesfazer transformação\n§r§7voltar à forma humana", icon: "race_beastkin", run: () => cancelBeastForm(player) }] : []),
    back(backFn ?? (() => openRace(player))),
  ]);
}


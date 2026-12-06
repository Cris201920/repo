// systems/ui/racemenus.js - RAÇA, EVOLUÇÃO E NÍVEL no padrão da interface nova (6.34): tela animada temática (ui/server_form.json),
// painel de detalhes à esquerda (trilha da árvore, barras, requisitos com valores reais) e cartões com estado à direita.
// Mesmos dados e as mesmas ações de antes (chooseRace, evolve, Lord Demônio, linhagem); só a apresentação e a organização mudaram.
import { system } from "@minecraft/server";
import { getData } from "../../core/db.js";
import { bar, fmt, say, countItem } from "../../core/utils.js";
import { ATTRIBUTES, STAT_LABELS, MAX_LEVEL, ATTR_POINTS_PER_LEVEL, SKILL_POINT_EVERY, xpToNext } from "../../config.js";
import { SKILLS } from "../../data/skills.js";
import { RACES, RACE_LIST, stageOf, raceOf, nextStages, isLordStage } from "../../data/races.js";
import { raceSheet, raceStyle, evoReqs, evoProgress, evoChanges, RACE_LOOK, STAGE_LOOK, RACE_DIFF, raceCardRanges, padTo } from "../../data/racecard.js";
import { skillLine, rarityOf, tierOf } from "../../data/skillfmt.js";
import { sageSay, sageStage } from "../voice.js";
import { CLASSES } from "../../data/classes.js";
import { LINEAGE_RACE, LINEAGES, LINEAGE_FORMS, lineageOf, formOfPlayer, raceDepth, bossTotal } from "../../data/lineages.js";
import { AGILITY_LINES, AGI_GATES } from "../../data/agility.js";
import { getStats, getHealth } from "../stats.js";
import { chooseRace, evolve, evolveCheck } from "../race.js";
import { hasSkill } from "../skills.js";
import { menu, cardMenu, sageThemeOf, sgTheme, scene } from "./forms.js";
import { openLineage, openClass, openAttributes, openTitles, openBeastForms } from "./menus.js";
import { openPowers } from "../powers.js";
import { openSlimeForms } from "../slimeform.js";
import { ultReqs } from "../ultimates.js";
import { ULTIMATES, GRANDS } from "../../data/ultimates.js";
import { introDrawFlow } from "../drawintro.js";

const SEP = "§8▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬";
const RACE_THEME = { slime: "sage", demon: "world", vampire: "world", undead: "ciel", angel: "raphael", human: "raphael", dragonoid: "raphael", dwarf: "raphael", elf: "ciel", lizardman: "sage" };
const themeOf = (raceId) => RACE_THEME[raceId] ?? "tree";
const skillName = (s) => SKILLS[s]?.name ?? s;
const skillCol = (s) => `${rarityOf(SKILLS[s]).color}${skillName(s)}`;
const SAGE = "§a§l[Grande Sábio]§r";
const sageTh = (player) => sageThemeOf(sageStage(getData(player)));
const have = (player) => (id) => countItem(player, id);
const pct = (f) => `${Math.floor(Math.min(1, f) * 100)}%`;
const reqBar = (R) => { const ok = R.filter((r) => r.ok).length; return `${bar(ok, Math.max(1, R.length), 10, ok === R.length ? "§a" : "§e")} §7${ok}/${R.length}`; };
const reqRows = (R) => (R.length ? R.map((r) => `${r.ok ? "§a✔" : "§c✘"} ${r.ok ? "§7" : "§f"}${r.label} §8(${fmt(Math.min(r.cur, r.need))}/${fmt(r.need)})`) : ["§a✔ §7Nenhum requisito"]);
function depthOf(r, st) { let n = 1; for (let c = st; c?.from; c = r.stages[c.from]) n++; return n; }
function maxDepth(r) { let m = 1; for (const s of Object.values(r.stages)) m = Math.max(m, depthOf(r, s)); return m; }
/** caminho da raiz até o estágio atual */
function pathTo(r, st) { const p = []; for (let c = st; c; c = c.from ? r.stages[c.from] : null) p.unshift(c); return p; }

// ------------------------------------------------------------------ árvore visual
/** trilha: o caminho já percorrido (●), o estágio atual, e as ramificações seguintes com o avanço de cada uma */
function trail(player, d, r) {
  const st = stageOf(d), path = pathTo(r, st), L = [], H = have(player);
  path.forEach((s, i) => {
    const cur = s.id === st.id;
    L.push(`${cur ? "§a" : "§2"}● §l${s.name}§r${s.minLevel > 1 ? ` §8Nv.${s.minLevel}` : ""}${cur ? " §a« ATUAL" : ""}`);
    if (!cur) L.push("§2│");
  });
  const walk = (id, pre, last) => {
    const s = r.stages[id], R = evoReqs(d, s, H), ok = !evolveCheck(player, s), lord = isLordStage(s.id);
    const col = ok ? "§e" : lord ? "§5" : "§8";
    L.push(`${pre}${last ? "└─" : "├─"}${col}${ok ? "★" : "○"} §l${s.name}§r ${ok ? "§e(pronta)" : `${reqBar(R)}`}`);
    const kids = s.next ?? [];
    kids.forEach((k, j) => walk(k, pre + (last ? "   " : "│  "), j === kids.length - 1));
  };
  const nx = st.next ?? [];
  nx.forEach((k, j) => walk(k, "§8", j === nx.length - 1));
  if (!nx.length) L.push("§6★ Forma final da raça");
  return L.join("\n");
}

// ------------------------------------------------------------------ RAÇA (tela principal)
export function openRaceV2(player, back) {
  const d = getData(player);
  if (!d.raceChosen) return openRacePickV2(player, 0);
  const r = raceOf(d), st = stageOf(d), next = nextStages(d), H = have(player);
  const info = next.map((n) => ({ n, R: evoReqs(d, n, H), prog: evoProgress(d, n, H), ready: !evolveCheck(player, n) }));
  const ready = info.filter((x) => x.ready);
  const look = RACE_LOOK[STAGE_LOOK[st.id] ?? r.id];
  const need = d.level >= MAX_LEVEL ? 0 : xpToNext(d.level);
  const body = [
    `${r.color}§l${r.name.toUpperCase()} §r§7· estágio §f${depthOf(r, st)}/${maxDepth(r)}`,
    `§f${st.name}${isLordStage(st.id) ? " §5(Lord Demônio)" : ""}`,
    ready.length ? "§e§l★ EVOLUÇÃO DISPONÍVEL" : next.length ? "§7Próxima evolução: escolha um caminho à direita" : "§6Forma final alcançada",
    ...(ready.length ? [`${SAGE} §fCondições de evolução atendidas: §e${ready.map((x) => x.n.name).join("§f, §e")}§f.`] : []),
    SEP,
    `§eNível ${d.level}${d.level >= MAX_LEVEL ? " §6(MÁX.)" : ""}  ${d.level >= MAX_LEVEL ? "" : `${bar(d.xp, need, 10, "§e")} §7${fmt(d.xp)}/${fmt(need)} XP`}`,
    SEP,
    "§l§fTRILHA DE EVOLUÇÃO", trail(player, d, r),
    SEP,
    `§a+ ${r.bonus}`, `§c- ${r.penalty}`,
    `§bHabilidades raciais: ${st.skills.map(skillCol).join("§7, ") || "§f—"}`,
    ...(look ? [`§7Aparência: §f${look}`] : []),
  ].join("\n");
  const B = info.map(({ n, R, ready: ok }) => ({
    text: ok ? `§e§l★ ${n.name}\n§r§aDISPONÍVEL · toque para evoluir` : `§8§l${n.name}\n§r§7${isLordStage(n.id) ? "Lord Demônio · " : ""}${R.filter((x) => x.ok).length}/${R.length} requisitos · ${pct(evoProgress(d, n, H))}`,
    icon: "race_" + r.id, run: () => openEvolveV2(player, n.id, back),
  }));
  if (d.race === "slime") B.push({ text: "§l§bForma do Slime\n§r§7slime · humana · Mímico", icon: "race_slime", run: () => openSlimeForms(player, () => openRaceV2(player, back), menu) });
  if (d.race === "beastkin") B.push({ text: "§l§6Transformações de Carrion\n§r§7Forma Fera · Rei Besta · Besta Real", icon: "race_beastkin", run: () => openBeastForms(player, () => openRaceV2(player, back)) });   // 7.x
  B.push({ text: "§l§5Lord Demônio\n§r§7caminho do Verdadeiro Lorde Demônio", icon: "race_" + r.id, run: () => openLordV2(player, back) });
  if (d.race === LINEAGE_RACE) { const Lg = lineageOf(d); B.push({ text: Lg ? `§l${Lg.color}Linhagem: ${Lg.name}\n§r§7${LINEAGE_FORMS[formOfPlayer(d)].name} · árvore e formas` : "§l§6Escolher linhagem dracônica\n§r§7Veldora, Velzard, Velgrynd, Veldanava", icon: Lg ? `lin_${Lg.id}` : "race_dragonoid", run: () => openLineage(player) }); }
  B.push({ text: "§l§6Skills Ultimate e Magias Gigantes\n§r§7como despertar cada uma", icon: "menu_status", run: () => openUltimates(player, () => openRaceV2(player, back)) });
  B.push({ text: "§l§eNível e evolução de nível\n§r§7o que cada nível libera", icon: "menu_status", run: () => openLevelV2(player, () => openRaceV2(player, back)) });
  B.push({ text: "§l§bComparar raças\n§r§7fichas e árvores de todas as raças", icon: "menu_race", run: () => openRaceListV2(player, true, back) });
  B.push({ text: "§7« Voltar", icon: "back", run: () => back?.() });
  menu(player, `${r.color}§l${st.name.toUpperCase()}`, body, B, sgTheme(themeOf(r.id)));
  if (ready.length) { try { player.playSound("random.levelup", { volume: 0.35, pitch: 1.4 }); } catch { /* ignore */ } }
}

// ------------------------------------------------------------------ EVOLUÇÃO (detalhe de um estágio)
export function openEvolveV2(player, id, back) {
  const d = getData(player), r = raceOf(d), st = stageOf(d), n = r.stages[id], H = have(player);
  if (!n) return openRaceV2(player, back);
  const R = evoReqs(d, n, H), ready = !evolveCheck(player, n);
  const keys = Object.keys(ATTRIBUTES);
  const cmp = keys.map((k) => { const a = st.attrs?.[k] ?? 0, b = n.attrs?.[k] ?? 0; return b === a ? null : `§7${ATTRIBUTES[k].label}: §f${a} §8» ${b > a ? "§a▲" : "§c▼"} §f${b}`; }).filter(Boolean);
  const ch = evoChanges(st, n, (s) => hasSkill(d, s));
  if (ready) sageSay(player, "evo_ready", { cd: 1200 });
  const body = [
    `${r.color}§l${n.name.toUpperCase()}`, `§7${st.name} §8» §f${n.name}${isLordStage(n.id) ? " §5(Lord Demônio)" : ""}`,
    ready ? "§e§l★ PRONTA PARA EVOLUIR" : "§8○ BLOQUEADA",
    SEP, `§l§fREQUISITOS  ${reqBar(R)}`, ...reqRows(R),
    SEP, `${SAGE} §aAnálise da evolução:`, "§l§fO QUE MUDA", ...(cmp.length ? cmp : ["§7Atributos iguais aos atuais"]), ...ch.stats,
    "§6§lNOVAS HABILIDADES", ...(ch.skills.length ? ch.skills.filter((s) => SKILLS[s]).map((s) => skillLine(SKILLS[s])) : ["§7—"]),
    ...(n.next?.length ? [`§7Depois: §f${n.next.map((x) => r.stages[x].name).join("§7 ou §f")}`] : []),
    "§8Os bônus do novo estágio substituem os do atual.",
  ].join("\n");
  const B = [];
  if (ready) B.push({ text: "§a§lEVOLUIR AGORA\n§r§7inicia a cerimônia de evolução", icon: "race_" + d.race, run: () => { try { player.playSound("random.levelup", { volume: 0.6, pitch: 1.2 }); } catch { /* ignore */ } system.runTimeout(() => { const res = evolve(player, id); if (!res.ok) say(player, `§c${res.msg}`); }, 8); } });
  B.push({ text: "§7« Árvore da raça", icon: "back", run: () => openRaceV2(player, back) });
  menu(player, `${ready ? "§e" : "§d"}§lEVOLUIR: ${n.name.toUpperCase()}`, body, B, isLordStage(n.id) ? "world" : sgTheme(themeOf(r.id)));
}

// ------------------------------------------------------------------ EVOLUÇÃO PELO GRANDE SÁBIO (atalho do Livro e do chat)
export function openSageEvolution(player, back) {
  const d = getData(player);
  if (!d.raceChosen) return openRacePickV2(player, 0);
  const r = raceOf(d), st = stageOf(d), next = nextStages(d), H = have(player), again = () => openSageEvolution(player, back);
  const L = [`${SAGE} §aAnálise de evolução do hospedeiro.`, `${r.color}§l${st.name}§r §7· estágio §f${depthOf(r, st)}/${maxDepth(r)} §7· Nível §f${d.level}`, SEP];
  const B = [];
  if (!next.length) L.push("§6Forma final da raça alcançada.", "§7Restam o caminho do Lord Demônio e as Skills Ultimate.");
  for (const n of next) {
    const R = evoReqs(d, n, H), ok = !evolveCheck(player, n), ch = evoChanges(st, n, (s) => hasSkill(d, s));
    L.push(`${ok ? "§e★" : "§8○"} §l${n.name}§r ${ok ? "§e(pronta)" : reqBar(R)}${isLordStage(n.id) ? " §5Lord Demônio" : ""}`);
    if (ch.attrs.length || ch.stats.length) L.push(` ${[...ch.attrs, ...ch.stats].join(" ")}`);
    if (ch.skills.length) L.push(` §7Novas: ${ch.skills.map(skillCol).join("§7, ")}`);
    L.push("");
    B.push({ text: ok ? `§e§l★ ${n.name}\n§r§aPRONTA · ver análise` : `§l${n.name}\n§r§7${R.filter((x) => x.ok).length}/${R.length} requisitos · ${pct(evoProgress(d, n, H))}`, icon: "race_" + r.id, run: () => openEvolveV2(player, n.id, back) });
  }
  if (next.some((n) => !evolveCheck(player, n))) { L.push(`${SAGE} §fCondições de evolução atendidas. Recomendo prosseguir.`); sageSay(player, "evo_ready", { cd: 1200 }); }
  B.push({ text: "§l§dÁrvore da raça\n§r§7trilha completa e Lord Demônio", icon: "race_" + r.id, run: () => openRaceV2(player, () => again()) });
  B.push({ text: "§7« Voltar", icon: "back", run: () => back?.() });
  menu(player, "§a§lANÁLISE DE EVOLUÇÃO", L.join("\n"), B, sageTh(player));
}

// ------------------------------------------------------------------ LORD DEMÔNIO
export function openLordV2(player, back) {
  const d = getData(player), r = raceOf(d), H = have(player);
  const opts = Object.values(r.stages).filter((s) => isLordStage(s.id)).map((ld) => {
    let c = r.stages[ld.from], onPath = false; while (c) { if (c.id === d.raceStage) { onPath = true; break; } c = c.from ? r.stages[c.from] : null; }
    return { ld, from: r.stages[ld.from], onPath, here: ld.from === d.raceStage };
  }).filter((o) => o.onPath || isLordStage(d.raceStage));
  const L = ["§5§lCAMINHO DO LORD DEMÔNIO", "§7Qualquer raça desperta como Lord Demônio a partir do estágio final da sua árvore.", SEP];
  const B = [];
  if (isLordStage(d.raceStage)) L.push("§a● Você já é Lord Demônio.", `§7Habilidade: §f${skillName("lord_demon_dominion")}`);
  else if (!opts.length) L.push("§7Evolua até o estágio final da sua raça para abrir este caminho.");
  for (const o of opts) {
    const R = evoReqs(d, o.ld, H), ok = !evolveCheck(player, o.ld);
    L.push(`§f§l${o.from.name} §r§8» §5§lLord Demônio`, o.here ? `${ok ? "§e★ pronto" : reqBar(R)}` : "§7○ evolua primeiro até este estágio", ...(o.here ? reqRows(R) : []), "");
    if (o.here) B.push({ text: ok ? "§5§l★ Despertar como Lord Demônio\n§r§aFestival da Colheita" : "§8§lLord Demônio\n§r§7ver requisitos", icon: "race_" + d.race, run: () => openEvolveV2(player, o.ld.id, back) });
  }
  B.push({ text: "§7« Árvore da raça", icon: "back", run: () => openRaceV2(player, back) });
  menu(player, "§5§lLORD DEMÔNIO", L.join("\n"), B, "world");
}

// ------------------------------------------------------------------ ESCOLHA / COMPARAÇÃO DE RAÇAS
function treeOf(r) {
  const L = [];
  const walk = (id, pre, last, root) => {
    const s = r.stages[id];
    L.push(`${root ? "" : `${pre}${last ? "└─" : "├─"}`}${isLordStage(s.id) ? "§5" : "§f"}${s.name}${s.minLevel > 1 ? ` §8Nv.${s.minLevel}` : ""}`);
    const k = s.next ?? []; k.forEach((x, j) => walk(x, root ? "§8" : pre + (last ? "   " : "│  "), j === k.length - 1, false));
  };
  walk(r.root, "", true, true);
  return L.join("\n");
}
// 8.9: REENCARNAÇÃO no estilo do vídeo de referência: cena de abertura -> carrossel de cartões (retrato de corpo inteiro, selo de dificuldade,
// Mana/Aura/Alinhamento, Habilidades intrínsecas, descrição, < ESCOLHER >) -> "Confirmar?" no mesmo cartão -> esfera "Reencarnação completa.".
// 8.13: ABERTURA COMPLETA na ordem do vídeo (tools/gen_sage_ui.py -> eth_sg_intro_form): disco de runas "0%"->"100%", esfera
// "Morte confirmada." / "Alma capturada. Está intacta." / "Sequência de reencarnação iniciada." e uma RODADA por revelação (até 3):
// quadro "Sorteio." + assinatura desenhada -> forma no céu -> TRIÂNGULO (habilidade única/ultimate; sem única, a intrínseca principal)
// ou FAIXA VERMELHA (cada resistência inicial da raça: habilidades de resistência e as resistências raciais res_* do estágio inicial).
// Cada rodada vai num botão de dados: marcador da rodada (§u§k) + tipo (§m§t triângulo, §m§r resistência, §m§a aptidão) + classe + nome.
export const INTRO_OPEN = 7.6, INTRO_ROUND = 7.4, INTRO_MAX = 3;   // = tools/gen_sage_ui.py (o validador confere)
const KIND = { tri: "§m§t", res: "§m§r", apt: "§m§a" };
const TIERM = { unique: "§n§1", ultimate: "§n§2", intrinsic: "§n§3" };
const RES_NAME = { res_physical: "Resistência Física", res_magic: "Resistência Mágica", res_fire: "Resistência ao Fogo", res_ice: "Resistência ao Gelo",
  res_lightning: "Resistência a Raios", res_void: "Resistência ao Vazio" };
const TIER_SND = { unique: "etheria.sage.tier.unique", ultimate: "etheria.sage.tier.ultimate", intrinsic: "etheria.sage.tier.intrinsic", res: "etheria.sage.tier.resistance", apt: "etheria.sage.tier.common" };
/** revelações da abertura para a raça sorteada (dados reais: habilidades do estágio inicial e resistências raciais) */
export function introReveals(r) {
  const st = r.stages[r.root], ids = st.skills.filter((s) => SKILLS[s]), tier = (id) => tierOf(SKILLS[id]);
  const out = [];
  const top = ids.filter((id) => tier(id) === "unique" || tier(id) === "ultimate");
  const tri = top.length ? top : ids.filter((id) => tier(id) === "intrinsic").slice(0, 1);
  for (const id of tri) out.push({ kind: "tri", tier: tier(id), name: SKILLS[id].name });
  const res = ids.filter((id) => tier(id) === "resistance").map((id) => SKILLS[id].name);
  for (const [k, v] of Object.entries(st.stats ?? {}).filter(([k, v]) => RES_NAME[k] && v > 0).sort((a, b) => b[1] - a[1])) res.push(`${RES_NAME[k]} ${v}%`);
  for (const n of res) out.push({ kind: "res", name: n });
  if (!out.length && ids.length) out.push({ kind: "apt", name: SKILLS[ids[0]].name });
  if (out.length > INTRO_MAX) {   // o vídeo tem 3 desejos: o que sobra entra junto na última faixa
    const last = out.slice(INTRO_MAX - 1); out.length = INTRO_MAX - 1;
    out.push({ ...last[0], name: last.map((x) => x.name).join(" · ") });
  }
  return out;
}
const introSeen = new Set();
/** abre a escolha de raça; na 1ª vez da sessão toca a abertura e começa na raça sorteada */
export function openRaceIntro(player) {
  const n = RACE_LIST.length;
  if (introSeen.has(player.id)) return openRacePickV2(player, 0);
  introSeen.add(player.id);
  const i = Math.floor(Math.random() * n), r = RACE_LIST[i];
  const rv = introReveals(r);
  // 9.x: a assinatura deixou de ser automática: o jogador DESENHA (câmera ou grade 3x3) e ganha a Habilidade Única da forma
  // (systems/drawintro.js). Se algo falhar, cai na abertura antiga (só as revelações da raça) para nunca travar a escolha de raça.
  try { return introDrawFlow(player, { r, reveals: rv, done: () => openRacePickV2(player, i) }); } catch (e) { console.warn(`[Etheria] desenho da abertura: ${e}`); }
  const data = rv.map((x, k) => `§u§${k + 1}${KIND[x.kind]}${TIERM[x.tier] ?? ""}§r§f${x.name}`);
  const sec = (t) => Math.round(t * 20);
  const sounds = [[sec(0.2), "etheria.sage.sfx.open"], [sec(2.8), "etheria.sage.sfx.skill"]];
  rv.forEach((x, k) => { const S = INTRO_OPEN + k * INTRO_ROUND; sounds.push([sec(S + 4.4), TIER_SND[x.kind === "tri" ? x.tier : x.kind] ?? TIER_SND.apt]); });
  scene(player, "intro", r.name, `Aptidão de ${r.name}`, "§lPular »", () => openRacePickV2(player, i), sec(INTRO_OPEN + rv.length * INTRO_ROUND + 0.4), data, sounds);
}
function cardBody(r, st, confirm) {
  const R = raceCardRanges(r), sk = st.skills.map(skillName);
  return [
    `§7${padTo("Mana", 64)}§f${R.mana}`, `§7${padTo("Aura", 64)}§f${R.aura}`, `§7${padTo("Alinhamento", 64)}§f${R.align}`, "",
    "§7Habilidades intrínsecas", sk.length ? `§f${sk.join("§7, §f")}` : "§8Nenhuma ao nascer.", "",
    `§f${r.desc}`,
    ...(confirm ? ["", "§cEscolha permanente."] : []),
  ].join("\n");
}
export function openRacePickV2(player, idx = 0, confirm = false) {
  const n = RACE_LIST.length, i = ((idx % n) + n) % n, r = RACE_LIST[i], st = r.stages[r.root];
  sageSay(player, confirm ? "birth_done" : "birth_analyzing", { cd: confirm ? 200 : 600 });
  cardMenu(player, r.id, `§f${r.name}`, cardBody(r, st, confirm), [
    { text: "§l<", run: () => openRacePickV2(player, i - 1) },
    { text: "§lESCOLHER", run: () => (confirm ? confirmRace(player, r) : openRacePickV2(player, i, true)) },
    { text: "§l>", run: () => openRacePickV2(player, i + 1) },
  ], `§l§r§${RACE_DIFF[r.id] ?? 1}${confirm ? "§t§y" : ""}`);
}
function confirmRace(player, r) {
  if (!chooseRace(player, r.id)) return;
  say(player, `§aVocê agora é ${r.name}!`);
  scene(player, "outro", "Reencarnação completa.", r.name, "§lContinuar »", () => system.runTimeout(() => openClass(player, true), 10), 130);
}
/** "Confirmar?" = o mesmo cartão da raça (2º toque em ESCOLHER confirma) */
export function openRaceConfirmV2(player, id) {
  const idx = RACE_LIST.findIndex((x) => x.id === id);
  if (idx < 0) return openRacePickV2(player, 0);
  return openRacePickV2(player, idx, true);
}
export function openRaceListV2(player, view = false, back) {
  const d = getData(player);
  const B = RACE_LIST.map((r, i) => ({ text: `${r.color}§l${r.name}${d.race === r.id ? " §a●" : ""}\n§r§7${raceStyle(RACE_LIST, r.stages[r.root])}`, icon: "race_" + r.id, run: () => (view ? openRaceViewV2(player, i, back) : openRacePickV2(player, i)) }));
  if (view) B.push({ text: "§7« Voltar", icon: "back", run: () => openRaceV2(player, back) });
  menu(player, view ? "§l§6RAÇAS DO MUNDO" : "§l§6ESCOLHA SUA RAÇA", [view ? "§l§fRAÇAS DO MUNDO" : "§e§lESCOLHA SUA RAÇA", SEP, "§7Cada raça tem atributos, habilidades raciais, uma árvore de evolução própria, o caminho do Lord Demônio e uma linha de Agilidades Supremas.", ...(view ? [] : ["", "§cA escolha é permanente."])].join("\n"), B, sgTheme("tree"));
}
function openRaceViewV2(player, idx, back) {
  const r = RACE_LIST[idx], st = r.stages[r.root];
  menu(player, `${r.color}§l${r.name.toUpperCase()}`, [`${r.color}§l${r.name.toUpperCase()}`, `§f${r.desc}`, SEP, raceSheet(RACE_LIST, r, st, skillName), SEP, "§l§fÁRVORE DE EVOLUÇÃO", treeOf(r)].join("\n"),
    [{ text: "§7« Raças", icon: "back", run: () => openRaceListV2(player, true, back) }], sgTheme(themeOf(r.id)));
}

// ------------------------------------------------------------------ NÍVEL E EVOLUÇÃO DE NÍVEL
/** marcos reais à frente do jogador: evolução da raça, agilidades, linhagem e pontos */
function milestones(player, d) {
  const out = [], r = raceOf(d);
  for (const n of nextStages(d)) if (n.minLevel > d.level) out.push([n.minLevel, `${r.color}Evolução: §f${n.name}`]);
  const L = AGILITY_LINES[d.race];
  if (L) L.stages.forEach((sk, i) => { if (!hasSkill(d, sk.id) && AGI_GATES[i].level > d.level) out.push([AGI_GATES[i].level, `§bAgilidade: §f${sk.name}`]); });
  const Lg = lineageOf(d);
  if (Lg) for (const t of Lg.tiers) if (t.lvl > d.level && !hasSkill(d, t.skill)) out.push([t.lvl, `${Lg.color}Linhagem: §f${skillName(t.skill)}`]);
  for (const f of Object.values(LINEAGE_FORMS)) if (Lg && f.lvl > d.level) out.push([f.lvl, `§6Forma: §f${f.name}`]);
  const nextSp = d.level + (SKILL_POINT_EVERY - (d.level % SKILL_POINT_EVERY));
  if (nextSp <= MAX_LEVEL) out.push([nextSp, "§bPonto de habilidade"]);
  return out.sort((a, b) => a[0] - b[0]).slice(0, 7);
}
/** 8.24: cabeçalho da FICHA do Sábio (painel direito da janela): nome, raça · classe, nível + XP e as 3 barras com números, uma por linha
 *  8.25: compact = o cartão de status gráfico (barras + números) está na janela -> só nome, raça · classe e nível */
export function sheetHead(player, d = getData(player), compact = false) {
  const s = getStats(player), hp = getHealth(player), r = raceOf(d), st = stageOf(d);
  const top = d.level >= MAX_LEVEL, need = top ? 0 : xpToNext(d.level);
  const cls = d.class ? CLASSES[d.class]?.name ?? "—" : "sem classe";
  const head = [`§f§l${player.name}`, `${r.color}${st.name} §7· §f${cls}`, `§e§lNível ${d.level}${top ? " §6(MÁX.)" : ""}`];
  if (compact) return head;
  return [
    ...head,
    top ? "§6Nível máximo alcançado" : `${bar(d.xp, need, 10, "§e")} §f${fmt(d.xp)}/${fmt(need)} XP`,
    "",
    `§cVida    ${bar(hp.cur, hp.max, 10, "§c")} §f${Math.ceil(hp.cur)}/${Math.ceil(hp.max)}`,
    `§9Mana    ${bar(d.mana, s.maxMana, 10, "§9")} §f${Math.floor(d.mana)}/${s.maxMana}`,
    `§aStamina ${bar(d.stamina, s.maxStamina, 10, "§a")} §f${Math.floor(d.stamina)}/${s.maxStamina}`,
  ];
}
/** 8.25: valores das barras do cartão de status (forms.js statBlock) */
export function sheetStats(player, d = getData(player)) {
  const s = getStats(player), hp = getHealth(player), top = d.level >= MAX_LEVEL;
  return { hp: [Math.ceil(hp.cur), Math.ceil(hp.max)], mp: [d.mana, s.maxMana], st: [d.stamina, s.maxStamina], xp: top ? null : [d.xp, xpToNext(d.level)] };
}

export function openLevelV2(player, back) {
  const d = getData(player), s = getStats(player);
  const ms = milestones(player, d);
  const body = (compact) => [
    ...sheetHead(player, d, compact),
    d.level < MAX_LEVEL ? `§7Faltam §f${fmt(xpToNext(d.level) - d.xp)} XP §7para o Nv.${d.level + 1}` : "",
    "",
    "§l§fPONTOS", `§a${d.attributePoints} atributo §7· §b${d.skillPoints} habilidade`,
    `§8+${ATTR_POINTS_PER_LEVEL} atributo por nível · +1 habilidade a cada ${SKILL_POINT_EVERY} níveis`,
    "", "§l§fPRÓXIMOS MARCOS", ...(ms.length ? ms.map(([lv, t]) => `${lv <= d.level ? "§a★" : "§8○"} §eNv.${lv} §r${t}`) : ["§6Todos os marcos alcançados"]),
    "", "§l§fATRIBUTOS", ...Object.entries(ATTRIBUTES).map(([k, v]) => `§7${v.label}: §f${d.attributes[k]}`),
    `§7Ataque §f${s.atk.toFixed(1)} §7· Crítico §f${s.crit.toFixed(0)}% §7· Redução §f${(s.reduction * 100).toFixed(0)}%`,
  ].join("\n");
  menu(player, `§e§lNÍVEL ${d.level}`, body, [
    { text: `§a§lAtributos\n§r§8${d.attributePoints} ponto(s) livre(s)`, icon: "menu_status", run: () => openAttributes(player) },
    { text: "§l§dEvolução\n§r§8raça e Lord Demônio", icon: "race_" + d.race, run: () => openRaceV2(player, () => openLevelV2(player, back)) },
    { text: "§l§5Poderes\n§r§8linhas e linhagens", icon: "menu_skills", run: () => openPowers(player, () => openLevelV2(player, back)) },
    { text: "§lTítulos\n§r§8trocar o título", icon: "menu_ranking", run: () => openTitles(player) },
    { text: "§7« Voltar", icon: "back", run: () => back?.() },
  ], sgTheme(themeOf(d.race)), { stats: sheetStats(player, d) });   // 8.25: janela do Sábio com o cartão de status
}

/** 6.81: lista das Skills Ultimate com os requisitos reais (systems/ultimates.js ultReqs) */
export function openUltimates(player, back) {
  const d = getData(player);
  const B = [...ULTIMATES, ...GRANDS].map((u) => {
    const R = ultReqs(d, u.id), own = hasSkill(d, u.id);
    return { text: own ? `§6§l${u.name}\n§r§aDESPERTADA` : `§8§l${u.name}\n§r§7${R.filter((r) => r.ok).length}/${R.length} requisitos`, icon: "textures/ui/etheria/skill_" + u.id,
      run: () => menu(player, `§6§l${u.name.toUpperCase()}`, [`§f${u.desc}`, "", `§7Mana §b${u.mana} §7· Recarga §e${u.cd}s`, "", ...R.map((r) => `${r.ok ? "§a✔" : "§c✘"} §7${r.txt}`), "", "§8Também pode surgir por sorte ao devorar com o Predador."].join("\n"),
        [{ text: "§7« Voltar", icon: "back", run: () => openUltimates(player, back) }], "world") };
  });
  B.push({ text: "§7« Voltar", icon: "back", run: () => back?.() });
  menu(player, "§6§lSKILLS ULTIMATE", `§7Despertadas: §e${ULTIMATES.filter((u) => hasSkill(d, u.id)).length}/${ULTIMATES.length}`, B, "world");
}

// systems/naming.js - 10.x: NOMEAÇÃO v2 (Tensura). Base: docs/tensura_pesquisa.md (seções 3-4) e a versão 8.26.1 do próprio usuário.
// Regras PROVISÓRIAS (memória, não verificadas na wiki): números em config.js -> NAMING.
//  - Nomeador: nível mínimo (ou Lord Demônio/Slime), mana mínima, limite de nomeados ativos e recarga entre nomeações.
//  - JOGADOR amigo: recebe um formulário Aceitar/Recusar (MessageFormData). Só ao aceitar algo é gasto. Ganha o nome (nameTag),
//    pontos de atributo/habilidade, níveis extras (sem passar o nomeador), 1 passo de evolução de raça se possível, e vira aliado:
//    as habilidades de um nunca atingem o outro (systems/combat.js -> linkPair). O nomeador gasta mana e fica ESGOTADO
//    (fraqueza, lentidão, regeneração de mana zerada) por um tempo proporcional ao nível do alvo.
//  - CRIATURA (pet, mob passivo, monstro do addon submisso com <= 50% de vida, demônio de pacto): vira subordinada com o nome,
//    tag de aliado, evolução (vida extra, força) e segue o dono (systems/soulcorridor.js).
//  - Rompimento: !nomear romper [nome] (qualquer lado). O nomeado mantém o nome; o vínculo e os bônus compartilhados acabam.
// Dados: getData -> givenName, namedBy {id,name}, named [{id,name,givenName,since,kind,type}], nameCd (ms), persist [{id,until,...}].
import { world, system } from "@minecraft/server";
import { MessageFormData } from "@minecraft/server-ui";
import { NAMING, ALLY_TAG, MAX_LEVEL } from "../config.js";
import { getData, markDirty, saveNow } from "../core/db.js";
import { on, EV } from "../core/bus.js";
import { say, isValid, dist, healthComp } from "../core/utils.js";
import { refreshName, evolve, evolveCheck } from "./race.js";
import { nextStages, isLordStage } from "../data/races.js";
import { applyDerivedStats } from "./stats.js";
import { linkPair, unlinkPair } from "./combat.js";
import { addBuff } from "./effects.js";
import { show } from "./ui/forms.js";
import { BOSS_BY_TYPE } from "../data/bosses.js";
import { ctx, burst, column, ringFlat, disc, CIRCLE, snd } from "./fxlib.js";

const P = "§d[Nomeação] §7";
export const clean = (s) => String(s ?? "").replace(/§./g, "").replace(/[\n\r]/g, " ").replace(/\s+/g, " ").trim().slice(0, NAMING.nameMax);
const now = () => Date.now();
const fmtS = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}min ${s % 60}s` : `${s}s`; };
const pending = new Map();   // targetId -> { from, fromName, name, until, cost }

// ---------------------------------------------------------------- efeitos persistentes (sobrevivem a sair/entrar: reaplicados pelo Corredor)
/** guarda um debuff/buff com prazo em ms reais (d.persist) e aplica já */
export function addPersist(player, id, sec, o = {}) {
  const d = getData(player); d.persist = (d.persist ?? []).filter((x) => x.id !== id && x.until > now());
  d.persist.push({ id, until: now() + sec * 1000, name: o.name, stats: o.stats, vanilla: o.vanilla, debuff: !!o.debuff });
  markDirty(player); applyPersist(player, d);
}
export function applyPersist(player, d = getData(player)) {
  if (!d.persist?.length) return;
  const t = now(), keep = [];
  for (const x of d.persist) {
    if (x.until <= t) continue; keep.push(x);
    const left = Math.min(60, (x.until - t) / 1000);   // renova em fatias (o laço do Corredor roda a cada 2 s)
    addBuff(player, x.id, left, { name: x.name, stats: x.stats, vanilla: x.vanilla, debuff: x.debuff });
  }
  if (keep.length !== d.persist.length) { d.persist = keep; markDirty(player); }
}
export const exhaustedFor = (player) => { const x = (getData(player).persist ?? []).find((p) => p.id === "name_exhaust"); return x ? Math.max(0, x.until - now()) : 0; };

// ---------------------------------------------------------------- requisitos
export const maxNamed = (d) => NAMING.maxBase + Math.floor((d.level ?? 1) / NAMING.maxPerLevels);
export const activeNamed = (d) => (d.named ?? []).length;
const lordLike = (d) => d.race === "slime" || isLordStage(d.raceStage);
export const costFor = (d, targetLevel, mult = 1) => Math.round(Math.max(NAMING.costBase + targetLevel * NAMING.costPerLevel, (d.mana ?? 0) * NAMING.costFrac) * mult);
/** motivo de não poder nomear agora (ou null) */
export function canName(player, cost = 0) {
  const d = getData(player);
  if (NAMING.races && !NAMING.races.includes(d.race) && !(NAMING.lordFree && lordLike(d))) return "Sua raça não domina a Nomeação.";
  if ((d.level ?? 1) < NAMING.minLevel && !(NAMING.lordFree && lordLike(d))) return `Requer nível ${NAMING.minLevel} (ou ser Lord Demônio/Slime).`;
  if ((d.nameCd ?? 0) > now()) return `A alma ainda se recupera da última nomeação (${fmtS(d.nameCd - now())}).`;
  if (exhaustedFor(player) > 0) return `Você está esgotado (${fmtS(exhaustedFor(player))}).`;
  if (activeNamed(d) >= maxNamed(d)) return `Limite de nomeados atingido (${activeNamed(d)}/${maxNamed(d)}). Rompa um vínculo ou suba de nível.`;
  if ((d.mana ?? 0) < Math.max(NAMING.minMana, cost)) return `Mana insuficiente (precisa de ${Math.max(NAMING.minMana, cost)}).`;
  return null;
}

// ---------------------------------------------------------------- custo pago pelo nomeador
function payNamer(player, cost, targetLevel) {
  const d = getData(player);
  d.mana = Math.max(0, (d.mana ?? 0) - cost);
  d.nameCd = now() + NAMING.cooldownSec * 1000;
  const sec = Math.min(NAMING.exhaustMaxSec, NAMING.exhaustBaseSec + Math.max(1, targetLevel) * NAMING.exhaustPerLevelSec);
  addPersist(player, "name_exhaust", sec, { name: "Esgotamento", debuff: true, stats: { manaRegen: -100, strength: -3, agility: -3 }, vanilla: [["weakness", 1], ["slowness", 1]] });
  markDirty(player);
  return sec;
}
function fxName(target, big = false) {
  try {
    const c = ctx(target, big ? 1.4 : 1), l = target.location;
    disc(c, l, { col: "gold", circle: CIRCLE.evolve, size: big ? 5 : 3.5, life: 2.2, rot: 40 });
    ringFlat(c, l, { col: "violet", n: 18, radius: 2.4, size: 0.18, life: 0.7, tile: 6 });
    column(c, l, { col: "gold", n: 14, h: 3.2, life: 1.1, r: 0.7, size: 0.15, tile: 6 });
    burst(c, { x: l.x, y: l.y + 1.1, z: l.z }, { col: "light", n: 16, spd: 2.4, size: 0.16, tile: 1 });
    snd(c, "random.levelup", { pitch: 0.8 });
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------- JOGADOR: pedido -> aceitar/recusar
/** nomeador pede para nomear outro jogador; o alvo recebe o formulário. Devolve { ok, msg }. */
export function requestPlayerNaming(namer, target, rawName) {
  const name = clean(rawName);
  if (!name) return fail(namer, "Nome vazio.");
  if (!isValid(target) || target.typeId !== "minecraft:player") return fail(namer, "Jogador não encontrado.");
  if (target.id === namer.id) return fail(namer, "Você não pode nomear a si mesmo.");
  const d = getData(namer), t = getData(target);
  if (t.namedBy) return fail(namer, `${target.name} já tem um vínculo de nome com ${t.namedBy.name}.`);
  if (d.namedBy?.id === target.id) return fail(namer, "Quem te nomeou não pode ser nomeado por você.");
  const cost = costFor(d, t.level ?? 1);
  const why = canName(namer, cost); if (why) return fail(namer, why);
  if (pending.has(target.id) && pending.get(target.id).until > system.currentTick) return fail(namer, `${target.name} já está decidindo outro pedido.`);
  const req = { from: namer.id, fromName: namer.name, name, until: system.currentTick + NAMING.requestSec * 20, cost };
  pending.set(target.id, req);
  say(namer, `${P}Pedido enviado a §f${target.name}§7 (nome §e${name}§7, custo previsto §b${cost}§7 de mana). Aguardando resposta...`);
  const lvlUp = Math.max(0, Math.min(NAMING.bonusLevels, (d.level ?? 1) - (t.level ?? 1)));
  const f = new MessageFormData().title("§l§dNOMEAÇÃO")
    .body(`§f${namer.name}§7 quer te dar um nome:\n\n§e§l「${name}」§r\n\n§7Ao aceitar você recebe:\n §a+${NAMING.bonusAttr} pontos de atributo, +${NAMING.bonusSkill} de habilidade${lvlUp ? `, +${lvlUp} nível` : ""}\n`
      + ` §a${NAMING.raceStep ? "evolução de raça (se o seu nível permitir)" : "bênção do nomeador"}\n §dCorredor da Alma§7: mana e vida compartilhadas, teleporte e sussurro\n`
      + ` §7Vocês viram aliados: as habilidades de um não ferem o outro.\n\n§8O pedido expira em ${NAMING.requestSec}s. Você pode romper o vínculo depois (!nomear romper).`)
    .button1("§2§lAceitar o nome").button2("§4§lRecusar");   // tons escuros: o botão do jogo é cinza-claro
  show(target, f, (r) => answer(target, r.selection === 0));
  system.runTimeout(() => { const p = pending.get(target.id); if (p === req) { pending.delete(target.id); const n = byId(req.from); if (n) say(n, `${P}§f${target.name}§7 não respondeu a tempo. Nada foi gasto.`); } }, NAMING.requestSec * 20 + 2);
  return { ok: true, msg: "pedido enviado" };
}
function fail(p, msg) { say(p, `${P}§c${msg}`); return { ok: false, msg }; }
const byId = (id) => { try { return world.getAllPlayers().find((p) => p.id === id); } catch { return undefined; } };

/** resposta do alvo (exportada para testes e para o comando !aceitar/!recusar) */
export function answer(target, accept) {
  const req = pending.get(target.id);
  if (!req) return fail(target, "Não há pedido de nomeação pendente.");
  pending.delete(target.id);
  const namer = byId(req.from);
  if (req.until < system.currentTick) return fail(target, "O pedido expirou.");
  if (!accept) { say(target, `${P}Você recusou o nome.`); if (namer) say(namer, `${P}§f${target.name}§7 recusou o nome §e${req.name}§7. Nada foi gasto.`); return { ok: false, msg: "recusado" }; }
  if (!namer) return fail(target, "Quem te nomeava saiu do mundo.");
  const d = getData(namer), t = getData(target);
  if (t.namedBy) return fail(target, "Você já tem um vínculo de nome.");
  const cost = costFor(d, t.level ?? 1), why = canName(namer, cost);
  if (why) { say(namer, `${P}§c${why}`); return fail(target, `A nomeação falhou: ${namer.name} não consegue mais pagar o nome.`); }
  const exSec = payNamer(namer, cost, t.level ?? 1);
  const first = !t.givenName && !t.namedOnce;
  t.givenName = req.name; t.namedBy = { id: namer.id, name: namer.name }; t.namedOnce = true;
  const gains = [];
  if (first) { t.attributePoints = (t.attributePoints ?? 0) + NAMING.bonusAttr; t.skillPoints = (t.skillPoints ?? 0) + NAMING.bonusSkill; gains.push(`+${NAMING.bonusAttr} atributos`, `+${NAMING.bonusSkill} habilidades`); }
  const up = first ? Math.max(0, Math.min(NAMING.bonusLevels, (d.level ?? 1) - (t.level ?? 1), MAX_LEVEL - (t.level ?? 1))) : 0;
  if (up > 0) { t.level += up; t.xp = 0; gains.push(`+${up} nível`); }
  const title = `Nomeado por ${namer.name}`;
  t.titles = t.titles ?? []; if (!t.titles.includes(title)) t.titles.push(title);
  d.named = (d.named ?? []).filter((x) => x.id !== target.id);
  d.named.push({ id: target.id, name: target.name, givenName: req.name, since: now(), kind: "player" });
  markDirty(namer); markDirty(target);
  linkPair(namer.id, target.id);
  clearBreak(namer.id, target.id);
  const evo = first && NAMING.raceStep ? raceStep(target) : null;
  if (evo) gains.push(`evolução: ${evo}`);
  applyDerivedStats(target); refreshName(target);
  try { saveNow(target); saveNow(namer); } catch { /* ignore */ }
  fxName(target, true);
  try { target.onScreenDisplay.setTitle(`§e${req.name}`, { subtitle: `§7nomeado por ${namer.name}`, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 15 }); } catch { /* ignore */ }
  say(target, `${P}Você aceitou o nome §e${req.name}§7 de §f${namer.name}§7. ${gains.join(", ") || "Vínculo renovado."}`);
  say(namer, `${P}Você nomeou §f${target.name}§7 como §e${req.name}§7. Gastou §b${cost}§7 de mana; esgotamento por §c${fmtS(exSec * 1000)}§7.`);
  return { ok: true, msg: "aceito", cost, evo };
}

/** 1 passo de evolução de raça pelo nome: só se o nível do estágio for atendido; o "custo" em moedas é dado pelo nome; nunca Lord Demônio */
function raceStep(target) {
  try {
    const d = getData(target);
    if (!d.raceChosen) return null;
    for (const st of nextStages(d)) {
      if (!st || isLordStage(st.id)) continue;
      const why = evolveCheck(target, st);
      if (why && !/moedas/.test(why)) continue;
      const gift = Math.max(0, (st.cost ?? 0) - (d.coins ?? 0));
      d.coins = (d.coins ?? 0) + gift;
      const r = evolve(target, st.id);
      if (r?.ok) return st.name;
      d.coins -= gift;
    }
  } catch (e) { console.warn(`[Etheria] evolução pelo nome: ${e}`); }
  return null;
}

// ---------------------------------------------------------------- CRIATURA
const isBoss = (e) => { try { return !!BOSS_BY_TYPE[e.typeId] || e.matches?.({ families: ["etheria_boss"] }); } catch { return false; } };
const family = (e, f) => { try { return !!e.matches?.({ families: [f] }); } catch { return false; } };
const tamedBy = (e) => { try { const t = e.getComponent("minecraft:tameable"); return t?.tamedToPlayerId ?? t?.tamedToPlayer?.id; } catch { return undefined; } };
const prop = (e, k) => { try { return e.getDynamicProperty(k); } catch { return undefined; } };
/** motivo de a criatura não aceitar o nome (ou null). opts.pact = demônio do próprio ritual (systems/demonsummon.js) */
export function mobRefusal(namer, e, opts = {}) {
  if (!isValid(e) || e.typeId === "minecraft:player") return "Alvo inválido.";
  const h = healthComp(e); if (!h) return "Isso não é uma criatura.";
  const owner = prop(e, "etheria:named_by");
  if (owner && owner !== namer.id) return "Essa criatura já tem um nome de outro mestre.";
  if (owner === namer.id) return "Você já nomeou essa criatura.";
  const pact = opts.pact || prop(e, "etheria:demon_owner") === namer.id;
  if (isBoss(e) && !pact) return "Chefes não aceitam nomes (derrote-os ou faça um pacto).";
  if (pact) {
    if (family(e, "primordial") || prop(e, "etheria:demon_rank") === "primordial") {
      if ((getData(namer).level ?? 1) < NAMING.primordialMinLevel) return `Um Primordial só aceita nome de quem tem nível ${NAMING.primordialMinLevel}+.`;
    }
    return null;
  }
  if (tamedBy(e) === namer.id) return null;
  if (!family(e, "monster")) return null;   // pacíficos (aldeões, animais) aceitam
  if (!String(e.typeId).startsWith("etheria:")) return "Monstros comuns não obedecem: só os do addon, pets ou demônios de pacto.";
  if (h.currentValue > h.effectiveMax * NAMING.mobSubmit) return `A criatura ainda resiste: deixe-a com no máx. ${Math.round(NAMING.mobSubmit * 100)}% de vida.`;
  return null;
}
/** nomeia uma criatura. Devolve { ok, msg } */
export function nameMob(namer, e, rawName, opts = {}) {
  const name = clean(rawName);
  if (!name) return fail(namer, "Nome vazio.");
  const refuse = mobRefusal(namer, e, opts); if (refuse) return fail(namer, refuse);
  const d = getData(namer), h = healthComp(e), lv = Math.max(1, Math.round((h?.effectiveMax ?? 20) / 10));
  const cost = costFor(d, lv, NAMING.mobCostMult), why = canName(namer, cost); if (why) return fail(namer, why);
  const exSec = payNamer(namer, cost, Math.ceil(lv / 2));
  applyMobBond(e, namer, name);
  d.named = (d.named ?? []).filter((x) => x.id !== e.id);
  d.named.push({ id: e.id, name: String(e.typeId).split(":")[1], givenName: name, since: now(), kind: "entity", type: e.typeId });
  markDirty(namer); try { saveNow(namer); } catch { /* ignore */ }
  fxName(e);
  say(namer, `${P}A criatura agora se chama §e${name}§7 e te segue. Gastou §b${cost}§7 de mana; esgotamento por §c${fmtS(exSec * 1000)}§7.`);
  return { ok: true, msg: "nomeada", cost };
}
const LONG = 20000000;
/** aplica nome, aliança e evolução numa criatura (também usado para reaplicar depois de carregar) */
export function applyMobBond(e, namer, name) {
  try { e.nameTag = `§e${name}\n§7de ${namer.name}`; } catch { /* ignore */ }
  try { e.addTag(ALLY_TAG); e.addTag("etheria_named"); } catch { /* ignore */ }
  try { e.setDynamicProperty("etheria:given_name", name); e.setDynamicProperty("etheria:named_by", namer.id); e.setDynamicProperty("etheria:named_by_name", namer.name); } catch { /* ignore */ }
  try { e.getComponent("minecraft:tameable")?.tame(namer); } catch { /* ignore */ }
  if (String(e.typeId).startsWith("etheria:")) { try { e.triggerEvent("etheria:ally"); } catch { /* ignore */ } }
  for (const [id, amp] of Object.entries(NAMING.mobBoost)) if (amp >= 0) { try { e.addEffect(id, LONG, { amplifier: amp, showParticles: false }); } catch { /* ignore */ } }
  try { const h = healthComp(e); system.runTimeout(() => { try { h?.setCurrentValue(h.effectiveMax); } catch { /* ignore */ } }, 2); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- ROMPIMENTO
const BREAK_KEY = "etheria:bond_breaks";   // pares rompidos com um dos lados fora do mundo: "nomeador|nomeado"
function loadBreaks() { try { const v = world.getDynamicProperty(BREAK_KEY); return typeof v === "string" ? JSON.parse(v) : []; } catch { return []; } }
function saveBreaks(a) { try { world.setDynamicProperty(BREAK_KEY, JSON.stringify(a.slice(-200))); } catch { /* ignore */ } }
function clearBreak(a, b) { const L = loadBreaks(), k = `${a}|${b}`, n = L.filter((x) => x !== k); if (n.length !== L.length) saveBreaks(n); }
/** rompe vínculos do jogador. which = nome (jogador, nome dado ou criatura) ou vazio = todos. Devolve quantos rompeu. */
export function breakBond(player, which) {
  const d = getData(player), w = clean(which).toLowerCase(); let n = 0;
  const match = (x) => !w || [x.name, x.givenName].some((s) => String(s ?? "").toLowerCase() === w);
  if (d.namedBy && (!w || String(d.namedBy.name).toLowerCase() === w || String(d.givenName ?? "").toLowerCase() === w)) {
    const nb = d.namedBy; cutPair(nb.id, player.id, nb.name, player); n++;
  }
  for (const x of [...(d.named ?? [])]) if (match(x)) { cutPair(player.id, x.id, player.name, null, x); n++; }
  if (n) {
    addPersist(player, "bond_break", NAMING.breakWeakSec, { name: "Vínculo rompido", debuff: true, vanilla: [["weakness", 0]] });
    say(player, `${P}§c${n} vínculo(s) rompido(s).§7 O nome continua; o Corredor da Alma se fecha.`);
  } else say(player, `${P}§cNenhum vínculo encontrado${w ? ` com "${which}"` : ""}.`);
  return n;
}
/** corta o par nomeador->nomeado dos dois lados (o lado fora do mundo é resolvido quando entrar) */
function cutPair(namerId, namedId, namerName, namedPlayer, entry) {
  unlinkPair(namerId, namedId);
  const namer = byId(namerId), named = namedPlayer ?? byId(namedId);
  if (namer) { const dn = getData(namer); dn.named = (dn.named ?? []).filter((x) => x.id !== namedId); markDirty(namer); say(namer, `${P}O vínculo com §f${entry?.givenName ?? named?.name ?? "?"}§7 foi rompido.`); }
  if (named) { const dt = getData(named); if (dt.namedBy?.id === namerId) { dt.formerNamedBy = dt.namedBy; delete dt.namedBy; markDirty(named); refreshName(named); } if (named !== namedPlayer) say(named, `${P}§f${namerName}§7 rompeu o vínculo de nome.`); }
  if (entry?.kind === "entity") {
    try { const e = world.getEntity(namedId); if (e && isValid(e)) { e.removeTag(ALLY_TAG); e.removeTag("etheria_named"); e.setDynamicProperty("etheria:named_by", undefined); e.nameTag = `§7${entry.givenName}`; } } catch { /* ignore */ }
    return;
  }
  if (!namer || !named) { const L = loadBreaks(); L.push(`${namerId}|${namedId}`); saveBreaks(L); }
}
/** ao entrar: refaz as ligações de aliança e aplica rompimentos feitos enquanto estava fora */
export function restoreBonds(player) {
  const d = getData(player), L = loadBreaks(); let changed = false, left = L;
  if (d.namedBy && L.includes(`${d.namedBy.id}|${player.id}`)) { d.formerNamedBy = d.namedBy; delete d.namedBy; changed = true; left = left.filter((x) => x !== `${d.formerNamedBy.id}|${player.id}`); say(player, `${P}Seu vínculo de nome foi rompido enquanto você estava fora.`); }
  if (d.named?.length) { const before = d.named.length; d.named = d.named.filter((x) => !(x.kind === "player" && L.includes(`${player.id}|${x.id}`))); if (d.named.length !== before) { changed = true; left = left.filter((x) => !x.startsWith(player.id + "|")); } }
  if (left.length !== L.length) saveBreaks(left);
  if (changed) markDirty(player);
  if (d.namedBy) linkPair(d.namedBy.id, player.id);
  for (const x of d.named ?? []) if (x.kind === "player") linkPair(player.id, x.id);
  if (d.givenName) refreshName(player);
}

// ---------------------------------------------------------------- consultas
/** parceiros de alma online: [{ player, role: "namer"|"named", entry }] */
export function partners(player) {
  const d = getData(player), out = [];
  if (d.namedBy) { const p = byId(d.namedBy.id); if (p) out.push({ player: p, role: "namer" }); }
  for (const x of d.named ?? []) if (x.kind === "player") { const p = byId(x.id); if (p) out.push({ player: p, role: "named", entry: x }); }
  return out;
}
export const pendingFor = (target) => pending.get(target.id);
export function nearbyPlayers(player, r = NAMING.range) {
  try { return world.getAllPlayers().filter((o) => o.id !== player.id && o.dimension.id === player.dimension.id && dist(o.location, player.location) <= r); } catch { return []; }
}
/** criaturas próximas que podem ser nomeadas (a mirada primeiro) */
export function nearbyMobs(player, r = 12) {
  const out = [];
  try { for (const h of player.getEntitiesFromViewDirection({ maxDistance: r }) ?? []) if (h?.entity && h.entity.typeId !== "minecraft:player" && healthComp(h.entity)) out.push(h.entity); } catch { /* ignore */ }
  try {
    const list = player.dimension.getEntities({ location: player.location, maxDistance: r, excludeTypes: ["minecraft:player", "minecraft:item", "minecraft:xp_orb"] }) ?? [];
    for (const e of list) if (!out.some((x) => x.id === e.id) && healthComp(e) && !String(e.typeId).startsWith("etheria:vfx_") && !String(e.typeId).startsWith("etheria:npc_")) out.push(e);
  } catch { /* ignore */ }
  return out.slice(0, 12);
}

// ---------------------------------------------------------------- comando: !nomear <jogador|mob> <nome> | !nomear romper [nome] | !nomear aceitar|recusar
export function namingCmd(player, args, openMenu) {
  const a0 = String(args[0] ?? "").toLowerCase();
  if (!a0) return openMenu?.(player);
  if (a0 === "romper" || a0 === "quebrar") return breakBond(player, args.slice(1).join(" "));
  if (a0 === "aceitar" || a0 === "sim") return answer(player, true);
  if (a0 === "recusar" || a0 === "nao" || a0 === "não") return answer(player, false);
  const name = args.slice(1).join(" ");
  if (!clean(name)) return say(player, `${P}Uso: §f!nomear <jogador|mob> <nome>§7, §f!nomear romper [nome]§7 ou §f!nomear§7 (menu).`);
  if (a0 === "mob" || a0 === "criatura" || a0 === "pet") {
    const m = nearbyMobs(player)[0]; if (!m) return fail(player, "Nenhuma criatura perto (até 12 blocos).");
    return nameMob(player, m, name);
  }
  const t = nearbyPlayers(player, 64).find((o) => o.name.toLowerCase() === a0) ?? nearbyPlayers(player, 64).find((o) => o.name.toLowerCase().startsWith(a0));
  if (!t) return fail(player, `Jogador "${args[0]}" não está perto (até 64 blocos).`);
  return requestPlayerNaming(player, t, name);
}

export function startNaming() {
  on(EV.PLAYER_JOIN, ({ player }) => { try { restoreBonds(player); } catch (e) { console.warn(`[Etheria] nomeação (entrada): ${e}`); } });
  on(EV.PLAYER_RESPAWN, ({ player }) => { try { restoreBonds(player); } catch { /* ignore */ } });
  for (const p of world.getAllPlayers()) { try { restoreBonds(p); } catch { /* ignore */ } }
}

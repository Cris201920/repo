// systems/demonsummon.js - 10.x: RITUAL DE INVOCAÇÃO DE DEMÔNIOS + CONTRATO (Tensura, docs/tensura_pesquisa.md §5-6; regras PROVISÓRIAS).
// Fluxo: escolher o rank (menu ou !ritual <menor|maior|arqui|primordial> [cor]) -> canalizar parado no círculo (partículas fxlib, respeitam o nível de
// efeitos e o orçamento por tick) -> no fim consome oferendas e mana e rola a falha.
//  - Sucesso: o demônio surge (entidade do addon reaproveitada, com nome/tag) e oferece até 3 contratos (servo temporário, poder emprestado
//    pago com vida máxima, tesouro, magia proibida, NOME). Recusar/ignorar: ele volta ao abismo. Nomeado (systems/naming.js) = aliado fixo.
//  - Falha: o demônio vem HOSTIL (no ritual primordial, o próprio Primordial como chefe), explosão sem quebrar blocos e "marca do demônio".
// Dados: data/demons.js. Persistência: d.pacts [{rank, demon, terms, since}] (máx. 30).
import { world, system } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { DEMONS, ALLY_TAG } from "../config.js";
import { DEMON_RANKS, RANK_ORDER, PRIMORDIALS, BARGAINS } from "../data/demons.js";
import { BOSS_BY_TYPE } from "../data/bosses.js";
import { getData, markDirty, saveNow } from "../core/db.js";
import { say, isValid, dist, countItem, removeItem, giveItem, pick } from "../core/utils.js";
import { getStats } from "./stats.js";
import { grantSkill, hasSkill } from "./skills.js";
import { SKILLS } from "../data/skills.js";
import { addPersist, nameMob, clean } from "./naming.js";
import { menu, show } from "./ui/forms.js";
import { ctx, disc, ringFlat, column, implode, burst, mote, snd, CIRCLE } from "./fxlib.js";

const P = "§4[Ritual] §7";
const rituals = new Map();   // playerId -> estado do ritual em andamento
const demons = new Map();    // entityId -> { owner, rank, prim, until (tick) | 0 = sem contrato, contracted }
const ITEM_NAME = { "etheria:demonite_shard": "Pedra Demoníaca", "minecraft:bone": "Osso", "minecraft:emerald": "Esmeralda", "minecraft:diamond": "Diamante",
  "minecraft:blaze_rod": "Vara de Blaze", "minecraft:nether_star": "Estrela do Nether", "etheria:mana_crystal": "Cristal de Mana" };
const iname = (id) => ITEM_NAME[id] ?? id.split(":")[1];
const RANK_ALIAS = { menor: "lesser", lesser: "lesser", maior: "greater", greater: "greater", arqui: "arch", arquidemonio: "arch", arch: "arch", primordial: "primordial" };

// ---------------------------------------------------------------- requisitos
export function ritualRefusal(player, rankId, primKey) {
  const R = DEMON_RANKS[rankId]; if (!R) return "Rank desconhecido.";
  const d = getData(player);
  if (rituals.has(player.id)) return "Você já está conduzindo um ritual.";
  if ((d.level ?? 1) < R.minLevel) return `Requer nível ${R.minLevel}.`;
  if ((d.mana ?? 0) < R.mana) return `Mana insuficiente (${R.mana}).`;
  for (const [id, n] of R.offerings) if (countItem(player, id) < n) return `Falta oferenda: ${n}x ${iname(id)} (tem ${countItem(player, id)}).`;
  if (rankId === "primordial") {
    if (!PRIMORDIALS[primKey]) return "Escolha a cor do Primordial.";
    if (R.needArchPact && !(d.pacts ?? []).some((x) => x.rank === "arch" || x.rank === "primordial") && !primordialSlain(d)) return "Ritual maior: faça antes um pacto com um Arquidemônio (ou derrote um Primordial).";
  }
  return null;
}
const primordialSlain = (d) => Object.values(PRIMORDIALS).some((p) => p.boss && (d.bossKills?.[BOSS_BY_TYPE[p.boss]?.key] ?? 0) > 0);
export function failChance(player, R) {
  const s = getStats(player); return Math.max(R.failChance * 0.5, R.failChance - (s.int ?? 0) * DEMONS.intFailCut);
}

// ---------------------------------------------------------------- canalização (o tamanho do disco é meia-largura: size = raio)
export function startRitual(player, rankId, primKey) {
  rankId = RANK_ALIAS[rankId] ?? rankId;
  const why = ritualRefusal(player, rankId, primKey); if (why) { say(player, `${P}§c${why}`); return { ok: false, msg: why }; }
  const R = DEMON_RANKS[rankId], l = player.location, center = { x: Math.floor(l.x) + 0.5, y: Math.floor(l.y), z: Math.floor(l.z) + 0.5 };
  const st = { rank: rankId, prim: primKey, center, t: 0, len: R.channelSec * 20, dim: player.dimension };
  st.handle = system.runInterval(() => { try { step(player, st); } catch (e) { stop(player, st, `erro: ${e}`); } }, 5);
  rituals.set(player.id, st);
  say(player, `${P}O círculo de ${R.color}${R.name}§7 se abre. Fique dentro dele por §f${R.channelSec}s§7.`);
  return { ok: true, msg: "canalizando" };
}
function stop(player, st, why) {
  try { system.clearRun(st.handle); } catch { /* ignore */ }
  rituals.delete(player.id);
  if (why) say(player, `${P}§cRitual interrompido: ${why}. Nada foi consumido.`);
}
export const ritualOf = (player) => rituals.get(player.id);
function step(player, st) {
  if (!isValid(player)) return stop(player, st, null);
  if (player.dimension.id !== st.dim.id || dist({ x: player.location.x, y: st.center.y, z: player.location.z }, st.center) > DEMONS.moveTol) return stop(player, st, "você saiu do círculo");
  st.t += 5;
  drawCircle(player, st);
  const pct = Math.min(1, st.t / st.len);
  if (st.t % 10 === 0) { try { player.onScreenDisplay.setActionBar(`§4Ritual §8[${"§c|".repeat(Math.round(pct * 20))}${"§8|".repeat(20 - Math.round(pct * 20))}§8] §f${Math.round(pct * 100)}%`); } catch { /* ignore */ } }
  if (st.t >= st.len) { stop(player, st, null); complete(player, st); }
}
/** círculo: disco girando + anel + 5 colunas de chama nos vértices do pentagrama + runas em órbita; no último quarto, implosão no centro */
export function drawCircle(player, st) {
  const R = DEMON_RANKS[st.rank], c = ctx(player, 1), col = st.prim ? PRIMORDIALS[st.prim].col : R.circle === "blood" ? "blood" : R.circle === "void" ? "void" : "shadow";
  const C = st.center, k = st.t / st.len, r = R.ring;
  if (st.t % 20 === 5) { disc(c, C, { col, circle: CIRCLE[R.circle] ?? CIRCLE.shadow, size: r * 1.05, life: 1.15, rot: 25 + k * 60 }); disc(c, C, { col: "ember", circle: CIRCLE.blood, size: r * 0.6, life: 1.15, rot: -40, y: 0.1 }); }
  if (st.t % 10 === 0) ringFlat(c, C, { col, n: 14, radius: r, size: 0.18, life: 0.6, tile: 13 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + k * 0.6, p = { x: C.x + Math.cos(a) * r * 0.92, y: C.y, z: C.z + Math.sin(a) * r * 0.92 };
    column(c, p, { col: i % 2 ? "ember" : col, n: 2, h: 1.2 + k * 2.4, life: 0.7, r: 0.18, size: 0.2, tile: 8 });
  }
  for (let j = 0; j < 3; j++) { const a = st.t * 0.25 + (j * Math.PI * 2) / 3; mote(c, { x: C.x + Math.cos(a) * r * 0.55, y: C.y + 1.2 + Math.sin(a * 0.7) * 0.3, z: C.z + Math.sin(a) * r * 0.55 }, { col: j ? col : "gold", size: 0.32, life: 0.8, tile: 13 + (st.t / 5 + j) % 3 }); }
  if (k > 0.75 && st.t % 10 === 0) implode(c, { x: C.x, y: C.y + 1, z: C.z }, { col, n: 10, radius: r, size: 0.16, tile: 1 });
  if (st.t % 40 === 0) snd(c, "mob.wither.ambient", { pitch: 0.6 + k * 0.4, vol: 0.5 });
}

// ---------------------------------------------------------------- resultado
export function complete(player, st, roll = Math.random()) {
  const R = DEMON_RANKS[st.rank], d = getData(player);
  for (const [id, n] of R.offerings) if (countItem(player, id) < n) { say(player, `${P}§cAs oferendas sumiram do seu inventário. O círculo se apaga.`); return { ok: false, msg: "sem oferendas" }; }
  if ((d.mana ?? 0) < R.mana) { say(player, `${P}§cA mana se esgotou antes do fim.`); return { ok: false, msg: "sem mana" }; }
  for (const [id, n] of R.offerings) removeItem(player, id, n);
  d.mana -= R.mana; markDirty(player);
  const C = st.center, c = ctx(player, 1.3), col = st.prim ? PRIMORDIALS[st.prim].col : "shadow";
  burst(c, { x: C.x, y: C.y + 1, z: C.z }, { col, n: 26, spd: 4, size: 0.22, tile: 9 });
  disc(c, C, { col, circle: CIRCLE[R.circle] ?? CIRCLE.shadow, size: R.ring * 1.05, life: 2.6, rot: 12, a: 0.8 });   // o círculo apaga devagar
  if (roll < failChance(player, R)) return failRitual(player, st);
  const e = spawnDemon(player, st, false); if (!e) { say(player, `${P}§cO demônio não encontrou espaço para surgir aqui.`); return { ok: false, msg: "sem espaço" }; }
  demons.set(e.id, { owner: player.id, rank: st.rank, prim: st.prim, until: system.currentTick + DEMONS.stayAfterSec * 20, contracted: false, name: demonName(st) });
  system.runTimeout(() => { const s = demons.get(e.id); if (s && !s.contracted) depart(e, "voltou ao abismo sem contrato"); }, DEMONS.stayAfterSec * 20);
  say(player, `${P}${demonName(st)}§7 atendeu ao chamado. "Diga o que deseja, invocador."`);
  system.runTimeout(() => { try { if (isValid(player) && isValid(e)) openBargain(player, e); } catch { /* ignore */ } }, 10);
  return { ok: true, msg: "invocado", entity: e };
}
const demonName = (st) => st.prim ? `${PRIMORDIALS[st.prim].color}${PRIMORDIALS[st.prim].name} §7(${PRIMORDIALS[st.prim].title})` : `${DEMON_RANKS[st.rank].color}${pick(DEMON_RANKS[st.rank].names)}`;
function spawnDemon(player, st, hostile) {
  const R = DEMON_RANKS[st.rank], C = st.center;
  const type = hostile && st.prim && DEMONS.primordialFailBoss && PRIMORDIALS[st.prim].boss ? PRIMORDIALS[st.prim].boss : R.mob;
  let v = { x: 0, z: 1 }; try { const w = player.getViewDirection(), l = Math.hypot(w.x, w.z); if (l > 0.1) v = { x: w.x / l, z: w.z / l }; } catch { /* ignore */ }
  const at = { x: C.x + v.x * 2.5, y: C.y + 0.2, z: C.z + v.z * 2.5 };   // surge no círculo, à frente do invocador (não dentro dele)
  let e; try { e = player.dimension.spawnEntity(type, at); } catch { return null; }
  if (!e || !isValid(e)) return null;
  try { const c = ctx(player, 1.2); column(c, at, { col: hostile ? "blood" : "violet", n: 16, h: 3.5, life: 0.9, r: 0.7, size: 0.24, tile: 9 }); disc(c, at, { col: hostile ? "blood" : "void", circle: CIRCLE.void, size: 1.6, life: 1.6, rot: 90 }); } catch { /* ignore */ }
  try { e.setDynamicProperty("etheria:demon_rank", st.rank); if (!hostile) e.setDynamicProperty("etheria:demon_owner", player.id); } catch { /* ignore */ }
  if (!hostile) {
    try { e.nameTag = demonName(st); e.addTag(ALLY_TAG); e.addTag("etheria_demon"); e.addTag("etheria_demon_temp"); } catch { /* ignore */ }
    try { e.triggerEvent("etheria:ally"); } catch { /* ignore */ }
    if (st.rank === "primordial" || st.rank === "arch") { try { e.addEffect("health_boost", 20000000, { amplifier: st.rank === "primordial" ? 9 : 4, showParticles: false }); e.addEffect("strength", 20000000, { amplifier: st.rank === "primordial" ? 3 : 1, showParticles: false }); } catch { /* ignore */ } }
  } else { try { if (type === R.mob) e.nameTag = `§c${pick(R.names.length ? R.names : ["Demônio Enfurecido"])} §8(hostil)`; } catch { /* ignore */ } }
  return e;
}
function failRitual(player, st) {
  const R = DEMON_RANKS[st.rank], C = st.center, c = ctx(player, 1.5);
  burst(c, { x: C.x, y: C.y + 1, z: C.z }, { col: "blood", n: 30, spd: 5, size: 0.3, tile: 9 });
  snd(c, "random.explode", { pitch: 0.7 });
  try { player.applyDamage(DEMONS.failHurt); } catch { /* ignore */ }
  try { player.dimension.spawnParticle("minecraft:huge_explosion_emitter", { x: C.x, y: C.y + 1, z: C.z }); } catch { /* ignore */ }
  addPersist(player, "demon_mark", DEMONS.markSec, { name: "Marca do Demônio", debuff: true, stats: { defense: -4, manaRegen: -30 }, vanilla: [["weakness", 0]] });
  const e = spawnDemon(player, st, true);
  say(player, `${P}§cO ritual falhou! ${e ? "O demônio surgiu enfurecido." : "O círculo explodiu."} §7Marca do Demônio por ${Math.round(DEMONS.markSec / 60)} min.`);
  return { ok: false, msg: "falhou", hostile: e };
}
function depart(e, why) {
  demons.delete(e?.id);
  if (!isValid(e)) return;
  try { const c = ctx(null, 1, e.dimension); burst(c, { x: e.location.x, y: e.location.y + 1, z: e.location.z }, { col: "black", n: 14, spd: 1.5, size: 0.3, tile: 9 }); } catch { /* ignore */ }
  try { e.remove(); } catch { try { e.kill(); } catch { /* ignore */ } }
  return why;
}

// ---------------------------------------------------------------- contrato
/** até 3 ofertas sorteadas do rank (o NOME sempre aparece quando o rank permite) */
export function offersFor(rankId) {
  const L = [...DEMON_RANKS[rankId].bargains], out = [];
  if (L.includes("name")) { out.push("name"); L.splice(L.indexOf("name"), 1); }
  while (out.length < 3 && L.length) out.push(L.splice(Math.floor(Math.random() * L.length), 1)[0]);
  return out;
}
function priceText(key, rankId) {
  const B = BARGAINS[key];
  if (B.price === "coins") return `§6${B.coins[rankId]} moedas`;
  if (B.price === "hp") return `§c-${B.hp[rankId]} de vida máx. por ${Math.round(B.sec / 60)} min`;
  if (B.price === "item") return `§d${B.item[1][rankId] ?? 0}x ${iname(B.item[0])}`;
  return "§bmana da Nomeação + esgotamento";
}
export function openBargain(player, e) {
  const s = demons.get(e.id); if (!s || s.owner !== player.id) return;
  const offers = s.offers ?? (s.offers = offersFor(s.rank));
  menu(player, "§l§4PACTO DEMONÍACO", `${s.name}§7 espera sua resposta.\n§8Ele parte em ${Math.max(0, Math.ceil((s.until - system.currentTick) / 20))}s se não houver contrato.`, [
    ...offers.map((k) => ({ text: `§l${BARGAINS[k].name}\n§r${priceText(k, s.rank)}`, icon: "menu_class", run: () => (k === "name" ? askDemonName(player, e) : takeBargain(player, e, k)) })),
    { text: "§7Dispensar o demônio", icon: "back", run: () => { depart(e, "dispensado"); say(player, `${P}Você dispensou o demônio.`); } },
  ], "world");
}
function askDemonName(player, e) {
  show(player, new ModalFormData().title("§l§4NOMEAR DEMÔNIO").textField("§7Nome (até 20 letras):", "ex.: Diablo"), (r) => takeBargain(player, e, "name", r.formValues?.[0]));
}
/** fecha o contrato `key` (exportado para testes). Devolve { ok, msg } */
export function takeBargain(player, e, key, name) {
  const s = demons.get(e?.id); if (!s || s.owner !== player.id || !isValid(e)) return { ok: false, msg: "sem demônio" };
  const B = BARGAINS[key], R = DEMON_RANKS[s.rank], d = getData(player);
  if (!B || !R.bargains.includes(key)) return { ok: false, msg: "contrato inválido" };
  const no = (m) => { say(player, `${P}§c${m}`); return { ok: false, msg: m }; };
  if (key === "servant") {
    const cost = B.coins[s.rank]; if ((d.coins ?? 0) < cost) return no(`Faltam moedas (${cost}).`);
    d.coins -= cost; s.contracted = true; s.until = system.currentTick + R.allySec * 20;
    try { e.removeTag("etheria_demon_temp"); e.addTag("etheria_demon_servant"); e.setDynamicProperty("etheria:demon_until", Date.now() + R.allySec * 1000); } catch { /* ignore */ }
    system.runTimeout(() => { const t = demons.get(e.id); if (t === s && !isNamed(e)) { depart(e, "contrato cumprido"); const o = world.getAllPlayers().find((p) => p.id === s.owner); if (o) say(o, `${P}O contrato terminou: o demônio voltou ao abismo.`); } }, R.allySec * 20);
    say(player, `${P}${s.name}§7 vai lutar ao seu lado por ${Math.round(R.allySec / 60)} min.`);
  } else if (key === "power" || key === "item") {
    addPersist(player, "demon_price", B.sec, { name: "Preço do Pacto", debuff: true, stats: { hp: -B.hp[s.rank] } });
    if (key === "power") { const v = B.stats[s.rank]; addPersist(player, "demon_power", B.sec, { name: "Poder Demoníaco", stats: { strength: v, intelligence: v, defense: Math.ceil(v / 2) } }); }
    else for (const [id, n] of B.items[s.rank]) giveItem(player, id, n);
    say(player, `${P}Pacto selado: ${B.name}. §cPreço: -${B.hp[s.rank]} de vida máxima por ${Math.round(B.sec / 60)} min.`);
    depart(e, "pacto cumprido");
  } else if (key === "skill") {
    const sk = R.skill; if (!SKILLS[sk]) return no("Essa magia não existe nesta versão.");
    if (hasSkill(d, sk)) return no(`Você já conhece ${SKILLS[sk].name}.`);
    const [iid, per] = B.item, n = per[s.rank] ?? 0;
    if (!removeItem(player, iid, n)) return no(`Faltam ${n}x ${iname(iid)}.`);
    grantSkill(player, sk);
    say(player, `${P}O demônio sussurra o segredo: você aprendeu §e${SKILLS[sk].name}§7.`);
    depart(e, "pacto cumprido");
  } else if (key === "name") {
    const r = nameMob(player, e, clean(name), { pact: true });
    if (!r.ok) return r;
    s.contracted = true; demons.delete(e.id);
    try { e.removeTag("etheria_demon_temp"); e.addTag("etheria_demon_named"); if (s.rank === "primordial") e.addEffect("resistance", 20000000, { amplifier: 1, showParticles: false }); } catch { /* ignore */ }
  }
  d.pacts = [...(d.pacts ?? []), { rank: s.rank, prim: s.prim ?? null, demon: String(s.name).replace(/§./g, ""), terms: key, since: Date.now() }].slice(-30);
  markDirty(player); try { saveNow(player); } catch { /* ignore */ }
  return { ok: true, msg: key };
}
const isNamed = (e) => { try { return !!e.getDynamicProperty("etheria:named_by"); } catch { return false; } };

// ---------------------------------------------------------------- menu
export function openRitual(player, back) {
  const d = getData(player);
  const line = (R) => { const why = ritualRefusal(player, R.id, R.id === "primordial" ? "noir" : undefined); return `§l${R.color}${R.name}\n§r${why ? "§c" + why.slice(0, 44) : `§7${R.mana} mana · ${R.channelSec}s · falha ${Math.round(failChance(player, R) * 100)}%`}`; };
  const body = [`§7Fique parado no círculo até o fim. Oferendas e mana só são gastas no final.`, `§8Pactos feitos: ${(d.pacts ?? []).length}`, "",
    ...RANK_ORDER.map((k) => `${DEMON_RANKS[k].color}${DEMON_RANKS[k].name}§7: nv ${DEMON_RANKS[k].minLevel}, ${DEMON_RANKS[k].offerings.map(([i, n]) => `${n}x ${iname(i)}`).join(", ")}`)].join("\n");
  menu(player, "§l§4RITUAL DE INVOCAÇÃO", body, [
    ...RANK_ORDER.map((k) => ({ text: line(DEMON_RANKS[k]), icon: "menu_class", run: () => (k === "primordial" ? openPrimordial(player, () => openRitual(player, back)) : startRitual(player, k)) })),
    ...(back ? [{ text: "§7« Voltar", icon: "back", run: back }] : []),
  ], "world");
}
function openPrimordial(player, back) {
  menu(player, "§l§4OS SETE PRIMORDIAIS", "§7Cada cor é um Primordial. §8(Nomes por cor: memória/[incerto])\n§cFalhar chama o Primordial como chefe.", [
    ...Object.entries(PRIMORDIALS).map(([k, p]) => ({ text: `§l${p.color}${p.name}\n§r§7${p.title}`, icon: "menu_class", run: () => startRitual(player, "primordial", k) })),
    { text: "§7« Voltar", icon: "back", run: back },
  ], "world");
}
export function ritualCmd(player, args) {
  const a = String(args[0] ?? "").toLowerCase();
  if (!a) return openRitual(player);
  if (a === "parar" || a === "cancelar") { const st = rituals.get(player.id); if (st) stop(player, st, "cancelado por você"); return; }
  return startRitual(player, RANK_ALIAS[a] ?? a, String(args[1] ?? "").toLowerCase() || undefined);
}

// ---------------------------------------------------------------- limpeza: servos temporários que sobraram de uma sessão anterior
export function startDemonSummon() {
  system.runInterval(() => {
    const seen = new Set();
    for (const p of world.getAllPlayers()) {
      let dim; try { dim = p.dimension; } catch { continue; }
      if (seen.has(dim.id)) continue; seen.add(dim.id);
      let list = []; try { list = dim.getEntities({ tags: ["etheria_demon"] }) ?? []; } catch { continue; }
      for (const e of list) {
        if (demons.has(e.id) || isNamed(e)) continue;
        let until; try { until = e.getDynamicProperty("etheria:demon_until"); } catch { /* ignore */ }
        if (!(typeof until === "number" && until > Date.now())) depart(e, "sem contrato ativo");
      }
    }
  }, 400);
}

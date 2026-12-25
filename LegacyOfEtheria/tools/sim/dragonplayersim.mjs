// tools/sim/dragonplayersim.mjs - 8.28.2: o JOGADOR transformado em dragão (Forma Dracônica / Dragão Verdadeiro) anima?
// Lê o player.entity.json REAL (RP), o player.json (BP) e as animações/geos etheria_ref_*, e:
//  A) referências: cada nome curto do scripts.animate existe no mapa "animations" e aponta para uma animação/controlador que existe
//     (exceto os do vanilla); as animações do dragão animam só ossos da geometria da linhagem; nenhuma condição do dragão compara TEXTO
//     (enum) nem usa variable.* / query.vertical_speed; nenhum controlador do dragão no jogador (eram eles que ficavam presos em "dead");
//     propriedades usadas declaradas no BP (client_sync, faixa certa) e total <= 32.
//  B) Molang: avalia as condições do scripts.animate (pesos) e das render controllers com um avaliador próprio, para as 4 linhagens x
//     2 formas x cada estado (parado, andar, correr, pulo, pairar, subir, planar, descer, voo rápido, descanso, defesa, pouso,
//     ações dact 1..15, morte, e "renasceu depois de morrer"): o dragão VISÍVEL sempre tem animação ativa, só da linhagem certa,
//     a animação esperada tem peso > 0 e os pesos de locomoção somam ~1 em qualquer velocidade (sem buraco = sem dragão parado).
//  C) scripts (mock): transformação por lineage.js -> raceparts.js grava etheria:pdrg junto de lin/lform; golpe (entityHitEntity) e
//     dano (entityHurt) mudam etheria:dact e voltam a 0; agachar parado -> dpose 1 (descanso); voo -> etheria:fly e bank; voltar à forma
//     base -> pdrg 0; morrer -> pdrg 0.
// NÃO prova (só no jogo): que o Bedrock aplica as animações aos ossos do geo extra do jogador, o tempo real de query.modified_move_speed
// do jogador, a troca brusca entre estados (sem blend_transition), sincronização cliente/servidor das propriedades.
// Uso (de LegacyOfEtheria/): node tools/sim/dragonplayersim.mjs
import { cpSync, rmSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, "../.."), RP = join(ROOT, "LegacyOfEtheria_RP"), BPD = join(ROOT, "LegacyOfEtheria_BP");
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
const results = []; let fails = 0;
const check = (name, ok, info = "") => { results.push(`${ok ? "ok   " : "FALHA"} ${name}${info ? "  — " + info : ""}`); if (!ok) fails++; };

const LINS = ["veldora", "velzard", "velgrynd", "veldanava"];
const isVanilla = (id) => !/etheria|tensura/.test(id);        // ids do jogo base (controller.animation.player.*, animation.humanoid.* ...)
const ent = J(join(RP, "entity/player.entity.json"))["minecraft:client_entity"].description;
const MAP = ent.animations, ANIMATE = ent.scripts.animate;
const PROPDEF = J(join(BPD, "entities/player.json"))["minecraft:entity"].description.properties;
const anims = {}; for (const f of readdirSync(join(RP, "animations"))) { try { Object.assign(anims, J(join(RP, "animations", f)).animations ?? {}); } catch (e) { check(`JSON ${f}`, false, String(e)); } }
const ctrls = {}; for (const f of readdirSync(join(RP, "animation_controllers"))) Object.assign(ctrls, J(join(RP, "animation_controllers", f)).animation_controllers ?? {});
const geos = {}; for (const f of readdirSync(join(RP, "models/entity")).filter((f) => /^etheria_(ref|mesh)_/.test(f))) for (const g of J(join(RP, "models/entity", f))["minecraft:geometry"]) geos[g.description.identifier] = new Set(g.bones.map((b) => b.name));
const rcs = {}; for (const f of readdirSync(join(RP, "render_controllers"))) Object.assign(rcs, J(join(RP, "render_controllers", f)).render_controllers ?? {});

// ------------------------------------------------------------ Molang mínimo (o que o player.entity usa nas condições do dragão)
function molang(src) {
  let js = src.replace(/\bquery\.property\('([^']+)'\)/g, (_, k) => `P(${JSON.stringify(k)})`)
    .replace(/\b(query|q)\.([a-z_]+)/g, (_, __, k) => `Q.${k}`).replace(/\bvariable\.([a-z_]+)/g, (_, k) => `V.${k}`)
    .replace(/\bmath\.([a-z_]+)/g, (_, k) => `M.${k}`).replace(/'([^']*)'/g, (_, s) => JSON.stringify(s));
  // eslint-disable-next-line no-new-func
  const f = new Function("P", "Q", "V", "M", `return (${js});`);
  return (ctx) => { const r = f((k) => (k in ctx.props ? ctx.props[k] : PROPDEF[k]?.default ?? 0), ctx.q, ctx.v ?? {}, M); return typeof r === "boolean" ? (r ? 1 : 0) : Number(r) || 0; };
}
const M = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)), sin: (d) => Math.sin(d * Math.PI / 180), cos: (d) => Math.cos(d * Math.PI / 180), abs: Math.abs, min: Math.min, max: Math.max, pow: Math.pow, sqrt: Math.sqrt };

// ============================================================ A) referências estáticas
const pdEntries = ANIMATE.filter((x) => typeof x === "object" && /^pd_/.test(Object.keys(x)[0])).map((x) => [Object.keys(x)[0], Object.values(x)[0]]);
let missShort = [], missId = [];
for (const x of ANIMATE) { const k = typeof x === "string" ? x : Object.keys(x)[0]; if (!(k in MAP)) missShort.push(k); }
for (const [k, id] of Object.entries(MAP)) if (!isVanilla(id) && !anims[id] && !ctrls[id]) missId.push(`${k}->${id}`);
check("todo nome curto do scripts.animate existe em animations", missShort.length === 0, missShort.join(","));
check("todo id de animations existe no RP (fora os do vanilla)", missId.length === 0, missId.slice(0, 8).join(","));
check("nenhum controlador do dragão no jogador (pdc_/p_<lin>_*)", !Object.keys(MAP).some((k) => /^pdc_/.test(k)) && !Object.values(MAP).some((v) => /etheria_ref\.p_/.test(v)));
check("nenhum nome curto é ao mesmo tempo animação e controlador", Object.entries(MAP).every(([k, v]) => !(v.startsWith("controller.") && MAP[k.replace(/^pdc_/, "pd_")] && k !== k.replace(/^pdc_/, "pd_"))));
check("condições do dragão: sem comparação de texto (enum), sem variable.*, sem vertical_speed", pdEntries.every(([, c]) => !/'|variable\.|vertical_speed/.test(c.replace(/query\.property\('[^']+'\)/g, ""))), pdEntries.filter(([, c]) => /'|variable\./.test(c.replace(/query\.property\('[^']+'\)/g, ""))).map(([k]) => k).slice(0, 4).join(","));
const QOK = new Set(["query.property", "query.is_on_ground", "query.modified_move_speed", "query.is_alive", "query.is_sneaking", "query.anim_time"]);
const qs = new Set(pdEntries.flatMap(([, c]) => c.match(/query\.[a-z_]+/g) ?? []));
check("condições do dragão só com consultas permitidas", [...qs].every((q) => QOK.has(q)), [...qs].join(","));
const propsUsed = new Set(); for (const [, c] of pdEntries) for (const m of c.matchAll(/query\.property\('([^']+)'\)/g)) propsUsed.add(m[1]);
for (const lin of LINS) for (const [k, id] of Object.entries(MAP)) if (k.startsWith(`pd_${lin}_`)) for (const m of JSON.stringify(anims[id] ?? {}).matchAll(/query\.property\('([^']+)'\)/g)) propsUsed.add(m[1]);
check("propriedades usadas pelo dragão declaradas no BP com client_sync", [...propsUsed].every((p) => PROPDEF[p]?.client_sync), [...propsUsed].join(","));
check("etheria:pdrg int 0..4, dact 0..15, dpose 0..3, fly 0..4, bank -2..2", PROPDEF["etheria:pdrg"]?.type === "int" && PROPDEF["etheria:pdrg"].range[1] === 4 && PROPDEF["etheria:dact"]?.range[1] === 15 && PROPDEF["etheria:dpose"]?.range[1] === 3 && PROPDEF["etheria:fly"]?.range[1] === 4 && PROPDEF["etheria:bank"]?.range[0] === -2);
check("propriedades do jogador <= 32", Object.keys(PROPDEF).length <= 32, `${Object.keys(PROPDEF).length}`);
const NEED = ["idle", "walk", "run", "rest", "defend", "fly_hover", "fly_rise", "fly_glide", "fly_dive", "fly_fast", "lift", "land", "bite", "claw", "tail", "roar", "breath", "hurt", "power", "aura", "intimidate", "aircharge", "lunge", "wings", "stomp", "death"];
for (const lin of LINS) {
  const geo = ent.geometry[`drg_${lin}`], bones = geos[geo];
  check(`${lin}: geometria ${geo} existe`, !!bones);
  // 8.29: malha 3D: mesmos ossos dos cubos (as mesmas animações servem para os dois), textura e controlador próprios
  const mgeo = ent.geometry[`drg_${lin}_m`], mb = geos[mgeo], tx = ent.textures[`drg_${lin}_m`];
  check(`${lin}: malha ${mgeo} existe com os mesmos ossos dos cubos`, !!mb && !!bones && mb.size === bones.size && [...bones].every((b) => mb.has(b)));
  check(`${lin}: textura da malha existe`, !!tx && existsSync(join(RP, `${tx}.png`)));
  check(`${lin}: render controller da malha no RP e na lista`, !!rcs[`controller.render.etheria_player_dragon_${lin}_mesh`] && ent.render_controllers.some((r) => Object.keys(r)[0] === `controller.render.etheria_player_dragon_${lin}_mesh`));
  const missing = NEED.filter((a) => MAP[`pd_${lin}_${a}`] !== `animation.etheria_ref_${lin}.${a}` || !anims[MAP[`pd_${lin}_${a}`]]);
  check(`${lin}: 26 estados com animação existente`, missing.length === 0, missing.join(","));
  const badBones = []; let loopBad = [];
  for (const [k, id] of Object.entries(MAP)) {
    if (!k.startsWith(`pd_${lin}_`)) continue; const a = anims[id]; if (!a) continue;
    for (const b of Object.keys(a.bones ?? {})) if (!bones?.has(b)) badBones.push(`${a}:${b}`);
    if (a.loop === true && a.animation_length !== 3600) loopBad.push(id);
    if (/vertical_speed|variable\./.test(JSON.stringify(a.bones ?? {}))) loopBad.push(id + "(var)");
  }
  check(`${lin}: ossos animados existem no geo`, badBones.length === 0, badBones.slice(0, 5).join(","));
  check(`${lin}: loops com animation_length 3600, sem vertical_speed/variable nos ossos`, loopBad.length === 0, loopBad.join(","));
  check(`${lin}: render controller do jogador no RP e na lista`, !!rcs[`controller.render.etheria_player_dragon_${lin}`] && ent.render_controllers.some((r) => Object.keys(r)[0] === `controller.render.etheria_player_dragon_${lin}`));
}

// ============================================================ B) Molang: pesos por estado
const W = pdEntries.map(([k, c]) => [k, molang(c)]);
const RC = ent.render_controllers.map((r) => [Object.keys(r)[0], molang(Object.values(r)[0])]);
const ctxOf = (lin, lform, s = {}) => {
  const ix = lin ? LINS.indexOf(lin) + 1 : 0;
  return { props: { "etheria:dcube": s.cube ? 1 : 0, "etheria:lin": lin ?? "none", "etheria:lform": lform, "etheria:pdrg": lform === "base" ? 0 : ix, "etheria:race": "none", "etheria:fly": s.fly ?? 0, "etheria:dpose": s.dpose ?? 0, "etheria:dact": s.dact ?? 0, "etheria:slime": 0, "etheria:mimic": 0, "etheria:bform": 0, "etheria:tfx": "none" },
    q: { is_on_ground: s.ground ?? 1, modified_move_speed: s.speed ?? 0, is_alive: s.alive ?? 1, is_sneaking: 0, is_spectator: 0, is_riding: 0, has_head_gear: 0, anim_time: 0 },
    v: { is_first_person: 0, map_face_icon: 0, etheria_dragon: lform === "base" ? 0 : 1, attack_time: 0 } };
};
const active = (ctx) => Object.fromEntries(W.map(([k, f]) => [k, f(ctx)]).filter(([, w]) => w > 1e-6));
const STATES = {
  "parado": [{}, ["idle"]], "andar": [{ speed: 0.15 }, ["walk"]], "correr": [{ speed: 0.6 }, ["run"]], "pulo/queda (sem voo)": [{ ground: 0 }, ["lift"]],
  "pairar": [{ ground: 0, fly: 1 }, ["fly_hover", "lift"]], "decolar/subir": [{ ground: 0, fly: 2 }, ["fly_rise", "lift"]], "planar/curvas": [{ ground: 0, fly: 3 }, ["fly_glide"]],
  "descer": [{ ground: 0, fly: 4 }, ["fly_dive"]], "voo rápido": [{ ground: 0, fly: 3, dpose: 3 }, ["fly_fast"]], "pouso": [{ ground: 1 }, ["land"]],
  "descanso": [{ dpose: 1 }, ["rest"]], "defesa": [{ dpose: 2 }, ["defend"]], "morte": [{ alive: 0 }, ["death"]], "renasceu (vivo de novo)": [{}, ["idle"]],
};
const DACT = { 1: "bite", 2: "claw", 3: "tail", 4: "roar", 5: "breath", 6: "act_lift", 7: "act_land", 8: "hurt", 9: "power", 10: "aura", 11: "intimidate", 12: "aircharge", 13: "lunge", 14: "wings", 15: "stomp" };
for (const [n, a] of Object.entries(DACT)) STATES[`ação dact ${n} (${a})`] = [{ dact: +n }, [a]];
const table = [];
for (const lin of LINS) for (const lform of ["draconic", "true"]) {
  const row = [];
  for (const [st, [s, want]] of Object.entries(STATES)) {
    const c = ctxOf(lin, lform, s), act = active(c), keys = Object.keys(act);
    const vis = RC.filter(([n, f]) => f(c) > 0).map(([n]) => n);
    const visC = RC.filter(([n, f]) => f(ctxOf(lin, lform, { ...s, cube: 1 })) > 0).map(([n]) => n), drg = (v) => v.filter((n) => /etheria_player_dragon_/.test(n)).join();
    // exatamente UM modelo por vez: malha (padrão) ou cubos (reserva)
    const okVis = drg(vis) === `controller.render.etheria_player_dragon_${lin}_mesh` && drg(visC) === `controller.render.etheria_player_dragon_${lin}` && !vis.includes("controller.render.player.third_person");
    const okWant = want.every((a) => (act[`pd_${lin}_${a}`] ?? 0) > 0);
    const okLin = keys.every((k) => k.startsWith(`pd_${lin}_`));
    row.push(okVis && okWant && okLin && keys.length > 0 ? "ok" : "X");
    if (!(okVis && okWant && okLin && keys.length)) check(`${lin}/${lform} ${st}`, false, `visível=${okVis} quer=${want} ativas=${keys.join(",")}`);
  }
  table.push([`${lin.slice(0, 6)}/${lform.slice(0, 4)}`, row]);
}
check("humano (lform base): nenhuma animação do dragão ativa", LINS.every((l) => Object.keys(active(ctxOf(l, "base"))).length === 0));
check("sem linhagem: nenhuma animação do dragão ativa", Object.keys(active(ctxOf(null, "base"))).length === 0);
// pesos de locomoção no chão: soma de idle/walk/run em [0.9, 1.6] para qualquer velocidade (sem buraco)
for (const lin of LINS) {
  let worst = [9, -9];
  for (let sp = 0; sp <= 1.2; sp += 0.01) { const a = active(ctxOf(lin, "true", { speed: sp })); const s = ["idle", "walk", "run"].reduce((t, k) => t + (a[`pd_${lin}_${k}`] ?? 0), 0); worst = [Math.min(worst[0], s), Math.max(worst[1], s)]; }
  check(`${lin}: locomoção contínua (soma dos pesos idle/walk/run)`, worst[0] >= 0.9 && worst[1] <= 2.01, `min ${worst[0].toFixed(2)} máx ${worst[1].toFixed(2)}`);
  const wk = JSON.stringify(anims[`animation.etheria_ref_${lin}.walk`]?.bones ?? {});
  check(`${lin}: passada escala com modified_move_speed (anti-deslize)`, /modified_move_speed/.test(wk));
}
// a mesma condição de visibilidade (texto lin/lform) e de animação (número pdrg) coincidem em todas as combinações
for (const lin of [...LINS, null]) for (const lform of ["base", "draconic", "true"]) {
  const c = ctxOf(lin, lform); const vis = RC.some(([n, f]) => /etheria_player_dragon_/.test(n) && f(c) > 0), an = Object.keys(active(c)).length > 0;
  if (vis !== an) check(`visível <=> anima (${lin}/${lform})`, false, `visível ${vis} anima ${an}`);
}
check("dragão visível <=> animações ativas (todas as combinações lin x forma)", true);

// ============================================================ C) scripts com o mock
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(BPD, "scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");
const SUBS = {};
world.afterEvents = new Proxy({}, { get(_, k) { return { subscribe: (cb) => { (SUBS[k] ??= []).push(cb); return cb; }, unsubscribe() {} }; } });
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
const dim = safe({ id: "minecraft:overworld", getEntities: () => [], getPlayers: () => [P], spawnParticle: noop, playSound: noop, getBlock: () => safe({ isAir: true, typeId: "minecraft:air" }), getBlockFromRay: () => undefined });
const LOGP = [];
const P = safe(Object.assign(Object.create(Player.prototype), {
  id: "-77", typeId: "minecraft:player", name: "Drag", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 0.5 }, _tags: [], _props: new Map(), _vel: { x: 0, y: 0, z: 0 }, _dyn: new Map(),
  getHeadLocation() { return { x: 0.5, y: 65.6, z: 0.5 }; }, getComponent: () => undefined,
  hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { this._tags.push(t); return true; }, removeTag(t) { this._tags = this._tags.filter((x) => x !== t); return true; },
  getDynamicProperty(k) { return this._dyn.get(k); }, setDynamicProperty(k, v) { if (v === undefined) this._dyn.delete(k); else this._dyn.set(k, v); }, getDynamicPropertyIds() { return [...this._dyn.keys()]; },
  getProperty(k) { return this._props.has(k) ? this._props.get(k) : PROPDEF[k]?.default; },
  setProperty(k, v) {
    const d = PROPDEF[k]; if (!d) throw new Error(`propriedade não declarada ${k}`);
    if (d.type === "int" && (v < d.range[0] || v > d.range[1] || !Number.isInteger(v))) throw new Error(`${k}=${v} fora da faixa`);
    if (d.type === "enum" && !d.values.includes(v)) throw new Error(`${k}=${v} fora do enum`);
    this._props.set(k, v); LOGP.push([SIM.T.tick, k, v]);
  },
  addEffect: () => true, removeEffect: noop, getEffect: noop, getEffects: () => [], applyDamage: () => true, applyKnockback: noop, teleport: noop, sendMessage: noop,
  getViewDirection: () => ({ x: 0, y: 0, z: 1 }), getRotation: () => ({ x: 0, y: 0 }), getVelocity() { return this._vel; }, playSound: noop, runCommand: noop, triggerEvent: noop,
  onScreenDisplay: { setActionBar: noop, setTitle: noop, updateSubtitle: noop }, isSneaking: false, isOnGround: true, isJumping: false, isSprinting: false,
  camera: { fade: noop, setCamera: noop, clear: noop }, inputPermissions: { setPermissionCategory: noop }, getGameMode: () => "survival", matches: () => true, playAnimation: noop,
}));
SIM.players.push(P);
let loadErr = null; try { await import("./scripts/main.js"); } catch (e) { loadErr = e; }
check("main.js carregou no mock", !loadErr, String(loadErr ?? ""));
const tick = (n = 1) => SIM.step(n);
tick(5);
const { getData } = await import("./scripts/core/db.js");
const LG = await import("./scripts/systems/lineage.js");
const { applyRaceLook, PDRG_IX } = await import("./scripts/systems/raceparts.js");
const TD = await import("./scripts/systems/truedragon.js");
const prop = (k) => P.getProperty(k) ?? 0;
check("PDRG_IX (scripts) = ordem do gerador", JSON.stringify(PDRG_IX) === JSON.stringify(Object.fromEntries(LINS.map((l, i) => [l, i + 1]))), JSON.stringify(PDRG_IX));
const scen = [];
for (const lin of LINS) for (const form of ["draconic", "true"]) {
  const d = getData(P); d.race = "dragonoid"; d.raceChosen = true; d.raceStage = "dragonoid_3a"; d.level = 200; d.mana = 9999; d.lineage = lin; d.lform = "base"; d.lcool = 0;
  applyRaceLook(P); tick(2);
  const r = LG.setForm(P, form);
  if (!r?.ok) { d.lform = form; applyRaceLook(P); }                 // trava de estágio da raça no mock: aplica a forma direto
  let waited = 0; while (waited < 600 && P.getProperty("etheria:lform") !== form) { tick(1); waited++; }   // cinemática: o corpo troca no fim dela
  tick(3);
  const s = { lin, form, via: r?.ok ? `setForm, corpo em ${waited} ticks` : "direto(" + (r?.msg ?? "?") + ")" };
  s.vis = prop("etheria:lin") === lin && prop("etheria:lform") === form; s.pdrg = prop("etheria:pdrg") === LINS.indexOf(lin) + 1;
  // golpe corpo a corpo -> dact > 0 e volta a 0
  for (const cb of SUBS.entityHitEntity ?? []) { try { cb({ damagingEntity: P, hitEntity: safe({ id: "z", typeId: "minecraft:zombie", isValid: true }) }); } catch { /* ignore */ } }
  const a1 = prop("etheria:dact"); tick(60); s.hit = a1 > 0 && prop("etheria:dact") === 0; s.hitAct = a1;
  for (const cb of SUBS.entityHurt ?? []) { try { cb({ hurtEntity: P, damage: 2, damageSource: {} }); } catch { /* ignore */ } }
  const a2 = prop("etheria:dact"); tick(40); s.hurt = a2 === 8 && prop("etheria:dact") === 0;
  // agachar parado -> descanso
  P.isSneaking = true; tick(60); s.rest = prop("etheria:dpose") === 1; P.isSneaking = false; tick(10); s.restOff = prop("etheria:dpose") === 0;
  // voo rápido (no ar, horizontal > 0.7) -> dpose 3 ; bank com curva
  P.isOnGround = false; P._vel = { x: 0.9, y: 0, z: 0.2 }; P._props.set("etheria:fly", 3); tick(10); s.fast = prop("etheria:dpose") === 3;
  // curva no voo (velocidade girando ~15° a cada 4 ticks) -> etheria:bank != 0 ; em linha reta -> 0
  let ang = 0, bk = 0; for (let i = 0; i < 6; i++) { ang += 15; P._vel = { x: 0.9 * Math.cos(ang * Math.PI / 180), y: 0, z: 0.9 * Math.sin(ang * Math.PI / 180) }; tick(4); bk = Math.max(bk, Math.abs(prop("etheria:bank"))); }
  s.bank = bk > 0;
  P.isOnGround = true; P._vel = { x: 0, y: 0, z: 0 }; P._props.set("etheria:fly", 0); tick(10); s.ground = prop("etheria:dpose") === 0 && prop("etheria:bank") === 0;
  // ações por pAct (o mesmo caminho dos poderes): cada número aparece e volta a 0
  const okActs = Object.entries(TD.DACT).filter(([, n]) => n > 0).every(([a, n]) => { TD.pAct(P, a, 10); const got = prop("etheria:dact"); tick(80); return got === n && prop("etheria:dact") === 0; });
  s.acts = okActs;
  // modelo das condições com os valores REAIS escritos pelos scripts
  const c = { props: Object.fromEntries([...P._props.entries()]), q: { is_on_ground: 1, modified_move_speed: 0, is_alive: 1 }, v: {} };
  s.anim = Object.keys(active(c)).some((k) => k === `pd_${lin}_idle`);
  // voltar à forma base
  LG.endForm(P, true); tick(3); s.base = prop("etheria:pdrg") === 0 && prop("etheria:lform") === "base";
  scen.push(s);
}
// 8.30: o povo dragão inteiro vira dragão: Dragonewt e Dragonato Celeste (linha do Homem-Lagarto) seguem linhagem e recebem a Transformação Dracônica
{
  const { isDragonFolk } = await import("./scripts/data/lineages.js");
  const bad = [];
  for (const st of ["lizard_3", "lizard_4"]) for (const lin of LINS) {
    const d = getData(P); Object.assign(d, { race: "lizardman", raceChosen: true, raceStage: st, level: 200, mana: 9999, lineage: null, lform: "base", lcool: 0, bossKills: { a: 60 } }); d.unlockedSkills = d.unlockedSkills.filter((x) => x !== "dragon_transform");
    applyRaceLook(P); tick(2);
    const r = LG.chooseLineage(P, lin); if (!r.ok) { bad.push(`${st}/${lin}: ${r.msg}`); continue; }
    if (!d.unlockedSkills.includes("dragon_transform")) bad.push(`${st}/${lin}: sem a habilidade`);
    if (prop("etheria:lin") !== lin || prop("etheria:race") !== "none") bad.push(`${st}/${lin}: corpo humanoide`);
    for (const form of ["draconic", "true"]) {
      d.lcool = 0; d.mana = 9999; const q = LG.setForm(P, form); let w = 0; while (w < 600 && P.getProperty("etheria:lform") !== form) { tick(1); w++; } tick(3);
      if (!q.ok || prop("etheria:pdrg") !== LINS.indexOf(lin) + 1) bad.push(`${st}/${lin}/${form}: ${q.msg}`);
      LG.endForm(P, true); tick(3); if (prop("etheria:pdrg") !== 0) bad.push(`${st}/${lin}/${form}: não voltou`);
    }
  }
  check("Dragonewt e Dragonato Celeste: linhagem, habilidade e os 4 dragões nas 2 formas", !bad.length, bad.slice(0, 4).join(" | "));
  check("quem não é povo dragão continua sem linhagem", !["lizard_1", "lizard_2", "lizard_3b"].some((s) => isDragonFolk({ race: "lizardman", raceStage: s })) && !isDragonFolk({ race: "elf", raceStage: "elf_1" }) && isDragonFolk({ race: "lizardman", raceStage: "lizard_4_ld" }));
}
// 8.29: interruptor malha <-> cubos (systems/dragonmodel.js): o jogador recebe a propriedade, o mundo lembra a escolha
{
  const DM = await import("./scripts/systems/dragonmodel.js"), wd = new Map(); world.setDynamicProperty = (k, v) => { wd.set(k, v); }; world.getDynamicProperty = (k) => wd.get(k);
  const a = prop("etheria:dcube"); DM.setDragonModel(P, true); const b = prop("etheria:dcube"), sv = wd.get(DM.WORLD_KEY);
  P._props.set("etheria:dcube", false); tick(110); const c = prop("etheria:dcube"); DM.setDragonModel(P, false); const e = prop("etheria:dcube");
  check("interruptor malha/cubos: padrão malha, troca para cubos, corrige sozinho, volta à malha e salva no mundo", !a && b === true && sv === true && c === true && e === false && wd.get(DM.WORLD_KEY) === false, [a, b, sv, c, e].join());
}
for (const s of scen) {
  const all = s.vis && s.pdrg && s.hit && s.hurt && s.rest && s.restOff && s.fast && s.bank && s.ground && s.acts && s.anim && s.base;
  check(`script ${s.lin}/${s.form} (${s.via}): pdrg, golpe/dano (dact), descanso/voo rápido (dpose), curva (bank), 15 ações, idle ativo, volta`, all,
    Object.entries(s).filter(([k, v]) => v === false).map(([k]) => k).join(",") + ` golpe=dact ${s.hitAct}`);
}
// morte desfaz a forma -> pdrg 0 (o dragão não fica visível/preso)
{
  const d = getData(P); d.lineage = "veldora"; d.lform = "true"; applyRaceLook(P); tick(2);
  const before = prop("etheria:pdrg");
  for (const cb of SUBS.entityDie ?? []) { try { cb({ deadEntity: P, damageSource: {} }); } catch { /* ignore */ } }
  tick(3); check("morte: pdrg 1 -> 0 (forma desfeita)", before === 1 && prop("etheria:pdrg") === 0, `${before} -> ${prop("etheria:pdrg")}`);
}
// mundo antigo: lin/lform já gravados sem pdrg -> o laço de sincronia corrige em <= 10 s
{
  P._props.set("etheria:lin", "velgrynd"); P._props.set("etheria:lform", "draconic"); P._props.set("etheria:pdrg", 0); getData(P).lineage = "velgrynd"; getData(P).lform = "draconic";
  tick(205); check("sincronia: pdrg espelha lin/lform em até 10 s (mundo antigo)", prop("etheria:pdrg") === 3, `${prop("etheria:pdrg")}`);
}
const errs = [...new Set(SIM.LOG)];
check("sem erros de timer no mock", errs.length === 0, errs.slice(0, 3).join(" | "));

console.log("estado".padEnd(34) + table.map((r) => r[0].padEnd(13)).join(""));
Object.keys(STATES).forEach((s, i) => console.log(s.slice(0, 33).padEnd(34) + table.map((r) => r[1][i].padEnd(13)).join("")));
for (const r of results) console.log(r);
console.log(`verificações: ${results.length} | erros: ${fails}`);
console.log("NÃO provado aqui (conferir no jogo): o Bedrock aplicar as animações ao geo extra do jogador; valor real de modified_move_speed do jogador;\n  troca de estado sem blend (sem controlador); latência de sincronização das propriedades cliente/servidor.");
process.exit(fails ? 1 : 0);

// systems/dragonfx.js - 8.26: EFEITOS e POSTURAS dos Dragões Verdadeiros remodelados (tools/dragons_ref.py + dragon_states.py + dragon_fx.py).
// • Efeitos ANCORADOS às animações: cada ação (etheria:dact) solta os efeitos no instante em que a animação faz o gesto (onda de impacto no
//   pouso/pisão/rugido, concentração + jato do sopro saindo da boca, rajada das asas na decolagem/expansão, rastro de vento na investida aérea,
//   espiral de aura, brilho nos olhos). As posições (boca, olhos, peito, pontas das asas, cauda) vêm de data/dragonfx.gen.js, calculadas das
//   POSES das próprias animações naquele instante, escaladas pelo tamanho da entidade e giradas pela direção do corpo.
// • Partículas elementais por dragão: Veldora tempestade/escuridão · Velgrynd fogo/vermelho · Velzard gelo/branco · Veldanava turquesa/água-vento
//   (variantes: Carmim fogo, Vazio sombra, Gelo, Tempestade). UMA chamada etheria:dragonfx (fxlib.emitMany) por efeito; quantidade pelo nível de FX
//   do jogador mais perto (100/55/25%) e pelo teto de partículas vivas (particlewings.liveBudget). Sem jogador por perto, nada é emitido.
// • Posturas mantidas (etheria:dpose): 1 descanso · 2 defesa · 3 voo acelerado. Jogador transformado: agachado parado no chão = descanso (2 s)
//   ou defesa (se levou dano há pouco); voo rápido = voo acelerado. Mobs: parados sem alvo por 10 s = descanso; 3 golpes seguidos = defesa.
import { world, system } from "@minecraft/server";
import { ctx, emitMany, PAL, T } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { isValid } from "../core/utils.js";
import { DFX_ANCHOR, DFX_LEN, DFX_TYPE, DFX_PLAYER_K } from "../data/dragonfx.gen.js";

const FXD = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25, off: 0 };
// elemento por base/variante: [cor 1, cor 2, sprite 1, sprite 2]
const EL = {
  veldora: ["bolt", "shadow", T.zig, T.smoke], velgrynd: ["fire", "ember", T.flame, T.ember], velzard: ["frost", "white", T.flake, T.shard],
  veldanava: ["sage", "water", T.drop, T.cloud],
  "etheria:dragon_carmim": ["blood", "fire", T.flame, T.ember], "etheria:void_dragon": ["void", "black", T.smoke, T.star],
  "etheria:dragon_gelo": ["ice", "frost", T.flake, T.shard], "etheria:dragon_tempestade": ["bolt", "violet", T.zig, T.spark],
};
const SND = { veldora: "etheria.mob.veldora", velgrynd: "etheria.mob.velgrynd", velzard: "etheria.mob.velzard", veldanava: "etheria.mob.veldanava" };
// nomes de ação dos scripts (truedragon.js) -> animação (tools/dragons_ref.py DACT)
const ACT_ANIM = { bite: "bite", claw: "claw", tail: "tail", roar: "roar", ability: "breath", takeoff: "lift", land: "land", hurt: "hurt", transform: "power",
  cast: "aura", intimidate: "intimidate", aircharge: "aircharge", lunge: "lunge", wings: "wings", stomp: "stomp" };
export const DPOSE = { none: 0, rest: 1, defend: 2, fast: 3 };

const isPDragon = (p) => { try { const lf = p.getProperty("etheria:lform"); return lf === "true" || lf === "draconic"; } catch { return false; } };
/** { base, scale } do dragão (mob ou jogador transformado); undefined se não for um dragão remodelado */
export function dragonInfo(e) {
  try {
    if (e.typeId === "minecraft:player") {
      if (!isPDragon(e)) return undefined;
      const lin = e.getProperty("etheria:lin"); if (!DFX_ANCHOR[lin]) return undefined;
      return { base: lin, scale: (e.getProperty("etheria:lform") === "true" ? 0.85 : 0.55) * (DFX_PLAYER_K[lin] ?? 1), el: EL[lin] };
    }
    const t = DFX_TYPE[e.typeId]; if (!t) return undefined;
    return { base: t[0], scale: t[1], el: EL[e.typeId] ?? EL[t[0]] };
  } catch { return undefined; }
}
/** duração (ticks) da animação de uma ação — o script segura etheria:dact o tempo todo (sem cortar a animação) */
export function actTicks(e, act, min = 0) {
  const d = dragonInfo(e); const L = d ? DFX_LEN[d.base]?.[ACT_ANIM[act] ?? act] : undefined;
  return Math.max(min, L ? Math.ceil(L * 20) + 2 : min);
}
/** ponto do mundo de uma âncora (pose, chave) do dragão: px do modelo -> blocos, girado pela direção do corpo */
export function anchor(e, d, pose, key) {
  const a = DFX_ANCHOR[d.base]?.[pose]?.[key] ?? DFX_ANCHOR[d.base]?.idle?.[key]; const L = e.location; if (!a) return { x: L.x, y: L.y + 1, z: L.z };
  let yaw = 0; try { yaw = (e.getRotation().y * Math.PI) / 180; } catch { /* ignore */ }
  const fx = -Math.sin(yaw), fz = Math.cos(yaw), k = d.scale / 16;
  const fw = -a[2] * k, rt = a[0] * k;                 // frente do modelo = -Z
  return { x: L.x + fx * fw - fz * rt, y: L.y + a[1] * k, z: L.z + fz * fw + fx * rt };
}
const facing = (e) => { let yaw = 0; try { yaw = (e.getRotation().y * Math.PI) / 180; } catch { /* ignore */ } return [-Math.sin(yaw), 0, Math.cos(yaw)]; };

function viewer(e) {
  let best, bd = 1e9;
  try { for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: 72 })) { const q = p.location, dd = (q.x - e.location.x) ** 2 + (q.z - e.location.z) ** 2; if (dd < bd) { bd = dd; best = p; } } } catch { /* ignore */ }
  return best;
}
/** uma emissão etheria:dragonfx (o: forma/cores/tamanho; n: quantidade antes do nível de FX) */
function emit(c, pos, n, o) {
  const want = Math.round(n * (FXD[c.lv] ?? c.k)); if (want < 1) return false;
  const life = o.life ?? 0.8, cnt = liveBudget(c, system.currentTick, want, life, 1); if (!cnt) return false;
  const k1 = PAL[o.c1] ?? PAL.white, k2 = PAL[o.c2 ?? o.c1] ?? k1, t1 = o.t1 ?? T.spark, t2 = o.t2 ?? t1, d = o.dir ?? [0, 0, 0];
  return emitMany(c, "etheria:dragonfx", pos, { count: cnt, life, mode: o.mode ?? 1, rad: o.rad ?? 0.5, spd: o.spd ?? 3, up: o.up ?? 0, y0: o.y0 ?? 0.1,
    dx: d[0], dy: d[1], dz: d[2], spread: o.spread ?? 0.25, ay: o.ay ?? 0, size: o.size ?? 0.3, grow: o.grow ?? 0.5, a: o.a ?? 0.95,
    r: k1[0], g: k1[1], b: k1[2], r2: k2[0], g2: k2[1], b2: k2[2], mix: o.mix ?? 0.4, tu: t1 % 8, tv: Math.floor(t1 / 8), tu2: t2 % 8, tv2: Math.floor(t2 / 8) });
}
const at = (ticks, fn) => system.runTimeout(() => { try { fn(); } catch { /* ignore */ } }, Math.max(1, ticks));
const ok = (e) => isValid(e);
function sound(e, id, vol = 1.4, pitch = 1) { try { for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: 64 })) p.playSound(id, { location: e.location, volume: vol, pitch }); } catch { /* ignore */ } }

// -------------------------------------------------------------------- blocos de efeito (escala = tamanho do dragão)
function shock(c, e, d, r, el, n = 36) {          // onda de impacto rente ao chão + poeira
  const L = e.location, s = d.scale;
  emit(c, { x: L.x, y: L.y + 0.15, z: L.z }, n, { mode: 0, rad: 0.6 * s, spd: r * s * 1.6, up: 0.4, size: 0.45 * s, life: 0.55, c1: el[0], c2: "dust", t1: T.ring, t2: T.cloud, mix: 0.45 });
  emit(c, { x: L.x, y: L.y + 0.1, z: L.z }, Math.round(n * 0.5), { mode: 1, spd: 3 * s, up: 0.6, ay: -9, size: 0.3 * s, life: 0.7, c1: "earth", c2: "dust", t1: T.chunk, t2: T.smoke, mix: 0.5 });
}
function glint(c, e, d, pose, el) {               // brilho nos olhos
  for (const k of ["eyel", "eyer"]) emit(c, anchor(e, d, pose, k), 3, { mode: 1, spd: 0.4, size: 0.22 * d.scale, grow: 1.2, life: 0.5, c1: "white", c2: el[0], t1: T.star, t2: T.spark, mix: 0.5 });
}
function gust(c, e, d, pose) {                    // vento das asas (pontas) + poeira levantada
  for (const k of ["wingl", "wingr"]) emit(c, anchor(e, d, pose, k), 10, { mode: 1, spd: 4 * d.scale, size: 0.35 * d.scale, life: 0.45, c1: "wind", c2: "white", t1: T.cloud, t2: T.line, mix: 0.5, a: 0.6 });
}

/** efeitos da ação (chamado ao começar a animação; os tempos seguem os gestos de tools/dragon_states.py / dragons_ref.py) */
export function dragonFx(e, act) {
  const d = dragonInfo(e); if (!d) return;
  const pl = viewer(e); if (!pl) return;
  const c = ctx(pl, 1); if (c.k <= 0) return; c.pid = pl.id;
  const el = d.el, s = d.scale, air = (() => { try { return !e.isOnGround; } catch { return false; } })();
  const live = (t, fn) => at(t, () => { if (ok(e)) fn(); });
  switch (act) {
    case "bite": live(7, () => emit(c, anchor(e, d, air ? "hover" : "idle", "mouth"), 10, { mode: 1, spd: 2.5 * s, size: 0.25 * s, life: 0.35, c1: el[0], c2: "white", t1: T.fang, t2: el[2], mix: 0.6 })); break;
    case "claw": live(6, () => { const p = anchor(e, d, "idle", "chest"), f = facing(e); emit(c, { x: p.x + f[0] * 2 * s, y: p.y, z: p.z + f[2] * 2 * s }, 14, { mode: 2, dir: f, spread: 0.6, spd: 6 * s, size: 0.3 * s, life: 0.3, c1: "white", c2: el[0], t1: T.claw, t2: T.line, mix: 0.5 }); }); break;
    case "tail": live(9, () => { emit(c, anchor(e, d, "idle", "tail"), 16, { mode: 1, spd: 3.5 * s, up: 0.3, size: 0.35 * s, life: 0.5, c1: "dust", c2: el[0], t1: T.cloud, t2: el[2] }); }); break;
    case "roar": case "intimidate": {
      const pose = act === "roar" ? "roar" : "intimidate", big = act === "intimidate" ? 1.5 : 1;
      sound(e, "mob.enderdragon.growl", 2.2, act === "roar" ? 0.9 : 0.7); if (SND[d.base]) sound(e, `${SND[d.base]}_attack`, 1.4, 0.7);
      for (const t of act === "roar" ? [6, 14] : [5, 13, 21]) live(t, () => { shock(c, e, d, 3.5 * big, el, 30); emit(c, anchor(e, d, pose, "mouth"), 16, { mode: 1, spd: 5 * s, size: 0.35 * s, life: 0.4, c1: el[0], c2: el[1], t1: el[2], t2: T.ring, mix: 0.4 }); });
      live(4, () => glint(c, e, d, pose, el)); break;
    }
    case "ability": {     // sopro: concentra na boca (0-0,5 s) e solta o jato (0,55-1,35 s) na direção do corpo
      const pose = air ? "breath_air" : "breath";
      for (let t = 1; t <= 10; t += 3) live(t, () => emit(c, anchor(e, d, "idle", "mouth"), 12, { mode: 3, rad: 2.2 * s, size: 0.28 * s, life: 0.4, c1: el[0], c2: el[1], t1: el[2], t2: T.spark }));
      live(10, () => { sound(e, "mob.enderdragon.growl", 1.6, 1.2); glint(c, e, d, pose, el); });
      for (let t = 11; t <= 27; t += 2) live(t, () => { const f = facing(e), dir = [f[0], air ? -0.35 : -0.18, f[2]];
        emit(c, anchor(e, d, pose, "mouth"), 22, { mode: 2, dir, spread: 0.22, spd: 9 * s, size: 0.42 * s, grow: 1.6, life: 0.6, c1: el[0], c2: el[1], t1: el[2], t2: el[3], mix: 0.45 }); });
      break;
    }
    case "takeoff": sound(e, "mob.enderdragon.flap", 1.6, 0.8); live(10, () => { shock(c, e, d, 2.5, ["wind", "dust"], 26); gust(c, e, d, "hover"); }); live(17, () => gust(c, e, d, "hover")); break;
    case "land": live(3, () => shock(c, e, d, 3, ["dust", "earth"], 34)); break;
    case "transform": {   // demonstração de poder: aura subindo, rugido ao céu, pisão final (~2,1 s)
      sound(e, "mob.enderdragon.growl", 2.4, 0.6);
      for (let t = 2; t <= 36; t += 5) live(t, () => emit(c, e.location, 24, { mode: 4, rad: 2.2 * s, spd: 3, up: 2.2 * s, y0: 0.2, size: 0.35 * s, life: 1.1, c1: el[0], c2: el[1], t1: el[2], t2: T.spark, mix: 0.45 }));
      live(14, () => { glint(c, e, d, "power", el); emit(c, anchor(e, d, "power", "mouth"), 20, { mode: 2, dir: [0, 1, 0], spread: 0.3, spd: 7 * s, size: 0.4 * s, life: 0.7, c1: el[0], c2: "white", t1: el[2], t2: T.star }); });
      live(42, () => { shock(c, e, d, 5, el, 44); sound(e, `${SND[d.base] ?? "etheria.mob.veldora"}_attack`, 1.8, 0.6); });
      break;
    }
    case "cast": {        // manifestação de aura: espiral elemental + anéis, olhos acesos
      for (let t = 2; t <= 34; t += 4) live(t, () => emit(c, e.location, 18, { mode: 4, rad: 1.8 * s, spd: 2.4, up: 1.8 * s, y0: 0.3, size: 0.3 * s, life: 1.0, c1: el[0], c2: el[1], t1: el[2], t2: el[3], mix: 0.5 }));
      for (const t of [6, 22]) live(t, () => emit(c, anchor(e, d, "aura", "chest"), 20, { mode: 0, rad: 0.8 * s, spd: 2.8 * s, size: 0.3 * s, life: 0.6, c1: el[0], c2: "white", t1: T.ring, t2: el[2] }));
      live(8, () => glint(c, e, d, "aura", el)); break;
    }
    case "aircharge": for (let t = 2; t <= 20; t += 2) live(t, () => { const p = anchor(e, d, "aircharge", "chest"), f = facing(e);
      emit(c, p, 8, { mode: 2, dir: [-f[0], 0.05, -f[2]], spread: 0.15, spd: 5 * s, size: 0.32 * s, life: 0.35, c1: "wind", c2: el[0], t1: T.line, t2: el[2], a: 0.7 }); });
      live(14, () => emit(c, anchor(e, d, "aircharge", "mouth"), 18, { mode: 1, spd: 4 * s, size: 0.35 * s, life: 0.4, c1: el[0], c2: "white", t1: el[2], t2: T.star })); break;
    case "lunge": live(10, () => { const p = anchor(e, d, "lunge", "mouth"); emit(c, p, 14, { mode: 1, spd: 3 * s, size: 0.3 * s, life: 0.35, c1: "white", c2: el[0], t1: T.fang, t2: el[2] });
      const L = e.location; emit(c, { x: L.x, y: L.y + 0.1, z: L.z }, 12, { mode: 1, spd: 2.5 * s, up: 0.5, ay: -8, size: 0.3 * s, life: 0.5, c1: "dust", t1: T.cloud }); }); break;
    case "wings": live(9, () => { gust(c, e, d, "wings"); shock(c, e, d, 2.2, ["wind", "dust"], 22); }); live(18, () => gust(c, e, d, "wings")); sound(e, "mob.enderdragon.flap", 1.8, 0.7); break;
    case "stomp": live(10, () => { shock(c, e, d, 4.5, el, 40); emit(c, e.location, 18, { mode: 1, spd: 5 * s, up: 1, ay: -6, size: 0.35 * s, life: 0.6, c1: el[0], c2: el[1], t1: el[2], t2: T.chunk }); }); break;
    default: break;
  }
}

// -------------------------------------------------------------------- posturas mantidas + aura de combate + rastro do voo acelerado
const ps = new Map();   // id -> { still, hurtAt, hits, defUntil, g (estava no chão) }
const S = (id) => { let x = ps.get(id); if (!x) ps.set(id, (x = { still: 0, hurtAt: -999, hits: 0, defUntil: 0, g: undefined })); return x; };
let beat = 0;
function setPose(e, n) { try { if ((e.getProperty("etheria:dpose") ?? 0) !== n) e.setProperty("etheria:dpose", n); } catch { /* sem a propriedade */ } }
/** golpe recebido: 3 golpes seguidos -> defesa (asas recolhidas, corpo baixo) por 1,5 s */
export function noteHurt(e) {
  const x = S(e.id), t = system.currentTick;
  x.hits = t - x.hurtAt < 40 ? x.hits + 1 : 1; x.hurtAt = t;
  if (x.hits >= 3) { x.defUntil = t + 30; x.hits = 0; }
}
function poseOf(e, x, t, isPlayer) {
  let g = true, v = { x: 0, y: 0, z: 0 }, sneak = false;
  try { g = !!e.isOnGround; v = e.getVelocity(); sneak = isPlayer && !!e.isSneaking; } catch { /* ignore */ }
  const hs = Math.hypot(v.x, v.z);
  if (!g) { x.still = 0; return hs > (isPlayer ? 0.7 : 0.55) ? DPOSE.fast : DPOSE.none; }
  if (t < x.defUntil) return DPOSE.defend;
  if (hs > 0.04) { x.still = 0; return DPOSE.none; }
  x.still += 5;
  if (isPlayer) { if (!sneak) { x.still = 0; return DPOSE.none; } return t - x.hurtAt < 60 ? DPOSE.defend : x.still >= 40 ? DPOSE.rest : DPOSE.none; }
  let foes = false; try { foes = e.dimension.getPlayers({ location: e.location, maxDistance: 20 }).some((p) => { const m = p.getGameMode?.(); return m !== "creative" && m !== "spectator"; }); } catch { /* ignore */ }
  if (foes || (e.getProperty("etheria:dact") ?? 0) !== 0) { x.still = Math.min(x.still, 100); return DPOSE.none; }
  return x.still >= 200 ? DPOSE.rest : DPOSE.none;
}
function ambient(e, d, pose, pl) {     // aura elemental leve (forma de dragão em voo acelerado / jogador) e rastro das asas
  const c = ctx(pl, 1); if (c.k <= 0) return; c.pid = pl.id;
  if (pose === DPOSE.fast) { for (const k of d.base === "velgrynd" || d.base === "velzard" ? ["tail"] : ["wingl", "wingr"]) emit(c, anchor(e, d, "fast", k), 4, { mode: 1, spd: 0.6, size: 0.3 * d.scale, life: 0.45, c1: "wind", c2: d.el[0], t1: T.line, t2: d.el[2], a: 0.6 }); return; }
  emit(c, anchor(e, d, "idle", "chest"), 5, { mode: 4, rad: 1.2 * d.scale, spd: 1.5, up: 0.8 * d.scale, y0: -0.5, size: 0.2 * d.scale, life: 0.9, c1: d.el[0], c2: d.el[1], t1: d.el[2], t2: d.el[3], a: 0.7 });
}
export function startDragonFx() {
  const onHurt = (ev) => { try { const e = ev.hurtEntity; if (e && dragonInfo(e)) noteHurt(e); } catch { /* ignore */ } };
  try { world.afterEvents.entityHurt.subscribe(onHurt, { entityTypes: [...Object.keys(DFX_TYPE), "minecraft:player"] }); } catch { try { world.afterEvents.entityHurt.subscribe(onHurt); } catch { /* ignore */ } }
  system.runInterval(() => {
    const t = system.currentTick, seen = new Set();
    for (const pl of world.getAllPlayers()) {
      const list = [pl];
      try { list.push(...pl.dimension.getEntities({ location: pl.location, maxDistance: 64, families: ["etheria_flyer"] })); } catch { /* ignore */ }
      for (const e of list) {
        if (seen.has(e.id)) continue; seen.add(e.id);
        const d = dragonInfo(e);
        if (!d) { if (e === pl) { try { if ((pl.getProperty("etheria:dpose") ?? 0) !== 0) pl.setProperty("etheria:dpose", 0); } catch { /* ignore */ } } continue; }
        if (e.typeId !== "minecraft:player") { try { if (e.getProperty("etheria:form") === "human") { setPose(e, 0); continue; } } catch { /* ignore */ } }
        const isP = e.typeId === "minecraft:player", x = S(e.id), pose = poseOf(e, x, t, isP);
        setPose(e, pose);
        // decolagem / pouso (as animações r_lift / r_land tocam sozinhas pelo controlador; aqui só os efeitos, no mesmo instante)
        let g = true; try { g = !!e.isOnGround; } catch { /* ignore */ }
        if (x.g !== undefined && g !== x.g) { try { dragonFx(e, g ? "land" : "takeoff"); } catch { /* ignore */ } }
        x.g = g;
        if (pose === DPOSE.fast || beat % (isP ? 2 : 4) === 0) { try { ambient(e, d, pose, pl); } catch { /* ignore */ } }
      }
    }
    if (++beat % 120 === 0) for (const id of ps.keys()) { if (!seen.has(id)) ps.delete(id); }
  }, 5);
}

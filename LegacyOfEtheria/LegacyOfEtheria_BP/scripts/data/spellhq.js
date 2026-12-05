// data/spellhq.js - Identidade de ELEMENTO das magias de ataque em alta qualidade (systems/spellhq.js).
// Cada família: círculo mágico próprio (etheria_spellcircles), paleta (hot = núcleo branco-quente, main, sec, dark = fumaça/marca, mark = cor da marca no chão),
// sprites por camada (etheria_spellhq: núcleo, casca, rastro, explosão, anel, fumaça, marca) e o "movimento" (giro da casca, deriva do rastro, gravidade dos estilhaços).
// Sprites mais escuros (fumaça, rocha, marca) usam os emissores de mistura normal (hq_smoke/hq_debris/hq_wake/hq_mark); brilhos usam os aditivos.
import { HQT as T, HQC } from "./spellhq.gen.js";

const rgb = (r, g, b) => [r, g, b];
export const FAMS = {
  fire: { circ: HQC.fire, hot: rgb(1, 0.95, 0.75), main: rgb(1, 0.48, 0.08), sec: rgb(1, 0.18, 0.02), dark: rgb(0.16, 0.11, 0.09), mark: rgb(0.12, 0.08, 0.06),
    mote: T.ember, core: [T.flame1, T.core], shell: T.ember, trail: T.flame2, burst: [T.flame1, T.flame2], ring: [T.flame2, T.flame1], smoke: [T.smoke1, T.smoke2],
    markT: T.scorch, debris: null, spin: 280, tdy: 1.4, grav: -1.5, wake: true },
  ice: { circ: HQC.ice, hot: rgb(0.92, 0.98, 1), main: rgb(0.55, 0.85, 1), sec: rgb(0.3, 0.6, 1), dark: rgb(0.85, 0.93, 1), mark: rgb(0.8, 0.92, 1),
    mote: T.snowflake, core: [T.crystal, T.glow], shell: T.snowflake, trail: T.shard, burst: [T.shard, T.crystal], ring: [T.mist, T.snowflake], smoke: [T.mist, T.cloud],
    markT: T.frostmark, debris: null, spin: 160, tdy: -0.8, grav: 9, wake: true },
  lightning: { circ: HQC.lightning, hot: rgb(1, 1, 0.92), main: rgb(1, 0.92, 0.35), sec: rgb(0.65, 0.55, 1), dark: rgb(0.2, 0.2, 0.25), mark: rgb(0.1, 0.09, 0.12),
    mote: T.spark, core: [T.core, T.flare4], shell: T.spark, trail: T.spark, burst: [T.spark, T.star], ring: [T.spark, T.glow], smoke: null,
    markT: T.crackmark, debris: null, spin: 900, tdy: 0, grav: 2, wake: false },
  water: { circ: HQC.water, hot: rgb(0.9, 0.97, 1), main: rgb(0.3, 0.62, 1), sec: rgb(0.12, 0.38, 0.95), dark: rgb(0.75, 0.88, 1), mark: rgb(0.2, 0.4, 0.75),
    mote: T.droplet, core: [T.orb, T.glow], shell: T.droplet, trail: T.droplet, burst: [T.droplet, T.bubble], ring: [T.droplet, T.mist], smoke: [T.mist, T.cloud],
    markT: T.mist, debris: null, spin: 540, tdy: -2.2, grav: 11, wake: true },
  earth: { circ: HQC.earth, hot: rgb(1, 0.85, 0.55), main: rgb(0.72, 0.52, 0.3), sec: rgb(0.45, 0.33, 0.2), dark: rgb(0.55, 0.45, 0.33), mark: rgb(0.18, 0.13, 0.09),
    mote: T.rock2, core: [T.glow, T.ember], shell: T.rock1, trail: T.dust, burst: [T.rock1, T.rock2], ring: [T.dust, T.smoke1], smoke: [T.dust, T.smoke2],
    markT: T.crackmark, debris: [T.rock1, T.rock2], spin: 200, tdy: -1.5, grav: 14, wake: true },
  wind: { circ: HQC.wind, hot: rgb(0.95, 1, 0.98), main: rgb(0.6, 1, 0.85), sec: rgb(0.4, 0.85, 0.75), dark: rgb(0.85, 0.95, 0.9), mark: null,
    mote: T.windarc, core: [T.glow, T.swirl], shell: T.windarc, trail: T.windarc2, burst: [T.windarc, T.wisp], ring: [T.windarc, T.windarc2], smoke: [T.dust, T.mist],
    markT: null, debris: null, spin: 900, tdy: 0.3, grav: 0, wake: true },
  light: { circ: HQC.light, hot: rgb(1, 1, 0.95), main: rgb(1, 0.9, 0.5), sec: rgb(1, 0.72, 0.25), dark: rgb(1, 0.95, 0.8), mark: null,
    mote: T.star, core: [T.core, T.flare4], shell: T.star, trail: T.star, burst: [T.star, T.flare4], ring: [T.glow, T.star], smoke: null,
    markT: null, debris: null, spin: 240, tdy: 0.6, grav: -1, wake: false },
  shadow: { circ: HQC.shadow, hot: rgb(0.85, 0.65, 1), main: rgb(0.5, 0.2, 0.85), sec: rgb(0.3, 0.08, 0.5), dark: rgb(0.07, 0.02, 0.1), mark: rgb(0.06, 0.02, 0.08),
    mote: T.darkwisp, core: [T.glow, T.vortex], shell: T.darkwisp, trail: T.wisp, burst: [T.darkwisp, T.wisp], ring: [T.darkwisp, T.smoke2], smoke: [T.smoke2, T.darkwisp],
    markT: T.scorch, debris: null, spin: 300, tdy: 0.5, grav: -1, wake: true },
  poison: { circ: HQC.poison, hot: rgb(0.85, 1, 0.5), main: rgb(0.45, 0.95, 0.15), sec: rgb(0.5, 0.2, 0.65), dark: rgb(0.3, 0.45, 0.08), mark: rgb(0.25, 0.45, 0.05),
    mote: T.bubble, core: [T.goo, T.glow], shell: T.bubble, trail: T.goo, burst: [T.goo, T.bubble], ring: [T.bubble, T.cloud], smoke: [T.cloud, T.smoke1],
    markT: T.splat, debris: null, spin: 180, tdy: -1.4, grav: 7, wake: true },
  space: { circ: HQC.space, hot: rgb(0.95, 0.92, 1), main: rgb(0.6, 0.4, 1), sec: rgb(0.25, 0.75, 1), dark: rgb(0.08, 0.04, 0.18), mark: rgb(0.12, 0.05, 0.25),
    mote: T.shatter, core: [T.core, T.halo], shell: T.shards, trail: T.star, burst: [T.shatter, T.shards], ring: [T.shards, T.star], smoke: null,
    markT: T.crackmark, debris: null, spin: 420, tdy: 0, grav: 0, wake: false },
  gravity: { circ: HQC.gravity, hot: rgb(0.85, 0.7, 1), main: rgb(0.45, 0.15, 0.8), sec: rgb(0.2, 0.05, 0.45), dark: rgb(0.04, 0.01, 0.07), mark: rgb(0.05, 0.02, 0.08),
    mote: T.dust, core: [T.halo, T.vortex], shell: T.ring, trail: T.dust, burst: [T.rock1, T.dust], ring: [T.dust, T.ring_thick], smoke: [T.smoke2, T.dust],
    markT: T.crackmark, debris: [T.rock1, T.rock2], spin: 160, tdy: -0.5, grav: 10, wake: true },
  blood: { circ: HQC.blood, hot: rgb(1, 0.55, 0.5), main: rgb(0.88, 0.06, 0.12), sec: rgb(0.5, 0, 0.06), dark: rgb(0.32, 0.01, 0.04), mark: rgb(0.3, 0, 0.03),
    mote: T.droplet, core: [T.glow, T.droplet], shell: T.droplet, trail: T.droplet, burst: [T.droplet, T.splat], ring: [T.droplet, T.mist], smoke: [T.mist, T.smoke1],
    markT: T.splat, debris: null, spin: 420, tdy: -2.6, grav: 13, wake: true },
  arcane: { circ: HQC.arcane, hot: rgb(0.92, 0.9, 1), main: rgb(0.55, 0.5, 1), sec: rgb(0.3, 0.7, 1), dark: rgb(0.2, 0.15, 0.4), mark: null,
    mote: T.rune1, core: [T.core, T.halo], shell: T.rune2, trail: T.star, burst: [T.star, T.rune3], ring: [T.rune1, T.rune4], smoke: null,
    markT: null, debris: null, spin: 260, tdy: 0.4, grav: 0, wake: false },
  physical: { circ: HQC.physical, hot: rgb(1, 1, 1), main: rgb(0.85, 0.9, 1), sec: rgb(0.6, 0.68, 0.85), dark: rgb(0.62, 0.58, 0.52), mark: rgb(0.2, 0.18, 0.16),
    mote: T.spark, core: [T.core, T.glow], shell: T.spark, trail: T.streak, burst: [T.spark, T.star], ring: [T.dust, T.smoke1], smoke: [T.dust, T.smoke1],
    markT: T.crackmark, debris: [T.rock1, T.rock2], spin: 600, tdy: 0, grav: 6, wake: false },
};
// variantes de paleta: elemento sombrio em magias de fogo/raio (Chama Negra, Raio/Trovão Negro), chama demoníaca carmesim
export const VARIANT = {
  dark_fire: { hot: rgb(0.85, 0.6, 1), main: rgb(0.45, 0.12, 0.75), sec: rgb(0.2, 0.02, 0.35), dark: rgb(0.04, 0.01, 0.06), mark: rgb(0.04, 0.01, 0.06) },
  dark_lightning: { hot: rgb(0.92, 0.85, 1), main: rgb(0.6, 0.25, 1), sec: rgb(0.25, 0.05, 0.5) },
  crimson_fire: { hot: rgb(1, 0.75, 0.6), main: rgb(0.95, 0.15, 0.1), sec: rgb(0.55, 0.02, 0.05) },
};

// família por id (vence o elemento) e por elemento
const BYID = [
  [/black_lightning|black_thunder|lightning|thunder|storm_dragon|tempest|chaos_king|paralyz/, "lightning"],
  [/grav|collapse|oppress|overlord|haki|sloth|presence/, "gravity"],
  [/poison|venen|toxic|acid|noxious|corro|miasma|plague|degenerat/, "poison"],
  [/black_flame|hellflame|inferno|flame|fire|combust|ogre_flame|dragon_breath|dragon_roar/, "fire"],
];
const BYEL = { fire: "fire", ice: "ice", lightning: "lightning", bolt: "lightning", water: "water", earth: "earth", wind: "wind", light: "light", holy: "light", gold: "light",
  shadow: "shadow", void: "space", blood: "blood", arcane: "arcane", physical: "physical", green: "poison", toxic: "poison", nature: "poison" };
export function famOf(sk) {
  const id = sk?.id ?? "";
  for (const [re, f] of BYID) if (re.test(id)) return f;
  return BYEL[sk?.element] ?? "arcane";
}
export function variantOf(sk, fam) {
  if (sk?.element === "shadow" && fam === "fire") return "dark_fire";
  if (sk?.element === "shadow" && fam === "lightning") return "dark_lightning";
  if (/demon_flame|hellflame/.test(sk?.id ?? "")) return "crimson_fire";
  return null;
}
// estilo do lançamento conforme o tipo (exec.kind) e o nome
export function styleOf(sk) {
  const k = sk?.exec?.kind, id = sk?.id ?? "";
  if (k === "chain") return "chain";
  if (k === "beam") return /blade|wave|sever|sovereign|cut|slash/.test(id) ? "blade" : "beam";
  if (k === "cone") return sk.cat === "Magia" || /breath|flame|surge|manip|roar/.test(id) ? "breath" : "slash";
  if (k === "combo") return "combo";
  if (k === "execute") return "slash";
  if (k === "wave") return "wave";
  if (k === "aoe_self" || k === "field" || k === "storm") return "self";
  return "fly";   // projectile, target_aoe, mark, steal, bind
}
// magias de ataque que ganham a camada HQ (as demais — cura, buff, invocação... — seguem com as camadas antigas)
export const HQ_KINDS = new Set(["projectile", "chain", "beam", "aoe_self", "target_aoe", "cone", "wave", "storm", "field", "mark", "steal", "combo", "execute", "bind"]);
export const isHQ = (sk) => !!sk?.exec && HQ_KINDS.has(sk.exec.kind) && (sk.exec.power ?? 0) > 0;

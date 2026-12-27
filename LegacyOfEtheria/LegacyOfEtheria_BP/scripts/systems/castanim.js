// systems/castanim.js - 6.57: GESTOS DE MAGIA DO JOGADOR (animações animation.etheria.cast.*, tools/race_styles.py).
// Conjuração em fases: mãos juntas carregando enquanto a magia se forma. Ao lançar: gesto conforme o TIPO real da habilidade
// (projétil, raio, explosão ao redor, área no alvo, suporte, corte, investida, devorar, invocação). Agilidade e forma dracônica têm animação própria.
import { on, EV } from "../core/bus.js";
import { playAnim } from "../core/anim.js";

const KIND = {
  projectile: "projectile", chain: "projectile", mark: "projectile", steal: "projectile",
  beam: "beam", wave: "beam", storm: "beam",
  aoe_self: "aoe", field: "aoe", antiskill: "aoe",
  target_aoe: "target", bind: "target",
  heal: "support", buff: "support", barrier: "support", sense: "support", link: "support",
  cone: "slash", execute: "slash", combo: "slash", improvise: "slash",
  dash: "dash", teleport: "dash",
  devour: "devour", feast: "devour",
  barrage: "projectile", petals: "slash", zone: "target", control: "target", hex: "aoe", wall: "support", convert: "support", float: "support", glide: "dash", gate: "summon",   // 8.31
  summon: "summon", creation: "summon", creator_forge: "summon",
};
const play = (p, id, blend = 0.2) => playAnim(p, `animation.etheria.cast.${id}`, { channel: "etheria_cast", blendOut: blend });   // 6.58: repetível
export const castGesture = (p, id, blend = 0.2) => play(p, id, blend);
export const gestureOf = (sk) => KIND[sk?.exec?.kind] ?? null;
export function startCastAnim() {
  on(EV.SKILL_CAST_START, ({ player, sk }) => { if (gestureOf(sk)) play(player, "charge", 0.15); });
  on(EV.SKILL_USED, ({ player, sk }) => { const g = gestureOf(sk); if (g) play(player, g); });
}

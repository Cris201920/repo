// systems/skillfx.js - Executa as fases visuais de uma habilidade: cast -> travel -> impact.
import { TIER_FX, tierOf } from "../data/tiers.js";
import { releaseFx, impactFx } from "./elementfx.js";
import { system } from "@minecraft/server";
import { ctx, after, skillPart } from "./fxlib.js";
import { recipeFor } from "../data/fxrecipes.js";
import { ELEMENT_VFX, familyOf } from "../data/elementvfx.js";
import { masteryLevel } from "./mastery.js";
import { getData } from "../core/db.js";
import { norm } from "../core/utils.js";
import { grandFx } from "../data/fxgrand.js";
import { spellBody } from "./spellvfx.js";
import { hqCtx, hqCast, hqRelease } from "./spellhq.js";
import { cineInstant } from "./spellcine.js";
import { hasSig, tsmCtx, tsmCast, tsmAct } from "./tensuramagic.js";

export function playSkillFx(player, sk, geo) {
  try { cineInstant(player, sk, geo ?? {}); } catch { /* 10.x: cutscene visual de magias de tier alto (systems/spellcine.js); nunca derruba a habilidade */ }
  if (sk?.exec?.kind === "ultimate" || sk?.exec?.kind === "grand" || sk?.exec?.kind === "colossal") return;   // 6.81: Skills Ultimate têm coreografia própria (systems/ultimates.js)
  const c = ctx(player); if (c.k <= 0) return;
  c.sz = TIER_FX[tierOf(sk)];   // 6.84: todo o visual maior conforme o tier
  const r = recipeFor(sk), ml = masteryLevel(player, sk.id), tier = ml >= 7 ? 3 : ml >= 3 ? 2 : 1;
  const dir = geo.dir ?? norm(player.getViewDirection());
  const v = { pos: geo.pos ?? player.location, from: geo.from ?? player.getHeadLocation(), to: geo.to ?? geo.at ?? player.location, at: geo.at ?? geo.to ?? player.location, dir, tier, sk };
  const run = (fn) => { try { fn?.(c, v); } catch { /* efeitos nunca derrubam a habilidade */ } };
  // 10.x: magias do anime com assinatura própria (tensuramagic.js): camada HQ + assinatura, sem as camadas antigas de partícula avulsa
  if (hasSig(sk)) {
    const h = hqCtx(c, sk, ml);
    if (h) { run((cx, vv) => hqCast(h, vv.pos, handOf(vv), 0.3, vv.dir)); after(2, () => run((cx, vv) => hqRelease(h, { ...vv, from: handOf(vv) }, hitT0(v) - 2))); }
    else { const q = tsmCtx(c, sk, ml); if (q) { tsmCast(q, v.pos, handOf(v), 0.3, v.dir); after(3, () => tsmAct(q, v)); } }
    run((cx, vv) => spellBody(cx, vv, sk, hitT0(v)));
    return;
  }
  // partículas portadas dos mods de referência (flipbooks de RP/particles/fx_*.json) somam-se ao visual de cada fase
  const part = (ph) => run((cx, vv) => skillPart(cx, sk, ph, vv));
  // 6.36: camadas do elemento (preparação -> ativação -> trajetória -> impacto -> resíduo) somadas à coreografia própria
  const E = ELEMENT_VFX[familyOf(sk)] ?? null;
  run(r.cast); part("cast"); if (E) { run(E.prep); after(1, () => run(E.act)); }
  const d = Math.hypot(v.to.x - v.from.x, v.to.y - v.from.y, v.to.z - v.from.z);
  after(2, () => { run(r.travel); part("travel"); if (E) run(E.trail); });
  const hitT = 2 + Math.min(10, Math.ceil(d / 3));
  // 9.x: magias de ATAQUE ganham a camada em alta qualidade (systems/spellhq.js: emissores de muitas partículas por chamada), que substitui
  // as camadas genéricas por partícula avulsa (elementfx + fxgrand: centenas de chamadas). Demais habilidades seguem como antes.
  const h = hqCtx(c, sk, ml);
  if (h) {
    run((cx, vv) => hqCast(h, vv.pos, handOf(vv), 0.3, vv.dir));
    after(2, () => run((cx, vv) => hqRelease(h, { ...vv, from: handOf(vv) }, hitT - 2)));
    after(hitT, () => { run(r.impact); part("impact"); if (E) { run(E.impact); run(E.residue); } });
  } else {
    run((cx, vv) => releaseFx(cx, vv, sk, hitT));   // 6.82: identidade do elemento (lançamento + rastro)
    after(hitT, () => { run(r.impact); part("impact"); if (E) { run(E.impact); run(E.residue); } run((cx, vv) => impactFx(cx, vv, sk)); });
    // 6.55: camada de grandeza (densidade por raridade + composição própria do elemento), no mesmo tempo do impacto real
    run((cx, vv) => grandFx(cx, vv, sk, (f) => after(hitT, () => f(vv.at)), hitT));
  }
  // 6.65: corpo 3D da magia (modelo + textura animada do mod) na mesma trajetória e no mesmo impacto
  run((cx, vv) => spellBody(cx, vv, sk, hitT));
}
const hitT0 = (v) => 2 + Math.min(10, Math.ceil(Math.hypot(v.to.x - v.from.x, v.to.y - v.from.y, v.to.z - v.from.z) / 3));
/** mão direita aproximada a partir da cabeça e da direção (conjuração instantânea não tem o quadro da formação) */
function handOf(v) {
  const f = v.from, d = v.dir ?? { x: 0, y: 0, z: 1 }, l = Math.hypot(d.x, d.z) || 1, hx = d.x / l, hz = d.z / l;
  if (v.sk?.exec?.kind === "aoe_self") return { x: v.pos.x, y: v.pos.y + 1.2, z: v.pos.z };
  return { x: f.x - hz * 0.38 + d.x * 0.55, y: f.y - 0.3 + d.y * 0.55, z: f.z + hx * 0.38 + d.z * 0.55 };
}

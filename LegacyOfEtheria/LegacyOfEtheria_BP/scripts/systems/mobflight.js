// systems/mobflight.js - ETAPA 4: estado VISUAL do voo dos mobs voadores (anjos e dragões, família etheria_flyer).
// Escreve a propriedade NUMÉRICA etheria:fly (0 chão · 1 pairando · 2 subindo · 3 planando · 4 mergulho/ataque), lida pelas animações do RP
// (tools/mob_flight.py). Roda a cada 4 ticks; só toca na propriedade quando o estado muda.
import { world, system } from "@minecraft/server";

const FAM = "etheria_flyer", PROP = "etheria:fly", NEAR = 128;   // 9.2: raio (blocos) além da distância de renderização usual
const FLYERS = new Set(["etheria:feldway_angel", "etheria:zalario", "etheria:dino", "etheria:pico", "etheria:garasha",
  "etheria:veldanava", "etheria:velzard", "etheria:velgrynd", "etheria:veldora",
  "etheria:void_dragon", "etheria:fallen_angel", "etheria:angel_guardian",   // 8.7: chefes por região que voam
  "etheria:dragon_carmim", "etheria:dragon_gelo", "etheria:dragon_tempestade"]);   // 8.8: dragões domáveis
// 9.5: mobs com ASAS DE PARTÍCULAS (systems/particlewings.js): o mais perto de cada jogador (<= PW_R blocos), atualizado neste mesmo laço
export const PW_MOBS = new Set(["etheria:fallen_angel", "etheria:pico", "etheria:garasha",
  "etheria:feldway_angel", "etheria:zalario", "etheria:dino", "etheria:angel_guardian"]);   // 9.8: + mobs anjo (asas brancas/douradas)
const PW_R = 48;
export const pwNear = new Map();   // playerId -> { e, t }
const hitAt = new Map();   // id -> tick do último golpe (mergulho no ataque)
// Dragões Verdadeiros remodelados (tools/dragons_ref.py): inclinação na curva (etheria:bank -2..2) pela mudança de direção da velocidade
const BANKERS = new Set(["etheria:veldora", "etheria:velgrynd", "etheria:velzard", "etheria:veldanava",
  "etheria:void_dragon", "etheria:dragon_carmim", "etheria:dragon_gelo", "etheria:dragon_tempestade"]);   // 8.25.3: variantes no modelo novo
const lastV = new Map();   // id -> {x, z}
export function bankOf(e, s, v) {
  const p = lastV.get(e.id), sp = Math.hypot(v.x, v.z); lastV.set(e.id, { x: v.x, z: v.z });
  if (s === 0 || !p || sp < 0.08 || Math.hypot(p.x, p.z) < 0.08) return 0;
  const turn = Math.atan2(p.x * v.z - p.z * v.x, p.x * v.x + p.z * v.z) * 180 / Math.PI;   // graus por 4 ticks; > 0 = curva à direita
  return Math.max(-2, Math.min(2, Math.round(turn / 6)));
}
let tick = 0;

/** estado do voo a partir do chão/velocidade (e do último ataque) */
export function flyState(onGround, v, sinceHit) {
  if (sinceHit !== undefined && sinceHit < 16) return 4;
  if (onGround) return 0;
  if (v.y < -0.2) return 4;
  if (v.y > 0.06) return 2;
  return Math.hypot(v.x, v.z) > 0.12 ? 3 : 1;
}

export function startMobFlight() {
  try {
    world.afterEvents.entityHitEntity.subscribe((ev) => {
      try { const e = ev.damagingEntity; if (e && FLYERS.has(e.typeId)) hitAt.set(e.id, tick); } catch { /* ignore */ }
    });
  } catch { /* ignore */ }
  system.runInterval(() => {
    tick += 4;
    // 9.2 (desempenho): só os voadores PERTO dos jogadores (consulta com raio, por dimensão em que há jogador) em vez de varrer as
    // 3 dimensões inteiras a cada 4 ticks. Longe de todos ninguém vê a animação; ao chegar perto o estado é corrigido em até 4 ticks.
    const seen = new Set();
    for (const p of world.getAllPlayers()) {
      let list = [];
      try { list = p.dimension.getEntities({ location: p.location, maxDistance: NEAR, families: [FAM] }); } catch { continue; }
      let best = null, bd = PW_R * PW_R;
      for (const e of list) {
        if (PW_MOBS.has(e.typeId)) {   // 9.5: asas de partículas: o mob com asas demoníacas mais perto deste jogador (sem consulta extra)
          try { const L = e.location, dx = L.x - p.location.x, dy = L.y - p.location.y, dz = L.z - p.location.z, q = dx * dx + dy * dy + dz * dz; if (q < bd) { bd = q; best = e; } } catch { /* ignore */ }
        }
        if (seen.has(e.id)) continue; seen.add(e.id);
        try {
          let g = false, v = { x: 0, y: 0, z: 0 };
          try { g = !!e.isOnGround; v = e.getVelocity(); } catch { /* ignore */ }
          const h = hitAt.get(e.id), s = flyState(g, v, h === undefined ? undefined : tick - h);
          if (e.getProperty(PROP) !== s) e.setProperty(PROP, s);
          if (BANKERS.has(e.typeId)) { const bk = bankOf(e, s, v); try { if (e.getProperty("etheria:bank") !== bk) e.setProperty("etheria:bank", bk); } catch { /* ignore */ } }
        } catch { /* ignore */ }
      }
      if (best) pwNear.set(p.id, { e: best, t: system.currentTick }); else pwNear.delete(p.id);
    }
    if (tick % 200 === 0) { for (const [id, t] of hitAt) if (tick - t > 40) hitAt.delete(id); for (const id of lastV.keys()) if (!seen.has(id)) lastV.delete(id); }
  }, 4);
}

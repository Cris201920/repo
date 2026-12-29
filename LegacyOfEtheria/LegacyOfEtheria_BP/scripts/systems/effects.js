// systems/effects.js - Buffs e debuffs do RPG (em memória; expiram sozinhos). Tick de 1s chamado pelo laço principal.
import { system } from "@minecraft/server";
import { isValid } from "../core/utils.js";

const store = new Map(); // entityId -> { entity, buffs: Map(id -> buff) }

// Debuffs pré-definidos. dot = dano por segundo (aplicado pelo tick). vanilla = efeitos nativos.
export const PRESETS = {
  chill:  { name: "Lentidão", debuff: true, vanilla: [["slowness", 1]] },
  stun:   { name: "Atordoado", debuff: true, vanilla: [["slowness", 4], ["weakness", 1]] },
  bleed:  { name: "Sangramento", debuff: true, dot: 2 },
  burn:   { name: "Queimadura", debuff: true, dot: 1.5, fire: true },
  poison: { name: "Veneno", debuff: true, vanilla: [["poison", 0]] },
  weak:   { name: "Fraqueza", debuff: true, vanilla: [["weakness", 1]] },
  paralyze: { name: "Paralisia", debuff: true, vanilla: [["slowness", 6], ["weakness", 2]] },
  degenerate: { name: "Degeneração", debuff: true, dot: 2.5, vanilla: [["wither", 0]] },
  mark:   { name: "Marcado", debuff: true, vanilla: [["glowing", 0], ["weakness", 0]] },
  fear:   { name: "Medo", debuff: true, vanilla: [["slowness", 2], ["nausea", 0]] },
  // 8.31: efeitos das magias do guia. wobble = passos trocados · heavy = puxado para o chão · vuln = recebe mais dano
  corrosion: { name: "Corrosão", debuff: true, dot: 2, vuln: 1.15, stats: { defense: -8 } },
  curse:  { name: "Maldição", debuff: true, dot: 2, vanilla: [["weakness", 1], ["mining_fatigue", 0]] },
  sleep:  { name: "Sono", debuff: true, vanilla: [["slowness", 6], ["weakness", 3], ["blindness", 0]] },
  confuse: { name: "Confusão", debuff: true, wobble: true, vanilla: [["nausea", 0], ["weakness", 1]] },
  blind:  { name: "Cegueira", debuff: true, vanilla: [["blindness", 0], ["slowness", 1], ["weakness", 0]] },
  silence: { name: "Sem Ar", debuff: true, vanilla: [["slowness", 1], ["mining_fatigue", 1]] },
  burden: { name: "Fardo", debuff: true, heavy: true, vanilla: [["slowness", 4], ["mining_fatigue", 1]] },
  sloth:  { name: "Letargia", debuff: true, vanilla: [["slowness", 3], ["mining_fatigue", 1], ["weakness", 1]] },
};
const NAMES = { barrier: "Barreira", divine_shield: "Escudo Divino", war_cry: "Grito de Guerra", arcane_surge: "Surto Arcano", berserk_rage: "Fúria" };

// 8.31: ganchos das resistências (systems/resistances.js): multiplicador da duração do efeito negativo (0 = anulado) e tipo do dano por segundo
let BUFF_GUARD = null, DOT_HOOK = null;
export function setBuffGuard(fn) { BUFF_GUARD = fn; }
export function setDotHook(fn) { DOT_HOOK = fn; }
export function addBuff(entity, id, seconds, o = {}) {
  if (!isValid(entity)) return;
  if (BUFF_GUARD && (o.debuff ?? PRESETS[id]?.debuff)) { let k = 1; try { k = BUFF_GUARD(entity, id, seconds, o); } catch { /* ignore */ } if (!(k > 0)) return; seconds *= k; }
  let rec = store.get(entity.id);
  if (!rec) { rec = { entity, buffs: new Map() }; store.set(entity.id, rec); }
  rec.entity = entity;
  const p = PRESETS[id] ?? {};
  const b = {
    id, name: o.name ?? p.name ?? NAMES[id] ?? id, until: system.currentTick + Math.floor(seconds * 20),
    stats: o.stats ?? p.stats, debuff: o.debuff ?? p.debuff ?? false, dot: o.dot ?? p.dot, src: o.src, vanilla: o.vanilla ?? p.vanilla,
  };
  rec.buffs.set(id, b);
  for (const [vid, amp] of b.vanilla ?? []) {
    try { entity.addEffect(vid, Math.floor(seconds * 20), { amplifier: amp, showParticles: false }); } catch { /* efeito inválido */ }
  }
  if (p.fire) { try { entity.setOnFire(Math.min(seconds, 8), true); } catch { /* ignore */ } }
}
export function hasBuff(entity, id) {
  const r = store.get(entity.id); const b = r?.buffs.get(id);
  return !!b && b.until > system.currentTick;
}
/** 8.31: multiplicador de dano recebido pelos efeitos ativos (Corrosão) */
export function vulnOf(entity) {
  const r = store.get(entity?.id); if (!r) return 1; const now = system.currentTick; let k = 1;
  for (const b of r.buffs.values()) { const v = PRESETS[b.id]?.vuln; if (v && b.until > now) k *= v; } return k;
}
/** 8.31: entidades com um efeito que tenha a marca pedida (ex.: "heavy") */
export function withFlag(flag) {
  const now = system.currentTick, out = [];
  for (const r of store.values()) for (const b of r.buffs.values()) if (PRESETS[b.id]?.[flag] && b.until > now) { out.push(r.entity); break; }
  return out;
}
export function getBuffStats(entity) {
  const r = store.get(entity.id); const out = {};
  if (!r) return out;
  const now = system.currentTick;
  for (const b of r.buffs.values()) {
    if (b.until <= now || !b.stats) continue;
    for (const [k, v] of Object.entries(b.stats)) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}
export function listBuffs(entity) {
  const r = store.get(entity.id); if (!r) return [];
  const now = system.currentTick;
  return [...r.buffs.values()].filter((b) => b.until > now).map((b) => ({ name: b.name, left: Math.ceil((b.until - now) / 20), debuff: b.debuff }));
}
export function clearBuffs(entityId) { store.delete(entityId); }
/** 8.31: quantos efeitos negativos do addon estão ativos (Reversor) */
export function debuffCount(entity) { let n = 0; const now = system.currentTick; for (const b of store.get(entity?.id)?.buffs.values() ?? []) if (b.debuff && b.until > now) n++; return n; }
/** Remove debuffs (e seus efeitos vanilla) de uma entidade. */
export function clearDebuffs(entity) {
  const r = store.get(entity.id);
  if (r) for (const [id, b] of r.buffs) if (b.debuff) { for (const [vid] of b.vanilla ?? []) { try { entity.removeEffect(vid); } catch { /* ignore */ } } r.buffs.delete(id); }
  for (const vid of ["poison", "wither", "weakness", "slowness", "nausea", "mining_fatigue", "blindness"]) { try { entity.removeEffect(vid); } catch { /* ignore */ } }
  try { entity.extinguishFire(); } catch { /* ignore */ }
}

/** Chamado 1x por segundo. */
export function tickEffects() {
  const now = system.currentTick;
  for (const [id, rec] of store) {
    if (!isValid(rec.entity)) { store.delete(id); continue; }
    for (const [bid, b] of rec.buffs) {
      if (b.until <= now) { rec.buffs.delete(bid); continue; }
      if (PRESETS[bid]?.wobble) { try { const a = Math.random() * 6.283; rec.entity.applyKnockback(Math.cos(a), Math.sin(a), 0.4, 0); } catch { /* ignore */ } }   // 8.31: passos trocados
      if (b.dot) {
        try {
          const opts = { cause: "magic" };
          if (b.src && isValid(b.src)) { opts.cause = "entityAttack"; opts.damagingEntity = b.src; }
          if (DOT_HOOK) { let done = false; try { done = DOT_HOOK(rec.entity, b.id, b.src && isValid(b.src) ? b.src : undefined, b.dot) === true; } catch { /* ignore */ } if (done) continue; }   // true = já aplicado (jogador em jogador)
          rec.entity.applyDamage(b.dot, opts);
        } catch { /* ignore */ }
      }
    }
    if (rec.buffs.size === 0) store.delete(id);
  }
}

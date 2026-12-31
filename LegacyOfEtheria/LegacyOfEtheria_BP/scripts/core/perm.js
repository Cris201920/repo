// core/perm.js - Quem pode gerar estruturas/arenas na hora: tag de administrador, operador do mundo, ou o único jogador (mundo solo).
import { world } from "@minecraft/server";
import { ADMIN_TAG } from "../config.js";

// 8.32: ADMINISTRADOR = tag, dono do mundo (o único jogador que já entrou nele) ou quem rodou /function ou /scriptevent (o jogo só deixa o operador).
const OWNER = "etheria:owner"; let trust = null;
/** roda fn com o jogador valendo como administrador (comando vindo de /function) */
export function withTrust(p, fn) { const o = trust; trust = p?.id; try { return fn(); } finally { trust = o; } }
export function ownerId() { try { return world.getDynamicProperty(OWNER); } catch { return undefined; } }
export function setOwner(p) { try { world.setDynamicProperty(OWNER, p.id); } catch { /* ignore */ } }
export function isAdmin(p) {
  if (!p) return false; if (trust && trust === p.id) return true;
  try { if (p.hasTag(ADMIN_TAG)) return true; } catch { /* ignore */ }
  return ownerId() === p.id;
}
export const setAdmin = (p, on) => { try { if (on) p.addTag(ADMIN_TAG); else p.removeTag(ADMIN_TAG); return true; } catch { return false; } };
export function canBuild(p) {
  if (isAdmin(p)) return true;
  try { if (p.hasTag(ADMIN_TAG)) return true; } catch { /* ignore */ }
  try { if (world.getAllPlayers().length <= 1) return true; } catch { /* ignore */ }
  try { if ((p.playerPermissionLevel ?? 0) >= 2) return true; } catch { /* ignore */ }   // 2 = Operador
  try { if ((p.commandPermissionLevel ?? 0) >= 1) return true; } catch { /* ignore */ }
  try { if (typeof p.isOp === "function" && p.isOp()) return true; } catch { /* ignore */ }
  return false;
}

/** o jogador está no modo criativo? */
export function isCreative(p) {
  try { return String(p.getGameMode?.() ?? "").toLowerCase() === "creative"; } catch { return false; }
}
/** 6.40: gerar estruturas na hora (menu "Gerar Estrutura", !gerar, !arena, !tempest aqui) só no CRIATIVO; no sobrevivência nem aparece. */
export const canSpawnStructures = (p) => isCreative(p);
export const CREATIVE_ONLY = "§cGerar estruturas só está disponível no modo criativo.";

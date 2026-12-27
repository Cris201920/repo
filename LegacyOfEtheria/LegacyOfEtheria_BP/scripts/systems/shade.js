// systems/shade.js - 8.31: o alvo está na sombra? (Prisão Sombria): noite, teto sobre a cabeça, Nether ou End
import { world } from "@minecraft/server";
export function inShade(e) {
  try {
    if (e.dimension.id !== "minecraft:overworld") return true;
    const t = world.getTimeOfDay(); if (t > 13000 && t < 23000) return true;
    return !!e.dimension.getBlockFromRay({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z }, { x: 0, y: 1, z: 0 }, { maxDistance: 60, includePassableBlocks: false });
  } catch { return false; }
}

// systems/grandcrater.js - 8.28: marcas no terreno das magias em GRANDE ESCALA (opcional; config.js GRAND_BLOCKS, padrão DESLIGADO).
// Só blocos fracos de superfície numa lista fechada (vegetação, folhas, neve fina) viram ar; nas magias de fogo a grama vira terra (chão queimado)
// e nas de gelo a água parada da superfície vira gelo. Nunca toca rocha, bedrock, contêineres, estruturas ou qualquer bloco fora da lista.
// Lotes de GRAND_BLOCKS.perTick blocos por tick, no máximo maxBlocks por magia; respeita a regra de mundo mobGriefing.
import { system, world } from "@minecraft/server";
import { GRAND_BLOCKS } from "../config.js";

const AIR = "minecraft:air";
const WEAK = new Set(["minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:dead_bush", "minecraft:snow_layer",
  "minecraft:dandelion", "minecraft:poppy", "minecraft:blue_orchid", "minecraft:allium", "minecraft:azure_bluet", "minecraft:red_tulip", "minecraft:orange_tulip",
  "minecraft:white_tulip", "minecraft:pink_tulip", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley", "minecraft:sweet_berry_bush",
  "minecraft:oak_leaves", "minecraft:spruce_leaves", "minecraft:birch_leaves", "minecraft:jungle_leaves", "minecraft:acacia_leaves", "minecraft:dark_oak_leaves",
  "minecraft:mangrove_leaves", "minecraft:cherry_leaves", "minecraft:azalea_leaves", "minecraft:vine", "minecraft:glow_lichen"]);
export const craterStats = { jobs: 0, changed: 0, skipped: 0 };
let griefCache = { t: -999, v: true };
function griefOk() {
  const now = system.currentTick; if (now - griefCache.t < 200) return griefCache.v;
  let v = true; try { const g = world.gameRules?.mobGriefing; if (g === false) v = false; } catch { /* sem a API: segue a config */ }
  griefCache = { t: now, v }; return v;
}
/** kind: "fire" | "ice" | "blast". Disco de raio r (limitado por GRAND_BLOCKS.radius) em volta de center, depois de delay ticks. */
export function grandCrater(dim, center, r, kind = "blast", delay = 20) {
  if (!GRAND_BLOCKS.enabled || !dim || !center || !griefOk()) return false;
  const R = Math.max(1, Math.min(GRAND_BLOCKS.radius, r)), cx = Math.floor(center.x), cz = Math.floor(center.z), cy = Math.floor(center.y);
  const cells = [];
  for (let dx = -Math.ceil(R); dx <= Math.ceil(R); dx++) for (let dz = -Math.ceil(R); dz <= Math.ceil(R); dz++) if (dx * dx + dz * dz <= R * R) cells.push([cx + dx, cz + dz]);
  cells.sort((a, b) => (a[0] - cx) ** 2 + (a[1] - cz) ** 2 - ((b[0] - cx) ** 2 + (b[1] - cz) ** 2));
  let i = 0, done = 0; craterStats.jobs++;
  system.runTimeout(() => {
    const id = system.runInterval(() => {
      let n = 0;
      while (i < cells.length && n < GRAND_BLOCKS.perTick && done < GRAND_BLOCKS.maxBlocks) {
        const [x, z] = cells[i++]; n++;
        for (let y = cy + 3; y >= cy - 3; y--) {   // superfície perto do ponto do impacto
          let b; try { b = dim.getBlock({ x, y, z }); } catch { b = undefined; }
          if (!b) break;
          const id = b.typeId;
          if (id === AIR) continue;
          try {
            if (WEAK.has(id)) { b.setType(AIR); done++; craterStats.changed++; continue; }   // vegetação some e olha o bloco de baixo
            if (kind === "fire" && id === "minecraft:grass_block") { b.setType("minecraft:dirt"); done++; craterStats.changed++; }
            else if (kind === "ice" && id === "minecraft:water") { b.setType("minecraft:ice"); done++; craterStats.changed++; }
            else craterStats.skipped++;
          } catch { craterStats.skipped++; }
          break;
        }
      }
      if (i >= cells.length || done >= GRAND_BLOCKS.maxBlocks) system.clearRun(id);
    }, 1);
  }, Math.max(1, delay));
  return true;
}

// systems/dragonmodel.js - 8.29: modelo dos dragões: MALHA 3D (padrão) ou CUBOS (reserva)
// Os dois modelos têm os mesmos ossos e usam as mesmas animações; o que muda é só o controlador de render escolhido pela propriedade
// etheria:dcube (false = malha, true = cubos) nos dragões e no jogador transformado (dragão ou fera). A escolha vale para o mundo inteiro (propriedade
// dinâmica do mundo) porque a aparência do dragão é uma só para todos que o veem.
// Por que existe a reserva: a malha usa "poly_mesh", recurso do Bedrock marcado como obsoleto; se o dragão ficar invisível ou estranho em
// algum aparelho, basta trocar: Relógio -> Configurações -> "Modelo dos dragões", !dragao cubos, ou /scriptevent etheria:cmd dragao cubos
import { world, system } from "@minecraft/server";
import { REF_DRAGONS } from "./truedragon.js";
import { canBuild } from "../core/perm.js";

export const DCUBE_PROP = "etheria:dcube", WORLD_KEY = "etheria:dcube";
let cubes = false;
export const dragonCubes = () => cubes;
export const modelName = () => (cubes ? "cubos" : "malha 3D");

function sync(e) { try { if ((e.getProperty(DCUBE_PROP) ?? false) !== cubes) e.setProperty(DCUBE_PROP, cubes); } catch { /* entidade sem a propriedade */ } }
function syncAll() {
  for (const p of world.getAllPlayers()) sync(p);
  for (const id of ["overworld", "nether", "the_end"]) {
    let es = []; try { es = world.getDimension(id).getEntities({ families: ["etheria_flyer"] }); } catch { continue; }
    for (const e of es) { try { if (REF_DRAGONS.has(e.typeId)) sync(e); } catch { /* saiu */ } }
  }
}
/** troca o modelo do mundo inteiro; devolve o texto para o jogador */
export function setDragonModel(p, toCubes) {
  if (!canBuild(p)) return "§cSó o dono do mundo (ou um administrador) troca o modelo dos dragões e das feras.";
  cubes = !!toCubes; try { world.setDynamicProperty(WORLD_KEY, cubes); } catch { /* ignore */ }
  syncAll();
  return `§6[Etheria] §7Modelo dos dragões e das feras: §f${modelName()}§7. ${cubes ? "Para voltar à malha: §fRelógio > Comandos > Desempenho" : "Se algum ficar invisível: §fRelógio > Comandos > Desempenho"}`;
}
export function startDragonModel() {
  system.run(() => { try { cubes = world.getDynamicProperty(WORLD_KEY) === true; } catch { cubes = false; } syncAll(); });
  try { world.afterEvents.entitySpawn.subscribe((ev) => { try { if (REF_DRAGONS.has(ev.entity.typeId)) sync(ev.entity); } catch { /* ignore */ } }); } catch { /* ignore */ }
  system.runInterval(syncAll, 100);          // dragões carregados depois e jogadores que entram
}

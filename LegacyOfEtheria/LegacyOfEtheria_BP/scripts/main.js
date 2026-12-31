import { emit, EV } from "./core/bus.js";
// main.js - Ponto de entrada de Legacy of Etheria (RPG para Minecraft Bedrock)
import { world, system, ItemStack } from "@minecraft/server";
import { VERSION, WORLDGEN } from "./config.js";
import { getData, forget, startAutosave, saveNow } from "./core/db.js";
import { applyDerivedStats, dropStats } from "./systems/stats.js";
import { startTps } from "./core/tps.js";
import { startLoop } from "./systems/loop.js";
import { startCombat } from "./systems/combat.js";
import { startPower } from "./systems/power.js";
import { startCastAnim } from "./systems/castanim.js";
import { startUltimates } from "./systems/ultimates.js";
import { startGrandSpells } from "./systems/grandspells.js";
import { startColossal } from "./systems/colossal.js";
import { startStomach } from "./systems/stomach.js";
import { startBarrier } from "./systems/barriercharges.js";
import { startBarrierWorld } from "./systems/barrier.js";   // 10.x: barreiras reais (domo/muralha) com vida
import { startDrops } from "./systems/drops.js";
import { startBosses } from "./systems/bosses.js";
import { startMobAI } from "./systems/mobai.js";
import { startTrueDragons } from "./systems/truedragon.js";
import { startUse } from "./systems/use.js";
import { startNpcs } from "./systems/npcs.js";
import { registerCommands } from "./systems/commands.js";
import { refreshName, resumeLord } from "./systems/race.js";
import { startLordEvo } from "./systems/lordevo.js";
import { startDomePassive } from "./systems/domepassive.js";
import { startPopCap } from "./systems/popcap.js";
import { startBeastForms } from "./systems/beastforms.js";
import { dropSkillState } from "./systems/skills.js";
import { clearBuffs } from "./systems/effects.js";
import { openRacePick } from "./systems/ui/menus.js";
import { ensureLore } from "./systems/items.js";
import { inventory, giveItem } from "./core/utils.js";
import "./systems/sagesave.js";   // ganchos de save do Sábio: precisam existir antes do primeiro getData
import { startSage, dropSage } from "./systems/sage.js";
import { GreatSage } from "./systems/greatsage.js";
import { startPredator } from "./systems/predator.js";
import { startMobSkills } from "./systems/mobskills.js";
import { applyRaceLook, cleanLegacyRaceItems, startAngelGlide } from "./systems/raceparts.js";
import { startLineage } from "./systems/lineage.js";
import { startOrigin } from "./systems/origin.js";
import { startInfusion } from "./systems/infusion.js";
import { startBossAnims } from "./systems/bossanim.js";
import { startStructures } from "./systems/structures.js";
import { startTempest } from "./systems/tempest.js";
import { startSettlements } from "./systems/settlements.js";
import { startTravelWatch } from "./systems/travel.js";
import { startFactions } from "./systems/factions.js";
import { startBossFight } from "./systems/bossfight.js";
import { startWorldWar } from "./systems/worldwar.js";
import { startBossSpawn } from "./systems/bossspawn.js";
import { startRegionBosses } from "./systems/regionbosses.js";
import { startMobBar } from "./systems/mobbar.js";
import { startCharybdis } from "./systems/charybdis.js";
import { startArenas } from "./systems/arenas.js";
import { startGenesis } from "./systems/genesis.js";   // 8.32: covis, cidades e reinos erguidos ao abrir o mundo
import { startLairs } from "./systems/lairs.js";
import { startPlacer } from "./systems/placer.js";
import { startAnnouncements } from "./systems/sageannounce.js";
import { startAgility } from "./systems/agility.js";
import { startWorldgen } from "./systems/worldgen.js";
import { startDungeons } from "./systems/dungeons.js";
import { startNatgen } from "./systems/natgen.js";
import { startOctagrama } from "./systems/octagrama.js";
import { startRealms } from "./systems/realms.js";
import { startCharacters } from "./systems/characters.js";
import { startResidents } from "./systems/residents.js";
import { startNpcGreetings } from "./systems/worldnpc.js";
import { startProgress } from "./systems/progress.js";
import { startResistances } from "./systems/resistances.js";   // 8.31: resistências e anulações aprendidas apanhando
import { startGearEvo } from "./systems/gearevo.js";   // 8.31: grau e gravações do equipamento
import { startFlight, dropFlight } from "./systems/flight.js";
import { startSuperFlight } from "./systems/superflight.js";
import { startAntiSkill } from "./systems/antiskill.js";
import { startPowers } from "./systems/powers.js";
import { startCreator } from "./systems/creator.js";
import { startChronoa } from "./systems/chronoa.js";
import { updateRanking } from "./systems/ranking.js";
import "./systems/skillkinds.js";
import { startUnicas } from "./systems/unicas.js";   // 8.31: habilidades únicas do guia
import "./systems/guiakinds.js";   // 8.31: executores das magias e artes do guia
import { startVoice, sageSay, dropVoice, sageCfg, sageText } from "./systems/voice.js";
import { startDiscovery, grantStarter } from "./systems/discovery.js";
import { startArmorFx } from "./systems/armorfx.js";
import { startMobFlight } from "./systems/mobflight.js";
import { startDragonModel } from "./systems/dragonmodel.js";   // 8.29: malha 3D ou cubos
import { startDragonFx } from "./systems/dragonfx.js";   // 8.26: efeitos/posturas dos Dragões Verdadeiros
import { startParticleWings } from "./systems/particlewings.js";   // 9.5: asas de partículas (demônio / caído)
import { startTameDragons } from "./systems/tamedragons.js";
import { startSageCore, dropCore } from "./systems/sagecore.js";
import { startForge } from "./systems/forge.js";
import { startProtect } from "./systems/protect.js";
import { startWeaponFx } from "./systems/weaponfx.js";
import { startTrident } from "./systems/trident.js";
import { startSkillBar, onPlayerReady, dropSkillBar } from "./systems/skillbar/index.js";
import { startNaming } from "./systems/naming.js";   // 10.x: Nomeação v2, Corredor da Alma e ritual de demônios (Tensura)
import { startSoulCorridor } from "./systems/soulcorridor.js";
import { startDemonSummon } from "./systems/demonsummon.js";

/** Coloca o item num slot específico se estiver vazio; senão usa o primeiro espaço livre do inventário (nunca sobrescreve). */
function placeAt(player, stack, slot) {
  const c = inventory(player); if (!c) return false;
  try {
    if (slot >= 0 && slot < c.size && !c.getSlot(slot).hasItem()) { c.setItem(slot, stack); return true; }
  } catch { /* cai no addItem */ }
  const left = c.addItem(stack);
  if (left) { try { player.dimension.spawnItem(left, player.location); } catch { /* ignore */ } }
  return true;
}

// Layout inicial da hotbar: [0] espada · [1-5] livres para as habilidades (viram itens sozinhas) · [6] poções · [7] Livro do Sábio · [8] Relógio
const KIT_SLOT = { sword: 0, hp: 6, sage: 7, clock: 8, tome: 9, mp: 10 };

function giveStarterKit(player, d) {
  if (d.kit) return;
  d.kit = true;
  const sword = new ItemStack("etheria:iron_blade", 1); ensureLore(sword); placeAt(player, sword, KIT_SLOT.sword);
  placeAt(player, new ItemStack("etheria:hp_potion_s", 3), KIT_SLOT.hp);
  placeAt(player, new ItemStack("minecraft:clock", 1), KIT_SLOT.clock);
  placeAt(player, new ItemStack("etheria:skill_tome", 1), KIT_SLOT.tome);
  placeAt(player, new ItemStack("etheria:mp_potion_s", 2), KIT_SLOT.mp);
}

function giveSage(player, d) {
  if (d.sageGiven) return;
  d.sageGiven = true; placeAt(player, new ItemStack("etheria:sage_book", 1), KIT_SLOT.sage);
  sageText(player, "§7Você recebeu o §fLivro do Great Sage§7. Use para abrir; agache e use para analisar o alvo.");
}

import { startCinematic } from "./systems/cinematic.js";
import { startSpellCine } from "./systems/spellcine.js";
import { dropAdapter } from "./systems/sageadapter.js";
import { dropDebug } from "./systems/sagedebug.js";
const dropAdapterAll = (id) => { try { dropAdapter(id); dropDebug(id); } catch { /* ignore */ } };
// Ao sair: tenta salvar (o Bedrock pode recusar escrita neste evento; o autosave e os saves após mudanças importantes cobrem o resto)
try { world.beforeEvents.playerLeave.subscribe((ev) => { const p = ev.player; try { saveNow(p); } catch { /* somente leitura */ } system.run(() => { try { if (p.isValid) saveNow(p); } catch { /* ignore */ } }); }); } catch { /* evento indisponível */ }

function initPlayer(player, first) {
  const d = getData(player);
  system.runTimeout(() => { try { if (player.isValid) emit(first ? EV.PLAYER_JOIN : EV.PLAYER_RESPAWN, { player, first }); } catch { /* ignore */ } }, first ? 120 : 20);   // 6.54: o Sábio reage à entrada e ao renascimento
  dropStats(player.id);
  applyDerivedStats(player);
  refreshName(player);
  if (first) system.runTimeout(() => { try { player.sendMessage(`§8[Etheria] versão §f${VERSION}§8 ativa`); } catch { /* ignore */ } }, 60);   // confirma qual pacote está valendo
  if (first && !d.kit) giveStarterKit(player, d);   // kit com layout fixo ANTES do livro e das habilidades (que ocupam os slots livres)
  giveSage(player, d);
  try { applyRaceLook(player); } catch { /* ignore */ }   // traços raciais no corpo (propriedade do jogador); repete depois para o caso do jogador ainda não estar pronto
  system.runTimeout(() => { try { if (player.isValid) { applyRaceLook(player); cleanLegacyRaceItems(player); } } catch { /* ignore */ } }, 60);
  if (!d.starterUnique) system.runTimeout(() => { try { grantStarter(player); } catch (e) { console.warn(`[Etheria] starter: ${e}`); } }, 100);
  if (first) {
    player.sendMessage("§6§l[Etheria]§r §7Bem-vindo, aventureiro! Use o §fRelógio§7 para abrir o menu. Suas habilidades aparecem como §fitens na hotbar§7: selecione o slot e use.");
    if (!d.raceChosen) system.runTimeout(() => { if (!getData(player).raceChosen) openRacePick(player); }, 60);
    saveNow(player);
  }
  try { onPlayerReady(player, first); } catch (e) { console.warn(`[Etheria] hotbar de habilidades: ${e}`); }
  system.runTimeout(() => { try { if (player.isValid) resumeLord(player); } catch { /* ignore */ } }, 80);   // evolução de Lord Demônio pendente (jogo caiu no meio)
}

world.afterEvents.playerSpawn.subscribe((ev) => initPlayer(ev.player, ev.initialSpawn));
world.afterEvents.playerLeave.subscribe((ev) => { dropAdapterAll(ev.playerId); dropStats(ev.playerId); dropVoice(ev.playerId); dropSage(ev.playerId); dropCore(ev.playerId); dropSkillState(ev.playerId); dropSkillBar(ev.playerId); clearBuffs(ev.playerId); forget(ev.playerId); });

system.run(() => {
  for (const p of world.getAllPlayers()) { initPlayer(p, false); updateRanking(p); }
  startAutosave();
  startCombat(); startResistances(); startGearEvo(); startUnicas();
  startPower(); startBarrier(); startBarrierWorld(); startCastAnim(); startUltimates(); startGrandSpells(); startColossal(); startStomach();   // 6.55: classe de poder, auras, pressão e Barreira passiva
  startDrops();
  startBosses();
  startMobAI();
  startBossFight();
  startTrueDragons();
  startUse();
  startSkillBar();
  startNpcs();
  startStructures();
  startTempest(); startSettlements(); startTravelWatch(); startFactions(); startWorldWar();
  startBossSpawn(); startCharybdis();   // 6.55: Núcleo de Caríbdis
  startRegionBosses(); startMobBar();   // 8.7: chefes por região (Anjo Guardião, escolta do Rei Goblin) e barra de vida do alvo
  startPlacer();
  startAnnouncements();
  startAgility();
  startArenas();
  startWorldgen();
  if (WORLDGEN.script) try { startDungeons(); } catch (e) { console.warn(`[Etheria] masmorras: ${e}`); }   // 8.8: masmorras por script (9.0: desligado, agora nativas)
  try { startNatgen(); } catch (e) { console.warn(`[Etheria] natgen: ${e}`); }   // 9.0: ativa as estruturas nativas perto dos jogadores
  try { startLairs(); startGenesis(); } catch (e) { console.warn(`[Etheria] covis: ${e}`); }   // 8.32
  startOctagrama();
  startRealms();
  startCharacters();
  startResidents();
  startNpcGreetings();
  startProgress();
  startFlight();
  startSuperFlight();
  startAntiSkill();
  startPowers();
  startCreator();
  startCinematic(); startSpellCine(); startLordEvo();
  startDomePassive(); startPopCap(); startBeastForms();
  startChronoa();
  startAngelGlide(); startLineage(); startOrigin(); startInfusion(); startBossAnims();
  startPredator();
  startMobSkills();
  startSage();
  GreatSage.initialize();
  startProtect();
  startVoice();
  startWeaponFx(); startTrident();   // 8.5: tridente dos dragões marinhos (arremesso)
  startArmorFx();
  try { startMobFlight(); } catch { /* ignore */ }
  try { startDragonModel(); } catch (e) { console.warn(`[Etheria] modelo dos dragões: ${e}`); }
  try { startDragonFx(); } catch { /* ignore */ }
  try { startParticleWings(); } catch { /* ignore */ }
  try { startTameDragons(); } catch (e) { console.warn(`[Etheria] dragões domáveis: ${e}`); }   // 8.8: montaria com voo
  startSageCore();
  startForge();
  startDiscovery();
  try { startNaming(); startSoulCorridor(); startDemonSummon(); } catch (e) { console.warn(`[Etheria] nomeação/demônios: ${e}`); }
  startTps();
  startLoop();
  registerCommands();
  console.warn(`[Etheria] v${VERSION} carregado.`);
});

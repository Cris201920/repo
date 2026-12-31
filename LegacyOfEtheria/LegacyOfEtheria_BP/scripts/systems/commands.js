// systems/commands.js - COMANDOS (8.32). Três entradas, um só executor (run):
//   /function etheria/<nome>                  arquivos gerados de data/commands.js; o jogo completa ao digitar (precisa de trapaças/operador)
//   /scriptevent etheria:cmd <comando> [args] com valor livre: /scriptevent etheria:cmd level 37 · para outro jogador: etheria:cmd para "Nome" level 37
//   Relógio > Comandos                        painel com botões (systems/ui/cmdmenu.js); os de jogador funcionam sem trapaças
// O chat "!comando" só existe na API beta: nesta versão estável (@minecraft/server 1.17.0) o jogo não entrega o chat aos scripts.
import { world, system } from "@minecraft/server";
import { MAX_LEVEL, MAX_SLOTS } from "../config.js";
import { getData, saveNow, markDirty } from "../core/db.js";
import { addXp } from "./level.js";
import { applyDerivedStats, getStats } from "./stats.js";
import { openMain, openStatus, openSkills, openQuests, openQuickCast, openLordDemon, openRace, openSettings } from "./ui/menus.js";
import { openResist, openGear } from "./ui/evomenus.js";
import { openInfusion } from "./infusion.js";
import { openCommands, helpText } from "./ui/cmdmenu.js";
import { cmdRace, cmdStage, cmdEvolve, cmdClass, cmdLineage, cmdHeal, cmdReset, cmdLearn, cmdForget, cmdUse, cmdFree, cmdRes, cmdGive, cmdKit, cmdLair, cmdClean, cmdLight, cmdLag, norm } from "./cmdimpl.js";
import { way } from "../data/commands.js";
import { openLairs } from "./lairs.js";
import { genesisInfo, pauseGenesis, jobName } from "./genesis.js";
import { getRanking } from "./ranking.js";
import { resetCooldowns } from "./skills.js";
import { castSlot } from "./skills.js";
import { openHotbar } from "./skillbar/ui.js";
import { reconcile } from "./skillbar/sync.js";
import { skillbarMetrics } from "./skillbar/index.js";
import { refreshName } from "./race.js";
import { applyRaceLook } from "./raceparts.js";
import { startLordEvolution, stopLordEvolution } from "./lordevo.js";
import { say } from "../core/utils.js";
import { spawnNear, STRUCT_IDS } from "./structures.js";
import { octCmd } from "./octagrama.js";
import { realmCmd } from "./realms.js";
import { toggleFlight } from "./flight.js";
import { toggleCrater } from "./superflight.js";
import { openPowers } from "./powers.js";
import { openCreator } from "./creator.js";
import { WGEN, wgKeys, placeWgen, verifyWgen } from "./worldgen.js";
import { NPC_NAMES } from "./npcs.js";
import { tempestCmd } from "./tempest.js";
import { settlementsCmd } from "./settlements.js";
import { openWorld } from "./worldnpc.js";
import { warCmd } from "./worldwar.js";
import { bossCmd, openSummonAltar } from "./bossspawn.js";
import { coreCmd } from "./charybdis.js";
import { toggleForm, FORMS } from "./truedragon.js";
import { setDragonModel, modelName } from "./dragonmodel.js";
import { placeArenaNear, keyOfBoss, arenaKeys, verifyAll, ARENAS, results as arenaResults } from "./arenas.js";
import { pvpOn, setPvp, teamOf, setTeam, worldPvp } from "./combat.js";
import { structCmd } from "./structcmd.js";
import { canSpawnStructures, CREATIVE_ONLY, isAdmin, withTrust, setAdmin, setOwner, ownerId } from "../core/perm.js";
import { namingCmd } from "./naming.js";
import { whisper, soulTeleport, openSoul } from "./soulcorridor.js";
import { ritualCmd } from "./demonsummon.js";
import { openBonds } from "./ui/bondmenus.js";

/** separa por espaço respeitando aspas: para "Nome Sobrenome" level 50 */
export const split = (t) => (String(t ?? "").trim().replace(/^!/, "").match(/"[^"]*"|\S+/g) ?? []).map((x) => x.replace(/^"|"$/g, ""));
const byName = (n) => { const k = norm(n), l = world.getAllPlayers(); return l.find((q) => norm(q.name) === k) ?? l.find((q) => norm(q.name).startsWith(k)); };

/** 8.32: o DONO do mundo administra sem precisar de trapaças: é o único jogador que já entrou nele. Em servidor/Realm com mais gente, use /function etheria/admin. */
function claimOwner(p) {
  try {
    if (ownerId() !== undefined || world.getAllPlayers().length !== 1 || getRanking().some((e) => e.n !== p.name)) return;
    setOwner(p);
  } catch { /* ignore */ }
}
export function registerCommands() {
  // O evento de chat só existe em beta no @minecraft/server 1.17.0: detectar antes de assinar.
  const chatSig = world.beforeEvents?.chatSend;
  if (chatSig && typeof chatSig.subscribe === "function") {
    chatSig.subscribe((ev) => {
      const msg = ev.message.trim();
      if (!msg.startsWith("!")) return;
      ev.cancel = true;
      const p = ev.sender, [cmd, ...args] = split(msg);
      if (cmd) system.run(() => runCommand(p, cmd, args));
    });
  }
  try {
    system.afterEvents.scriptEventReceive.subscribe((ev) => {
      if (ev.id !== "etheria:cmd") return;
      let p = ev.sourceEntity ?? ev.initiator;
      if (!p || p.typeId !== "minecraft:player") { const l = world.getAllPlayers(); p = l.length === 1 ? l[0] : null; }   // bloco de comando / console: só se não houver dúvida de quem é
      const [cmd, ...args] = split(ev.message);
      if (p && cmd) runCommand(p, cmd, args, true);
    });
  } catch (e) { console.warn(`[Etheria] scriptevent indisponível: ${e}`); }
  try { world.afterEvents.playerSpawn.subscribe((ev) => { if (ev.initialSpawn) system.runTimeout(() => claimOwner(ev.player), 60); }); } catch { /* ignore */ }
}
/** executa um comando. trusted = veio de /function ou /scriptevent (o jogo só aceita do operador): vale como administrador. */
export function runCommand(p, cmd, args = [], trusted = false) {
  const go = () => { try { return run(p, String(cmd).toLowerCase(), args.map(String), trusted); } catch (e) { console.warn(`[Etheria] comando ${cmd}: ${e}`); say(p, `§cO comando "${cmd}" falhou.`); } };
  return trusted ? withTrust(p, go) : go();
}
const NO_PERM = `§cSó administradores. §7Quem pode usar comandos do jogo digita §f/function etheria/admin§7 uma vez.`;

function run(p, cmd, args, trusted = false) {
  switch (cmd) {
    case "poderes": case "powers": case "arvore": return openPowers(p, () => openSkills(p));
    case "criar": case "criador": case "creator": return openCreator(p, () => openSkills(p));
    case "voo": case "flight": case "fly": return say(p, toggleFlight(p).msg);
    case "cratera": case "crater": return say(p, toggleCrater(p));
    case "menu": return openMain(p);
    case "comandos": case "painel": return openCommands(p);
    case "covis": case "covil": if (cmd === "covis" || !args.length) return openLairs(p); break;
    case "config": case "configurar": case "configuracoes": return openSettings(p);
    case "infusao": return openInfusion(p, () => openSkills(p));
    case "equipamento": return openGear(p, () => openSkills(p));
    case "resistencias": return openResist(p, () => openSkills(p));
    case "raca": case "raça": if (!args.length) return openRace(p); break;
    case "leve": return say(p, cmdLight(p, args[0]));
    case "lag": case "tps": return say(p, cmdLag(p));
    case "geracao": {
      const a = norm(args[0]); if (!["pausar", "continuar"].includes(a)) { const i = genesisInfo(); return say(p, i.finished ? "§6[Mundo] §aTodas as grandes estruturas estão prontas." : `§6[Mundo] §f${i.done}/${i.total}§7 estruturas prontas${i.paused ? ". §cPausada" : i.now ? `. Agora: §f${jobName(i.now)}` : ""}§7.`); }
      if (!isAdmin(p)) return say(p, NO_PERM);
      pauseGenesis(a === "pausar"); return say(p, a === "pausar" ? "§6[Mundo] §7Geração pausada. As estruturas já erguidas ficam." : "§6[Mundo] §aGeração retomada.");
    }
    case "lord": case "lorddemonio": return openLordDemon(p);
    case "status": return openStatus(p);
    case "skills": case "habilidades": return openSkills(p);
    case "quests": case "missoes": return openQuests(p);
    case "hotbar": return openHotbar(p, () => openSkills(p));
    case "sync": { const r = reconcile(p, "comando", { force: true }); return say(p, r ? `§aHotbar conferida: ${r.created.length} criado(s), ${r.removed.length} removido(s).` : "§7Nada a conferir agora."); }
    case "cast": case "c": {
      const n = parseInt(args[0]);
      if (!(n >= 1 && n <= MAX_SLOTS)) return openQuickCast(p);
      const r = castSlot(p, n - 1); if (!r.ok && !r.quiet) say(p, `§c${r.msg}`); return;
    }
    case "tempest": case "cidade": return tempestCmd(p, args);
    case "aldeia": case "territorios": return settlementsCmd(p, args);
    case "guerra": return warCmd(p, args);
    case "mundo": case "reputacao": return openWorld(p);
    case "invocar": case "altar": return openSummonAltar(p);   // 6.99: Altar de Invocação
    case "nomear": case "nomeacao": case "nomeação": case "naming": return namingCmd(p, args, (q) => openBonds(q));   // 10.x: Nomeação v2
    case "sussurro": case "sussurrar": case "w": return whisper(p, args.join(" "));
    case "alma": case "corredor": return (args[0] ?? "").toLowerCase() === "tp" ? soulTeleport(p, args[1]) : openSoul(p);
    case "ritual": case "demonio": case "demônio": case "pacto": return ritualCmd(p, args);
    case "boss": return bossCmd(p, args);
    case "nucleo": return coreCmd(p);
    case "pvp": {
      const a = (args[0] ?? "status").toLowerCase();
      if (a === "on" || a === "off") { if (!isAdmin(p)) return say(p, "§cSó administradores ligam/desligam o PvP."); setPvp(a === "on"); for (const q of world.getAllPlayers()) say(q, `§6[Etheria] §7PvP ${a === "on" ? "§cLIGADO§7: habilidades e golpes atingem outros jogadores" : "§aDESLIGADO"}.`); return; }
      return say(p, `§6[Etheria] §7PvP: ${pvpOn() ? "§cligado" : "§adesligado"}§7.${pvpOn() && !worldPvp() ? " §c(mas o \"Fogo amigo\" do mundo está desligado: um administrador liga em Relógio > Comandos > PvP)§7" : ""} Sua equipe: §f${teamOf(p) ?? "nenhuma"}§7. Equipes: §fRelógio > Comandos > Combate e grupo§7.`);
    }
    case "arena": {   // !arena lista | !arena verificar | !arena <boss>  (coloca a arena exclusiva do boss na hora, na sua frente)
      if (!canSpawnStructures(p)) return say(p, CREATIVE_ONLY);   // 6.40: só no criativo
      const q = (args[0] ?? "lista").toLowerCase();
      if (q === "lista") return say(p, "§6[Etheria] §7Arenas (boss -> estrutura): §f" + arenaKeys().map((k) => `${k} -> ${ARENAS[k].id}`).join("§7, §f"));
      if (q === "verificar") { const r = verifyAll(), bad = r.filter((x) => !x.ok); return say(p, `§6[Etheria] §7Estruturas: §a${r.length - bad.length} OK§7, ${bad.length ? "§c" + bad.length + " com problema: §f" + bad.map((b) => b.id).join(", ") : "§a0 com problema"}§7.`); }
      const key = keyOfBoss(q) ?? arenaKeys().find((k) => k.includes(q));
      if (!key) return say(p, "§cBoss sem arena. Veja os nomes em §f/function etheria/arenas§c.");
      placeArenaNear(p, key, (res) => say(p, res.ok ? `§a[Etheria] ${ARENAS[key].name} §7(${ARENAS[key].id}) ${res.reused ? "já existia aqui (reaproveitada)" : "colocada instantaneamente"}.` : `§c[Etheria] Falhou: ${ARENAS[key].id}: ${res.err}`));
      return;
    }
    case "octagrama": case "octagram": return octCmd(p, args);
    case "inferno": case "ceu": case "céu": case "espiritos": case "espíritos": case "voltar": case "reinos": return realmCmd(p, ({ "céu": "ceu", "espíritos": "espiritos" })[cmd] ?? cmd, args);
    case "predador": case "predator": {
      const d = getData(p), ab = Object.keys(d.absorbed ?? {});
      return say(p, `§5[Predador] §7Devorados: §f${d.devoured ?? 0}§7 | Blocos: §f${d.blocksEaten ?? 0}§7 | Absorvidas (${ab.length}): §f${ab.map((k) => d.absorbed[k] && k).join(", ") || "nenhuma"}§7. Use a habilidade no vazio para abrir 5 s de absorção.`);
    }
    case "cinematica": {
      const d = getData(p), v = (args[0] ?? "").toLowerCase();
      if (v === "on" || v === "off") { d.settings ??= {}; d.settings.cinematic = v === "on"; markDirty(p); }
      return say(p, `§6[Etheria] §7Cinemática de evolução: §f${d.settings?.cinematic === false ? "desligada" : "ligada"}§7 (muda em Relógio > Configurações).`);
    }
    case "cinemagia": case "cutscene": {   // 10.x: cutscene de magias (systems/spellcine.js)
      const d = getData(p), v = (args[0] ?? "").toLowerCase(), M = { on: "max", max: "max", ultimate: "max", all: "all", todas: "all", off: "off" };
      if (M[v]) { d.settings ??= {}; d.settings.cine = M[v]; markDirty(p); }
      const cur = d.settings?.cine ?? "max";
      return say(p, `§6[Etheria] §7Cutscene de magias: §f${cur === "off" ? "desligada" : cur === "all" ? "Única e Ultimate" : "só Ultimate"}§7 (agache 2x para pular uma cutscene).`);
    }
    case "dragao": case "dragonform": {   // admin: alterna o Dragão Verdadeiro mais próximo entre estágio 1 (humano) e estágio 2 (dragão)
      const mv = (args[0] ?? "").toLowerCase();   // 8.29: !dragao malha | cubos | modelo (aparência; não muda a forma)
      if (["malha", "mesh", "3d"].includes(mv)) return say(p, setDragonModel(p, false));
      if (["cubos", "cubo", "blocos"].includes(mv)) return say(p, setDragonModel(p, true));
      if (mv === "modelo") return say(p, `§6[Etheria] §7Modelo dos dragões e das feras: §f${modelName()}§7 (troca em Relógio > Comandos > Desempenho).`);
      if (!isAdmin(p)) return say(p, NO_PERM);
      const es = p.dimension.getEntities({ location: p.location, maxDistance: 48 }).filter((e) => FORMS[e.typeId]);
      if (!es.length) return say(p, "§7Nenhum Dragão Verdadeiro por perto (48 blocos).");
      es.sort((a, b) => Math.hypot(a.location.x - p.location.x, a.location.z - p.location.z) - Math.hypot(b.location.x - p.location.x, b.location.z - p.location.z));
      const r = toggleForm(es[0]); return say(p, r === "busy" ? "§7O dragão já está se transformando." : `§6[Etheria] §7${FORMS[es[0].typeId].name}: forma §f${r === "dragon" ? "Dragão Verdadeiro (estágio 2)" : "humanoide (estágio 1)"}§7.`);
    }
    case "time": case "equipe": { const n = args[0]; if (!n || n === "sair") { setTeam(p, undefined); return say(p, "§7Você saiu da equipe."); } setTeam(p, n); return say(p, `§aEquipe: §f${teamOf(p)}§7. Aliados da mesma equipe não se atingem.`); }
    case "estrutura": case "estruturas": case "gerar": case "spawnar": {   // !gerar [nome] [forcar]: QUALQUER estrutura do addon, colocada na hora (systems/structcmd.js)
      const q = (args[0] ?? "").toLowerCase();
      if (q === "verificar") { const r = verifyWgen(), bad = r.filter((x) => !x.ok), a2 = verifyAll(), bad2 = a2.filter((x) => !x.ok); return say(p, `§6[Etheria] §7Estruturas: §a${r.length + a2.length - bad.length - bad2.length} OK§7, ${bad.length + bad2.length ? "§c" + (bad.length + bad2.length) + " com problema: §f" + [...bad.map((b) => `${b.id} (${b.why})`), ...bad2.map((b) => b.id)].join(", ") : "§a0 com problema"}§7.`); }
      return structCmd(p, args, trusted);
    }
    case "help": case "ajuda": return say(p, helpText(isAdmin(p)));
  }
  if (!isAdmin(p)) return say(p, NO_PERM);
  const q = args.join(" ");
  const d = getData(p);
  switch (cmd) {
    case "lordteste": {   // 7.x admin: toca a sequência de 60 s do Lord Demônio sem mudar a raça (prévia); "lordteste parar" interrompe
      if ((args[0] ?? "") === "parar") { stopLordEvolution(p.id, "comando"); return say(p, "§7Sequência interrompida."); }
      if (!startLordEvolution(p, { change: () => { try { applyRaceLook(p); } catch { /* ignore */ } } })) return say(p, "§cJá existe uma sequência em andamento.");
      return say(p, "§5[Etheria] §7Prévia da evolução de Lord Demônio (60 s, sem mudar a raça). Para interromper: §f/function etheria/cerimonia_parar§7.");
    }
    case "kills": { const n = parseInt(args[0]); if (n >= 0) { d.kills = n; markDirty(p); saveNow(p); say(p, `§eAbates: ${n}`); } return; }   // 7.x: para testar o Lord Demônio (300 abates)
    case "xp": { const n = parseInt(args[0]); if (n > 0) addXp(p, n); else say(p, "§cInforme a quantidade de XP."); return; }
    case "level": { const n = Math.min(MAX_LEVEL, parseInt(args[0])); if (n >= 1) { d.level = n; d.xp = 0; applyDerivedStats(p); refreshName(p); saveNow(p); say(p, `§eNível definido: ${n}`); } return; }
    case "coins": { const n = parseInt(args[0]); if (!isNaN(n)) { d.coins += n; markDirty(p); saveNow(p); say(p, `§eMoedas: ${d.coins}`); } return; }
    case "sp": { const n = parseInt(args[0]); if (!isNaN(n)) { d.skillPoints += n; d.attributePoints += n; markDirty(p); saveNow(p); say(p, `§ePontos +${n}`); } return; }
    case "raca": case "raça": return say(p, cmdRace(p, q));
    case "estagio": return say(p, cmdStage(p, q));
    case "evoluir": return say(p, cmdEvolve(p, q));
    case "linhagem": return say(p, cmdLineage(p, q));
    case "classe": return say(p, cmdClass(p, q));
    case "curar": case "cura": return say(p, cmdHeal(p));
    case "aprender": return say(p, cmdLearn(p, q));
    case "esquecer": return say(p, cmdForget(p, q));
    case "usar": { const r = cmdUse(p, q); return r ? say(p, r) : undefined; }
    case "livre": return say(p, cmdFree(p, args[0]));
    case "recarga": return say(p, `§aRecargas zeradas: §f${resetCooldowns(p)}`);
    case "resistir": { const g = /^[12]$/.test(args[args.length - 1] ?? "") ? args.pop() : 1; return say(p, cmdRes(p, args.join(" "), g)); }
    case "give": case "item": { const n = args.length > 1 && /^\d+$/.test(args[args.length - 1]) ? args.pop() : 1; return say(p, cmdGive(p, args.join(" "), n)); }
    case "kit": return say(p, cmdKit(p, q));
    case "covil": return say(p, cmdLair(p, q));
    case "limpar": return say(p, cmdClean(p));
    case "admin": {
      const a = norm(args[0]);
      if (a === "dar" || a === "tirar") { const t = byName(args.slice(1).join(" ")); if (!t) return say(p, "§cEsse jogador não está no mundo."); setAdmin(t, a === "dar"); say(t, a === "dar" ? "§aVocê virou administrador do addon: Relógio > Comandos." : "§7Você não é mais administrador do addon."); return say(p, `§a${t.name}: administração ${a === "dar" ? "dada" : "retirada"}.`); }
      setAdmin(p, a !== "sair"); return say(p, a === "sair" ? "§7Você deixou de ser administrador do addon." : "§aVocê é administrador do addon. §7Todos os comandos estão em §fRelógio > Comandos§7.");
    }
    case "para": {   // para <jogador> <comando...>: roda em outro jogador, com a permissão de quem pediu
      const t = byName(args[0]), sub = args.slice(1); if (!t) return say(p, "§cEsse jogador não está no mundo."); if (!sub.length) return say(p, "§cFaltou o comando.");
      runCommand(t, sub[0], sub.slice(1), true); return say(p, `§a✔ §f${sub.join(" ")}§a em §f${t.name}`);
    }
    case "npc": {
      const role = norm(args[0]); if (!NPC_NAMES[role]) return say(p, `§cNPCs: ${Object.keys(NPC_NAMES).join(", ")}`);
      try { p.dimension.spawnEntity(`etheria:npc_${role}`, p.location); say(p, `§a${NPC_NAMES[role]} criado.`); } catch (e) { say(p, `§cFalha: ${e}`); }
      return;
    }
    case "reset": return say(p, cmdReset(p));
    case "skilldebug": return say(p, "§7" + JSON.stringify(skillbarMetrics()));
    case "stats": { const s = getStats(p); return say(p, `§7atk ${s.atk.toFixed(1)} crit ${s.crit.toFixed(1)} red ${(s.reduction * 100).toFixed(0)}% mana ${s.maxMana} st ${s.maxStamina} hp+${s.maxHpExtra}`); }
    default: return say(p, `§cComando "${cmd}" não existe. §7Veja em ${way("Lista de comandos")}§7.`);
  }
}

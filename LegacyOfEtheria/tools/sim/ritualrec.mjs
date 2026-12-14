// Grava as partículas do RITUAL DE INVOCAÇÃO (systems/demonsummon.js) rodando o ritual real com um jogador falso (mock), para a prévia
// tools/ritual_preview.py. Uso (de LegacyOfEtheria/): node tools/sim/ritualrec.mjs [rank] [cor] [saida.json] [fx]
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player } = await import("./mock.js");
const RANK = process.argv[2] ?? "arch", PRIM = process.argv[3] && process.argv[3] !== "-" ? process.argv[3] : undefined, OUT = process.argv[4] ?? "ritual_pts.json", FX = process.argv[5] ?? "high";
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
const parts = [], ents = [];
const dim = safe({ id: "minecraft:overworld", spawnParticle(id, pos, map) { parts.push({ t: SIM.T.tick, id, pos: { ...pos }, v: { ...(map?.v ?? {}) } }); },
  spawnEntity(type, pos) { ents.push({ t: SIM.T.tick, type, pos: { ...pos } }); return safe({ id: "d" + ents.length, typeId: type, isValid: true, location: pos, dimension: dim, addTag: noop, hasTag: () => false, setDynamicProperty: noop, getDynamicProperty: noop }); },
  getPlayers: () => [], getEntities: () => [] });
const inv = [];
const props = new Map();
const P = Object.assign(Object.create(Player.prototype), { id: "-1", name: "Invocador", typeId: "minecraft:player", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 0.5 },
  getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v), getComponent: (n) => (n === "minecraft:inventory" ? { container: { size: 36, getItem: (i) => inv[i], setItem: (i, it) => { inv[i] = it; } } } : undefined),
  sendMessage: noop, playSound: noop, onScreenDisplay: { setActionBar: noop }, getHeadLocation: () => ({ x: 0.5, y: 65.6, z: 0.5 }), applyDamage: noop, addEffect: noop, getTags: () => [], hasTag: () => false });
SIM.players.push(P);
const { getData } = await import("./scripts/core/db.js");
const DS = await import("./scripts/systems/demonsummon.js");
const { DEMON_RANKS } = await import("./scripts/data/demons.js");
const d = getData(P); d.level = 99; d.attributes.intelligence = 300; d.mana = 5000; d.settings.fx = FX; d.pacts = [{ rank: "arch" }];
for (const [id, n] of DEMON_RANKS[RANK].offerings) inv.push({ typeId: id, amount: n });
const R0 = Math.random; let rolls = 0; Math.random = () => (rolls++, R0());
const real = DS.startRitual(P, RANK, PRIM);
if (!real.ok) { console.log("ritual recusado:", real.msg); process.exit(1); }
const len = DEMON_RANKS[RANK].channelSec * 20;
Math.random = R0;
const r0 = Math.random; Math.random = () => 0.999;   // sucesso garantido no fim
SIM.step(len + 60); Math.random = r0;
writeFileSync(OUT, JSON.stringify({ rank: RANK, prim: PRIM ?? null, len, center: { x: 0.5, y: 64, z: 0.5 }, ring: DEMON_RANKS[RANK].ring, parts, ents }));
console.log(`ritual ${RANK}${PRIM ? "/" + PRIM : ""}: ${parts.length} partículas, ${ents.length} entidade(s) -> ${OUT}`);

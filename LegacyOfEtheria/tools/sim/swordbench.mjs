// Banco dos EFEITOS DE ESPADA v3 (systems/weaponfx.js + swordvfx.js + infusionfx.js): roda o caminho REAL do golpe (weaponHit -> infusedHit)
// com um jogador falso e grava cada spawnParticle (id, posição, variáveis Molang). Mede, por cenário e nível de FX:
//   idle   = chamadas por tick da aura parada (meta <= 0,5) · pico de chamadas no mesmo tick durante o combo (meta <= 6)
//   vivas  = pico de partículas vivas (count x vida de cada chamada; meta <= ~450 no FX alto) · vida máx. (meta <= 1,5 s)
// Cenário (ticks): 0-19 aura parada · 20/30/40 combo de 3 golpes (o 40 é o finalizador; crítico no 30) · 56 GOLPE FINAL da infusão
// (série de 5 golpes) · 57-99 aura de novo. Espadas comuns: sacar no 0, mesmo combo, aparo no 70, guardar no 90.
// Uso (de LegacyOfEtheria/): node tools/sim/swordbench.mjs [--fx high|medium|low] [--json saida.json] [--only id,id]
// Não é o jogo: o mock só registra o que o script pede ao motor; a prévia (tools/infusion_preview.py) avalia o Molang dos JSON inf_*.
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FX = arg("--fx", "high"), OUT = arg("--json"), ONLY = arg("--only")?.split(",");
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM } = await import("./mock.js");

let REC = null;
const noop = () => undefined;
const safeObj = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" ? noop : undefined); } });
const dim = safeObj({
  id: "minecraft:overworld",
  spawnParticle(id, pos, map) {
    if (!REC) return;
    const vars = {}; if (map?.v) for (const k in map.v) vars[k.replace(/^variable\./, "")] = map.v[k];
    REC.push({ t: SIM.T.tick, id, pos: { x: pos.x, y: pos.y, z: pos.z }, vars });
  },
  getEntities: () => [], getPlayers: () => [], getEntitiesAtBlockLocation: () => [], getBlock: () => undefined,
});
const props = new Map();
let ITEM = null;
const player = safeObj({
  id: "-91", name: "Bench", typeId: "minecraft:player", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 0.5 }, selectedSlotIndex: 0,
  isOnGround: true, isSneaking: false, getVelocity: () => ({ x: 0, y: 0, z: 0 }),
  getHeadLocation: () => ({ x: 0.5, y: 65.62, z: 0.5 }), getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
  getProperty: (k) => props.get(k) ?? 0, setProperty: (k, v) => props.set(k, v),
  getComponent: (k) => k === "minecraft:inventory" ? { container: { getItem: () => ITEM } } : k === "minecraft:equippable" ? { getEquipment: () => ITEM } : undefined,
  onScreenDisplay: { setActionBar: noop }, playSound: noop, addEffect: noop,
});
const target = safeObj({ id: "-92", typeId: "minecraft:zombie", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 2.9 } });
SIM.players.push(player);
const { getData } = await import("./scripts/core/db.js");
const D = getData(player); D.settings.fx = FX;
const { ctx } = await import("./scripts/systems/fxlib.js");
const { weaponHit, __wfx } = await import("./scripts/systems/weaponfx.js");
const { infusedHit, INFUSIONS, __inf } = await import("./scripts/systems/infusion.js");
const { infusionIdle } = await import("./scripts/systems/infusionfx.js");
const { swordIdle, drawFx, sheatheFx, parryFx, matOf } = await import("./scripts/systems/swordvfx.js");
const { ITEMS } = await import("./scripts/data/items.gen.js");

const mkItem = (typeId, iid) => ({ typeId, getDynamicProperty: () => iid, getLore: () => [], setDynamicProperty: noop, setLore: noop });
const ATK = (crit) => {   // como systems/combat.js: weaponHit e, depois do dano, infusedHit
  const info = ITEMS[ITEM.typeId];
  if (info) weaponHit(player, target, info, crit); else __wfx.swordStrike(player, target, ITEM.typeId, "sword", __wfx.lookAny(ITEM.typeId), __wfx.tierAny(ITEM.typeId), crit, false);
  if (info) infusedHit(player, target, 10, ITEM, noop, () => true);
};
const HITS = { 20: false, 30: true, 40: false };

function scenario(kind, key) {
  REC = []; const t0 = SIM.T.tick; let beat = 0;
  for (let k = 0; k < 100; k++) {
    const tt = SIM.T.tick - t0, c = ctx(player); c.pid = player.id;
    if (kind === "sword" && tt === 0) drawFx(c, player, __wfx.lookAny(ITEM.typeId), __wfx.tierAny(ITEM.typeId));
    if (tt in HITS) ATK(HITS[tt]);
    if (kind === "inf" && tt === 56) { __inf.cdUntil.clear(); __inf.finN.set(player.id, { n: 4, at: SIM.T.tick }); ATK(false); }
    if (kind === "sword" && tt === 70) parryFx(c, player, target.location, __wfx.lookAny(ITEM.typeId), matOf(ITEM.typeId, __wfx.lookAny(ITEM.typeId)));
    if (kind === "sword" && tt === 90) sheatheFx(c, player, __wfx.lookAny(ITEM.typeId), __wfx.tierAny(ITEM.typeId));
    if (tt % 2 === 0 && (props.get("etheria:combo") ?? 0) === 0 && tt < 88) {   // weaponfx.imbueHeld (a cada 2 ticks, pausa durante o golpe)
      if (kind === "inf") infusionIdle(player, INFUSIONS[key].vis, beat); else swordIdle(c, player, __wfx.lookAny(ITEM.typeId), __wfx.tierAny(ITEM.typeId), beat, matOf(ITEM.typeId, __wfx.lookAny(ITEM.typeId)));
      beat++;
    }
    SIM.step(1);
  }
  SIM.step(40);
  const recs = REC.map((r) => ({ ...r, t: r.t - t0 })); REC = null;
  const calls = {}, alive = new Float64Array(200); let maxLife = 0;
  for (const r of recs) {
    calls[r.t] = (calls[r.t] ?? 0) + 1;
    const life = (r.vars.life ?? 0.5) + (r.id.includes("inf_arc") ? r.vars.sweep ?? 0 : 0); maxLife = Math.max(maxLife, life);
    for (let k = r.t; k <= Math.min(199, r.t + Math.ceil(life * 20)); k++) alive[k] += r.vars.count ?? 1;
  }
  const idle = kind === "inf" ? recs.filter((r) => r.t < 20) : [], late = recs.filter((r) => r.t >= 72 && r.t < 88);   // espada comum: 0-19 tem o brilho de sacar
  const comboPeak = Math.max(0, ...Object.entries(calls).filter(([t]) => t >= 20 && t < 72).map(([, v]) => v));
  props.clear(); __inf.cdUntil.clear(); __inf.finN.clear(); __wfx.combo.clear();
  return { recs, row: { key, calls: recs.length, idleCallsPerTick: +((idle.length + late.length) / (kind === "inf" ? 36 : 16)).toFixed(2), peakCallsTick: comboPeak, peakAlive: Math.round(Math.max(...alive)), maxLife: +maxLife.toFixed(2) } };
}

const out = { fx: FX, styles: {} }, rows = [];
D.mana = 99999;
for (const [iid, I] of Object.entries(INFUSIONS)) {
  if (ONLY && !ONLY.includes(iid)) continue;
  ITEM = mkItem("etheria:celestial_blade", iid);
  const { recs, row } = scenario("inf", iid); rows.push({ ...row, vis: I.vis });
  out.styles[iid] = { vis: I.vis, name: I.name, recs };
}
const SW = ["minecraft:iron_sword", "minecraft:golden_sword", "minecraft:diamond_sword", "etheria:knight_sword", "etheria:flame_sword", "etheria:void_sword", "etheria:celestial_blade", "etheria:tt_sword_of_tempest"];
for (const id of SW) {
  const key = "sw_" + id.split(":")[1]; if (ONLY && !ONLY.includes(key)) continue;
  ITEM = mkItem(id, undefined);
  const { recs, row } = scenario("sword", key); rows.push({ ...row, vis: ITEMS[id]?.rarity ?? "vanilla" });
  out.styles[key] = { vis: ITEMS[id]?.rarity ?? "vanilla", name: ITEMS[id]?.name ?? id, recs };
}
console.log(`FX ${FX}`); console.table(rows);
const bad = rows.filter((r) => r.idleCallsPerTick > 0.5 || r.peakCallsTick > 6 || r.maxLife > 1.5 || (FX === "high" && r.peakAlive > 460));
console.log(bad.length ? "FORA DO ORÇAMENTO: " + bad.map((r) => r.key).join(", ") : "orçamento ok (idle <= 0,5/tick, golpe <= 6/tick, vida <= 1,5 s" + (FX === "high" ? ", vivas <= 460)" : ")"));
if (OUT) { writeFileSync(OUT, JSON.stringify(out)); console.log("gravado", OUT); }

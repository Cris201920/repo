// Banco das INFUSÕES de espada (systems/infusionfx.js): para cada estilo roda aura na lâmina (idle) + golpe (rastro) + impacto com um jogador
// falso e grava cada spawnParticle (id, posição, variáveis Molang). Mede chamadas por tick e partículas vivas por nível de FX.
// Uso (de LegacyOfEtheria/): node tools/sim/infbench.mjs [--fx high|medium|low] [--json saida.json]
// Não é o jogo: o mock só registra o que o script pede ao motor; a prévia (tools/infusion_preview.py) avalia o Molang dos JSON inf_*.
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FX = arg("--fx", "high"), OUT = arg("--json");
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
  getEntities: () => [], getPlayers: () => [],
});
const props = new Map();
const player = safeObj({
  id: "-91", name: "Bench", typeId: "minecraft:player", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 0.5 },
  getHeadLocation: () => ({ x: 0.5, y: 65.62, z: 0.5 }), getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
  getProperty: (k) => props.get(k) ?? 0, setProperty: (k, v) => props.set(k, v), getComponent: () => undefined, isSneaking: false, isOnGround: true,
});
const target = safeObj({ id: "-92", typeId: "minecraft:zombie", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 2.9 } });
SIM.players.push(player);
const { getData } = await import("./scripts/core/db.js");
getData(player).settings.fx = FX;
const { STYLES, infusionIdle, infusionTrail, infusionImpact } = await import("./scripts/systems/infusionfx.js");
const { INFUSIONS } = await import("./scripts/systems/infusion.js");

const out = { fx: FX, styles: {} }, rows = [];
for (const [iid, I] of Object.entries(INFUSIONS)) {
  const vis = I.vis; if (!STYLES[vis]) { console.log("SEM ESTILO", iid, vis); continue; }
  REC = []; const t0 = SIM.T.tick;
  // 0..19: espada na mão (idle a cada 2 ticks) · 20: golpe lateral + impacto ativado · 32..59: idle de novo · 60: golpe pesado sem mana (impacto leve)
  for (let k = 0; k < 90; k++) {
    const tt = SIM.T.tick - t0;
    if (tt === 20) { props.set("etheria:combo", 1); infusionTrail(player, vis); infusionImpact(player, target, vis); }
    if (tt === 60) { props.set("etheria:combo", 4); infusionTrail(player, vis); infusionImpact(player, target, vis, true); }
    if (tt === 31 || tt === 73) props.set("etheria:combo", 0);
    if (tt % 2 === 0 && (props.get("etheria:combo") ?? 0) === 0) infusionIdle(player, vis, tt / 2);
    SIM.step(1);
  }
  const recs = REC.map((r) => ({ ...r, t: r.t - t0 })); REC = null;
  // métricas: chamadas por tick (pico) e partículas vivas (pico) usando count e vida de cada chamada
  const calls = {}, alive = new Float64Array(140);
  for (const r of recs) { calls[r.t] = (calls[r.t] ?? 0) + 1; const life = (r.vars.life ?? 0.5) + (r.id.includes("arc") ? r.vars.sweep ?? 0 : 0); for (let k = r.t; k <= Math.min(139, r.t + Math.ceil(life * 20)); k++) alive[k] += r.vars.count ?? 1; }
  const idleCalls = recs.filter((r) => r.t < 20).length, idleParts = recs.filter((r) => r.t < 20).reduce((a, r) => a + (r.vars.count ?? 1), 0);
  rows.push({ iid, vis, calls: recs.length, peakCallsTick: Math.max(...Object.values(calls)), idleCallsPerTick: +(idleCalls / 20).toFixed(2), idlePartsPerSec: Math.round(idleParts), peakAlive: Math.round(Math.max(...alive)), hitParts: recs.filter((r) => r.t >= 20 && r.t < 32).reduce((a, r) => a + (r.vars.count ?? 1), 0) });
  out.styles[iid] = { vis, name: I.name, recs };
  props.clear();
}
console.table(rows);
if (OUT) { writeFileSync(OUT, JSON.stringify(out)); console.log("gravado", OUT); }

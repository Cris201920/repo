// Mock universal do @minecraft/server para testes de fumaça (carregar todos os scripts e rodar ticks sem erro).
// Qualquer propriedade/chamada desconhecida devolve um "coringa" que aceita tudo. Não simula o jogo: só pega erros de import/execução.
const LOG = []; const T = { tick: 0, intervals: [], timeouts: [] };
const fn = () => {};
function wild(name = "w") {
  const f = function () { return wild(name + "()"); };
  return new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k === "then") return undefined;
      if (k === "toString" || k === "valueOf") return () => 0;
      if (k === "length") return 0;
      if (k === "subscribe") return (cb) => cb;
      if (k === "unsubscribe") return fn;
      return wild(name + "." + String(k));
    },
    apply() { return wild(name + "()"); },
    construct() { return wild("new " + name); },
  });
}
const players = [];
export const SIM = { LOG, T, players, step(n = 1) { for (let i = 0; i < n; i++) { T.tick++; for (const iv of [...T.intervals]) if (!iv.dead && T.tick % iv.every === 0) run(iv.cb); for (const to of [...T.timeouts]) if (!to.dead && to.at <= T.tick) { to.dead = true; run(to.cb); } } } };
function run(cb) { try { cb(); } catch (e) { LOG.push("TIMER ERR " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e)); } }
let ids = 1;
export const system = new Proxy({
  get currentTick() { return T.tick; },
  runInterval(cb, every = 1) { const o = { id: ids++, cb, every: Math.max(1, every | 0) }; T.intervals.push(o); return o.id; },
  runTimeout(cb, d = 1) { const o = { id: ids++, cb, at: T.tick + Math.max(1, d | 0) }; T.timeouts.push(o); return o.id; },
  run(cb) { return this.runTimeout(cb, 1); },
  runJob(gen) { try { for (const _ of gen) {} } catch (e) { LOG.push("JOB ERR " + e); } return ids++; },
  clearRun(id) { for (const a of [T.intervals, T.timeouts]) for (const o of a) if (o.id === id) o.dead = true; },
  clearJob: fn,
  afterEvents: wild("system.afterEvents"), beforeEvents: wild("system.beforeEvents"),
}, { get(t, k) { return k in t ? t[k] : wild("system." + String(k)); } });
const dyn = new Map();
export const world = new Proxy({
  getAllPlayers: () => players, getPlayers: () => players,
  getDynamicProperty: (k) => dyn.get(k), setDynamicProperty: (k, v) => dyn.set(k, v), getDynamicPropertyIds: () => [...dyn.keys()],
  afterEvents: wild("world.afterEvents"), beforeEvents: wild("world.beforeEvents"),
  getDimension: () => wild("dimension"), sendMessage: fn,
}, { get(t, k) { return k in t ? t[k] : wild("world." + String(k)); } });
const handler = { get(t, k) { if (k === "__esModule") return false; if (k === "default") return undefined; return k in t ? t[k] : wild(String(k)); } };
// MolangVariableMap real (guarda os valores): o banco de magias (spellbench.mjs) lê as variáveis de cada spawnParticle para estimar partículas
export class MolangVariableMap {
  constructor() { this.v = {}; }
  setFloat(k, x) { this.v[k] = x; }
  setColorRGB(k, c) { this.v[k + ".r"] = c.red; this.v[k + ".g"] = c.green; this.v[k + ".b"] = c.blue; }
  setColorRGBA(k, c) { this.setColorRGB(k, c); this.v[k + ".a"] = c.alpha; }
  setVector3(k, p) { this.v[k + ".x"] = p.x; this.v[k + ".y"] = p.y; this.v[k + ".z"] = p.z; }
  setSpeedAndDirection(k, s, d) { this.v[k + ".speed"] = s; this.setVector3(k + ".direction", d); }
}
// Player real (classe vazia): `x instanceof Player` funciona nos testes de acerto (hitsim.mjs) com jogadores falsos criados por Object.create(Player.prototype)
export class Player {}
export default new Proxy({ system, world, SIM, MolangVariableMap, Player }, handler);

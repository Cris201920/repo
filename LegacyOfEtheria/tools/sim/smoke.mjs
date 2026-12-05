// Teste de fumaça: carrega scripts/main.js com o mock e roda N ticks. Uso: node tools/sim/smoke.mjs [ticks]
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM } = await import("./mock.js");
let loadErr = null;
try { await import("./scripts/main.js"); } catch (e) { loadErr = e; }
const n = Number(process.argv[2] ?? 1200);
SIM.step(n);
const errs = [...new Set(SIM.LOG)];
console.log(loadErr ? "ERRO AO CARREGAR: " + (loadErr.stack ?? loadErr) : "carregou main.js");
console.log(`ticks: ${n} | intervalos: ${SIM.T.intervals.length} | erros: ${errs.length}`);
for (const e of errs.slice(0, 15)) console.log("  " + e);
process.exit(loadErr || errs.length ? 1 : 0);

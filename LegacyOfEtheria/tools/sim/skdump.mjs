// imprime exec de magias (diagnóstico; uso: node tools/sim/skdump.mjs id,id)
import { cpSync, rmSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true }); cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
await import("./mock.js");
const { SKILLS } = await import("./scripts/data/skills.js");
const ids = process.argv[2] ? process.argv[2].split(",") : null;
for (const [id, sk] of Object.entries(SKILLS)) { if (ids && !ids.includes(id)) continue; if (!ids && !(sk.exec)) continue;
  console.log(id, "|", sk.name, "|", sk.rarity, "|", sk.element, "| lv", sk.level, "| mana", sk.mana, "cd", sk.cd, "|", JSON.stringify(sk.exec)); }
process.exit(0);

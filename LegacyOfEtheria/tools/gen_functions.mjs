#!/usr/bin/env node
// tools/gen_functions.mjs - 8.32: gera LegacyOfEtheria_BP/functions/etheria/**.mcfunction a partir de scripts/data/commands.js. O jogo lista os
// arquivos ao digitar "/function etheria/". Cada um só dispara "scriptevent etheria:cmd ...": quem decide e executa é systems/commands.js.
//   node tools/gen_functions.mjs [--check]      (--check: nada é escrito; erro se algo estiver diferente)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), BP = join(HERE, "..", "LegacyOfEtheria_BP"), OUT = join(BP, "functions", "etheria"), D = join(BP, "scripts", "data");
const load = (f) => import(pathToFileURL(join(D, f)).href);
const [{ CMDS, KITS }, { RACE_LIST }, { CLASS_LIST }, { LINEAGE_LIST }, { LAIRS }, { MOBS }, { BOSS_BY_TYPE }, { WORLD_NPCS }] = await Promise.all(
  ["commands.js", "races.js", "classes.js", "lineages.js", "lairs.gen.js", "mobs.gen.js", "bosses.js", "worldnpcs.gen.js"].map(load));
const src = readFileSync(join(BP, "scripts", "systems", "bossspawn.js"), "utf8");   // a regra do Altar (EXCLUDE/MIN_LEVEL) mora lá
const EXCLUDE = new Function(`return ${src.match(/const EXCLUDE = (\/.*\/[a-z]*);/)[1]}`)(), MINL = new Function(`return ${src.match(/const MIN_LEVEL = (\{[^}]*\})/)[1]}`)();
const bare = (t) => t.replace(/^etheria:/, "");
const bosses = [...Object.values(BOSS_BY_TYPE).map((b) => bare(b.type)), ...Object.entries(MOBS).filter(([id, m]) => MINL[m.rar] && m.rar !== "rare" && !EXCLUDE.test(bare(id))).map(([id]) => bare(id))];
const LISTS = { races: RACE_LIST.map((r) => r.id), classes: CLASS_LIST.map((c) => c.id), lineages: LINEAGE_LIST.map((l) => l.id), kits: Object.keys(KITS),
  bosses: [...new Set(bosses)], lairs: Object.values(LAIRS).map((l) => l.lair), npcs: ["master", "merchant", "smith", "trainer", "guild", "quest", "chronoa", ...Object.keys(WORLD_NPCS)] };
const files = new Map(), put = (name, run, note) => { if (!/^[a-z0-9_/]+$/.test(name)) throw new Error(`nome inválido: ${name}`); if (files.has(name)) throw new Error(`repetido: ${name}`); files.set(name, `# ${note}\nscriptevent etheria:cmd ${run}\n`); };
for (const c of CMDS) {
  if (c.fn) put(c.fn, c.run, c.name);
  if (c.each) { if (!LISTS[c.pick]) throw new Error(`lista ${c.pick}`); for (const id of LISTS[c.pick]) put(`${c.each}/${id}`, `${c.run} ${id}`, `${c.name}: ${id}`); }
}
put("arenas", "arena lista", "Lista das arenas de chefe");
const have = []; const walk = (d) => { if (existsSync(d)) for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : have.push(relative(OUT, join(d, e.name)).replace(/\.mcfunction$/, "")); }; walk(OUT);
const diff = [...[...files].filter(([n, t]) => !have.includes(n) || readFileSync(join(OUT, n + ".mcfunction"), "utf8") !== t).map(([n]) => n), ...have.filter((n) => !files.has(n))];
if (process.argv.includes("--check")) { if (diff.length) { console.error(`funções desatualizadas: ${diff.slice(0, 10).join(", ")}`); process.exit(1); } console.log(`functions: ${files.size} arquivos em dia`); process.exit(0); }
rmSync(OUT, { recursive: true, force: true });
for (const [n, t] of files) { const p = join(OUT, n + ".mcfunction"); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); }
console.log(`functions: ${files.size} arquivos (${diff.length} mudaram)`);

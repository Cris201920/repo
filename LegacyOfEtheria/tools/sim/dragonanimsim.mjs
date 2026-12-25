// tools/sim/dragonanimsim.mjs - confere os estados animados dos dragões remodelados (tools/dragons_ref.py + tools/dragon_states.py).
// Para Veldora/Velgrynd/Velzard/Veldanava, variantes e o jogador transformado:
//  - cada estado pedido tem animação no RP, estado no controlador e um gatilho (movimento/propriedade/script)
//  - as animações referenciadas existem; os ossos animados existem na geometria usada pela entidade
//  - sem query.vertical_speed / variable.* nos ossos; loops com animation_length; ações dact 1..15 disparadas por script
// uso: node tools/sim/dragonanimsim.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RP = join(ROOT, "LegacyOfEtheria_RP"), BP = join(ROOT, "LegacyOfEtheria_BP");
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
let errors = 0, checks = 0;
const fail = (m) => { errors++; console.log("FALHA " + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };

const BASES = ["veldora", "velgrynd", "velzard", "veldanava"];
const VARIANTS = { dragon_carmim: "veldanava", void_dragon: "veldanava", dragon_gelo: "velzard", dragon_tempestade: "velgrynd" };
// estado pedido -> [animação, como dispara]
const STATES = {
  "parado": ["idle", "loco:ground"], "andar": ["walk", "loco:move"], "correr": ["run", "loco:run"], "descanso": ["rest", "loco:rest"],
  "defesa (asas recolhidas)": ["defend", "loco:defend"], "morte": ["death", "act:dead"],
  "preparo+bote": ["lunge", "dact:13"], "mordida": ["bite", "dact:1"], "garra": ["claw", "dact:2"], "cauda": ["tail", "dact:3"], "rugido": ["roar", "dact:4"],
  "preparo do sopro": ["breath", "dact:5"], "decolagem/abertura das asas": ["lift", "lift:air"], "pouso": ["land", "lift:ground"], "dano": ["hurt", "dact:8"],
  "voo parado/bater asas": ["fly_hover", "loco:hover"], "subida vertical": ["fly_rise", "loco:rise"], "planar/curvas": ["fly_glide", "loco:glide"],
  "descida": ["fly_dive", "loco:dive"], "voo rápido": ["fly_fast", "loco:fast"],
  "demonstração de poder": ["power", "dact:9"], "aura": ["aura", "dact:10"], "rugido intimidador": ["intimidate", "dact:11"], "investida aérea": ["aircharge", "dact:12"],
  "expansão das asas": ["wings", "dact:14"], "pisão": ["stomp", "dact:15"],
};

// ---- animações e controladores
const anims = {};
for (const f of readdirSync(join(RP, "animations")).filter((f) => f.startsWith("etheria_ref_"))) {
  const a = J(join(RP, "animations", f)).animations; for (const k in a) anims[k] = { ...a[k], file: f };
}
const ctrls = J(join(RP, "animation_controllers", "etheria_ref_dragons.animation_controllers.json")).animation_controllers;
const geos = {};
for (const f of readdirSync(join(RP, "models", "entity")).filter((f) => /^etheria_(ref|mesh)_/.test(f))) {
  for (const g of J(join(RP, "models", "entity", f))["minecraft:geometry"]) geos[g.description.identifier] = new Set(g.bones.map((b) => b.name));
}
const BAD = /query\.vertical_speed|variable\./;
const molangIn = (o, out = []) => { if (typeof o === "string") out.push(o); else if (o && typeof o === "object") for (const v of Object.values(o)) molangIn(v, out); return out; };

// ---- regras gerais das animações
for (const [k, a] of Object.entries(anims)) {
  ok(!molangIn(a.bones ?? {}).some((s) => BAD.test(s)), `${k}: osso usa query.vertical_speed/variable.*`);
  if (a.loop === true) ok(typeof a.animation_length === "number", `${k}: loop sem animation_length`);
}
for (const [k, c] of Object.entries(ctrls)) {
  for (const [s, st] of Object.entries(c.states)) for (const t of st.transitions ?? []) for (const q of Object.values(t)) ok(!/query\.vertical_speed/.test(q), `${k}.${s}: transição usa vertical_speed`);
}

// ---- entidades
function checkEntity(file, base, prefix) {
  const d = J(join(RP, "entity", file))["minecraft:client_entity"].description;
  const geoIds = Object.values(d.geometry ?? {});
  const bones = new Set(); for (const g of geoIds) for (const b of geos[g] ?? []) bones.add(b);
  ok(bones.size > 0, `${file}: geometria do dragão não encontrada`);
  const map = d.animations ?? {};
  for (const [short, full] of Object.entries(map)) {
    if (full.startsWith("controller.")) ok(!!ctrls[full] || !full.includes("etheria_ref"), `${file}: controlador ${full} ausente`);
    else if (full.includes("etheria_ref_")) {
      const a = anims[full]; ok(!!a, `${file}: animação ${full} ausente`); if (!a) continue;
      for (const b of Object.keys(a.bones ?? {})) ok(bones.has(b), `${file}: ${full} anima osso inexistente ${b}`);
    }
  }
  const used = Object.values(map).filter((v) => v.startsWith("controller.animation.etheria_ref"));
  const loco = used.find((v) => /loco/.test(v)), lift = used.find((v) => /lift/.test(v)), act = used.find((v) => /act$/.test(v));
  ok(loco && lift && act, `${file}: faltam controladores loco/lift/act`);
  const tbl = [];
  for (const [state, [anim, trig]] of Object.entries(STATES)) {
    const [kind, sname] = trig.split(":");
    const c = ctrls[kind === "loco" ? loco : kind === "lift" ? lift : act];
    const sn = kind === "dact" ? "a" + sname : sname;
    const st = c?.states?.[sn];
    const shorts = (st?.animations ?? []).map((x) => (typeof x === "string" ? x : Object.keys(x)[0]));
    const full = shorts.map((s) => map[s]).filter(Boolean);
    const has = full.some((f) => f.endsWith(`_${base}.${anim}`));
    ok(!!st, `${file}: controlador sem estado ${sn} (${state})`);
    ok(has, `${file}: estado ${state} não toca ${anim}`);
    if (kind === "dact") ok(Object.values(c.states.default.transitions ?? []).some((t) => Object.values(t).some((q) => q.includes(`== ${sname}`))), `${file}: sem transição dact == ${sname}`);
    tbl.push(has && st ? "ok" : "X");
  }
  return tbl;
}
const rows = [];
for (const b of BASES) rows.push([b, checkEntity(`${b}.entity.json`, b)]);
for (const [v, b] of Object.entries(VARIANTS)) rows.push([v, checkEntity(`${v}.entity.json`, b)]);

// jogador (8.28.2): SEM controladores — animações diretas pd_<base>_<anim> no scripts.animate, ligadas por etheria:pdrg (número)
// (a checagem completa, com avaliação das condições Molang e dos scripts, fica em tools/sim/dragonplayersim.mjs)
{
  const d = J(join(RP, "entity", "player.entity.json"))["minecraft:client_entity"].description, map = d.animations ?? {};
  const animate = new Map(d.scripts.animate.filter((x) => typeof x === "object").map((x) => [Object.keys(x)[0], Object.values(x)[0]]));
  ok(!Object.values(map).some((v) => /etheria_ref\.p_/.test(v)), "jogador: ainda usa controladores p_<lin>_*");
  const PDRG_IX = { veldora: 1, velzard: 2, velgrynd: 3, veldanava: 4 };   // systems/raceparts.js PDRG_IX
  BASES.forEach((b) => { const i = PDRG_IX[b] - 1;
    for (const [state, [anim]] of Object.entries(STATES)) {
      const k = `pd_${b}_${anim}`;
      ok(map[k] === `animation.etheria_ref_${b}.${anim}` && !!anims[map[k]], `jogador/${b}: estado ${state} sem ${anim}`);
      ok(animate.has(k) && animate.get(k).includes(`query.property('etheria:pdrg') == ${i + 1}`), `jogador/${b}: ${k} fora do scripts.animate ou sem etheria:pdrg == ${i + 1}`);
    }
  });
  rows.push(["jogador", ["ok"]]);
}

// ---- BP: propriedades e gatilhos por script
for (const e of [...BASES, ...Object.keys(VARIANTS), "player"]) {
  const p = J(join(BP, "entities", `${e}.json`))["minecraft:entity"].description.properties ?? {};
  ok(p["etheria:dact"]?.range?.[1] === 15, `${e}: etheria:dact sem faixa 0..15`);
  ok(p["etheria:dpose"]?.range?.[1] === 3, `${e}: etheria:dpose sem faixa 0..3`);
}
const src = ["truedragon.js", "mobai.js", "dragonfx.js", "mobflight.js"].map((f) => readFileSync(join(BP, "scripts", "systems", f), "utf8")).join("\n");
const td = readFileSync(join(BP, "scripts", "systems", "truedragon.js"), "utf8");
const dact = Object.fromEntries([...td.match(/export const DACT = \{([^}]*)\}/)[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], +m[2]]));
ok(Object.keys(dact).length === 16, "DACT de truedragon.js não tem 16 ações");
for (const [a, n] of Object.entries(dact)) if (n > 0) ok(new RegExp(`["']${a}["']`).test(src.replace(/export const DACT[^}]*\}/, "")), `ação ${a} (${n}) sem gatilho nos scripts`);
for (const k of ["rest", "defend", "fast"]) ok(src.includes(`DPOSE.${k}`), `pose ${k} sem gatilho (dragonfx.js)`);
ok(/import \{ startDragonFx \}/.test(readFileSync(join(BP, "scripts", "main.js"), "utf8")), "main.js não inicia dragonfx");

console.log("estado".padEnd(30) + rows.map((r) => r[0].slice(0, 9).padEnd(10)).join(""));
Object.keys(STATES).forEach((s, i) => console.log(s.padEnd(30) + rows.map((r) => (r[1][i] ?? r[1][0]).padEnd(10)).join("")));
console.log(`animações: ${Object.keys(anims).length} | controladores: ${Object.keys(ctrls).length} | verificações: ${checks} | erros: ${errors}`);
process.exit(errors ? 1 : 0);

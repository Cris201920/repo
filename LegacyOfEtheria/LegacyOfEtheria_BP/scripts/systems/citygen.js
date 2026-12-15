// systems/citygen.js - PLANEJADOR das cidades procedurais (v2). Módulo PURO: não usa @minecraft/server (testável no Node: tools/sim/citysim.mjs).
// Entrada: o estilo do território (data/factions.js -> def.style) + o LEVANTAMENTO do terreno (survey: altura do chão, topo com árvores,
// água e blocos artificiais numa grade de 2 em 2 blocos sobre toda a pegada + margem). Saída: plano determinístico (mesma entrada = mesmo
// plano, para retomar a obra depois de reiniciar sem duplicar nada):
//   - grade de células (rua, praça, trilha, portão, muralha, torre, lote, quintal, decoração) com a ALTURA de cada uma;
//   - ruas como GRAFO: praça central -> avenidas -> portões, anel junto à muralha, travessas; toda porta de lote encosta numa rua
//     (ou ganha uma trilha de 1 bloco até ela) -> 100% conectado; a altura das ruas é 1-Lipschitz (degrau máximo de 1 bloco entre
//     vizinhas = sempre caminhável por jogador e NPC);
//   - terreno: alvo = chão real limitado a y0±dev, suavizado (degrau <= 1); cada lote é um patamar na altura da rua em frente à porta;
//     fundação até o chão real (fill keep + troca de água) e limpeza acima até o topo real (árvores/morro) -> nada flutua nem fica enterrado;
//   - lotes com reserva de pegada + 1 bloco de folga (nenhuma sobreposição), distritos por estilo (salão, quartel, mercado, forja, taverna,
//     casas), torres, iluminação e decoração em células livres (nunca na rua nem na porta);
//   - pontos de NPC em células de rua livres perto do prédio do papel (guarda no portão, ferreiro na forja...), entrada segura.
// Cada estilo tem paleta, formato de telhado, traçado (grade, radial, anel) e muralha próprios (sem cidades copiadas).

export const CITY_VER = 2;
export const SURVEY_STEP = 2;

// ---------------------------------------------------------------- estilos (identidade de cada cidade)
const P = (o) => o;
export const STYLES = {
  dwarf: P({
    R: 32, shape: "square", wall: { t: 2, h: 7 }, towers: true, gates: ["s", "n", "e"], gateW: 3, street: 3, lane: 2, pitch: 13, plaza: 6,
    layout: "grid", dev: 4, clear: 9, roof: "gable", storey: 4, avenues: ["n", "s", "e", "w"],
    pal: { base: "stone", found: "cobbled_deepslate", road: "polished_deepslate", plaza: "deepslate_bricks", path: "cobblestone", yard: "coarse_dirt", out: "grass_block",
      wall: "deepslate_bricks", trim: "polished_blackstone_bricks", roof: "dark_oak_planks", roof2: "spruce_planks", glass: "glass_pane", light: "lantern", post: "dark_oak_fence",
      banner: "orange_wool", floor: "spruce_planks", core: "blast_furnace", accent: "chiseled_deepslate", stall: "orange_wool" },
    build: [["hall", 15, 11], ["forge", 9, 7], ["market", 11, 9], ["tavern", 11, 9], ["barracks", 13, 7], ["forge", 9, 7], ["house", 9, 7], ["house", 7, 7], ["house", 9, 7], ["house", 7, 7], ["house", 7, 9], ["house", 7, 7], ["house", 9, 7], ["house", 7, 7], ["house", 7, 7], ["house", 7, 9]],
    centerpiece: "anvil_statue",
  }),
  guy: P({
    R: 32, shape: "square", wall: { t: 2, h: 9 }, towers: true, gates: ["s", "e", "w"], gateW: 5, street: 5, lane: 2, pitch: 15, plaza: 7,
    layout: "grid", dev: 4, clear: 11, roof: "spire", storey: 5, avenues: ["n", "s", "e", "w"],
    pal: { base: "blackstone", found: "blackstone", road: "polished_blackstone_bricks", plaza: "red_nether_brick", path: "polished_blackstone", yard: "crimson_nylium", out: "grass_block",
      wall: "polished_blackstone_bricks", trim: "red_nether_brick", roof: "nether_brick", roof2: "red_nether_brick", glass: "iron_bars", light: "soul_lantern", post: "nether_brick_fence",
      banner: "red_wool", floor: "crimson_planks", core: "gilded_blackstone", accent: "chiseled_polished_blackstone", stall: "red_wool" },
    build: [["hall", 13, 13], ["barracks", 13, 7], ["barracks", 13, 7], ["market", 11, 9], ["forge", 9, 7], ["house", 7, 7], ["house", 7, 9], ["house", 7, 7], ["house", 9, 7], ["house", 7, 7], ["house", 7, 7], ["house", 9, 7]],
    centerpiece: "obelisk",
  }),
  orc: P({
    R: 28, shape: "circle", wall: { t: 1, h: 5, palisade: true }, towers: false, gates: ["s", "n"], gateW: 3, street: 3, lane: 2, pitch: 0, plaza: 6,
    layout: "radial", spokes: 6, dev: 6, clear: 8, roof: "tent", storey: 3, avenues: ["n", "s", "e", "w"],
    pal: { base: "dirt", found: "dirt", road: "coarse_dirt", plaza: "gravel", path: "grass_path", yard: "grass_block", out: "grass_block",
      wall: "spruce_log", trim: "stripped_spruce_log", roof: "brown_wool", roof2: "hay_block", glass: "spruce_fence", light: "lantern", post: "spruce_fence",
      banner: "green_wool", floor: "spruce_planks", core: "campfire", accent: "bone_block", stall: "green_wool" },
    build: [["hall", 11, 11], ["barracks", 11, 7], ["market", 9, 9], ["forge", 7, 7], ["house", 7, 7], ["house", 7, 7], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5], ["house", 5, 5]],
    centerpiece: "bonfire",
  }),
  hermit: P({
    R: 23, shape: "circle", wall: null, towers: false, gates: ["s", "n", "e", "w"], gateW: 3, street: 2, lane: 2, pitch: 0, plaza: 5,
    layout: "ring", ringR: 9, dev: 3, clear: 9, roof: "pagoda", storey: 4, avenues: ["n", "s", "e", "w"],
    pal: { base: "stone", found: "stone", road: "smooth_stone", plaza: "mossy_stone_bricks", path: "moss_block", yard: "grass_block", out: "grass_block",
      wall: "mossy_stone_bricks", trim: "quartz_pillar", roof: "cherry_planks", roof2: "dark_oak_planks", glass: "glass_pane", light: "sea_lantern", post: "birch_fence",
      banner: "purple_wool", floor: "birch_planks", core: "chiseled_quartz_block", accent: "quartz_block", stall: "purple_wool" },
    build: [["hall", 9, 9], ["house", 7, 7], ["house", 7, 7], ["house", 7, 7], ["house", 7, 7], ["house", 7, 7]],
    centerpiece: "shrine",
  }),
};
export const styleOf = (def) => STYLES[def?.style] ?? STYLES.dwarf;
/** meia largura da grade do plano (cidade + margem para transição de terreno e estradas de acesso); par (grade de levantamento de 2 em 2) */
export const extentOf = (def) => { const R = styleOf(def).R + 12; return R + (R & 1); };

// ---------------------------------------------------------------- utilidades
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const seedOf = (id, x, z) => { let h = 2166136261; for (const c of `${id}:${x}:${z}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------------------------------------------------------------- levantamento do terreno (survey)
/** grade de amostras: lx = -E + i*step (i = 0..m-1) */
export function surveyGrid(def) { const E = extentOf(def), step = SURVEY_STEP; return { E, step, m: (2 * E) / step + 1 }; }
/** amostras (i,j) -> coordenada local */
export function samplePoints(def) { const { E, step, m } = surveyGrid(def), out = []; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out.push([-E + i * step, -E + j * step]); return out; }
/** monta o levantamento a partir das leituras [{g, t, wet, art}] na ordem de samplePoints */
export function makeSurvey(def, reads) {
  const { E, step, m } = surveyGrid(def);
  const g = new Int16Array(m * m), t = new Int16Array(m * m), w = new Uint8Array(m * m), a = new Uint8Array(m * m);
  reads.forEach((r, k) => { g[k] = r.g; t[k] = Math.max(r.g, r.t ?? r.g); w[k] = r.wet ? 1 : 0; a[k] = r.art ? 1 : 0; });
  return { E, step, m, g, t, w, a };
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** compacta para a propriedade dinâmica: alturas relativas (±31) e topo acima do chão (0-63), 1 caractere cada */
export function encodeSurvey(S, y0) {
  let g = "", t = "", w = "";
  for (let k = 0; k < S.g.length; k++) {
    g += B64[Math.max(0, Math.min(63, S.g[k] - y0 + 32))]; t += B64[Math.max(0, Math.min(63, S.t[k] - S.g[k]))]; w += S.w[k] ? (S.a[k] ? "3" : "1") : (S.a[k] ? "2" : "0");
  }
  return { y0, m: S.m, E: S.E, step: S.step, g, t, w };
}
export function decodeSurvey(o) {
  const n = o.m * o.m, g = new Int16Array(n), t = new Int16Array(n), w = new Uint8Array(n), a = new Uint8Array(n);
  for (let k = 0; k < n; k++) { g[k] = B64.indexOf(o.g[k]) - 32 + o.y0; t[k] = g[k] + B64.indexOf(o.t[k]); const c = +o.w[k]; w[k] = c & 1; a[k] = c >> 1 & 1; }
  return { E: o.E, step: o.step, m: o.m, g, t, w, a };
}
function sIdx(S, lx, lz) { const fi = (lx + S.E) / S.step, fj = (lz + S.E) / S.step; return [Math.max(0, Math.min(S.m - 1, fi)), Math.max(0, Math.min(S.m - 1, fj))]; }
function corners(S, lx, lz) {
  const [fi, fj] = sIdx(S, lx, lz), i0 = Math.floor(fi), j0 = Math.floor(fj), i1 = Math.min(S.m - 1, i0 + 1), j1 = Math.min(S.m - 1, j0 + 1);
  return { fi, fj, k: [j0 * S.m + i0, j0 * S.m + i1, j1 * S.m + i0, j1 * S.m + i1], i0, j0 };
}
/** chão estimado (bilinear) */
export function groundEst(S, lx, lz) {
  const c = corners(S, lx, lz), u = c.fi - c.i0, v = c.fj - c.j0, [a, b, d, e] = c.k.map((k) => S.g[k]);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + d * (1 - u) * v + e * u * v;
}
export const groundMin = (S, lx, lz) => Math.min(...corners(S, lx, lz).k.map((k) => S.g[k]));
export const topMax = (S, lx, lz) => Math.max(...corners(S, lx, lz).k.map((k) => S.t[k]));
export const wetAt = (S, lx, lz) => corners(S, lx, lz).k.some((k) => S.w[k]);

/** nota do local (sem montar o plano): água, desnível, construções existentes. {ok, why, y0, mean, max, wet, art, score} */
export function scoreSite(def, S) {
  const st = styleOf(def), R = st.R + 2, hs = []; let wet = 0, art = 0, n = 0;
  for (let k = 0; k < S.g.length; k++) {
    const lx = -S.E + (k % S.m) * S.step, lz = -S.E + Math.floor(k / S.m) * S.step;
    if (Math.max(Math.abs(lx), Math.abs(lz)) > R) continue;
    n++; if (S.w[k]) wet++; if (S.a[k]) art++; hs.push(S.g[k]);
  }
  hs.sort((a, b) => a - b);
  const y0 = hs[Math.floor(hs.length / 2)] ?? 64;
  let sum = 0, mx = 0; for (const h of hs) { sum += Math.abs(h - y0); mx = Math.max(mx, Math.abs(h - y0)); }
  const mean = sum / Math.max(1, hs.length), wf = wet / Math.max(1, n), af = art / Math.max(1, n);
  const score = mean * 2 + wf * 60 + af * 200 + Math.max(0, mx - st.dev * 2) * 0.5;
  let why = null;
  if (wf > 0.06) why = `água demais (${Math.round(wf * 100)}%)`;
  else if (af > 0.02) why = `construções no local (${Math.round(af * 100)}%)`;
  else if (mean > 3.5) why = `terreno íngreme (desvio médio ${mean.toFixed(1)})`;
  else if (mx > 16) why = `desnível de ${mx} blocos`;
  return { ok: !why, why, y0, mean, max: mx, wet: wf, art: af, score };
}

// ---------------------------------------------------------------- tipos de célula
export const K = { OUT: 0, YARD: 1, ROAD: 2, PLAZA: 3, PATH: 4, WALL: 5, TOWER: 6, LOT: 7, DECO: 8, GATE: 9, XROAD: 10, MARGIN: 11 };
export const WALKABLE = new Set([K.ROAD, K.PLAZA, K.PATH, K.GATE, K.XROAD]);
const DV = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** projeção 1-Lipschitz (vizinhança 4) restrita à máscara: média das envoltórias superior e inferior (inteiros, degrau <= 1).
 *  Envoltória por fila de baldes (valores inteiros): O(células), sem heap (roda no celular). */
function lipschitz(N, mask, tgt) {
  const NN = N * N;
  const env = (sign) => {
    const v = new Int32Array(NN); let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < NN; k++) if (mask[k]) { v[k] = sign * Math.round(tgt[k]); lo = Math.min(lo, v[k]); hi = Math.max(hi, v[k]); }
    if (lo === Infinity) return v;
    const span = hi - lo + 2 * N + 2, buckets = Array.from({ length: span }, () => []);
    for (let k = 0; k < NN; k++) if (mask[k]) buckets[v[k] - lo].push(k);
    for (let b = 0; b < span; b++) {
      const L = buckets[b]; if (!L.length) continue;
      const d = b + lo;
      for (let i = 0; i < L.length; i++) {
        const k = L[i]; if (v[k] !== d) continue;
        const x = k % N;
        if (x + 1 < N) { const q = k + 1; if (mask[q] && v[q] > d + 1) { v[q] = d + 1; buckets[b + 1].push(q); } }
        if (x > 0) { const q = k - 1; if (mask[q] && v[q] > d + 1) { v[q] = d + 1; buckets[b + 1].push(q); } }
        if (k + N < NN) { const q = k + N; if (mask[q] && v[q] > d + 1) { v[q] = d + 1; buckets[b + 1].push(q); } }
        if (k - N >= 0) { const q = k - N; if (mask[q] && v[q] > d + 1) { v[q] = d + 1; buckets[b + 1].push(q); } }
      }
      buckets[b] = null;
    }
    return v;
  };
  const up = env(1), lo = env(-1), out = new Int16Array(NN);
  for (let k = 0; k < NN; k++) if (mask[k]) out[k] = Math.floor((up[k] - lo[k]) / 2);   // up = min(t+d), -lo = max(t-d)
  return out;
}

// ---------------------------------------------------------------- prédios (quadro local: largura w em u, profundidade d em v, porta em v = d-1)
function building(kind, w, d, st, rnd) {
  const p = st.pal, ops = [], h = kind === "hall" ? st.storey + 3 : kind === "tavern" || kind === "barracks" ? st.storey + 1 : kind === "market" ? 0 : st.storey;
  const box = (u1, y1, v1, u2, y2, v2, blk, mode = "") => ops.push([Math.min(u1, u2), Math.min(y1, y2), Math.min(v1, v2), Math.max(u1, u2), Math.max(y1, y2), Math.max(v1, v2), blk, mode]);
  const one = (u, y, v, blk) => box(u, y, v, u, y, v, blk);
  const du = (w - 1) >> 1, W = w - 1, D = d - 1;
  if (kind === "market") {                                   // bancas abertas: postes + toldo de lã + balcão
    const stalls = [[0, 0], [w - 3, 0], [0, d - 3], [w - 3, d - 3]];
    for (const [u, v] of stalls) {
      for (const [a, b] of [[0, 0], [2, 0], [0, 2], [2, 2]]) box(u + a, 1, v + b, u + a, 2, v + b, p.post);
      box(u, 3, v, u + 2, 3, v + 2, p.stall); one(u + 1, 1, v + 1, "barrel");
    }
    one(du, 1, (D >> 1), "cartography_table"); one(du, 2, (D >> 1), p.light);
    return { ops, h: 3, door: [du, D] };
  }
  // paredes ocas + cantos de acabamento
  // caixa oca de y=0 (o piso do lote) até o teto: "hollow" do Bedrock preenche TODAS as faces (inclusive base e topo) e esvazia o miolo
  box(0, 0, 0, W, h, D, p.wall, "hollow"); box(1, 0, 1, W - 1, 0, D - 1, p.floor);
  for (const [u, v] of [[0, 0], [W, 0], [0, D], [W, D]]) box(u, 1, v, u, h, v, p.trim);
  box(0, 1, 0, W, 1, 0, p.trim); box(0, 1, D, W, 1, D, p.trim);
  // janelas (laterais e fundo) a cada 3 blocos, na altura 2
  for (let u = 2; u < W - 1; u += 3) { one(u, 2, 0, p.glass); }
  for (let v = 2; v < D - 1; v += 3) { one(0, 2, v, p.glass); one(W, 2, v, p.glass); }
  // porta (1 ou 3 de largura) virada para a rua
  const dw = kind === "hall" || kind === "barracks" ? 1 : 0;
  box(du - dw, 1, D, du + dw, 2 + (dw ? 1 : 0), D, "air");
  one(du - dw - 1, 3 + dw, D, p.light);
  // telhado
  roof(st.roof, box, one, w, d, h, p);
  // interior (nada na frente da porta; luz no teto)
  one(du, h - 1, D >> 1, p.light);   // luz pendurada no teto (fora da altura de quem anda)
  if (kind === "house") { one(1, 1, 1, "crafting_table"); one(W - 1, 1, 1, "barrel"); one(1, 1, D - 2 > 1 ? 2 : 1, "chest"); }
  if (kind === "forge") {
    one(1, 1, 1, p.core); one(2, 1, 1, "anvil"); one(W - 1, 1, 1, "smithing_table"); one(W - 1, 1, 2, "grindstone");
    box(W - 1, h + 1, 1, W - 1, h + 5, 1, p.found); one(W - 1, h + 6, 1, "campfire");   // chaminé
  }
  if (kind === "tavern") { for (let u = 1; u < W; u += 2) one(u, 1, 1, "barrel"); one(2, 1, 3, p.post); one(2, 2, 3, "wooden_pressure_plate"); one(W - 2, 1, 3, p.post); one(W - 2, 2, 3, "wooden_pressure_plate"); one(du, 1, 1, "cauldron"); }
  if (kind === "barracks") { for (let u = 1; u < W; u += 2) one(u, 1, 1, "chest"); one(1, 1, D - 1, "target"); one(W - 1, 1, D - 1, "grindstone"); }
  if (kind === "hall") {
    box(du - 1, 1, 1, du + 1, 1, 2, p.trim); one(du, 2, 1, p.core);
    for (const u of [2, W - 2]) for (let v = 2; v < D - 1; v += 3) box(u, 1, v, u, h - 1, v, p.trim);
    box(du, 1, 3, du, 1, D - 1, "red_carpet");
    one(du - 2, 2, 1, p.banner); one(du + 2, 2, 1, p.banner);
  }
  return { ops, h, door: [du, D] };
}
function roof(kind, box, one, w, d, h, p) {
  const W = w - 1, D = d - 1;
  if (kind === "gable") {                                     // duas águas (cumeeira ao longo de u) + oitões de parede
    for (let k = 0; k <= D - k; k++) { box(0, h + 1 + k, k, W, h + 1 + k, D - k, p.roof); if (D - k - k > 1) { box(0, h + 1 + k, k + 1, 0, h + 1 + k, D - k - 1, p.trim); box(W, h + 1 + k, k + 1, W, h + 1 + k, D - k - 1, p.trim); } }
    for (let k = 0; k <= D - k; k++) box(1, h + 1 + k, k + 1, W - 1, h + 1 + k, D - k - 1, "air");
    return;
  }
  if (kind === "spire") {                                     // pirâmide íngreme (2 camadas por recuo) + agulha
    let k = 0, y = h + 1;
    for (; k <= W - k && k <= D - k; k++) { box(k, y, k, W - k, y, D - k, p.roof); box(k, y + 1, k, W - k, y + 1, D - k, p.roof2); y += 2; }
    box(W >> 1, y, D >> 1, W >> 1, y + 2, D >> 1, p.trim); one(W >> 1, y + 3, D >> 1, p.light);
    return;
  }
  if (kind === "tent") {                                      // tenda: lã em degraus baixos + mastro de feno
    for (let k = 0; k <= W - k && k <= D - k; k++) box(k, h + 1 + k, k, W - k, h + 1 + k, D - k, k % 2 ? p.roof2 : p.roof);
    return;
  }
  if (kind === "pagoda") {                                    // pagode: beiral + segundo andar recuado + telhado em pirâmide
    box(0, h + 1, 0, W, h + 1, D, p.roof);
    if (W > 3 && D > 3) { box(1, h + 2, 1, W - 1, h + 3, D - 1, p.wall, "hollow"); box(1, h + 4, 1, W - 1, h + 4, D - 1, p.roof); }
    for (let k = 2; k <= W - k && k <= D - k; k++) box(k, h + 3 + k, k, W - k, h + 3 + k, D - k, p.roof2);
    return;
  }
  for (let k = 0; k <= W - k && k <= D - k; k++) box(k, h + 1 + k, k, W - k, h + 1 + k, D - k, p.roof);
}
/** quadro local -> mundo: lote em (x0,z0) com porta para dir */
function placeLocal(ops, w, d, x0, z0, dir, y0) {
  const tf = (u, v) => dir === "s" ? [x0 + u, z0 + v] : dir === "n" ? [x0 + (w - 1 - u), z0 + (d - 1 - v)] : dir === "e" ? [x0 + v, z0 + (w - 1 - u)] : [x0 + (d - 1 - v), z0 + u];
  return ops.map(([u1, y1, v1, u2, y2, v2, blk, mode]) => { const [ax, az] = tf(u1, v1), [bx, bz] = tf(u2, v2); return { a: [Math.min(ax, bx), y0 + y1, Math.min(az, bz)], b: [Math.max(ax, bx), y0 + y2, Math.max(az, bz)], blk, mode }; });
}

const SPIRALS = new Map();
function spiralOf(R) {
  let sp = SPIRALS.get(R); if (sp) return sp;
  sp = []; for (let z = -2 * R; z <= 2 * R; z++) for (let x = -2 * R; x <= 2 * R; x++) if (x * x + z * z <= 4 * R * R) sp.push([x, z, x * x + z * z]);
  sp.sort((p1, p2) => p1[2] - p2[2] || p1[0] - p2[0] || p1[1] - p2[1]); SPIRALS.set(R, sp); return sp;
}
// ---------------------------------------------------------------- plano completo
/**
 * planCity(def, S, seed) -> {
 *   E, N, kind[], y[], y0, buildings[{id,kind,x0,z0,W,D,y,top,dir,door}], ops[{a,b,blk,mode,tag}], supports[[lx,lz,bot,y]],
 *   npcs[[lx,y,lz]], mobs[[lx,y,lz]], entry{x,y,z,yaw}, gates[[lx,lz]], stats{}
 * } — coordenadas LOCAIS em x/z (somar o centro da cidade) e ABSOLUTAS em y.
 */
export function planCity(def, S, seed = 1) {
  const st = styleOf(def), rnd = rng(seed), R = st.R, E = S.E, N = 2 * E + 1, pal = st.pal;
  const id = (x, z) => (z + E) * N + (x + E), inb = (x, z) => x >= -E && x <= E && z >= -E && z <= E;
  const kind = new Uint8Array(N * N), bid = new Int16Array(N * N).fill(-1);
  const circ = st.shape === "circle";
  const rad = (x, z) => circ ? Math.sqrt(x * x + z * z) : Math.max(Math.abs(x), Math.abs(z));
  const de = (x, z) => R - rad(x, z);                          // distância até a borda (>= 0 dentro)
  const wt = st.wall ? st.wall.t : 0, ringIn = wt + (st.towers ? 2 : 1);   // anel de rua começa aqui (folga para as torres)
  // 1) dentro/fora, muralha
  for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) {
    const d = de(x, z); if (d < 0) continue;
    kind[id(x, z)] = st.wall && d < wt ? K.WALL : K.YARD;
  }
  // 2) praça central
  for (let z = -st.plaza; z <= st.plaza; z++) for (let x = -st.plaza; x <= st.plaza; x++) if (!circ || x * x + z * z <= st.plaza * st.plaza + st.plaza) kind[id(x, z)] = K.PLAZA;
  const setRoad = (x, z, k = K.ROAD) => { if (!inb(x, z)) return; const c = kind[id(x, z)]; if (c === K.PLAZA || c === K.GATE) return; if (c === K.WALL) { kind[id(x, z)] = K.GATE; return; } kind[id(x, z)] = c === K.OUT || c === K.XROAD ? K.XROAD : k; };
  // 3) anel de rua por dentro da muralha (ou trilha em anel no santuário)
  const sw = st.street, hw = sw >> 1;
  if (st.wall) for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) { const d = de(x, z); if (d >= ringIn && d < ringIn + sw - (circ ? 0.5 : 0)) setRoad(x, z); }
  if (st.layout === "ring") for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) { const r = Math.sqrt(x * x + z * z); if (Math.abs(r - st.ringR) <= 1) setRoad(x, z); }
  // 4) avenues até os portões (e além, estrada de acesso até a borda da grade) e travessas internas
  const gates = [];
  for (const g of st.avenues) {
    const [dx, dz] = DV[g], isGate = st.gates.includes(g), gw = isGate ? Math.max(sw, st.gateW) : sw, gh = gw >> 1;
    for (let s = 0; s <= E; s++) {
      const cx = dx * s, cz = dz * s, d = de(cx, cz);
      if (!isGate && d < ringIn) break;                         // avenida sem portão termina no anel
      for (let o = -hw; o <= hw; o++) setRoad(cx + (dx ? 0 : o), cz + (dz ? 0 : o));
      if (isGate && st.wall && d >= 0 && d < wt) for (let o = -gh; o <= gh; o++) { const gx = cx + (dx ? 0 : o), gz = cz + (dz ? 0 : o); if (kind[id(gx, gz)] === K.WALL || kind[id(gx, gz)] === K.ROAD) kind[id(gx, gz)] = K.GATE; }
    }
    if (isGate) gates.push(g);
  }
  // 5) torres (quadradas: cantos + ao lado dos portões), 5x5 centradas na muralha
  const towers = [];
  if (st.towers) {
    const c = R - 1, pts = [[-c, -c], [c, -c], [-c, c], [c, c]];
    for (const g of gates) { const [dx, dz] = DV[g], off = (Math.max(sw, st.gateW) >> 1) + 3; for (const sg of [-1, 1]) pts.push([dx * c + (dx ? 0 : sg * off), dz * c + (dz ? 0 : sg * off)]); }
    for (const [tx, tz] of pts) {
      let ok = true; for (let z = tz - 2; z <= tz + 2; z++) for (let x = tx - 2; x <= tx + 2; x++) if (!inb(x, z) || [K.ROAD, K.GATE, K.PLAZA, K.TOWER].includes(kind[id(x, z)])) ok = false;
      if (!ok) continue;
      for (let z = tz - 2; z <= tz + 2; z++) for (let x = tx - 2; x <= tx + 2; x++) kind[id(x, z)] = K.TOWER;
      towers.push([tx, tz]);
    }
  }
  // 6) lotes: reserva da pegada + 1 de folga; porta encostada numa rua (ou trilha de 1 bloco). Ordem: prédios especiais (com as
  //    avenidas/anel já prontos) -> travessas só no que sobrou livre -> poda de trechos de rua sem ligação -> casas.
  const buildings = [];
  const prefOf = (k, i) => {
    const m = { hall: [0, -0.55], barracks: [-0.45, 0.55], market: [0.45, 0.05], forge: [-0.5, 0.0], tavern: [0.45, 0.5] }[k];
    if (m) return [m[0] * R * (k === "forge" && i ? -1 : 1), m[1] * R + (k === "forge" && i ? -0.3 * R : 0)];
    const a = rnd() * Math.PI * 2, r = R * (0.35 + rnd() * 0.45); return [Math.cos(a) * r, Math.sin(a) * r];
  };
  // tabela de somas (SAT) das células NÃO livres: teste O(1) da pegada inteira (o planejamento roda no celular)
  const sat = new Int32Array((N + 1) * (N + 1));
  const buildSat = () => { for (let z = 0; z < N; z++) { let row = 0; for (let x = 0; x < N; x++) { row += kind[z * N + x] === K.YARD ? 0 : 1; sat[(z + 1) * (N + 1) + x + 1] = sat[z * (N + 1) + x + 1] + row; } } };
  const blockedIn = (x0, z0, W, D) => { const a = x0 + E, b = z0 + E; if (a < 0 || b < 0 || a + W > N || b + D > N) return true; const S1 = N + 1; return sat[(b + D) * S1 + a + W] - sat[b * S1 + a + W] - sat[(b + D) * S1 + a] + sat[b * S1 + a] > 0; };
  // deslocamentos em ordem de distância (espiral): o 1º lote válido mais perto do ponto preferido vence (rápido)
  const spiral = spiralOf(R);
  const tryLot = (x0, z0, W, D, dir) => {
    if (blockedIn(x0, z0, W, D)) return null;
    for (let zz = z0 - 1; zz <= z0 + D; zz++) for (let xx = x0 - 1; xx <= x0 + W; xx++) {      // folga de 1: nada de prédio/torre/muralha encostado
      if (zz >= z0 && zz < z0 + D && xx >= x0 && xx < x0 + W) continue;
      if (!inb(xx, zz)) return null;
      const q = kind[id(xx, zz)]; if (q === K.LOT || q === K.TOWER || q === K.WALL || q === K.OUT || q === K.DECO || q === K.GATE) return null;
    }
    const [ddx, ddz] = DV[dir];
    const dmid = dir === "s" ? [x0 + ((W - 1) >> 1), z0 + D - 1] : dir === "n" ? [x0 + W - 1 - ((W - 1) >> 1), z0] : dir === "e" ? [x0 + W - 1, z0 + D - 1 - ((D - 1) >> 1)] : [x0, z0 + ((D - 1) >> 1)];
    const o1 = [dmid[0] + ddx, dmid[1] + ddz], o2 = [o1[0] + ddx, o1[1] + ddz];
    const k1 = inb(...o1) ? kind[id(...o1)] : K.OUT, k2 = inb(...o2) ? kind[id(...o2)] : K.OUT;
    if (WALKABLE.has(k1) && k1 !== K.XROAD) return { door: dmid, out: o1, path: [] };
    if ((k1 === K.YARD || k1 === K.MARGIN) && WALKABLE.has(k2) && k2 !== K.XROAD) return { door: dmid, out: o1, path: [o1] };
    return null;
  };
  const place = (bk, bw, bd, nth) => {
    buildSat();
    const [px, pz] = prefOf(bk, nth - 1);
    // porta virada preferencialmente para o centro
    const dirs = ["s", "n", "e", "w"].sort((d1, d2) => (DV[d2][0] * -px + DV[d2][1] * -pz) - (DV[d1][0] * -px + DV[d1][1] * -pz));
    let best = null;
    for (const [ox, oz] of spiral) {
      for (const dir of dirs) {
        const W = dir === "e" || dir === "w" ? bd : bw, D = dir === "e" || dir === "w" ? bw : bd;
        const x0 = Math.round(px + ox - W / 2), z0 = Math.round(pz + oz - D / 2);
        const r = tryLot(x0, z0, W, D, dir); if (!r) continue;
        best = { x0, z0, W, D, dir, ...r }; break;
      }
      if (best) break;
    }
    if (!best) return false;
    const b = { id: buildings.length, kind: bk, w: bw, d: bd, ...best };
    for (let zz = b.z0 - 1; zz <= b.z0 + b.D; zz++) for (let xx = b.x0 - 1; xx <= b.x0 + b.W; xx++) {
      const inside = zz >= b.z0 && zz < b.z0 + b.D && xx >= b.x0 && xx < b.x0 + b.W, k = id(xx, zz);
      if (inside) { kind[k] = K.LOT; bid[k] = b.id; } else if (kind[k] === K.YARD) kind[k] = K.MARGIN;
    }
    for (const [x, z] of b.path) kind[id(x, z)] = K.PATH;
    buildings.push(b); return true;
  };
  const counts = {}, nthOf = (bk) => (counts[bk] = (counts[bk] ?? 0) + 1);
  const special = st.build.filter(([k]) => k !== "house"), houses = st.build.filter(([k]) => k === "house");
  for (const [bk, bw, bd] of special) place(bk, bw, bd, nthOf(bk));
  if (st.layout === "grid") {
    const lw = st.lane, lh = lw >> 1;
    for (let k = 1; k * st.pitch < R - ringIn; k++) for (const sg of [-1, 1]) {
      const c = sg * k * st.pitch;
      for (let s = -R; s <= R; s++) for (let o = -lh; o <= lw - 1 - lh; o++) {
        for (const [x, z] of [[c + o, s], [s, c + o]]) { if (!inb(x, z)) continue; const q = kind[id(x, z)]; if (q === K.YARD && de(x, z) >= ringIn) kind[id(x, z)] = K.ROAD; }
      }
    }
  }
  if (st.layout === "radial") {
    for (let a = 0; a < st.spokes; a++) {
      const ang = (a + 0.5) * 2 * Math.PI / st.spokes, cx = Math.cos(ang), cz = Math.sin(ang);
      for (let s = st.plaza; s < R; s += 0.5) { const x = Math.round(cx * s), z = Math.round(cz * s); if (de(x, z) < ringIn) break; for (const [ox, oz] of [[0, 0], [1, 0]]) { if (kind[id(x + ox, z + oz)] === K.YARD) kind[id(x + ox, z + oz)] = K.ROAD; } }
    }
  }
  // poda: trechos de rua que não se ligam à praça voltam a ser quintal (nunca rua sem saída isolada)
  {
    const seen = new Uint8Array(N * N), q = [];
    for (let k = 0; k < N * N; k++) if (kind[k] === K.PLAZA) { seen[k] = 1; q.push(k); }
    for (let h = 0; h < q.length; h++) { const k = q[h], x = k % N, z = (k / N) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const n = nz * N + nx; if (!seen[n] && WALKABLE.has(kind[n])) { seen[n] = 1; q.push(n); } } }
    for (let k = 0; k < N * N; k++) if (WALKABLE.has(kind[k]) && !seen[k] && kind[k] !== K.XROAD && kind[k] !== K.GATE) kind[k] = K.YARD;
  }
  const failed = [];   // casa que não coube: as do mesmo tamanho ou maiores nem são tentadas (economiza a busca inteira)
  for (const [bk, bw, bd] of houses) {
    if (failed.some(([fw, fd]) => Math.min(bw, bd) >= Math.min(fw, fd) && Math.max(bw, bd) >= Math.max(fw, fd))) continue;
    if (!place(bk, bw, bd, nthOf(bk))) failed.push([bw, bd]);
  }
  // 7) peça central da praça (3x3) e postes de luz/decoração em células livres junto às ruas
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) kind[id(x, z)] = K.DECO;
  const lamps = [], decos = [];
  const doorOut = new Set(buildings.map((b) => id(...b.out)));
  const nearRoad = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => inb(x + dx, z + dz) && WALKABLE.has(kind[id(x + dx, z + dz)]) && kind[id(x + dx, z + dz)] !== K.XROAD);
  const adjDoor = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].some(([dx, dz]) => doorOut.has(id(x + dx, z + dz)));
  const spacing = st.layout === "ring" ? 6 : 7;
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    const q = kind[id(x, z)]; if (q !== K.YARD && q !== K.MARGIN) continue;
    if (!nearRoad(x, z) || adjDoor(x, z)) continue;
    if (lamps.some(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - z)) < spacing)) continue;
    lamps.push([x, z]); kind[id(x, z)] = K.DECO;
  }
  // canteiros/barris junto à praça (identidade: barril/flor/osso por estilo)
  const decoBlk = { dwarf: "barrel", guy: "crying_obsidian", orc: "bone_block", hermit: "flowering_azalea" }[def.style] ?? "barrel";
  for (let z = -st.plaza - 1; z <= st.plaza + 1; z++) for (let x = -st.plaza - 1; x <= st.plaza + 1; x++) {
    const q = inb(x, z) ? kind[id(x, z)] : -1; if (q !== K.YARD && q !== K.MARGIN) continue;
    if (adjDoor(x, z) || (x + z) % 3) continue;
    decos.push([x, z]); kind[id(x, z)] = K.DECO;
  }
  // 8) alturas
  const ge = new Float64Array(N * N), tg = new Float64Array(N * N);
  let hs = [];
  for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) { const k = id(x, z); ge[k] = groundEst(S, x, z); if (kind[k] !== K.OUT && kind[k] !== K.XROAD) hs.push(ge[k]); }
  hs.sort((a, b) => a - b); const y0 = Math.round(hs[Math.floor(hs.length / 2)] ?? 64);
  for (let k = 0; k < N * N; k++) { const g = Math.round(ge[k]); tg[k] = kind[k] === K.OUT || kind[k] === K.XROAD ? g : Math.max(y0 - st.dev, Math.min(y0 + st.dev, g)); }
  const all = new Uint8Array(N * N).fill(1);
  const G = lipschitz(N, all, tg);
  // ruas: grafo das células caminháveis, praça fixa em yp (cone em volta da praça)
  let yp; { const ps = []; for (let k = 0; k < N * N; k++) if (kind[k] === K.PLAZA || kind[k] === K.DECO && Math.abs((k % N) - E) <= 1 && Math.abs(((k / N) | 0) - E) <= 1) ps.push(G[k]); ps.sort((a, b) => a - b); yp = ps[ps.length >> 1] ?? y0; }
  const road = new Uint8Array(N * N); for (let k = 0; k < N * N; k++) road[k] = WALKABLE.has(kind[k]) ? 1 : 0;
  // distância (no grafo das ruas) até a praça
  const dP = new Int32Array(N * N).fill(1e9); { const q = []; for (let k = 0; k < N * N; k++) if (kind[k] === K.PLAZA) { dP[k] = 0; q.push(k); } for (let h = 0; h < q.length; h++) { const k = q[h], x = k % N, z = (k / N) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const n = nz * N + nx; if (road[n] && dP[n] > dP[k] + 1) { dP[n] = dP[k] + 1; q.push(n); } } } }
  const rt = new Float64Array(N * N); for (let k = 0; k < N * N; k++) if (road[k]) rt[k] = kind[k] === K.PLAZA ? yp : Math.max(yp - dP[k], Math.min(yp + dP[k], G[k]));
  const H = lipschitz(N, road, rt);
  const Y = new Int16Array(N * N);
  for (let k = 0; k < N * N; k++) Y[k] = road[k] ? H[k] : G[k];
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) Y[id(x, z)] = yp;
  for (const b of buildings) {
    b.y = Y[id(...b.out)];
    for (let zz = b.z0; zz < b.z0 + b.D; zz++) for (let xx = b.x0; xx < b.x0 + b.W; xx++) Y[id(xx, zz)] = b.y;
  }
  const towerY = towers.map(([tx, tz]) => { let s = 0; for (let z = tz - 2; z <= tz + 2; z++) for (let x = tx - 2; x <= tx + 2; x++) s += G[id(x, z)]; return Math.round(s / 25); });
  towers.forEach(([tx, tz], i) => { for (let z = tz - 2; z <= tz + 2; z++) for (let x = tx - 2; x <= tx + 2; x++) Y[id(x, z)] = towerY[i]; });

  // 9) operações de terreno (retângulos mesclados): fundação (keep) + água + piso + limpeza acima
  const cellBlk = (k) => { switch (kind[k]) { case K.ROAD: case K.XROAD: return pal.road; case K.PLAZA: case K.GATE: case K.DECO: return kind[k] === K.DECO && !isPlazaDeco(k) ? pal.yard : pal.plaza; case K.PATH: return pal.path; case K.LOT: return pal.floor; case K.WALL: case K.TOWER: return pal.found; case K.OUT: return pal.out; default: return pal.yard; } };
  const isPlazaDeco = (k) => Math.abs((k % N) - E) <= 1 && Math.abs(((k / N) | 0) - E) <= 1;
  const touched = new Uint8Array(N * N), bot = new Int16Array(N * N), top = new Int16Array(N * N), wet = new Uint8Array(N * N);
  const supports = [];
  for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) {
    const k = id(x, z), y = Y[k], gmin = groundMin(S, x, z), tmax = topMax(S, x, z), g = Math.round(ge[k]);
    const inside = kind[k] !== K.OUT;
    if (!inside && y === g && kind[k] !== K.XROAD) continue;   // terreno natural intocado fora da cidade
    touched[k] = 1;
    bot[k] = Math.min(y, gmin - 2);
    top[k] = inside ? Math.max(y + st.clear, tmax + 1) : (y < tmax ? tmax + 1 : y);
    wet[k] = wetAt(S, x, z) ? 1 : 0;
    if (bot[k] < y) supports.push([x, z, bot[k], y]);
  }
  const terrain = [];
  const rects = (key, cond) => {      // mesclagem gulosa em retângulos de células com a mesma chave
    const used = new Uint8Array(N * N), out = [];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const k = z * N + x; if (used[k] || !cond(k)) continue;
      const kk = key(k); let x2 = x; while (x2 + 1 < N && !used[z * N + x2 + 1] && cond(z * N + x2 + 1) && key(z * N + x2 + 1) === kk) x2++;
      let z2 = z; grow: while (z2 + 1 < N) { for (let xx = x; xx <= x2; xx++) { const q = (z2 + 1) * N + xx; if (used[q] || !cond(q) || key(q) !== kk) break grow; } z2++; }
      let lo = 1e9, hi = -1e9; for (let zz = z; zz <= z2; zz++) for (let xx = x; xx <= x2; xx++) { const q = zz * N + xx; used[q] = 1; lo = Math.min(lo, bot[q]); hi = Math.max(hi, top[q]); }
      out.push({ x1: x - E, z1: z - E, x2: x2 - E, z2: z2 - E, k: kk, lo, hi, y: Y[k] });
    }
    return out;
  };
  for (const r of rects((k) => Y[k], (k) => touched[k] && bot[k] < Y[k])) terrain.push({ a: [r.x1, r.lo, r.z1], b: [r.x2, r.y - 1, r.z2], blk: pal.found, mode: "keep", tag: "found" });
  for (const r of rects((k) => Y[k], (k) => touched[k] && wet[k] && bot[k] < Y[k])) for (const liq of ["water", "flowing_water", "lava", "flowing_lava"]) terrain.push({ a: [r.x1, r.lo, r.z1], b: [r.x2, r.y - 1, r.z2], blk: pal.found, mode: `replace minecraft:${liq}`, tag: "found" });
  for (const r of rects((k) => `${Y[k]}|${cellBlk(k)}`, (k) => touched[k])) terrain.push({ a: [r.x1, r.y, r.z1], b: [r.x2, r.y, r.z2], blk: r.k.split("|")[1], mode: "", tag: "floor" });
  for (const r of rects((k) => Y[k], (k) => touched[k] && top[k] > Y[k])) terrain.push({ a: [r.x1, r.y + 1, r.z1], b: [r.x2, r.hi, r.z2], blk: "air", mode: "", tag: "clear" });

  // 10) muralha, portões, torres
  const build = [];
  const box = (x1, y1, z1, x2, y2, z2, blk, mode = "", tag = "build") => build.push({ a: [Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)], b: [Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)], blk, mode, tag });
  if (st.wall) {
    const wh = st.wall.h;
    // colunas de muralha agrupadas por altura (mesma base) em faixas
    for (const r of rects((k) => Y[k], (k) => kind[k] === K.WALL)) {
      box(r.x1, r.y + 1, r.z1, r.x2, r.y + wh, r.z2, pal.wall, "", "wall");
      if (st.wall.palisade) box(r.x1, r.y + wh + 1, r.z1, r.x2, r.y + wh + 1, r.z2, pal.post, "", "wall");
    }
    // ameias: blocos alternados no topo, na face externa
    if (!st.wall.palisade) for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) { const k = id(x, z); if (kind[k] === K.WALL && de(x, z) < 1 && (x + z) % 2 === 0) box(x, Y[k] + wh + 1, z, x, Y[k] + wh + 1, z, pal.trim, "", "wall"); }
    // portões: lintel sobre a passagem e pilares de acabamento
    for (let z = -E; z <= E; z++) for (let x = -E; x <= E; x++) { const k = id(x, z); if (kind[k] === K.GATE && de(x, z) < wt) box(x, Y[k] + wh - 1, z, x, Y[k] + wh, z, pal.trim, "", "wall"); }
  }
  towers.forEach(([tx, tz], i) => {
    const y = towerY[i], th = (st.wall?.h ?? 6) + 5;
    box(tx - 2, y + 1, tz - 2, tx + 2, y + th, tz + 2, pal.wall, "hollow", "tower");
    box(tx - 2, y + th + 1, tz - 2, tx + 2, y + th + 1, tz + 2, pal.trim, "", "tower");
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) box(tx + ox, y + th + 2, tz + oz, tx + ox, y + th + 2, tz + oz, pal.trim, "", "tower");
    box(tx, y + th + 2, tz, tx, y + th + 2, tz, pal.light, "", "tower");
    // porta voltada para o centro
    const ax = Math.abs(tx) >= Math.abs(tz), dx = ax ? -Math.sign(tx) * 2 : 0, dz = ax ? 0 : -Math.sign(tz) * 2;
    box(tx + dx, y + 1, tz + dz, tx + dx, y + 2, tz + dz, "air", "", "tower");
  });
  // 11) prédios
  for (const b of buildings) {
    const g = building(b.kind, b.w, b.d, st, rnd), pl = placeLocal(g.ops, b.w, b.d, b.x0, b.z0, b.dir, b.y);
    b.top = b.y + Math.max(0, ...pl.map((o) => o.b[1] - b.y));
    for (const o of pl) build.push({ ...o, tag: "bld" + b.id });
  }
  // 12) luzes e decoração
  const deco = [];
  for (const [x, z] of lamps) { const y = Y[id(x, z)]; deco.push({ a: [x, y + 1, z], b: [x, y + 2, z], blk: pal.post, mode: "", tag: "lamp" }, { a: [x, y + 3, z], b: [x, y + 3, z], blk: pal.light, mode: "", tag: "lamp" }); }
  for (const [x, z] of decos) { const y = Y[id(x, z)]; deco.push({ a: [x, y + 1, z], b: [x, y + 1, z], blk: decoBlk, mode: "", tag: "deco" }); }
  const cp = st.centerpiece;
  if (cp === "anvil_statue") deco.push({ a: [-1, yp + 1, -1], b: [1, yp + 1, 1], blk: pal.trim, mode: "", tag: "center" }, { a: [0, yp + 2, 0], b: [0, yp + 5, 0], blk: pal.accent, mode: "", tag: "center" }, { a: [0, yp + 6, 0], b: [0, yp + 6, 0], blk: "anvil", mode: "", tag: "center" }, { a: [-1, yp + 2, -1], b: [-1, yp + 2, -1], blk: pal.light, mode: "", tag: "center" }, { a: [1, yp + 2, 1], b: [1, yp + 2, 1], blk: pal.light, mode: "", tag: "center" });
  if (cp === "obelisk") deco.push({ a: [-1, yp + 1, -1], b: [1, yp + 2, 1], blk: pal.trim, mode: "", tag: "center" }, { a: [0, yp + 3, 0], b: [0, yp + 10, 0], blk: pal.wall, mode: "", tag: "center" }, { a: [0, yp + 11, 0], b: [0, yp + 11, 0], blk: pal.core, mode: "", tag: "center" }, { a: [-1, yp + 3, 0], b: [1, yp + 3, 0], blk: pal.light, mode: "", tag: "center" });
  if (cp === "bonfire") deco.push({ a: [-1, yp + 1, -1], b: [1, yp + 1, 1], blk: "cobblestone", mode: "", tag: "center" }, { a: [0, yp + 1, 0], b: [0, yp + 1, 0], blk: "campfire", mode: "", tag: "center" }, { a: [-1, yp + 2, -1], b: [-1, yp + 4, -1], blk: pal.post, mode: "", tag: "center" }, { a: [1, yp + 2, 1], b: [1, yp + 4, 1], blk: pal.post, mode: "", tag: "center" }, { a: [-1, yp + 5, -1], b: [-1, yp + 5, -1], blk: pal.accent, mode: "", tag: "center" }, { a: [1, yp + 5, 1], b: [1, yp + 5, 1], blk: pal.banner, mode: "", tag: "center" });
  if (cp === "shrine") {
    deco.push({ a: [-1, yp + 1, -1], b: [1, yp + 1, 1], blk: pal.wall, mode: "", tag: "center" }, { a: [0, yp + 2, 0], b: [0, yp + 2, 0], blk: pal.trim, mode: "", tag: "center" }, { a: [0, yp + 3, 0], b: [0, yp + 3, 0], blk: pal.core, mode: "", tag: "center" });
    // anel de 8 pilares do santuário sobre células livres no raio 12
    for (let a = 0; a < 8; a++) { const ang = (a + 0.5) * Math.PI / 4, x = Math.round(Math.cos(ang) * 7), z = Math.round(Math.sin(ang) * 7); const k = id(x, z); if (kind[k] === K.YARD || kind[k] === K.MARGIN) { kind[k] = K.DECO; const y = Y[k]; deco.push({ a: [x, y + 1, z], b: [x, y + 5, z], blk: pal.trim, mode: "", tag: "center" }, { a: [x, y + 6, z], b: [x, y + 6, z], blk: pal.light, mode: "", tag: "center" }); } }
  }
  // 13) pontos de NPC/mobs (células caminháveis livres, perto do prédio do papel) e entrada
  const ROLE = (r) => /king|envoy|commander|sage/.test(r) ? "hall" : /guard|soldier|warrior/.test(r) ? "gate" : /smith|weapon|engineer|master/.test(r) ? "forge" : /merchant|trader/.test(r) ? "market" : /tavern/.test(r) ? "tavern" : /miner|artisan|servant/.test(r) ? "house" : "plaza";
  const used = new Set();
  const walk = (k) => road[k] && kind[k] !== K.XROAD;
  const nearest = (sx, sz) => {     // BFS nas ruas a partir de (sx,sz): primeira célula livre
    const s = id(sx, sz); if (!walk(s)) return null;
    const seen = new Set([s]), q = [s];
    for (let h = 0; h < q.length && h < 4000; h++) {
      const k = q[h]; if (!used.has(k)) { used.add(k); return k; }
      const x = k % N, z = (k / N) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (z + dz) * N + x + dx; if (x + dx < 0 || x + dx >= N || z + dz < 0 || z + dz >= N || seen.has(n) || !walk(n)) continue; seen.add(n); q.push(n); }
    }
    return null;
  };
  const gateIn = gates.map((g) => { const [dx, dz] = DV[g]; for (let s = R; s >= 0; s--) { const x = dx * s, z = dz * s; if (de(x, z) >= ringIn + sw && walk(id(x, z))) return [x, z]; } return [0, 0]; });
  const roleSpot = (role, i) => {
    const want = ROLE(role);
    if (want === "gate") { const g = gateIn[i % Math.max(1, gateIn.length)] ?? [0, 0]; return nearest(g[0], g[1]); }
    const b = buildings.filter((q) => q.kind === want)[0] ?? (want === "house" ? buildings.filter((q) => q.kind === "house")[i % Math.max(1, buildings.filter((q) => q.kind === "house").length)] : null);
    if (b) return nearest(b.out[0], b.out[1]);
    return nearest(0, st.plaza);
  };
  const toSpot = (k) => k === null || k === undefined ? null : [k % N - E, Y[k] + 1, ((k / N) | 0) - E];
  const npcs = (def.npcs ?? []).map(([role], i) => toSpot(roleSpot(role, i)) ?? toSpot(nearest(0, st.plaza)));
  const mobs = []; for (let i = 0; i < 8; i++) { const a = i * 0.785, r = st.plaza + 2 + (i % 3) * 3; const k = nearest(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)) ?? nearest(0, st.plaza); if (k !== null) mobs.push(toSpot(k)); }
  const g0 = gateIn[0] ?? [0, st.plaza], ek = nearest(g0[0], g0[1]) ?? nearest(0, st.plaza);
  const [ex, ey, ez] = toSpot(ek);
  const yaw = gates[0] === "n" ? 0 : gates[0] === "e" ? 90 : gates[0] === "w" ? -90 : 180;
  const ops = [...terrain, ...build, ...deco];
  return { ver: CITY_VER, E, N, R, kind, Y, y0: yp, buildings, towers, lamps, gates, ops, supports, npcs, mobs, entry: { x: ex, y: ey, z: ez, yaw }, style: def.style };
}

// ---------------------------------------------------------------- operações -> comandos (fill <= 32768 blocos)
const MAXV = 32768;
const full = (b) => (b.includes(":") ? b : "minecraft:" + b);
export function opVolume(op) { return (op.b[0] - op.a[0] + 1) * (op.b[1] - op.a[1] + 1) * (op.b[2] - op.a[2] + 1); }
/** quebra uma operação em fatias que cabem num fill (e mantém o modo "hollow" inteiro: só existe em caixa única) */
export function splitOp(op) {
  if (opVolume(op) <= MAXV || op.mode === "hollow" || op.mode === "outline") return [op];
  const out = [], [x1, y1, z1] = op.a, [x2, y2, z2] = op.b, area = (x2 - x1 + 1) * (z2 - z1 + 1);
  if (area <= MAXV) { const h = Math.max(1, Math.floor(MAXV / area)); for (let y = y1; y <= y2; y += h) out.push({ ...op, a: [x1, y, z1], b: [x2, Math.min(y2, y + h - 1), z2] }); return out; }
  const w = Math.max(1, Math.floor(MAXV / ((z2 - z1 + 1)))); for (let x = x1; x <= x2; x += w) out.push(...splitOp({ ...op, a: [x, y1, z1], b: [Math.min(x2, x + w - 1), y2, z2] }));
  return out;
}
/** lista final de trabalhos [cmd, volume, x1, z1, x2, z2] em coordenadas absolutas */
export function toJobs(plan, cx, cz) {
  const out = [];
  for (const op of plan.ops) for (const o of splitOp(op)) {
    const x1 = cx + o.a[0], z1 = cz + o.a[2], x2 = cx + o.b[0], z2 = cz + o.b[2];
    out.push([`fill ${x1} ${o.a[1]} ${z1} ${x2} ${o.b[1]} ${z2} ${full(o.blk)}${o.mode ? " " + o.mode : ""}`, opVolume(o), x1, z1, x2, z2]);
  }
  return out;
}
/** todos os nomes de bloco usados pelo estilo (para validar contra a lista oficial nos testes) */
export function blocksOfPlan(plan) { const s = new Set(); for (const o of plan.ops) { s.add(full(o.blk)); const m = /replace (\S+)/.exec(o.mode); if (m) s.add(m[1]); } return [...s]; }

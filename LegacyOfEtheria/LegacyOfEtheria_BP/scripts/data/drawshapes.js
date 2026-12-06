// data/drawshapes.js - 9.x: DESENHO DA REENCARNAÇÃO. Formas que o jogador desenha na abertura (girando a câmera ou na grade 3x3)
// e o reconhecedor tipo "$1 Unistroke" (Wobbrock et al.): reamostra em 64 pontos, centraliza, normaliza a escala e mede a distância
// média ponto a ponto contra os modelos (com busca de rotação limitada por seção áurea). JS puro, sem nada do jogo: o teste
// tools/sim/draw_test.mjs importa este arquivo direto.
// Diferenças em relação ao $1 original (para desenho com a câmera, que já vem alinhado à tela):
//  - sem rotação até o "ângulo indicativo": a busca fica em ±ROT_MAX° em volta de 0 (uma seta para cima não vira seta para a direita);
//  - DUAS escalas (preservando a proporção e esticada ao quadrado); cada modelo vale pela melhor (onda/seta e círculo/losango);
//  - formas FECHADAS ganham modelos com vários pontos de partida e os dois sentidos (começar o coração por baixo também vale).

export const N_PTS = 64;
const ROT_MAX = 26 * Math.PI / 180, ROT_EPS = 2 * Math.PI / 180, PHI = 0.5 * (-1 + Math.sqrt(5));
const HALF_DIAG = 0.5 * Math.SQRT2;   // tamanho normalizado = 1 -> metade da diagonal do quadrado unitário
export const SCORE_MIN = 0.76;        // piso geral; cada forma tem o seu "min" (≈ p3 dos traços sintéticos - 0.04, tools/sim/draw_test.mjs)
export const MARGIN_MIN = 0.006;
const PRE_K = 4;                      // modelos por classe que passam para a busca de rotação      // e a 2ª classe não pode estar colada na 1ª

// ------------------------------------------------------------------ formas (ordem = índice do marcador "§h§X" do visual; não reordenar)
// skill = Habilidade Única concedida (data/skills.js, tier unique); min = pontuação mínima para aceitar esta forma
export const SHAPES = [
  { id: "star", min: 0.76, name: "A Estrela", skill: "chosen_one", why: "luz que guia: O Escolhido" },
  { id: "heart", min: 0.83, name: "O Coração", skill: "healer", why: "afeto que cura: Curandeiro" },
  { id: "circle", min: 0.88, name: "O Círculo", skill: "absolute_barrier", why: "proteção sem brechas: Barreira Absoluta" },
  { id: "triangle", min: 0.85, name: "O Triângulo", skill: "spearhead", why: "a ponta que avança: Ponta de Lança" },
  { id: "bolt", min: 0.86, name: "O Raio", skill: "swift_thunder", why: "velocidade do relâmpago: Trovão Veloz" },
  { id: "spiral", min: 0.82, name: "A Espiral", skill: "vortex", why: "gravidade que puxa: Vórtice" },
  { id: "infinity", min: 0.82, name: "O Infinito", skill: "survivor", why: "vida que não acaba: Sobrevivente" },
  { id: "crown", min: 0.83, name: "A Coroa", skill: "ruler", why: "domínio de rei: Governante" },
  { id: "eye", min: 0.88, name: "O Olho", skill: "analyst", why: "análise: o caminho do Grande Sábio (Analista)" },
  { id: "cross", min: 0.83, name: "A Cruz", skill: "severer", why: "o corte em X: Severer" },
  { id: "wave", min: 0.81, name: "A Onda", skill: "musician", why: "ritmo e som: Músico" },
  { id: "arrow", min: 0.81, name: "A Seta", skill: "traveler", why: "direção e viagem: Viajante" },
];
export const SHAPE_BY_ID = Object.fromEntries(SHAPES.map((s, i) => [s.id, { ...s, idx: i }]));
/** únicas sorteadas em "Sorte do Destino" (desenho não reconhecido / pular desenho) */
export const FATE_POOL = ["chosen_one", "healer", "absolute_barrier", "spearhead", "swift_thunder", "vortex", "survivor", "ruler", "analyst", "severer", "musician", "traveler",
  "berserker", "gourmet", "mathematician", "martial_master", "perceptor", "planner", "retaliator", "ambition", "lionheart", "investigator"];

// ------------------------------------------------------------------ desenho-base de cada forma (0..1, y para BAIXO como na tela)
const P = (x, y) => ({ x, y });
function poly(pts) { return pts.map(([x, y]) => P(x, y)); }
function curve(n, f) { const o = []; for (let i = 0; i <= n; i++) o.push(f(i / n)); return o; }
export const BASE = {
  star: () => { const o = []; for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i * 4 * Math.PI / 5; o.push(P(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a))); } return o; },
  heart: () => curve(72, (u) => { const t = Math.PI * 2 * u; const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); return P(0.5 + x / 34, 0.5 - y / 34); }),
  circle: () => curve(64, (u) => P(0.5 + 0.5 * Math.cos(2 * Math.PI * u - Math.PI / 2), 0.5 + 0.5 * Math.sin(2 * Math.PI * u - Math.PI / 2))),
  triangle: () => poly([[0.5, 0], [1, 0.87], [0, 0.87], [0.5, 0]]),
  bolt: () => poly([[0.62, 0], [0.22, 0.52], [0.62, 0.46], [0.3, 1]]),
  spiral: () => curve(90, (u) => { const t = u * 2.5 * 2 * Math.PI, r = 0.04 + 0.46 * u; return P(0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)); }),
  infinity: () => curve(80, (u) => { const t = 2 * Math.PI * u, d = 1 + Math.sin(t) ** 2; return P(0.5 + 0.5 * Math.cos(t) / d, 0.5 + 0.5 * Math.sin(t) * Math.cos(t) / d); }),
  crown: () => poly([[0, 1], [0, 0.15], [0.25, 0.6], [0.5, 0], [0.75, 0.6], [1, 0.15], [1, 1], [0, 1]]),
  eye: () => poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5], [0.5, 0]]),
  cross: () => poly([[0, 0], [1, 1], [1, 0], [0, 1]]),
  wave: () => curve(60, (u) => P(u, 0.5 - 0.22 * Math.sin(u * 4 * Math.PI))),
  arrow: () => poly([[0, 0.5], [1, 0.5], [0.72, 0.25], [1, 0.5], [0.72, 0.75]]),
};
const CLOSED = new Set(["star", "heart", "circle", "triangle", "infinity", "crown", "eye"]);
// variantes extras de um mesmo modelo (direções da seta, raio espelhado, olho amendoado)
const rotP = (pts, a) => pts.map((p) => P(0.5 + (p.x - 0.5) * Math.cos(a) - (p.y - 0.5) * Math.sin(a), 0.5 + (p.x - 0.5) * Math.sin(a) + (p.y - 0.5) * Math.cos(a)));
const mirX = (pts) => pts.map((p) => P(1 - p.x, p.y));
function variants(id) {
  const b = BASE[id]();
  if (id === "arrow") { const s = poly([[0, 0.5], [1, 0.5], [0.78, 0.3], [1, 0.5], [0.78, 0.7]]); return [0, 1, 2, 3].flatMap((k) => [rotP(b, k * Math.PI / 2), rotP(s, k * Math.PI / 2)]); }
  if (id === "bolt") return [b, mirX(b)];
  if (id === "crown") return [[0.15, 0.6], [0.28, 0.48], [0.35, 0.62]].map(([s, v]) => poly([[0, 1], [0, s], [0.25, v], [0.5, 0], [0.75, v], [1, s], [1, 1], [0, 1]]));
  if (id === "cross") return [b, mirX(b)];
  if (id === "wave") { const o = []; for (const per of [1.5, 2, 2.5, 3]) for (const sg of [1, -1]) for (const am of [0.22, 0.12]) o.push(curve(60, (u) => P(u, 0.5 - sg * am * Math.sin(u * per * 2 * Math.PI)))); return o; }
  if (id === "infinity") return [b, curve(80, (u) => { const t = 2 * Math.PI * u; return P(0.5 + 0.5 * Math.sin(t), 0.5 + 0.25 * Math.sin(2 * t)); })];
  if (id === "spiral") {   // começo em qualquer ângulo, 2 a 3 voltas, horário/anti-horário
    const o = [];
    for (const turns of [2, 2.5, 3]) for (let k = 0; k < 8; k++) for (const sg of [1, -1]) o.push(curve(90, (u) => { const t = k * Math.PI / 4 + sg * u * turns * 2 * Math.PI, r = 0.04 + 0.46 * u; return P(0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)); }));
    return o;
  }
  return [b];
}

// ------------------------------------------------------------------ $1: passos
function pathLen(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return d; }
export function resample(pts, n = N_PTS) {
  const I = pathLen(pts) / (n - 1), out = [P(pts[0].x, pts[0].y)]; let D = 0;
  if (!(I > 0)) return Array.from({ length: n }, () => P(pts[0].x, pts[0].y));
  const q = pts.map((p) => P(p.x, p.y));
  for (let i = 1; i < q.length; i++) {
    const d = Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y);
    if (D + d >= I && d > 0) {
      const t = (I - D) / d, np = P(q[i - 1].x + t * (q[i].x - q[i - 1].x), q[i - 1].y + t * (q[i].y - q[i - 1].y));
      out.push(np); q.splice(i, 0, np); D = 0;
    } else D += d;
  }
  while (out.length < n) out.push(P(q[q.length - 1].x, q[q.length - 1].y));
  return out.slice(0, n);
}
function centroid(pts) { let x = 0, y = 0; for (const p of pts) { x += p.x; y += p.y; } return P(x / pts.length, y / pts.length); }
function bbox(pts) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return { x: a, y: b, w: c - a, h: d - b }; }
/** escala: uni = preserva a proporção (onda, seta, raio, infinito) | quadrada = estica até o quadrado (círculo x losango, desenhos achatados) */
function normalize(pts, uni) {
  const r = resample(pts), b = bbox(r), w = Math.max(b.w, 1e-6), h = Math.max(b.h, 1e-6);
  const sx = uni ? 1 / Math.max(w, h) : 1 / w, sy = uni ? 1 / Math.max(w, h) : 1 / h;
  const s = r.map((p) => P(p.x * sx, p.y * sy)), c = centroid(s);
  return s.map((p) => P(p.x - c.x, p.y - c.y));
}
function rotate(pts, a) { const c = Math.cos(a), s = Math.sin(a); return pts.map((p) => P(p.x * c - p.y * s, p.x * s + p.y * c)); }
function pathDist(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y); return d / a.length; }
function distAt(pts, T, a) { return pathDist(rotate(pts, a), T); }
function bestAngle(pts, T) {
  let a = -ROT_MAX, b = ROT_MAX, x1 = PHI * a + (1 - PHI) * b, f1 = distAt(pts, T, x1), x2 = (1 - PHI) * a + PHI * b, f2 = distAt(pts, T, x2);
  while (Math.abs(b - a) > ROT_EPS) {
    if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = PHI * a + (1 - PHI) * b; f1 = distAt(pts, T, x1); }
    else { a = x1; x1 = x2; f1 = f2; x2 = (1 - PHI) * a + PHI * b; f2 = distAt(pts, T, x2); }
  }
  return Math.min(f1, f2, distAt(pts, T, 0));
}

// ------------------------------------------------------------------ modelos (pré-calculados uma vez)
let TEMPLATES = null;
function shiftClosed(r, k) { const ring = r.slice(0, r.length - 1); const s = ring.slice(k).concat(ring.slice(0, k)); s.push(s[0]); return s; }
export function templates() {
  if (TEMPLATES) return TEMPLATES;
  TEMPLATES = [];
  for (const s of SHAPES) {
    for (const v of variants(s.id)) {
      const r = resample(v, N_PTS + 1);   // fechado: o último repete o primeiro
      const starts = CLOSED.has(s.id) ? Array.from({ length: 16 }, (_, i) => i * 4) : [0];
      for (const k of starts) {
        const base = CLOSED.has(s.id) ? shiftClosed(r, k) : r;
        for (const rev of [false, true]) { const q = rev ? base.slice().reverse() : base; TEMPLATES.push({ id: s.id, u: normalize(q, true), s: normalize(q, false) }); }
      }
    }
  }
  return TEMPLATES;
}

/** Reconhece um traço [{x,y}] (y para baixo; qualquer escala/posição). Devolve { id, score, second, margin, ok, ranking } */
export function recognize(raw, extra = null) {
  const pts = (raw ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (pts.length < 2 || pathLen(pts) <= 0) return { id: null, score: 0, second: null, margin: 0, ok: false, ranking: [] };
  const b = bbox(pts); if (Math.max(b.w, b.h) <= 0) return { id: null, score: 0, second: null, margin: 0, ok: false, ranking: [] };
  const cu = normalize(pts, true), cs = normalize(pts, false), best = {};
  // 1ª passada barata (ângulo 0) em todos os modelos; a busca de rotação só nos PRE_K melhores de cada classe (celular: ~4x mais rápido)
  const pre = {};
  for (const T of extra ? templates().concat(extra) : templates()) {
    const d0 = Math.min(pathDist(cu, T.u), pathDist(cs, T.s));
    (pre[T.id] ??= []).push({ T, d0 });
  }
  for (const id in pre) {
    for (const { T } of pre[id].sort((a, b) => a.d0 - b.d0).slice(0, PRE_K)) {
      const d = Math.min(bestAngle(cu, T.u), bestAngle(cs, T.s));   // as duas escalas; vale a melhor de cada modelo
      if (!(id in best) || d < best[id]) best[id] = d;
    }
  }
  const ranking = Object.entries(best).map(([id, d]) => ({ id, score: 1 - d / HALF_DIAG })).sort((x, y) => y.score - x.score);
  const top = ranking[0], sec = ranking[1], margin = top.score - (sec?.score ?? 0);
  return { id: top.id, score: top.score, second: sec?.id ?? null, margin, ok: top.score >= Math.max(SCORE_MIN, SHAPE_BY_ID[top.id]?.min ?? 0) && margin >= MARGIN_MIN, ranking };
}

// ------------------------------------------------------------------ grade 3x3 (formulário reserva): pontos 1..9, linha a linha
export const GRID_XY = (n) => P(((n - 1) % 3) / 2, Math.floor((n - 1) / 3) / 2);
/** ponto do meio entre a e b (1-3 passa pelo 2, como no padrão de desbloqueio), ou 0 */
export function gridMid(a, b) {
  const A = GRID_XY(a), B = GRID_XY(b), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  for (let n = 1; n <= 9; n++) { const q = GRID_XY(n); if (Math.abs(q.x - mx) < 1e-6 && Math.abs(q.y - my) < 1e-6 && n !== a && n !== b) return n; }
  return 0;
}
/** caminho da grade (lista de 1..9) -> traço para o reconhecedor (cada segmento subdividido) */
export function gridStroke(seq) {
  const out = [];
  for (let i = 0; i < seq.length; i++) {
    const q = GRID_XY(seq[i]);
    if (i > 0) { const p = GRID_XY(seq[i - 1]); for (let k = 1; k < 6; k++) out.push(P(p.x + (q.x - p.x) * k / 6, p.y + (q.y - p.y) * k / 6)); }
    out.push(q);
  }
  return out;
}
/** pares (a<b) que viram imagem de segmento no visual: vizinhos sem ponto no meio (28) */
export const GRID_SEGS = (() => { const o = []; for (let a = 1; a <= 9; a++) for (let b = a + 1; b <= 9; b++) if (!gridMid(a, b)) o.push([a, b]); return o; })();

// padrões canônicos da grade (o jogador liga os pontos 1..9; ver a folha de prévia). Fechados: qualquer ponto de partida; todos: os 2 sentidos.
export const GRID_PATTERNS = {
  star: [[2, 9, 4, 6, 7, 2], [8, 1, 6, 4, 3, 8]], heart: [[2, 1, 4, 8, 6, 3, 2], [5, 1, 4, 8, 6, 3, 5]], circle: [[2, 3, 6, 9, 8, 7, 4, 1, 2]],
  triangle: [[2, 9, 7, 2], [5, 9, 7, 5]], bolt: [[3, 4, 6, 7], [1, 6, 4, 9]], spiral: [[5, 6, 3, 2, 1, 4, 7, 8, 9], [5, 4, 1, 2, 3, 6, 9, 8, 7]],
  infinity: [[5, 3, 6, 9, 5, 1, 4, 7, 5]], crown: [[7, 1, 5, 3, 9, 7]], eye: [[2, 6, 8, 4, 2]], cross: [[1, 9, 3, 7], [3, 7, 1, 9]],
  wave: [[4, 2, 5, 8, 6], [4, 8, 5, 2, 6]], arrow: [[4, 6, 2, 6, 8], [8, 2, 4, 2, 6], [6, 4, 2, 4, 8], [2, 8, 4, 8, 6]],
};
/** completa o caminho com o ponto do meio (1-3 vira 1-2-3), como no padrão de desbloqueio */
export function gridFill(seq) { const o = []; for (const n of seq) { const l = o[o.length - 1]; if (l && l !== n) { const m = gridMid(l, n); if (m) o.push(m); } if (l !== n) o.push(n); } return o; }
let GRID_T = null;
function gridTemplates() {
  if (GRID_T) return GRID_T;
  GRID_T = [];
  for (const [id, list] of Object.entries(GRID_PATTERNS)) for (const seq0 of list) {
    const closed = seq0[0] === seq0[seq0.length - 1], ring = closed ? seq0.slice(0, -1) : seq0;
    for (let k = 0; k < (closed ? ring.length : 1); k++) {
      const s = closed ? ring.slice(k).concat(ring.slice(0, k), [ring[k]]) : seq0;
      for (const q of [s, s.slice().reverse()]) { const st = gridStroke(gridFill(q)); GRID_T.push({ id, u: normalize(st, true), s: normalize(st, false) }); }
    }
  }
  return GRID_T;
}
/** reconhece um caminho da grade (lista de pontos 1..9) com os modelos gerais + os padrões da grade */
export function recognizeGrid(seq) {
  const s = gridFill(seq); if (s.length < 2) return { id: null, score: 0, second: null, margin: 0, ok: false, ranking: [] };
  const r = recognize(gridStroke(s), gridTemplates());
  r.ok = !!r.id && r.score >= 0.8 && r.margin >= MARGIN_MIN;
  return r;
}

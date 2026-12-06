// Teste do reconhecedor do desenho da reencarnação (data/drawshapes.js).
// Gera traços SINTÉTICOS "de gente" para cada forma com construções DIFERENTES dos modelos (pontas tortas, coração feito de dois arcos,
// elipses, espirais com 1.8-3 voltas, etc.), ponto de partida e sentido aleatórios, rotação ±15°, escala anisotrópica, tremor, ondulação
// lenta, velocidade irregular e a distorção da projeção da câmera (ângulos -> plano). Mede o acerto por forma (meta >= 85%), imprime a
// matriz de confusão e a taxa de rabiscos aleatórios rejeitados. Uso: node tools/sim/draw_test.mjs [amostras_por_forma] [semente]
import { SHAPES, recognize, recognizeGrid, GRID_PATTERNS, SCORE_MIN } from "../../LegacyOfEtheria_BP/scripts/data/drawshapes.js";

const N = Number(process.argv[2] ?? 200);
let seed = Number(process.argv[3] ?? 12345);
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const U = (a, b) => a + (b - a) * rnd();
const G = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };   // ~normal
const P = (x, y) => ({ x, y });
const J = (p, s) => P(p.x + U(-s, s), p.y + U(-s, s));
const seg = (pts, k = 10) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < k; j++) { const t = j / k; o.push(P(pts[i].x + (pts[i + 1].x - pts[i].x) * t, pts[i].y + (pts[i + 1].y - pts[i].y) * t)); } o.push(pts[pts.length - 1]); return o; };
const arc = (cx, cy, rx, ry, a0, a1, n = 24) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push(P(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); } return o; };
const closeShift = (pts) => { const ring = pts.slice(0, -1), k = Math.floor(rnd() * ring.length); const s = ring.slice(k).concat(ring.slice(0, k)); s.push(s[0]); return s; };

const GEN = {
  star() { const o = [], a0 = -Math.PI / 2 + U(-0.2, 0.2); for (let i = 0; i <= 5; i++) { const a = a0 + i * 4 * Math.PI / 5 + U(-0.12, 0.12), r = U(0.85, 1.1); o.push(P(r * Math.cos(a), r * Math.sin(a))); } o[5] = J(o[0], 0.06); return closeShift(seg(o, 12)); },
  heart() { const w = U(0.9, 1.15), d = U(0.9, 1.25), top = U(-0.05, 0.15);   // dois arcos + o V
    const L = arc(-0.5 * w, 0, 0.5 * w, 0.45, 0, -Math.PI, 20).reverse(); const R = arc(0.5 * w, 0, 0.5 * w, 0.45, -Math.PI, 0, 20);
    const o = [P(0, top), ...arc(-0.5 * w, 0, 0.5 * w, 0.45, 0, -Math.PI - 0.15, 20), ...seg([P(-w * 0.98, 0.1), P(0, d)], 14), ...seg([P(0, d), P(w * 0.98, 0.1)], 14), ...arc(0.5 * w, 0, 0.5 * w, 0.45, 0.15, -Math.PI, 20).slice(0), P(0, top)];
    void L; void R; return closeShift(o); },
  circle() { const ry = U(0.75, 1.3), over = U(-0.1, 0.35), o = arc(0, 0, 1, ry, 0, 2 * Math.PI + over, 48); return closeShift(o.slice(0, -1).concat([o[0]])); },
  triangle() { const v = [P(U(-0.1, 0.1), -0.9), P(U(0.8, 1.05), U(0.55, 0.75)), P(U(-1.05, -0.8), U(0.55, 0.75))]; return closeShift(seg([v[0], v[1], v[2], J(v[0], 0.05)], 14)); },
  bolt() { const v = [P(U(0.15, 0.35), -1), P(U(-0.45, -0.25), U(0.0, 0.15)), P(U(0.25, 0.45), U(-0.12, 0.05)), P(U(-0.3, -0.1), 1)]; const o = seg(v, 14); return rnd() < 0.5 ? o.map((p) => P(-p.x, p.y)) : o; },
  spiral() { const turns = U(1.8, 3), dir = rnd() < 0.5 ? 1 : -1, a0 = U(0, 6.28), o = []; for (let i = 0; i <= 90; i++) { const u = i / 90, t = a0 + dir * u * turns * 2 * Math.PI, r = 0.05 + 0.95 * Math.pow(u, U(0.85, 1.0)); o.push(P(r * Math.cos(t), r * Math.sin(t))); } return o; },
  infinity() { const ka = U(0.85, 1.15), kb = U(0.35, 0.6), o = []; for (let i = 0; i <= 80; i++) { const t = 2 * Math.PI * i / 80; o.push(P(ka * Math.sin(t) * (t < Math.PI ? 1 : U(0.9, 1.1)), kb * Math.sin(2 * t))); } return closeShift(o); },
  crown() { const h = [U(0.05, 0.25), U(-0.05, 0.1), U(0.05, 0.25)], m = U(0.45, 0.7); const v = [P(-1, 1), P(-1, -0.6 + h[0]), P(-0.5, m - 0.6), P(0, -1 + h[1]), P(0.5, m - 0.6), P(1, -0.6 + h[2]), P(1, 1), P(-1, 1)]; return closeShift(seg(v.map((p) => J(p, 0.05)), 10)); },
  eye() { const ax = U(0.75, 1.2); const v = [P(0, -1), P(ax, U(-0.1, 0.1)), P(0, 1), P(-ax, U(-0.1, 0.1)), P(0, -1)].map((p) => J(p, 0.06)); v[4] = v[0]; return closeShift(seg(v, 14)); },
  cross() { const v = [P(-1, -1), P(1, 1), P(1, -1), P(-1, 1)].map((p) => J(p, 0.12)); const o = seg(v, 14); return rnd() < 0.5 ? o.map((p) => P(-p.x, p.y)) : o; },
  wave() { const per = U(1.6, 2.6), amp = U(0.25, 0.45), ph = rnd() < 0.5 ? 0 : Math.PI, o = []; for (let i = 0; i <= 70; i++) { const u = i / 70; o.push(P(u * 2 - 1, amp * Math.sin(ph + u * per * 2 * Math.PI))); } return o; },
  arrow() { const hl = U(0.3, 0.5), ha = U(0.4, 0.75), v = [P(-1, 0), P(1, 0), P(1 - hl * Math.cos(ha), -hl * Math.sin(ha)), P(1, 0), P(1 - hl * Math.cos(ha), hl * Math.sin(ha))].map((p) => J(p, 0.04));
    const k = Math.floor(rnd() * 4), a = k * Math.PI / 2; return seg(v, 12).map((p) => P(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a))); },
};
/** o que a mão/câmera faz com o traço */
function human(pts) {
  let o = pts.slice();
  if (rnd() < 0.5) o.reverse();
  const rot = U(-15, 15) * Math.PI / 180, sx = U(0.8, 1.25), sy = U(0.8, 1.25), S = U(0.4, 1.6);
  const f1 = U(1, 3), f2 = U(1, 3), w1 = U(0, 6.28), w2 = U(0, 6.28), wob = U(0.01, 0.05);
  o = o.map((p, i) => {
    const u = i / o.length, x = p.x * sx, y = p.y * sy;
    const X = x * Math.cos(rot) - y * Math.sin(rot) + wob * Math.sin(w1 + u * f1 * 6.28), Y = x * Math.sin(rot) + y * Math.cos(rot) + wob * Math.sin(w2 + u * f2 * 6.28);
    return P(X * S + 0.02 * G(), Y * S + 0.02 * G());
  });
  // câmera: o traço são ângulos (graus) projetados num plano a 3 blocos (tan)
  const deg = U(20, 40) * Math.PI / 180;
  o = o.map((p) => P(3 * Math.tan(p.x * deg / 2), 3 * Math.tan(p.y * deg / 2)));
  // amostragem 1x/tick com velocidade irregular: pula pontos e repete (parado)
  const out = []; for (let i = 0; i < o.length; i += 1 + Math.floor(rnd() * 3)) { out.push(o[i]); if (rnd() < 0.05) out.push(o[i]); }
  out.push(o[o.length - 1]);
  return out;
}
function scribble() { const o = []; let x = 0, y = 0, a = U(0, 6.28); for (let i = 0; i < 60; i++) { a += G() * 0.9; x += Math.cos(a) * 0.1; y += Math.sin(a) * 0.1; o.push(P(x, y)); } return o; }

const ids = SHAPES.map((s) => s.id), M = Object.fromEntries(ids.map((a) => [a, Object.fromEntries([...ids, "—"].map((b) => [b, 0]))]));
let worst = 1, sumOk = 0, sumRej = 0;
const t0 = Date.now();
for (const id of ids) for (let i = 0; i < N; i++) {
  const r = recognize(human(GEN[id]()));
  M[id][r.ok ? r.id : "—"]++;
}
const ms = (Date.now() - t0) / (ids.length * N);
const pad = (s, n) => String(s).padStart(n);
console.log(`Reconhecedor $1 (64 pts, rotação ±26°, ${SHAPES.length} formas) — ${N} traços sintéticos por forma; limiar ${SCORE_MIN}`);
console.log(`${"".padEnd(9)}${ids.map((b) => pad(b.slice(0, 6), 7)).join("")}${pad("rejeit", 7)}${pad("acerto", 8)}`);
for (const a of ids) {
  const acc = M[a][a] / N; worst = Math.min(worst, acc); sumOk += M[a][a]; sumRej += M[a]["—"];
  console.log(`${a.padEnd(9)}${ids.map((b) => pad(M[a][b] || ".", 7)).join("")}${pad(M[a]["—"] || ".", 7)}${pad((acc * 100).toFixed(1) + "%", 8)}`);
}
let scrRej = 0; const NS = 400; for (let i = 0; i < NS; i++) if (!recognize(scribble()).ok) scrRej++;
// grade 3x3 (formulário reserva): padrões canônicos, começando em outro ponto / ao contrário, e variações tortas desenhadas à mão
const ALT = { star: [7, 2, 9, 4, 6, 7], heart: [3, 2, 1, 4, 8, 6, 3], circle: [1, 2, 3, 6, 9, 8, 7, 4, 1], triangle: [7, 2, 9, 7], bolt: [7, 6, 4, 3], spiral: [9, 8, 7, 4, 1, 2, 3, 6, 5],
  infinity: [1, 5, 9, 6, 3, 5, 7, 4, 1], crown: [9, 3, 5, 1, 7, 9], eye: [4, 8, 6, 2, 4], cross: [7, 3, 9, 1], wave: [6, 8, 2, 4], arrow: [6, 4, 2, 4, 8] };
let gOk = 0, gN = 0; const gBad = [];
for (const id of ids) for (const seq of [...GRID_PATTERNS[id], ALT[id]]) { gN++; const r = recognizeGrid(seq); if (r.ok && r.id === id) gOk++; else gBad.push(`${id}[${seq.join("")}]->${r.ok ? r.id : "—"}(${r.score.toFixed(2)})`); }
const gridRes = [`${gOk}/${gN} padrões${gBad.length ? " · erros: " + gBad.join(" ") : ""}`];
console.log(`\nacerto geral ${(sumOk / (N * ids.length) * 100).toFixed(1)}% · pior forma ${(worst * 100).toFixed(1)}% · sem reconhecer ${(sumRej / (N * ids.length) * 100).toFixed(1)}% · rabiscos rejeitados ${(scrRej / NS * 100).toFixed(1)}% · ${ms.toFixed(2)} ms/traço`);
console.log(`grade 3x3: ${gridRes.join(" ")}`);
const pass = worst >= 0.85;
console.log(pass ? "OK: todas as formas >= 85%" : "FALHOU: alguma forma abaixo de 85%");
process.exit(pass ? 0 : 1);

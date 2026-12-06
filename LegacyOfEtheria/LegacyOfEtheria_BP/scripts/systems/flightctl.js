// systems/flightctl.js - 10.x: matemática do VOO REFINADO (sem imports do jogo: testável no simulador tools/sim/flightsim.mjs).
//   entrada  : estimador da entrada real do jogador (teclado/joystick) robusto a atraso de rede: compara a velocidade medida com as
//              velocidades que o próprio controlador escreveu 0..3 ticks antes (e arrasto 0,91 ou 1) e fica com a hipótese que melhor
//              explica as últimas ~2 s; "andando" tem histerese (liga rápido, desliga depois de alguns ticks sem entrada).
//   horizontal: aceleração progressiva (impulso inicial suave), curva com aceleração limitada (arcos, sem virar seco) e inércia ao
//              soltar (para em ~0,6-1 s); colisão (parede) absorve a velocidade em vez de "empurrar de volta".
//   vertical : velocidade-alvo com rampa (aceleração limitada) + MANTER ALTITUDE ao pairar (P com zona morta + integral lenta do peso):
//              não oscila; amortecimento perto do chão (desce cada vez mais devagar até tocar).
//   visual   : estado etheria:fly com histerese/tempo mínimo e inclinação do corpo (etheria:flean = arfagem*11 + rolagem).
export const LEAN_NEUTRAL = 27;                          // arfagem índice 2 (0°) * 11 + rolagem índice 5 (0°)
export const leanCode = (pi, ri) => pi * 11 + ri;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function newCtl() {
  return { hx: [0, 0, 0, 0, 0, 0], hz: [0, 0, 0, 0, 0, 0], k: 2, mv: false, offT: 0, dirx: 0, dirz: 0, acc: 0,
    vy: 0, holdY: null, ff: null, lift: 0, mode: -1, cand: -1, candT: 0, lp: 2, lr: 5, lean: -1, head: null, hsPrev: 0 };
}
/** guarda a velocidade horizontal ESCRITA neste tick (histórico para o estimador) */
export function pushCmd(c, x, z) { c.hx.unshift(x); c.hx.length = 6; c.hz.unshift(z); c.hz.length = 6; }
/** reinicia o histórico com a velocidade atual (decolagem / volta do super voo) */
export function resetCmd(c, x, z) { c.hx = Array(6).fill(x); c.hz = Array(6).fill(z); }

/**
 * ATRASO DE REDE aprendido pelo canal VERTICAL (no ar o jogador não tem entrada vertical física: tudo o que muda na velocidade vertical
 * medida veio dos nossos comandos). vm = vy medida; sent = vy enviada no tick anterior. Escolhe k em 1..5 ticks (ida + volta).
 */
export function learnLag(c, vm, sent) {
  c.vs = c.vs ?? Array(7).fill(0); c.vs.unshift(sent); c.vs.length = 7;
  c.sk = c.sk ?? [0.03, 0, 0.02, 0.04, 0.06];                           // leve preferência inicial por 2 ticks (ida + volta)
  const dm = vm - (c.vmPrev ?? vm); c.vmPrev = vm;
  for (let k = 1; k <= 5; k++) {
    const dc = c.vs[k - 1] - c.vs[k];
    if (Math.abs(dc) < 0.004 && Math.abs(dm) < 0.004) continue;         // sem informação
    c.sk[k - 1] = c.sk[k - 1] * 0.97 + Math.min(0.2, Math.abs(dm - dc * 0.98));
  }
  c.k = 1 + c.sk.indexOf(Math.min(...c.sk));
}
/**
 * Entrada horizontal do jogador. v = velocidade medida (servidor). mvHint = true/false se a API der o vetor de movimento (senão null).
 * Sobra = medida - comando de k ticks atrás (k aprendido) x arrasto (0,91 ou 1, aprendido ao planar sem entrada). Uma entrada real
 * deixa uma sobra pequena e constante (~0,02 b/tick no ar); pacote atrasado/colisão dá sobras maiores ou soltas. Só vale como entrada a
 * sobra de tamanho plausível que se REPETE na mesma direção (2 de 3 ticks). Devolve { moving, dx, dz, bump }.
 */
export function readInput(c, v, cfg, mvHint = null) {
  const k = c.k ?? 2, px = c.hx[k - 1], pz = c.hz[k - 1];
  c.sa = c.sa ?? [0, 0.01];                                             // arrasto 0,91 (padrão) | 1
  const res = [0.91, 1].map((a) => { const rx = v.x - px * a, rz = v.z - pz * a; return { rx, rz, r: Math.hypot(rx, rz) }; });
  if (!c.mv && Math.hypot(px, pz) > 0.1) for (let i = 0; i < 2; i++) c.sa[i] = c.sa[i] * 0.97 + Math.min(0.1, res[i].r);
  // parado/freando: a sobra precisa superar a própria mudança do comando (a freada com atraso não vira "entrada" ao contrário)
  const thr = cfg.inputMin + (c.mv ? 0 : Math.hypot(c.hx[0] - c.hx[1], c.hz[0] - c.hz[1]) * 1.5);
  const ai = c.sa[0] <= c.sa[1] ? 0 : 1, plaus = (q) => q.r > thr && q.r <= cfg.inputMax;
  let q = res[ai];
  if (!plaus(q) && plaus(res[1 - ai]) && c.mv) q = res[1 - ai];         // arrasto ainda não aprendido: aceita a outra hipótese plausível
  const { rx, rz, r } = q;
  const bump = r > cfg.inputMax;
  const ok = plaus(q);
  let conf = false;
  if (ok) {
    const ux = rx / r, uz = rz / r;
    if (c.lastR && c.lastR.t <= 3 && ux * c.lastR.x + uz * c.lastR.z > 0.6) conf = true;   // repetiu na mesma direção
    c.lastR = { x: ux, z: uz, t: 0 };
  }
  if (c.lastR) c.lastR.t++;
  let on = conf;
  if (mvHint !== null) on = mvHint;
  if (on) {
    c.offT = 0; c.mv = true;
    if (ok) {                                                           // direção suavizada (curvas sem estalo)
      const kk = c.dirx || c.dirz ? 0.4 : 1; const nx = c.dirx + (rx / r - c.dirx) * kk, nz = c.dirz + (rz / r - c.dirz) * kk;
      const nl = Math.hypot(nx, nz) || 1; c.dirx = nx / nl; c.dirz = nz / nl;
    }
  } else if (c.mv && !(bump && Math.hypot(c.hx[0], c.hz[0]) > 1) && ++c.offT >= cfg.inputOff) { c.mv = false; c.acc = 0; }   // super voo: pacote atrasado não conta como soltar
  if (c.mv && !c.dirx && !c.dirz) c.mv = false;
  return { moving: c.mv, dx: c.dirx, dz: c.dirz, bump, mx: v.x, mz: v.z };
}

/** passo horizontal: escreve c.ux/c.uz (velocidade comandada) a partir de c.hx[0]/c.hz[0] (a do tick anterior). */
export function stepHoriz(c, inp, cap, cfg, sx = c.hx[0], sz = c.hz[0]) {
  let ux = sx, uz = sz;
  if (inp.bump) { ux += (inp.mx - ux) * 0.6; uz += (inp.mz - uz) * 0.6; }   // bateu em algo: absorve (não atravessa, não quica)
  const s = Math.hypot(ux, uz);
  if (inp.moving) {
    c.acc = Math.min(1, c.acc + 1 / cfg.easeIn);                        // impulso inicial progressivo (0 -> 1 em easeIn ticks)
    const tx = inp.dx * cap, tz = inp.dz * cap;
    const f = s / Math.max(cap, 1e-6);
    const aMax = cap * (cfg.accMin + (cfg.accMax - cfg.accMin) * (1 - f) * (1 - f)) * (0.35 + 0.65 * c.acc) + (s > cap ? 0.02 : 0);
    let ex = tx - ux, ez = tz - uz; const el = Math.hypot(ex, ez);
    if (el > aMax) { ex *= aMax / el; ez *= aMax / el; }
    ux += ex; uz += ez;
  } else {
    const ns = Math.max(0, s - (cfg.decLin + cfg.decExp * s));          // inércia: freia em curva (não para seco)
    if (s > 1e-6) { ux *= ns / s; uz *= ns / s; }
    if (ns < 0.006) { ux = 0; uz = 0; }
  }
  return { ux, uz };
}

/**
 * passo vertical. o = { y, want: 1 sobe | -1 desce | 0 nenhum, rise, look (alvo por olhar ou null), ground (altura até o chão ou null) }
 * Devolve a velocidade vertical a escrever (já com a compensação do peso).
 */
export function stepVert(c, o, cfg) {
  if (c.ff === null) c.ff = cfg.hoverLift;
  // aprende o peso pela velocidade vertical medida enquanto o comando está parado (converge em ~1 s; ignora picos de pacote atrasado)
  c.vyH = c.vyH ?? [0, 0, 0]; c.vyH.unshift(c.vy); c.vyH.length = 3;
  if (o.vm !== undefined && c.lift <= 0 && c.vyH.every((x) => Math.abs(x) < 0.006) && Math.abs(o.vm) < 0.03) c.ff = clamp(c.ff - cfg.kv * o.vm, -0.03, 0.1);
  let vt; let hold = false;
  if (c.lift > 0) { c.lift--; vt = o.want > 0 ? o.rise : cfg.takeoffRise; c.holdY = null; }
  else if (o.want > 0) { vt = o.rise; c.holdY = null; }
  else if (o.want < 0) { vt = -o.rise; c.holdY = null; }
  else if (o.look !== null) { vt = o.look; c.holdY = null; }
  else {
    hold = true;
    if (c.holdY === null) { if (Math.abs(c.vy) < 0.03) c.holdY = o.y + c.vy * 2; vt = 0; }   // trava a altitude quando já quase parou
    else {
      const err = c.holdY - o.y, e2 = Math.abs(err) < cfg.dead ? 0 : err - Math.sign(err) * cfg.dead;
      vt = clamp(cfg.kp * e2, -0.12, 0.12);
      if (Math.abs(err) < 0.6) c.ff = clamp(c.ff + cfg.ki * err, -0.03, 0.1);   // aprende o peso real (atraso/ordem da física)
    }
  }
  // amortecimento perto do chão: a velocidade de descida permitida cai com a altura (com antecipação do atraso)
  if (o.ground !== null && (vt < 0 || c.vy < 0)) {
    const h = Math.max(0, o.ground + Math.min(0, c.vy) * 2);
    vt = Math.max(vt, -(cfg.touch + (o.rise - cfg.touch) * Math.min(1, h / cfg.cushion)));
  }
  const up = vt > c.vy, lim = up ? cfg.vAccUp : (o.ground !== null && o.ground < cfg.cushion ? cfg.vAccDown * 1.6 : cfg.vAccDown);
  c.vy += clamp(vt - c.vy, -lim, lim);
  if (hold && Math.abs(c.vy) < 0.002) c.vy = 0;
  return c.vy + c.ff;
}

/** estado visual com histerese + tempo mínimo (não pisca). force = troca imediata (decolar/pousar/super voo). */
export function modeStep(c, hs, cap, force = null, hold = 4) {
  if (force !== null) { c.cand = force; c.candT = 0; if (c.mode !== force) { c.mode = force; return true; } return false; }
  const m = c.mode; let k = 1;
  if (c.lift > 0 || c.vy > (m === 2 ? 0.05 : 0.1)) k = 2;
  else if (c.vy < (m === 4 ? -0.05 : -0.1)) k = 4;
  else if (hs > (m === 3 ? 0.4 : 0.55) * cap) k = 3;
  if (k === m) { c.cand = k; c.candT = 0; return false; }
  if (k !== c.cand) { c.cand = k; c.candT = 0; }
  if (++c.candT >= hold) { c.mode = k; c.candT = 0; return true; }
  return false;
}

/** alvo da inclinação (graus): arfagem pela velocidade/aceleração, rolagem pela taxa de curva. */
export function leanTarget(c, ux, uz, capRef, cfg) {
  const hs = Math.hypot(ux, uz); c.dacc = (c.dacc ?? 0) * 0.8 + (hs - c.hsPrev) * 0.2; c.hsPrev = hs;
  let pitch = cfg.leanMax * Math.min(1, hs / capRef) + clamp(c.dacc * 220, -8, 8) - c.vy * 8;
  let roll = 0;
  if (hs > 0.12) {
    const h = Math.atan2(-ux, uz);                                      // rumo no padrão de yaw do Minecraft (direita = +)
    if (c.head !== null) { let dh = h - c.head; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI; roll = clamp(-dh * 57.3 * 2.4 * Math.min(1, hs / 0.5), -10, 10); }
    c.head = h;
  } else c.head = null;
  c.rollS = (c.rollS ?? 0) * 0.75 + roll * 0.25;                       // filtro: a rolagem entra e sai em curva
  return { pitch: clamp(pitch, -8, 72), roll: c.rollS };
}
/** aproxima o código da inclinação do alvo (passo máximo por tick) e devolve o código (0..230) */
export function leanStep(c, pitch, roll, maxP = 1) {
  const pi = clamp(Math.round(pitch / 4) + 2, 0, 20), ri = clamp(Math.round(roll / 2) + 5, 0, 10);
  c.lp += clamp(pi - c.lp, -maxP, maxP); c.lr += clamp(ri - c.lr, -1, 1);
  return leanCode(c.lp, c.lr);
}

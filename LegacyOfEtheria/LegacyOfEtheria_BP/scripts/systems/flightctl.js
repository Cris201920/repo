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
const HYP = [];                                          // (atraso k, arrasto a)
for (const k of [1, 2, 3]) for (const a of [1, 0.91]) HYP.push({ k, a });

export function newCtl() {
  return { hx: [0, 0, 0, 0], hz: [0, 0, 0, 0], score: HYP.map(() => 0), mv: false, offT: 0, dirx: 0, dirz: 0, acc: 0,
    vy: 0, holdY: null, ff: null, lift: 0, mode: -1, cand: -1, candT: 0, lp: 2, lr: 5, lean: -1, head: null, hsPrev: 0 };
}
/** guarda a velocidade horizontal ESCRITA neste tick (histórico para o estimador) */
export function pushCmd(c, x, z) { c.hx.unshift(x); c.hx.length = 4; c.hz.unshift(z); c.hz.length = 4; }
/** reinicia o histórico com a velocidade atual (decolagem / volta do super voo) */
export function resetCmd(c, x, z) { c.hx = [x, x, x, x]; c.hz = [z, z, z, z]; c.score = HYP.map(() => 0); }

/**
 * Entrada horizontal do jogador. v = velocidade medida (servidor). mvHint = true/false se a API der o vetor de movimento (senão null).
 * Devolve { moving, dx, dz, bump } (bump = colisão/empurrão: velocidade medida muito diferente do comando).
 */
export function readInput(c, v, cfg, mvHint = null) {
  let best = 0, bestS = Infinity;
  const rs = HYP.map((h, i) => {
    const rx = v.x - c.hx[h.k - 1] * h.a, rz = v.z - c.hz[h.k - 1] * h.a, r = Math.hypot(rx, rz);
    c.score[i] = c.score[i] * 0.95 + Math.min(r, 0.3);                  // erro médio recente (limitado: colisão não domina)
    if (c.score[i] < bestS) { bestS = c.score[i]; best = i; }
    return { rx, rz, r };
  });
  const { rx, rz, r } = rs[best];
  const bump = r > cfg.inputMax;                                        // muito maior que a aceleração de um jogador no ar
  let on = r > cfg.inputMin;
  if (mvHint !== null) on = mvHint; else if (bump) on = c.mv;          // colisão/empurrão: não decide nada sobre a entrada
  if (on) {
    c.offT = 0; c.mv = true;
    if (!bump && r > cfg.inputMin) {                                    // direção suavizada (curvas sem estalo)
      const k = c.dirx || c.dirz ? 0.45 : 1; let nx = c.dirx + (rx / r - c.dirx) * k, nz = c.dirz + (rz / r - c.dirz) * k;
      const nl = Math.hypot(nx, nz) || 1; c.dirx = nx / nl; c.dirz = nz / nl;
    }
  } else if (c.mv && ++c.offT >= cfg.inputOff) { c.mv = false; c.acc = 0; }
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
  const hs = Math.hypot(ux, uz), dacc = hs - c.hsPrev; c.hsPrev = hs;
  let pitch = cfg.leanMax * Math.min(1, hs / capRef) + clamp(dacc * 220, -8, 8) - c.vy * 8;
  let roll = 0;
  if (hs > 0.12) {
    const h = Math.atan2(-ux, uz);                                      // rumo no padrão de yaw do Minecraft (direita = +)
    if (c.head !== null) { let dh = h - c.head; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI; roll = clamp(-dh * 57.3 * 2.4 * Math.min(1, hs / 0.5), -10, 10); }
    c.head = h;
  } else c.head = null;
  return { pitch: clamp(pitch, -8, 72), roll };
}
/** aproxima o código da inclinação do alvo (passo máximo por tick) e devolve o código (0..230) */
export function leanStep(c, pitch, roll, maxP = 1) {
  const pi = clamp(Math.round(pitch / 4) + 2, 0, 20), ri = clamp(Math.round(roll / 2) + 5, 0, 10);
  c.lp += clamp(pi - c.lp, -maxP, maxP); c.lr += clamp(ri - c.lr, -1, 1);
  return leanCode(c.lp, c.lr);
}

// core/tps.js - 8.32 (lag): RITMO REAL do servidor (ticks por segundo) e o freio automático dos efeitos. A cada segundo compara o relógio com os ticks:
// abaixo de 17 TPS os efeitos vão a 70 %, abaixo de 13 a 45 %, abaixo de 9 a 25 %; voltam aos poucos quando o jogo respira. A geração do mundo para
// de colocar blocos enquanto o ritmo estiver baixo (busyServer).
import { system } from "@minecraft/server";
let last = 0, ms = 50, gov = 1, low = 20;
export const tps = () => Math.min(20, 1000 / ms);
/** pior ritmo desde a última leitura (para o comando "lag") */
export const lowTps = () => { const v = low; low = tps(); return Math.min(v, tps()); };
/** multiplicador automático dos efeitos (0,25 a 1) */
export const fxGov = () => gov;
export const busyServer = () => ms > 72;   // menos de ~14 TPS
/** um passo do medidor: `dt` = milissegundos que os últimos 20 ticks levaram */
export function sample(dt) {
  if (!(dt > 0) || dt > 20000) return;       // jogo pausado / relógio ajustado: ignora
  ms = ms * 0.6 + (Math.max(1, dt) / 20) * 0.4; const t = tps(); if (t < low) low = t;
  const want = t < 9 ? 0.25 : t < 13 ? 0.45 : t < 17 ? 0.7 : 1;
  gov = want < gov ? want : Math.min(want, gov + 0.05);   // corta na hora, devolve em ~10 s
}
export function startTps() { last = Date.now(); system.runInterval(() => { const n = Date.now(); sample(n - last); last = n; }, 20); }

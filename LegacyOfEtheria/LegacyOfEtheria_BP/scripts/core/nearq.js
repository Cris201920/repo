// core/nearq.js - 8.32 (lag): CONSULTA ÚNICA das criaturas especiais perto de cada jogador. Antes, asas, efeitos dos dragões, forma verdadeira, Chronoa,
// chefes por região, luta de chefe e dragões domados faziam cada um a sua busca (até 5 por segundo por jogador, várias pela MESMA família). Agora a
// lista de cada família é buscada uma vez, vale por alguns ticks e é repartida entre os sistemas (as posições continuam lidas na hora).
import { system } from "@minecraft/server";
const R = 96, C = new Map();   // "jogador|família" -> { t, dim, list }
export const nearStats = { asked: 0, queried: 0 };
/** criaturas da família a até `r` blocos do jogador (r <= 96); a lista tem no máximo `ttl` ticks de idade */
export function nearFamily(p, fam, r = R, ttl = 10) {
  nearStats.asked++;
  const k = p.id + "|" + fam, now = system.currentTick, dim = p.dimension; let c = C.get(k);
  if (!c || now - c.t >= ttl || c.dim !== dim.id) {
    nearStats.queried++;
    let list = []; try { list = dim.getEntities({ location: p.location, maxDistance: R, families: [fam] }); } catch { /* chunk descarregando */ }
    c = { t: now, dim: dim.id, list }; C.set(k, c);
    if (C.size > 200) for (const [q, v] of C) if (now - v.t > 1200) C.delete(q);
  }
  if (!c.list.length) return c.list.slice();
  const L = p.location, out = [];
  for (const e of c.list) { try { if (!e.isValid) continue; const l = e.location; if ((l.x - L.x) ** 2 + (l.y - L.y) ** 2 + (l.z - L.z) ** 2 <= r * r) out.push(e); } catch { /* saiu do mundo */ } }
  return out;
}

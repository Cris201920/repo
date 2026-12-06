// systems/drawintro.js - 9.x: DESENHO INTERATIVO DA REENCARNAÇÃO. No lugar da assinatura automática (estrela/coração) da abertura:
//  1) cena do PEDIDO (abertura + quadro "Sorteio." + "Mostre-me o que você deseja.") -> a cena fecha;
//  2) o jogador DESENHA GIRANDO A CÂMERA (no celular: arrastar o dedo na tela). Movimento travado (input permission, sempre liberado no fim,
//     na morte, na saída e por um tempo máximo), ambiente escurecido (Escuridão leve), traço branco fino de partículas num plano 3 blocos à
//     frente (1 segmento + 1 ponta por tick). Começa quando a câmera mexe; termina ao AGACHAR, após 8 s ou parado por ~1 s;
//  3) data/drawshapes.js reconhece a forma ($1 Unistroke) -> HABILIDADE ÚNICA da forma (SHAPES[i].skill). Não reconhecido: 1 tentativa
//     extra, depois "Sorte do Destino" (única aleatória). "Pular desenho" = Sorte do Destino;
//  4) cena da REVELAÇÃO (título INTRO + "§t§e"): quadro com a forma, nome da forma, TRIÂNGULO "HABILIDADE ÚNICA" e as faixas da raça; o
//     Grande Sábio anuncia "Aptidão encontrada. Habilidade Única X adquirida." e o fluxo segue para o carrossel de raças.
// Reserva: sem câmera/trava (ou por escolha) -> GRADE 3x3 por formulário ("padrão de desbloqueio"; tools/gen_sage_ui.py eth_sg_grid_form).
// Linhas da revelação: "§u§4" (forma + triângulo), "§u§5"/"§u§6" (faixas curtas).
// d.introUnique = { skill, shape, how } guarda a única da abertura: nunca concede duas vezes (reabrir a abertura só mostra a revelação).
import * as MC from "@minecraft/server";
import { system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { getData, markDirty, saveNow } from "../core/db.js";
import { isValid, add, sub, dot, norm, say, holdTitle } from "../core/utils.js";
import { SKILLS } from "../data/skills.js";
import { SHAPES, FATE_POOL, recognize, recognizeGrid, gridFill } from "../data/drawshapes.js";
import { grantSkill, hasSkill } from "./skills.js";
import { sageSay, sageText } from "./voice.js";
import { ctx, streak, mote, T } from "./fxlib.js";
import { scene, UI_BASE, SG, THEME } from "./ui/forms.js";

// = tools/gen_sage_ui.py (o validador confere)
export const REV_START = 0.3, REV_SHORT = 3.0;
const INTRO_OPEN = 7.6, INTRO_ROUND = 7.4, INTRO_MAX = 3;
const REVEAL = "§t§e", PMARK = "§u§p", HMARK = "§h§", GRID = "§t§d", GSEG = "§g§", GDOT = "§d§", GSEL = "§i§i";
const KIND = { tri: "§m§t", res: "§m§r", apt: "§m§a" };
const TIER_SND = { unique: "etheria.sage.tier.unique", res: "etheria.sage.tier.resistance", apt: "etheria.sage.tier.common" };
const HEX = "0123456789ab";
const sec = (t) => Math.round(t * 20);
const DIST = 3;                     // plano do desenho (blocos à frente dos olhos)
const MAX_DRAW = 160, IDLE_END = 22, WAIT_START = 240, HARD_STOP = 600;   // ticks: 8 s desenhando, ~1 s parado, 12 s para começar, trava máxima 30 s
const LOCK_PROP = "eth:drawlock";
const sessions = new Map();         // playerId -> sessão do desenho com a câmera
const classic = (p) => { try { return getData(p)?.settings?.classicUi === true; } catch { return false; } };
const skName = (id) => SKILLS[id]?.name ?? id;

// ------------------------------------------------------------------ fluxo
/** o: { r (raça sorteada), reveals (introReveals da raça), done() (abre o carrossel) } */
export function introDrawFlow(player, o) {
  const iu = getData(player).introUnique;
  if (iu?.skill && SKILLS[iu.skill]) return reveal(player, o, iu);   // já tem a única da abertura: só mostra
  const sounds = [[sec(0.2), "etheria.sage.sfx.open"], [sec(2.8), "etheria.sage.sfx.skill"]];
  scene(player, "intro", o.r.name, "Mostre-me o que você deseja.", "§lDesenhar »", () => system.runTimeout(() => drawCamera(player, o, 0), 6),
    sec(INTRO_OPEN + 3.2), [`${PMARK}§r§fSorteio.`], sounds);
}

/** concede a única (forma reconhecida ou Sorte do Destino) uma única vez e mostra a revelação */
function grantIntro(player, o, idx, how) {
  if (!isValid(player)) return;
  const d = getData(player);
  if (d.introUnique?.skill && SKILLS[d.introUnique.skill]) return reveal(player, o, d.introUnique);
  let sk = idx >= 0 ? SHAPES[idx].skill : null;
  if (!sk || !SKILLS[sk] || hasSkill(d, sk)) {
    const pool = FATE_POOL.filter((id) => SKILLS[id] && !hasSkill(d, id));
    sk = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    if (idx < 0) how = "fate";
  }
  if (!sk) return o.done?.();
  d.introUnique = { skill: sk, shape: idx, how };
  try { grantSkill(player, sk); } catch (e) { console.warn(`[Etheria] única da abertura: ${e}`); }
  markDirty(player); try { saveNow(player); } catch { /* ignore */ }
  try { sageSay(player, "unique_acquired", { cd: 0 }); } catch { /* ignore */ }
  try { sageText(player, `Aptidão encontrada. Habilidade Única ${skName(sk)} adquirida.`, { important: true, key: "intro.unique" }); } catch { /* ignore */ }
  say(player, `§a§l[Grande Sábio]§r §fAptidão encontrada. ${idx >= 0 ? `Forma: §e${SHAPES[idx].name}§f. ` : "§dSorte do Destino§f. "}Habilidade Única §6§l${skName(sk)}§r§f adquirida.`);
  reveal(player, o, d.introUnique);
}

/** cena da revelação: forma + triângulo da única + faixas da raça (até INTRO_MAX rodadas) */
function reveal(player, o, iu) {
  const rest = (o.reveals ?? []).filter((x) => x.kind !== "tri");
  let rows = [{ kind: "tri", name: skName(iu.skill) }, ...rest];
  if (rows.length > INTRO_MAX) { const last = rows.slice(INTRO_MAX - 1); rows = rows.slice(0, INTRO_MAX - 1); rows.push({ ...last[0], name: last.map((x) => x.name).join(" · ") }); }
  const shape = iu.shape >= 0 && iu.shape < SHAPES.length ? `${HMARK}${HEX[iu.shape]}` : "";
  const data = rows.map((x, k) => `§u§${k + 4}${KIND[x.kind] ?? KIND.apt}${k === 0 ? `§n§1${shape}` : ""}§r§f${x.name}`);
  const sounds = [[sec(REV_START + 0.2), "etheria.sage.sfx.skill"]];
  rows.forEach((x, k) => { const at = REV_START + 4.4 + (k === 0 ? 0 : INTRO_ROUND - 4.4 + (k - 1) * REV_SHORT); sounds.push([sec(at), k === 0 ? TIER_SND.unique : TIER_SND[x.kind] ?? TIER_SND.apt]); });
  const total = REV_START + INTRO_ROUND + REV_SHORT * (rows.length - 1) + 0.4;
  scene(player, "intro", `${REVEAL}§rAptidão encontrada`, `Habilidade Única ${skName(iu.skill)}`, "§lContinuar »", () => o.done?.(), sec(total), data, sounds);
}

/** escolha quando o desenho não começou / foi pulado (fechar = Sorte do Destino; nunca prende) */
function choice(player, o, attempt, msg) {
  const f = new ActionFormData().title("§lDesenho da Reencarnação").body(`${msg}\n\n§7Desenhe uma forma (estrela, coração, círculo, triângulo, raio, espiral, infinito, coroa, losango/olho, X, onda ou seta) para ganhar a Habilidade Única dela.`)
    .button("§lDesenhar com a câmera").button("§lDesenhar na grade (toque)").button("§lPular desenho\n§r§8Sorte do Destino");
  open(player, f, (sel) => { if (sel === 0) drawCamera(player, o, attempt); else if (sel === 1) gridDraw(player, o, attempt, []); else grantIntro(player, o, -1, "skip"); });
}
function open(player, f, cb, tries = 0) {
  f.show(player).then((r) => {
    if (r.canceled && r.cancelationReason === "UserBusy" && tries < 25) { system.runTimeout(() => open(player, f, cb, tries + 1), 10); return; }
    cb(r.canceled ? -1 : r.selection);
  }).catch((e) => { console.warn(`[Etheria] desenho: ${e}`); cb(-1); });
}
function failed(player, o, attempt, why, retry) {
  if (attempt < 1) { say(player, `§a§l[Grande Sábio]§r §f${why} §7Tente mais uma vez.`); system.runTimeout(() => retry(attempt + 1), 30); }
  else { say(player, `§a§l[Grande Sábio]§r §f${why} §dO destino escolhe por você.`); grantIntro(player, o, -1, "fate"); }
}

// ------------------------------------------------------------------ trava de movimento (sempre reversível)
function cmd(player, c) { try { if (typeof player.runCommand === "function") { player.runCommand(c); return true; } } catch { return false; } try { player.runCommandAsync(c); return true; } catch { return false; } }
function setMove(player, on) {
  const IP = MC.InputPermissionCategory, perms = player.inputPermissions;
  let ok = false;
  try {
    if (perms?.setPermissionCategory && IP) {
      const cats = [IP.LateralMovement, IP.Jump].filter((x) => x !== undefined);
      if (cats.length) for (const c of cats) perms.setPermissionCategory(c, on);
      else if (IP.Movement !== undefined) perms.setPermissionCategory(IP.Movement, on);
      ok = true;
    }
  } catch { ok = false; }
  if (!ok) {
    const st = on ? "enabled" : "disabled";
    ok = cmd(player, `inputpermission set @s lateral_movement ${st}`) && cmd(player, `inputpermission set @s jump ${st}`);
    if (!ok) ok = cmd(player, `inputpermission set @s movement ${st}`);
  }
  if (on) { cmd(player, "inputpermission set @s movement enabled"); try { if (IP?.Movement !== undefined) perms?.setPermissionCategory?.(IP.Movement, true); } catch { /* ignore */ } }
  return ok;
}
function lock(player) {
  if (!setMove(player, false)) return false;
  try { player.setDynamicProperty(LOCK_PROP, true); } catch { /* ignore */ }
  try { player.addEffect("darkness", HARD_STOP + 40, { amplifier: 0, showParticles: false }); } catch { /* ignore */ }
  return true;
}
function unlock(player) {
  if (!isValid(player)) return;
  setMove(player, true);
  try { player.setDynamicProperty(LOCK_PROP, undefined); } catch { /* ignore */ }
  try { player.removeEffect("darkness"); } catch { /* ignore */ }
  try { player.onScreenDisplay.setActionBar(" "); } catch { /* ignore */ }
}
// liberar sempre: ao renascer/entrar com a marca da trava (saiu ou morreu desenhando) e quando a sessão some
world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  try { const s = sessions.get(p.id); if (s) s.stop("spawn"); if (p.getDynamicProperty?.(LOCK_PROP)) unlock(p); } catch { /* ignore */ }
});
try { world.afterEvents.entityDie.subscribe((ev) => { const s = sessions.get(ev.deadEntity?.id); if (s) s.stop("die"); }, { entityTypes: ["minecraft:player"] }); } catch { /* ignore */ }
try { world.beforeEvents.playerLeave.subscribe((ev) => { const s = sessions.get(ev.player?.id); if (s) system.run(() => s.stop("leave")); }); } catch { /* ignore */ }

// ------------------------------------------------------------------ desenho com a câmera
export function drawCamera(player, o, attempt = 0) {
  if (!isValid(player) || sessions.has(player.id)) return;
  let yaw, eye;
  try { yaw = player.getRotation().y; eye = player.getHeadLocation(); player.getViewDirection(); } catch { return gridDraw(player, o, attempt, []); }
  if (!Number.isFinite(yaw) || !lock(player)) return gridDraw(player, o, attempt, []);
  try { player.teleport(player.location, { rotation: { x: 0, y: yaw }, keepVelocity: false }); } catch { /* ignore */ }
  const a = yaw * Math.PI / 180, F = { x: -Math.sin(a), y: 0, z: Math.cos(a) }, R = norm({ x: -F.z, y: 0, z: F.x }), U = { x: 0, y: 1, z: 0 };
  // R = cross(F, up) (direita da tela), U = cima; centro do plano
  const C = add(eye, F, DIST);
  const fc = ctx(player, 1); if (fc.k <= 0) { fc.lv = "low"; fc.k = 0.4; }
  const S = { pts: [], t: 0, t0: -1, idle: 0, last: null, len: 0, done: false };
  holdTitle(player, HARD_STOP);
  try { player.onScreenDisplay.setTitle("§fDesenhe", { subtitle: "§7gire a câmera · §fagache§7 para terminar", fadeInDuration: 4, stayDuration: 30, fadeOutDuration: 8 }); } catch { /* ignore */ }
  try { player.playSound("etheria.sage.sfx.skill", { volume: 0.6 }); } catch { /* ignore */ }
  const finish = (why) => {
    if (S.done) return; S.done = true;
    system.clearRun(S.iv); sessions.delete(player.id); unlock(player); holdTitle(player, 0);
    if (!isValid(player) || why === "die" || why === "leave" || why === "spawn") return;   // volta a abrir com a raça (introSeen é da sessão)
    if (why === "skip") return choice(player, o, attempt, "§fVocê ainda não desenhou nada.");
    if (why === "nostart") return choice(player, o, attempt, "§fO Grande Sábio aguarda o seu desenho.");
    if (S.pts.length < 8 || S.len < 1.0) return failed(player, o, attempt, "Traço curto demais.", (n) => drawCamera(player, o, n));
    const r = recognize(S.pts);
    if (!r.ok) return failed(player, o, attempt, "Forma não reconhecida.", (n) => drawCamera(player, o, n));
    const idx = SHAPES.findIndex((s) => s.id === r.id);
    try { player.playSound("random.levelup", { volume: 0.5, pitch: 1.3 }); } catch { /* ignore */ }
    grantIntro(player, o, idx, "camera");
  };
  S.stop = finish;
  sessions.set(player.id, S);
  S.iv = system.runInterval(() => {
    try {
      if (!isValid(player)) return finish("leave");
      S.t++;
      if (S.t > HARD_STOP) return finish(S.t0 < 0 ? "nostart" : "end");
      const dir = player.getViewDirection(), c = dot(dir, F);
      const sneak = !!player.isSneaking;
      if (c > 0.3) {
        const P3 = add(eye, dir, DIST / c), v = sub(P3, C), x = dot(v, R), y = -dot(v, U);
        if (S.t0 < 0) {
          if (S.t > 3 && Math.hypot(x, y) > 0.12) { S.t0 = S.t; S.pts.push({ x: 0, y: 0 }); S.last = { P: C, x: 0, y: 0 }; }
        }
        if (S.t0 >= 0) {
          const dx = x - S.last.x, dy = y - S.last.y, m = Math.hypot(dx, dy);
          if (m > 0.008) {
            S.pts.push({ x, y }); S.len += m; S.idle = 0;
            streak(fc, S.last.P, P3, { col: "white", w: 0.045, life: (MAX_DRAW - (S.t - S.t0)) / 20 + 2.5, a: 1 });
            S.last = { P: P3, x, y };
          } else S.idle++;
          mote(fc, S.last.P, { col: "white", size: 0.12, life: 0.12, tile: T.star, grow: 0 });
        }
      } else if (S.t0 >= 0) S.idle++;
      if (S.t0 < 0) {
        if (sneak && S.t > 6) return finish("skip");
        if (S.t >= WAIT_START) return finish("nostart");
        if (S.t % 10 === 0) try { player.onScreenDisplay.setActionBar(`§fGire a câmera para desenhar §7· agache para pular (${Math.ceil((WAIT_START - S.t) / 20)} s)`); } catch { /* ignore */ }
        return;
      }
      const left = MAX_DRAW - (S.t - S.t0);
      if (S.t % 5 === 0) try { player.onScreenDisplay.setActionBar(`§fDesenhando… §e${Math.ceil(left / 20)} s §7· agache para terminar`); } catch { /* ignore */ }
      if (sneak || left <= 0 || (S.idle >= IDLE_END && S.len >= 1.0)) finish("end");
    } catch (e) { console.warn(`[Etheria] desenho: ${e}`); finish("end"); }
  }, 1);
}

// ------------------------------------------------------------------ reserva: grade 3x3 por formulário
const SEGS_OF = (seq) => { const s = gridFill(seq), out = new Set(); for (let i = 1; i < s.length; i++) { const a = Math.min(s[i - 1], s[i]), b = Math.max(s[i - 1], s[i]); out.add(`${a}${b}`); } return [...out]; };
function textGrid(seq) {
  const L = [];
  for (let r = 0; r < 3; r++) L.push([1, 2, 3].map((c) => { const n = r * 3 + c, k = seq.indexOf(n); return k >= 0 ? `§a[${k + 1}]` : `§7( ${n} )`; }).join("  "));
  return L.join("\n");
}
export function gridDraw(player, o, attempt = 0, seq = []) {
  if (!isValid(player)) return;
  const sg = !classic(player), path = gridFill(seq);
  const segs = SEGS_OF(seq).map((ab) => `${GSEG}${ab[0]}§${ab[1]}`).join("");
  const title = sg ? `${UI_BASE}${SG}${GRID}${THEME.sage}${segs}§rDesenhe ligando os pontos` : "§lDesenhe ligando os pontos";
  const body = sg ? "Toque os pontos na ordem do desenho e depois em Concluir." : `Toque os pontos na ordem do desenho e depois em Concluir.\n\n${textGrid(path)}\n\n§7Caminho: §f${path.join(" → ") || "—"}`;
  const f = new ActionFormData().title(title).body(body);
  for (let n = 1; n <= 9; n++) f.button(sg ? `${GDOT}${n}${path.includes(n) ? GSEL : ""}` : `${path.includes(n) ? "§2● " : "§8○ "}Ponto ${n}`);
  f.button(`${GDOT}c§r§lConcluir`).button(`${GDOT}u§r§lDesfazer`).button(`${GDOT}s§r§lPular`);
  open(player, f, (sel) => {
    if (sel < 0 || sel === 11) return grantIntro(player, o, -1, "skip");
    if (sel <= 8) { const n = sel + 1; return gridDraw(player, o, attempt, seq[seq.length - 1] === n ? seq : [...seq, n]); }
    if (sel === 10) return gridDraw(player, o, attempt, seq.slice(0, -1));
    if (path.length < 3) return gridDraw(player, o, attempt, seq);
    const r = recognizeGrid(seq);
    if (!r.ok) return failed(player, o, attempt, "Forma não reconhecida.", (n) => gridDraw(player, o, n, []));
    grantIntro(player, o, SHAPES.findIndex((s) => s.id === r.id), "grid");
  });
}

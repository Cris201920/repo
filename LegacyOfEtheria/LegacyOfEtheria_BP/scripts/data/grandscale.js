// data/grandscale.js - 8.28: MAGIAS EM GRANDE ESCALA (pedido: "reformule as magias de acordo com o anime e os mods, e tem que ficar em GRANDE ESCALA").
// Só DADOS (sem @minecraft/server): roda no jogo e no Node (tools/sim). Auditoria e fontes em docs/magias_escala.md.
//   GRAND_SCALE[id] -> raio/largura/alcance NOVOS (valor com maestria 10), queda do dano com a distância, pré-aviso mínimo (ticks),
//                      tamanho do selo e da coluna (blocos), custo/recarga novos. Aplicado em data/skills.js DEPOIS de applyTierArea.
//   grandK(sk, ml)  -> fator da área pela maestria: magias de grande escala começam em 85% e chegam a 100% na maestria 10
//                      (antes: +1% por nível). Nunca fica menor que a área antiga (conferido em tools/sim/scalebench.mjs).
//   falloffMult()   -> dano escalonado pela distância ao centro (centro 100%, borda 100% - fall).
//   GRAND_NEW       -> magias do Tensura que faltavam nas categorias de destaque (IDs novos "gsm_*", executores que o addon já tem).
// Nada aqui muda nível exigido de magia existente (a progressão continua igual); a escala completa pede maestria.
const G = (o) => ({ grand: true, ...o });
export const GRAND_SCALE = {
  // --------------------------------------------------- fogo / chama negra
  hellflame: G({ r: 16, range: 32, fall: 0.45, wind: 24, seal: 34, H: 44, mana: 50, cd: 18, anime: "Hell Flare (Benimaru): cúpula de chamas que prende e incinera a área; pilar até o céu" }),
  black_flame: G({ r: 6, fall: 0.35, seal: 12, H: 18, mana: 34, cd: 8, anime: "Chama Negra: pilar de fogo negro de borda roxa que consome o alvo" }),
  dark_flare: G({ r: 13, range: 30, fall: 0.45, wind: 20, seal: 26, H: 22, mana: 52, cd: 16, anime: "Dark Flare: esfera de fogo negro que engole a área e colapsa" }),
  meteor_rain: G({ r: 22, range: 42, fall: 0.4, wind: 28, seal: 46, H: 60, knock: 1.6, mana: 115, cd: 48, meteors: 12, anime: "Meteor Rain: campo de meteoros gigantes caindo do céu com crateras" }),
  heat_wave: G({ range: 16, angle: 120, fall: 0.35, seal: 0, mana: 30, cd: 9, anime: "Heat Wave: onda de calor em leque que avança dezenas de blocos" }),
  // --------------------------------------------------- vazio / espaço / gravidade
  hell_gate: G({ r: 18, range: 32, fall: 0.4, wind: 30, seal: 38, H: 18, mana: 95, cd: 40, anime: "Hell Gate: portão gigante (12-20 blocos de altura) que puxa tudo para dentro" }),
  dimension_cut: G({ range: 50, w: 3.4, fall: 0, wind: 18, seal: 14, mana: 65, cd: 18, anime: "Corte Dimensional: fenda no espaço de 40-60 blocos, sem projétil" }),
  gravity_collapse: G({ r: 15, range: 30, fall: 0.35, wind: 24, seal: 32, H: 26, pull: 1.25, mana: 85, cd: 32, anime: "Gravity Collapse: singularidade de 20-30 blocos que puxa e esmaga" }),
  gravity_manip: G({ r: 10, fall: 0.3, seal: 20, H: 12, pull: 0.65, mana: 40, cd: 15, anime: "Manipulação da Gravidade: versão menor do colapso" }),
  death_storm: G({ r: 30, range: 36, fall: 0, wind: 26, seal: 30, H: 0, strikes: 26, strikeR: 5, mana: 110, cd: 50, anime: "Death Storm: tempestade da morte de 30+ blocos de raio" }),
  disintegration: G({ r: 7, fall: 0.3, seal: 14, H: 40, mana: 46, cd: 15, anime: "Desintegração: esfera de luz que desfaz a matéria + coluna até o céu" }),
  world_end: G({ r: 30, range: 40, fall: 0.4, wind: 30, seal: 60, H: 60, mana: 160, cd: 120, anime: "Fim do Mundo: esfera do vazio desaba do céu e engole tudo" }),
  drago_nova: G({ r: 30, fall: 0.45, wind: 24, seal: 56, H: 40, mana: 115, cd: 55, anime: "Drago Nova: onda dracônica do vazio em domo de 60 blocos" }),
  // --------------------------------------------------- trovão
  black_thunder: G({ r: 18, range: 32, fall: 0, wind: 22, seal: 30, H: 40, strikes: 12, strikeR: 4, mana: 70, cd: 20, anime: "Trovão Negro (Veldora): nuvem negra e trovões negros caindo numa área enorme" }),
  black_lightning: G({ range: 44, w: 1.8, fall: 0, seal: 10, mana: 32, cd: 9, anime: "Raio Negro: feixe de raio negro de longo alcance" }),
  storm_dragon: G({ jumpRange: 20, jumps: 10, mana: 100, cd: 45, anime: "Dragão da Tempestade: raio que salta entre todos os inimigos" }),
  // --------------------------------------------------- luz
  megiddo: G({ range: 60, w: 6, fall: 0, wind: 30, seal: 40, H: 70, mana: 140, cd: 60, anime: "Megiddo (Rimuru): gotas-lente no céu concentram a luz do sol em agulhas; selo de 40 blocos" }),
  genesis_ray: G({ range: 56, w: 5, fall: 0, seal: 26, H: 50, mana: 125, cd: 50, anime: "Raio da Gênese: feixe de luz colossal" }),
  // --------------------------------------------------- grandes feitiços (systems/grandspells.js: o visual já acompanha o raio)
  gs_meteor: G({ r: 18, gs: true, anime: "Meteoro Celestial: meteoro único colossal" }),
  gs_void_explosion: G({ r: 15, gs: true, anime: "Explosão do Vazio" }),
  gs_demonic_inferno: G({ r: 16, gs: true, anime: "Inferno Demoníaco" }),
  gs_absolute_destruction: G({ r: 22, gs: true, anime: "Destruição Absoluta" }),
  gs_dragon_storm: G({ r: 18, gs: true, anime: "Tempestade Dracônica" }),
};

// --------------------------------------------------- MAGIAS NOVAS (Tensura, grande escala). Executores que já existem; visual em systems/tensuramagic.js.
const A = (id, o) => ({ id, type: "active", cat: "Extra", req: [], tensura: true, ...o });
export const GRAND_NEW = [
  A("gsm_flare_circle", { name: "Círculo Flamejante (Flare Circle)", element: "fire", rarity: "epic", mana: 58, cd: 22, level: 40, sp: 3,
    desc: "Magia de fogo de área. Um círculo de chamas de 26 blocos se acende no chão mirado e queima tudo dentro por 5 s; o anel externo arde mais forte.",
    exec: { kind: "field", range: 26, radius: 13, sec: 5, power: 1.5, stat: "intelligence", burn: 8, snd: "mob.blaze.shoot" } }),
  A("gsm_judgment", { name: "Julgamento Sagrado (Holy Judgment)", element: "light", rarity: "legendary", mana: 95, cd: 38, level: 58, sp: 4,
    desc: "Milagre de luz. Um selo sagrado de 30 blocos abre no céu e colunas de luz descem sobre a área inteira; o centro recebe o golpe mais forte.",
    exec: { kind: "target_aoe", range: 32, radius: 15, power: 4.8, stat: "intelligence", burn: 4, debuff: { id: "stun", sec: 1 }, snd: "beacon.power_select" } }),
  A("gsm_thunder_storm", { name: "Tempestade de Trovões (Thunder Storm)", element: "lightning", rarity: "legendary", mana: 100, cd: 42, level: 56, sp: 4,
    desc: "Magia do Dragão Verdadeiro da tempestade. Uma nuvem de 48 blocos cobre o céu, marcas acendem no chão e dezenas de raios caem por 5 s.",
    exec: { kind: "storm", range: 32, radius: 24, sec: 5, strikes: 24, strikeR: 4.5, power: 3.6, stat: "intelligence", debuff: { id: "stun", sec: 1 }, snd: "ambient.weather.thunder" } }),
  A("gsm_absolute_zero", { name: "Zero Absoluto (Absolute Zero)", element: "ice", rarity: "legendary", mana: 92, cd: 40, level: 55, sp: 4,
    desc: "Magia de gelo suprema. Um selo glacial de 32 blocos congela o chão; cristais gigantes brotam em anéis e a área inteira estilhaça.",
    exec: { kind: "target_aoe", range: 30, radius: 16, power: 4.4, stat: "intelligence", debuff: { id: "paralyze", sec: 3 }, snd: "random.glass" } }),
  A("gsm_gaia_quake", { name: "Fúria de Gaia (Terremoto)", element: "earth", rarity: "legendary", mana: 90, cd: 40, level: 52, sp: 4,
    desc: "Magia de terra. O chão ao seu redor se parte em 20 blocos: ondas de choque, rochas gigantes e pilares de pedra arremessam os inimigos.",
    exec: { kind: "aoe_self", radius: 20, power: 4.2, stat: "intelligence", knock: 2.2, debuff: { id: "stun", sec: 1 }, snd: "random.explode" } }),
  A("gsm_wind_storm", { name: "Tempestade de Vento (Storm Blast)", element: "wind", rarity: "legendary", mana: 88, cd: 38, level: 50, sp: 4,
    desc: "Magia de vento. Um tornado de 40 blocos de diâmetro gira sobre o ponto mirado por 5 s, cortando e puxando tudo para o olho da tempestade.",
    exec: { kind: "field", range: 30, radius: 20, sec: 5, power: 2.4, pull: 0.7, stat: "intelligence", snd: "item.trident.riptide_3" } }),
  A("gsm_nuclear_flare", { name: "Chama Nuclear (Nuclear Flare)", element: "fire", rarity: "mythic", mana: 150, cd: 70, level: 70, sp: 6,
    desc: "Magia nuclear. Um sol em miniatura nasce no céu, desce sobre a área marcada e detona num domo de 40 blocos com coluna de fogo até as nuvens.",
    exec: { kind: "target_aoe", range: 36, radius: 20, power: 6.4, stat: "intelligence", burn: 10, knock: 1.8, snd: "random.explode" } }),
];
// escala das novas (o executor usa o raio do exec; aqui ficam selo, coluna, queda e pré-aviso)
Object.assign(GRAND_SCALE, {
  gsm_flare_circle: G({ r: 13, fall: 0.2, wind: 20, seal: 30, H: 10, fresh: true, anime: "Flare Circle: círculo de chamas (magia elemental de fogo do anime/mod)" }),
  gsm_judgment: G({ r: 15, fall: 0.4, wind: 26, seal: 34, H: 56, fresh: true, anime: "Holy Judgment / colunas de luz do céu (Hinata, Luminus)" }),
  gsm_thunder_storm: G({ r: 24, fall: 0, wind: 22, seal: 30, H: 40, fresh: true, anime: "Thunderstorm (Veldora): mil trovões" }),
  gsm_absolute_zero: G({ r: 16, fall: 0.4, wind: 24, seal: 36, H: 16, fresh: true, anime: "Absolute Zero / Cocytus (gelo supremo)" }),
  gsm_gaia_quake: G({ r: 20, fall: 0.45, wind: 20, seal: 42, H: 12, fresh: true, anime: "Earthquake / Gaia (magia de terra de área)" }),
  gsm_wind_storm: G({ r: 20, fall: 0.2, wind: 20, seal: 40, H: 36, fresh: true, anime: "Storm Blast / tornado (magia de vento)" }),
  gsm_nuclear_flare: G({ r: 20, fall: 0.45, wind: 32, seal: 44, H: 64, fresh: true, anime: "Nuclear Flare / Hell Flare nuclear (magia nuclear)" }),
});

export const GRAND_K0 = 0.85;   // fator da área na maestria 0 (sobe até 1 na maestria 10)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** fator da área real pela maestria (0..10) */
export function grandK(sk, ml = 0) {
  const m = clamp(ml || 0, 0, 10);
  return sk?.exec?.grand ? GRAND_K0 + ((1 - GRAND_K0) * m) / 10 : 1 + 0.01 * m;
}
/** dano pela distância ao centro: 1 no centro, 1 - fall na borda (curva suave) */
export function falloffMult(ex, d, R) {
  const f = ex?.fall ?? 0; if (!(f > 0) || !(R > 0)) return 1;
  return 1 - f * Math.pow(clamp(d / R, 0, 1), 1.5);
}
/** aplica a tabela (idempotente): chamar depois de applyTierArea, com TODAS as habilidades definidas */
export function applyGrandScale(SKILLS) {
  for (const [id, g] of Object.entries(GRAND_SCALE)) {
    const sk = SKILLS[id], ex = sk?.exec; if (!ex || ex.grand) continue;
    ex.before = g.fresh ? null : { radius: ex.radius, width: ex.width, range: ex.range, mana: sk.mana, cd: sk.cd };
    if (g.r != null) ex.radius = g.r;   // valor absoluto (as novas declaram o raio final; não passam pelo multiplicador de tier)
    if (g.w != null) ex.width = g.w;
    if (g.range != null) ex.range = g.range;
    if (g.angle != null) ex.angle = g.angle;
    if (g.pull != null) ex.pull = g.pull;
    if (g.knock != null) ex.knock = g.knock;
    if (g.strikes != null) ex.strikes = g.strikes;
    if (g.strikeR != null) ex.strikeR = g.strikeR;
    if (g.jumpRange != null) ex.jumpRange = g.jumpRange;
    if (g.jumps != null) ex.jumps = g.jumps;
    if (g.mana != null) sk.mana = g.mana;
    if (g.cd != null) sk.cd = g.cd;
    ex.fall = g.fall ?? 0;
    ex.grand = { seal: g.seal ?? 0, H: g.H ?? 0, wind: g.wind ?? 0, meteors: g.meteors ?? 0, gs: !!g.gs };
  }
}

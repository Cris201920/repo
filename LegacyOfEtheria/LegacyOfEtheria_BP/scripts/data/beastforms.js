// data/beastforms.js - 7.x: TRANSFORMAÇÕES DA RAÇA BEASTKIN (a raça de Carrion, o Rei Besta). Executor em systems/beastforms.js.
// Cada forma é uma habilidade ativa (Racial) com custo de mana + stamina, duração e recarga; dá atributos, dano e velocidade fortes enquanto dura.
// body = corpo do jogador durante a forma (propriedade etheria:bform; malha 3D de tools/dmesh/beasts.py, cubos de reserva em tools/beast_species.py).
// depth = profundidade mínima do estágio da raça (0 = Beastkin, 1 = Lobo-Guerreiro/Caçador, 2 = Licantropo/Predador, 3 = Lord Demônio).
export const BEAST_FORMS = {
  beast_form: {
    name: "Forma Fera", short: "Fera", level: 10, depth: 0, mana: 25, stamina: 20, sec: 30, cd: 45, rarity: "rare", col: ["earth", "gold"], body: 1,
    desc: "Desperta o sangue de fera: meio pessoa, meio animal, com pelagem, focinho, presas, garras, orelhas, cauda e pernas de fera (~1,15x). +8 Força, +6 Agilidade, +4 Defesa, +10% de crítico, Velocidade I e Força I por 30s.",
    stats: { strength: 8, agility: 6, defense: 4, crit: 10, critDmg: 10 }, vanilla: [["speed", 0], ["strength", 0]],
    msg: "Forma Fera: os instintos de caça despertam.",
  },
  beast_king: {
    name: "Rei Besta", short: "Rei Besta", level: 40, depth: 1, mana: 45, stamina: 35, sec: 35, cd: 90, rarity: "epic", col: ["gold", "blood"], body: 2,
    desc: "O homem-fera completo, do porte do rei de Eurazania: mais alto e musculoso, presas e garras maiores (~1,35x). +16 Força, +10 Agilidade, +8 Defesa, +6 Vitalidade, 8% de roubo de vida, +30% de dano crítico, Velocidade II, Força II e Resistência I por 35s. Ao ativar, um rugido empurra os inimigos.",
    stats: { strength: 16, agility: 10, defense: 8, vitality: 6, lifesteal: 8, crit: 12, critDmg: 30, atk: 4 }, vanilla: [["speed", 1], ["strength", 1], ["resistance", 0]],
    roar: { radius: 7, power: 1.6, knock: 1.4 },
    msg: "Rei Besta: a majestade de Carrion se manifesta.",
  },
  royal_beast: {
    name: "Besta Real", short: "Besta Real", level: 70, depth: 2, mana: 80, stamina: 50, sec: 40, cd: 150, rarity: "legendary", col: ["blood", "gold"], body: 3,
    desc: "O poder da fera liberado (~1,6x). Leão: a Forma Besta Real de Carrion, rosto humano, cabelo dourado longo, pelo branco e grandes asas de penas, que voam. Lobo e tigre: transformação completa em animal, de quatro patas. +28 Força, +14 Agilidade, +14 Defesa, +10 Vitalidade, 12% de roubo de vida, +50% de dano crítico, Velocidade II, Força III, Resistência II e Regeneração I por 40s. Ao ativar, uma pisada de guerra causa dano e arremessa tudo ao redor.",
    stats: { strength: 28, agility: 14, defense: 14, vitality: 10, lifesteal: 12, crit: 15, critDmg: 50, atk: 10, res_physical: 15 }, vanilla: [["speed", 1], ["strength", 2], ["resistance", 1], ["regeneration", 0]],
    roar: { radius: 9, power: 3.2, knock: 2.0 },
    msg: "Besta Real: o rei das feras libera todo o seu poder.",
  },
};
export const BEAST_FORM_IDS = Object.keys(BEAST_FORMS);

// 10.x: ESPÉCIE da fera pela linhagem da raça (propriedade etheria:bsp -> modelos de tools/beast_species.py, mesmo esqueleto para todas).
// híbrida = Forma Fera · completa = Rei Besta · desperta = Besta Real · evoluída = peças extras no estágio 3+ / Lorde (etheria:tier/lord).
export const BEAST_SPECIES = {
  leao: { n: 0, name: "Leão (Carrion, o Rei Besta)", short: "Leão", col: ["gold", "ember"], rgb: [[1, 0.78, 0.3], [1, 0.42, 0.12]], roar: "mob.ravager.roar", growl: "mob.ravager.stun", pitch: 1,
    forms: { beast_form: "Homem-leão de juba curta e traje preto e dourado", beast_king: "Rei leão: juba cheia, ombreira de três peças no ombro direito e braçadeiras",
      royal_beast: "Forma Besta Real de Carrion: cabelo dourado espetado e longo, tiara, marcas no rosto, pelo branco nos braços e asas brancas e marrons" } },
  lobo: { n: 1, name: "Lobo (linhagem de Grucius)", short: "Lobo", col: ["white", "mana"], rgb: [[0.72, 0.78, 0.88], [0.9, 0.95, 1]], roar: "mob.wolf.growl", growl: "mob.wolf.growl", pitch: 0.7,
    forms: { beast_form: "Lobisomem de pelo cinza, cabeça de lobo e calça preta rasgada", beast_king: "Lobisomem alfa: maior, gola espessa, garras longas",
      royal_beast: "Lobo cinza gigante, de quatro patas" } },
  tigre: { n: 2, name: "Tigre branco (linhagem de Suphia)", short: "Tigre", col: ["white", "mana"], rgb: [[0.92, 0.96, 1], [0.4, 0.7, 1]], roar: "mob.polarbear.warning", growl: "mob.cat.hiss", pitch: 0.8,
    forms: { beast_form: "Tigre branco em pé: listras pretas, olhos azuis, saia preta e cauda longa", beast_king: "Tigre branco de guerra: maior e mais musculoso",
      royal_beast: "Tigre branco gigante, de quatro patas" } },
};
export const SPECIES_IDS = Object.keys(BEAST_SPECIES);
/** espécie pela linhagem do estágio: Lobo-Guerreiro/Licantropo = lobo, Caçador/Predador = tigre, Beastkin (Carrion) = leão; Lorde mantém a linhagem. */
export function speciesOfStage(stage) {
  const s = String(stage ?? "").replace(/_ld$/, "");
  if (/^beastkin_\da$/.test(s)) return "lobo";
  if (/^beastkin_\db$/.test(s)) return "tigre";
  return "leao";
}
/** fera do jogador: a escolhida no menu (d.beastSp) ou, sem escolha, a da linhagem da raça */
export const speciesOf = (d) => (d?.beastSp && BEAST_SPECIES[d.beastSp] ? d.beastSp : speciesOfStage(d?.raceStage));
// Transições (propriedade etheria:btr): duração e instante da MANIFESTAÇÃO DE PODER (s) — os MESMOS de tools/dmesh/beast_anim.py e tools/beast_species.py (TR).
export const BEAST_TR = {
  grow: { n: 1, dur: 2.6, peak: 1.9 },   // humanoide -> forma (orelhas/garras -> focinho/presas/cauda -> juba/chifres)
  up: { n: 2, dur: 2.2, peak: 1.5 },     // híbrida -> completa (forma ativa evolui)
  back: { n: 3, dur: 1.3, peak: 0 },     // retorno voluntário à forma humana
  evo: { n: 4, dur: 3.2, peak: 2.4 },    // evolução de forma (a raça evoluiu)
  wake: { n: 5, dur: 3.4, peak: 2.2 },   // despertar de poder (Besta Real)
  tired: { n: 6, dur: 1.6, peak: 0 },    // retorno exausto (fim do tempo)
};

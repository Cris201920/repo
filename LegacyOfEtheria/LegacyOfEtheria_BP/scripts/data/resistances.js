// data/resistances.js - 8.31: AS 44 RESISTÊNCIAS E ANULAÇÕES do Tensura (22 tipos x 2 graus), com os nomes do guia do mod.
// Regra do guia: "Com uma resistência, só machuca o golpe maior que metade da sua vida atual, e ainda assim pela metade.
// Uma anulação zera aquele tipo de dano. Aprende-se apanhando: cada golpe com o dano mínimo vale 1 ponto."
// Níveis do guia: Fácil 5 de dano / 350 pontos, Média 15 / 500, Difícil 20 / 700. No Bedrock o fogo, o veneno e o frio batem 1 por vez, então
// o dano mínimo vale 2/5 do original e os pontos 1/5 (mesma proporção entre os níveis); golpe mais fraco que o mínimo soma a fração.
// A anulação (no mod só vem por raça, habilidade ou domínio) sai aqui ao juntar mais NULL_MULT x os pontos já com a resistência.
export const RES_LEVELS = { easy: { name: "Fácil", dmg: 2, pts: 70 }, mid: { name: "Média", dmg: 6, pts: 100 }, hard: { name: "Difícil", dmg: 8, pts: 140 } };
export const NULL_MULT = 3;
export const HIGH_RANK = 6;   // classe S ou maior (power.js): "EP para reduzir resistências": a anulação vale como resistência e a resistência só corta metade

const R = (name, nul, lv, col, src) => ({ name, nul, lv, col, src });
export const RESIST = {
  corrosion:   R("Resistência à Corrosão", "Anulação de Corrosão", "easy", "§2", "ácido, degeneração e deterioração"),
  poison:      R("Resistência a Veneno", "Anulação de Veneno", "easy", "§a", "veneno (aranhas, Taratects, bruxas)"),
  paralysis:   R("Resistência à Paralisia", "Anulação de Paralisia", "easy", "§e", "atordoamento e paralisia"),
  cold:        R("Resistência ao Frio", "Anulação de Frio", "mid", "§b", "neve fofa, gelo, Velzard"),
  heat:        R("Resistência contra Calor", "Anulação contra Calor", "mid", "§6", "lava, magma e fogueiras"),
  dark:        R("Resistência a Ataques de Escuridão", "Anulação de Ataques de Escuridão", "mid", "§5", "magias sombrias, demônios e o efeito Wither"),
  earth:       R("Resistência a Ataques de Terra", "Anulação de Ataques de Terra", "mid", "§6", "blocos caindo, estalactites, golens"),
  fire:        R("Resistência contra Ataques de Fogo", "Anulação contra Ataques de Fogo", "mid", "§c", "fogo e magias de fogo"),
  light:       R("Resistência contra Ataques de Luz", "Anulação contra Ataques de Luz", "mid", "§e", "magias solares e de luz"),
  space:       R("Resistência a Ataque Espacial", "Anulação de Ataque Espacial", "mid", "§d", "vazio e cortes dimensionais"),
  water:       R("Resistência a Ataque Aquático", "Anulação de Ataque Aquático", "mid", "§9", "afogamento e magias de água"),
  wind:        R("Resistência a Ataque de Vento", "Anulação de Ataque de Vento", "mid", "§f", "lâminas e tornados de vento"),
  gravity:     R("Resistência contra Ataques de Gravidade", "Anulação contra Ataques de Gravidade", "mid", "§8", "quedas e magias de gravidade"),
  holy:        R("Resistência contra Ataques Sagrados", "Anulação contra Ataques Sagrados", "mid", "§e", "anjos, cavaleiros sagrados e magia sagrada"),
  electricity: R("Resistência à Eletricidade", "Anulação contra Eletricidade", "mid", "§b", "raios e magias elétricas, Veldora"),
  pain:        R("Resistência à Dor", "Anulação da Dor", "mid", "§7", "espinhos, cactos, fome e sufocamento"),
  thermal:     R("Resistência a Flutuação Térmica", "Anulação de Flutuação Térmica", "mid", "§6", "lava, magma e neve fofa (calor e frio extremos)"),
  physical:    R("Resistência a Ataques Físicos", "Anulação de Ataque Físico", "hard", "§f", "socos, garras, espadas e explosões"),
  spiritual:   R("Resistência a Ataque Espiritual", "Anulação de Ataque Espiritual", "hard", "§d", "espíritos, demônios e magia de sangue"),
  abnormal:    R("Resistência a Condição Anormal", "Anulação de Condição Anormal", "hard", "§2", "fraqueza, medo, letargia, sangramento, Wither"),
  magic:       R("Resistência contra Magia", "Anulação contra Magia", "hard", "§9", "poções de dano e qualquer magia"),
  pierce:      R("Resistência à Perfuração", "Anulação de Perfuração", "mid", "§7", "flechas, tridentes e estalactites"),
};
export const RES_IDS = Object.keys(RESIST);

// causa do dano do jogo -> tipos. O 1º aprende o ponto inteiro, os outros metade; QUALQUER um deles protege.
export const CAUSE_RES = {
  fire: ["fire", "heat"], fireTick: ["fire", "heat"], campfire: ["heat", "thermal", "fire"], soulCampfire: ["heat", "thermal", "fire"], magma: ["heat", "thermal", "fire"], lava: ["heat", "thermal", "fire"],
  freezing: ["cold", "thermal"], temperature: ["heat", "thermal"], lightning: ["electricity"], magic: ["magic"], wither: ["abnormal", "dark"],
  projectile: ["pierce", "physical"], stalactite: ["earth", "pierce"], stalagmite: ["earth", "pierce"], fallingBlock: ["earth", "physical"], anvil: ["earth", "physical"],
  entityAttack: ["physical"], ramAttack: ["physical"], maceSmash: ["physical"], charging: ["physical"], blockExplosion: ["physical", "heat"], entityExplosion: ["physical", "heat"],
  thorns: ["pain", "physical"], contact: ["pain"], starve: ["pain"], suffocation: ["pain", "earth"], sonicBoom: ["magic", "physical"], fireworks: ["magic", "physical"],
  fall: ["gravity"], flyIntoWall: ["gravity", "physical"], drowning: ["water"], void: ["space"],
};
// elemento da habilidade -> tipos (magias somam "magic")
export const ELEM_RES = { fire: ["fire", "heat"], ice: ["cold"], lightning: ["electricity"], wind: ["wind"], water: ["water"], earth: ["earth"], light: ["holy", "light"], void: ["space"],
  shadow: ["dark"], blood: ["spiritual"], arcane: ["magic"], physical: ["physical"] };
export const BYID_RES = [[/grav/, ["gravity"]], [/solar|sun|light_/, ["light"]], [/poison|venom|noxious/, ["poison"]], [/acid|corro|degenerat|decay/, ["corrosion"]], [/soul|spirit|megiddo|disinteg/, ["spiritual"]],
  [/curse|necro|undead|dark/, ["dark"]], [/black_lightning|black_thunder/, ["electricity", "dark"]], [/black_flame|hellflame|hellfire/, ["fire", "dark"]], [/pierc|spear|lance|arrow|shot/, null]];
// debuff do addon -> tipos que encurtam (resistência) ou impedem (anulação) o efeito
export const DEBUFF_RES = { poison: ["poison"], paralyze: ["paralysis"], stun: ["paralysis"], burn: ["fire", "heat"], chill: ["cold", "thermal"], degenerate: ["corrosion"], bleed: ["abnormal", "pierce"],
  weak: ["abnormal"], fear: ["abnormal", "spiritual"], sloth: ["abnormal"], mark: [], curse: ["abnormal", "dark"], sleep: ["abnormal", "paralysis"], confuse: ["abnormal"], blind: ["abnormal"], corrosion: ["corrosion"], silence: ["abnormal"], burden: ["gravity"] };
// habilidade de criatura/chefe -> tipos (o golpe comum continua físico)
export const MOB_RES = [
  [/veldora|storm|tempest|thunder|lightning|bolt/, ["electricity", "wind"]], [/velzard|frost|ice|gelo|snow|stray/, ["cold"]], [/velgrynd|flame|fire|ifrit|salamander|ember|carmim|blaze|magma/, ["fire", "heat"]],
  [/angel|michael|feldway|luminous|holy|god_of_light|heaven|hinata|liberator/, ["holy", "light"]], [/spirit_water|tide|megalodon|charybdis|landfish|drowned|guardian/, ["water"]], [/spirit_wind|bat|phantom|breeze/, ["wind"]],
  [/golem|earth|beretta|colossus|lizard|armorsaurus/, ["earth"]], [/poison|taratect|spider|moth|centipede|serpent|witch/, ["poison"]], [/void|veldanava|chronoa|plotter|enderman|shulker/, ["space"]],
  [/demon|imp|diablo|testarossa|ultima|carrera|guy_crimson|rain|misery|dark|night|vampire|wither|lord/, ["dark", "spiritual"]], [/milim|orc_disaster|carrion/, ["gravity", "physical"]], [/spirit|wisp|ghost|soul/, ["spiritual"]],
];
// resistências que vêm com a raça (guia): etapas do addon equivalentes às do mod. v: 1 = resistência, 2 = anulação
const METAL = { physical: 1, cold: 1, corrosion: 1, dark: 1, earth: 1, electricity: 1, gravity: 1, heat: 1, light: 1, space: 1, water: 1, wind: 1 };
export const RACE_RES = {
  slime: (n, ld) => (ld ? { ...METAL, physical: 2, magic: 1, spiritual: 1 } : n >= 2 ? METAL : null),                    // Slime Metálico / Slime Demoníaco
  undead: (n) => ({ ...(n >= 1 ? { pain: 2 } : {}), ...(n >= 2 ? { physical: 1 } : {}) }),                               // Espectro -> Esqueleto Espiritual
  demon: () => ({ magic: 1 }), lizardman: (n, ld, st) => (/^lizard_[34]/.test(st) ? { magic: 1 } : null),                // Demônios / Dragonewt em diante
  dragonoid: (n) => (n >= 1 ? { magic: 1 } : null),
};

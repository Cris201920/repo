// data/demons.js - 10.x: DEMÔNIOS (daemons) para o ritual de invocação (systems/demonsummon.js).
// Base: docs/tensura_pesquisa.md §5-6. Hierarquia e Primordiais vêm de MEMÓRIA / resumos de busca, não de leitura da wiki:
//  - ranks Lesser -> Greater -> Arch Demon -> Primordial: (memória); requisitos/custos/chances abaixo são PROVISÓRIOS (escolha de jogo).
//  - Primordiais por cor: Rouge = Guy Crimson, Noir = Diablo, Blanc = Testarossa, Violet = Ultima, Jaune = Carrera, Bleu = Rain [incerto: a
//    alocação cor <-> nome varia entre as fontes resumidas], Vert = Misery [incerto: alguns textos citam outro nome].
// Entidades: reaproveita as do addon (não há modelo novo). mob = corpo usado no ritual; boss = chefe chamado quando o ritual primordial falha.

export const DEMON_RANKS = {
  lesser: {
    id: "lesser", name: "Demônio Menor", color: "§7", minLevel: 10, mana: 40, channelSec: 6, failChance: 0.10, allySec: 180,
    mob: "etheria:imp", circle: "shadow", ring: 3.2,
    offerings: [["etheria:demonite_shard", 1], ["minecraft:bone", 4]],
    names: ["Diabrete", "Sombra Menor", "Servo do Abismo"],
    bargains: ["servant", "power", "item"],
  },
  greater: {
    id: "greater", name: "Demônio Maior", color: "§c", minLevel: 30, mana: 90, channelSec: 9, failChance: 0.18, allySec: 300,
    mob: "etheria:tt_ifrit_clone", circle: "blood", ring: 4.2,
    offerings: [["etheria:demonite_shard", 3], ["minecraft:emerald", 2], ["minecraft:bone", 8]],
    names: ["Demônio Maior", "Cavaleiro do Abismo", "Arauto Rubro"],
    bargains: ["servant", "power", "item", "skill"], skill: "dark_flare",
  },
  arch: {
    id: "arch", name: "Arquidemônio", color: "§5", minLevel: 50, mana: 180, channelSec: 12, failChance: 0.25, allySec: 420,
    mob: "etheria:tt_shizue_ifrit", circle: "void", ring: 5.2,
    offerings: [["etheria:demonite_shard", 8], ["minecraft:diamond", 2], ["minecraft:blaze_rod", 4]],
    names: ["Arquidemônio", "Conde do Abismo", "Duque Sombrio"],
    bargains: ["servant", "power", "skill", "name"], skill: "hell_gate",
  },
  primordial: {
    id: "primordial", name: "Primordial", color: "§4", minLevel: 75, mana: 400, channelSec: 15, failChance: 0.35, allySec: 600,
    mob: "etheria:tt_shizue_ifrit", circle: "devour", ring: 6.5,
    offerings: [["etheria:demonite_shard", 20], ["minecraft:nether_star", 1], ["minecraft:diamond", 6]],
    names: [], bargains: ["servant", "power", "skill", "name"], skill: "dimension_cut",
    needArchPact: true,   // "ritual maior": só depois de um pacto com Arquidemônio (ou de derrotar um Primordial)
  },
};
export const RANK_ORDER = ["lesser", "greater", "arch", "primordial"];

/** os 7 Primordiais (cores = (memória)/[incerto], ver cabeçalho). boss = entidade do addon chamada como chefe na falha. */
export const PRIMORDIALS = {
  rouge: { name: "Rouge", title: "Primordial Vermelho", canon: "Guy Crimson", color: "§c", boss: "etheria:guy_crimson", col: "blood" },
  noir: { name: "Noir", title: "Primordial Negro", canon: "Diablo", color: "§8", boss: "etheria:diablo", col: "shadow" },
  blanc: { name: "Blanc", title: "Primordial Branco", canon: "Testarossa", color: "§f", boss: "etheria:testarossa", col: "white" },
  violet: { name: "Violet", title: "Primordial Violeta", canon: "Ultima", color: "§d", boss: "etheria:ultima", col: "violet" },
  jaune: { name: "Jaune", title: "Primordial Amarelo", canon: "Carrera", color: "§e", boss: "etheria:carrera", col: "gold" },
  bleu: { name: "Bleu", title: "Primordial Azul", canon: "Rain [incerto]", color: "§9", boss: "etheria:rain", col: "water" },
  vert: { name: "Vert", title: "Primordial Verde", canon: "Misery [incerto]", color: "§a", boss: null, col: "green" },
};

/** contratos possíveis. price/reward são aplicados em systems/demonsummon.js. Valores por rank = PROVISÓRIOS. */
export const BARGAINS = {
  servant: { name: "Servo temporário", desc: (r) => `O demônio luta ao seu lado por ${Math.round(r.allySec / 60)} min.`, price: "coins", coins: { lesser: 150, greater: 600, arch: 2000, primordial: 6000 } },
  power: { name: "Poder emprestado", desc: () => "+Força, +Inteligência e +Defesa por 10 min.", price: "hp", hp: { lesser: 6, greater: 10, arch: 16, primordial: 24 }, sec: 600,
    stats: { lesser: 4, greater: 7, arch: 11, primordial: 16 } },
  item: { name: "Tesouro do abismo", desc: () => "Fragmentos de Demonite e cristais de mana.", price: "hp", hp: { lesser: 4, greater: 8, arch: 12, primordial: 16 }, sec: 300,
    items: { lesser: [["etheria:demonite_shard", 2], ["etheria:mana_crystal", 1]], greater: [["etheria:demonite_shard", 5], ["etheria:mana_crystal", 3]],
      arch: [["etheria:demonite_shard", 10], ["etheria:mana_crystal", 6]], primordial: [["etheria:demonite_shard", 20], ["etheria:mana_crystal", 10]] } },
  skill: { name: "Conhecimento proibido", desc: (r) => `Ensina uma magia demoníaca (${r.skill}).`, price: "item", item: ["etheria:demonite_shard", { greater: 4, arch: 8, primordial: 16 }] },
  name: { name: "Dar um NOME", desc: () => "O demônio aceita um nome: vira aliado PERMANENTE e evolui (custo e esgotamento da Nomeação).", price: "naming" },
};

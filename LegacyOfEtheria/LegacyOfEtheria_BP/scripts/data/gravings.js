// data/gravings.js - 8.31: GRAU DO EQUIPAMENTO (Único 50.000 EP, Lendário 250.000, Divino 1.000.000) e as 34 GRAVAÇÕES do guia do Tensura.
// Chances ao subir de grau, sorteios por raridade, 3% de maldição, etapas de EP (18.000 / 52.000 / 225.000 / 750.000): valores do guia.
// O bônus por etapa é METADE do guia (lá +7/+13/+15/+29 de ataque), porque as armas do addon vão de 6 a 33 de ataque e as do mod de 6 a 80.
export const GRADES = [
  { id: "comum", name: "", col: "§7", ep: 0 },
  { id: "unico", name: "Único", col: "§b", ep: 50000, roll: [["epic", 0.05], ["rare", 0.15], ["uncommon", 0.30]] },
  { id: "lendario", name: "Lendário", col: "§6", ep: 250000, roll: [["epic", 0.20], ["rare", 0.40]] },
  { id: "divino", name: "Divino", col: "§d", ep: 1000000, roll: [["epic", 0.40]] },
];
export const CURSE_CHANCE = 0.03, TRANSCEND_EP = 500000;
export const START_EP = { common: 2500, uncommon: 6000, rare: 18000, epic: 45000, legendary: 60000, mythic: 70000, divine: 250000 };
export const STAGES = [18000, 52000, 225000, 750000];
export const STAGE_ATK = [4, 7, 8, 15], STAGE_DEF = [1, 3, 2, 4], STAGE_HP = [2, 4, 4, 8];
export const EP_PER_HP = 8, EP_KILL_MAX = 60000;       // cada abate: vida máxima do alvo x 8 (armadura e acessório ganham metade)

// slot: w = armas e ferramentas | a = armaduras | s = cajados e grimórios | h = elmos | any = itens com durabilidade
// pool: common / uncommon / rare / epic / curse / bless (bênçãos: só por Pedra da Bênção no menu) / born (herança, de fábrica)
const G = (name, slot, max, pool, desc, o = {}) => ({ name, slot, max, pool: [].concat(pool), desc, ...o });
export const GRAVINGS = {
  // comuns
  swift: G("Ágil", "w", 1, "common", "Mais dano, alcance e velocidade de ataque.", { stats: { atk: 4, agility: 6 }, vanilla: "haste" }),
  crushing: G("Esmagamento", "w", 1, "common", "Muito mais dano, à custa da durabilidade.", { stats: { atk: 9 } }),
  sturdy: G("Robusto", "any", 1, "common", "Mais dano ou defesa; o item não se desgasta.", { stats: { atk: 3 }, astats: { defense: 3 } }),
  // incomuns
  magicule_absorption: G("Absorção de Magículas", "a", 2, ["uncommon", "rare"], "Absorve mais magículas do ambiente.", { stats: { manaRegen: 14 } }),
  magic_weapon: G("Arma Mágica", "w", 1, "uncommon", "Cada golpe soma 20% de dano mágico.", { hit: { k: 0.2, types: ["magic"], el: "arcane" } }),
  holy_weapon: G("Arma Sagrada", "w", 1, "uncommon", "Cada golpe soma 15% de dano sagrado (30% em demônios e mortos-vivos).", { hit: { k: 0.15, types: ["holy"], el: "light", evil: 2 } }),
  magic_capacity: G("Capacidade Mágica", "s", 3, ["uncommon", "rare", "epic"], "O cajado ou grimório guarda mais magia.", { stats: { mana: 40, manaCost: 3 } }),
  slotting: G("Inserção", "w", 3, ["uncommon", "rare", "epic"], "Aceita núcleos elementais (um por nível)."),
  severance_protection: G("Proteção Contra Ruptura", "a", 1, "uncommon", "Cortes de Separação não prendem a sua vida.", { ward: "severance" }),
  elemental_resistance: G("Resistência Elemental", "a", 2, ["uncommon", "epic"], "Reduz o dano de elementos em cada peça.", { stats: { res_fire: 5, res_ice: 5, res_lightning: 5, res_water: 5, res_wind: 5, res_earth: 5 } }),
  breathing_support: G("Suporte respiratório", "h", 1, "uncommon", "Impede a perda de ar debaixo d'água.", { vanilla: "water_breathing" }),
  // raras
  elemental_boost: G("Impulso Elemental", "a", 1, "rare", "Mais dano elemental em cada peça.", { stats: { fire: 5, ice: 5, lightning: 5, wind: 5, water: 5, earth: 5 } }),
  barrier_piercing: G("Perfuração de Barreira", "w", 2, "rare", "Rompe qualquer barreira que a arma tocar."),
  energy_protection: G("Proteção de Energia", "a", 1, "rare", "Reduz a energia roubada de você.", { stats: { mana: 30 }, ward: "energy" }),
  magic_protection: G("Proteção Mágica", "a", 1, ["rare", "epic"], "Reduz o dano mágico em cada peça.", { stats: { res_magic: 7 } }),
  energy_steal: G("Roubo de Energia", "w", 1, "rare", "Drena um pouco do EP do alvo para a arma e mana para você."),
  // épicas
  soul_eater: G("Devorador de Almas", "w", 1, "epic", "Cada golpe soma 25% de dano espiritual.", { hit: { k: 0.25, types: ["spiritual"], el: "shadow" } }),
  intangibility: G("Intangibilidade", "w", 1, "epic", "Ignora armaduras e escudos dos inimigos."),
  spiritual_protection: G("Proteção Espiritual", "a", 1, "epic", "Reduz o dano espiritual.", { stats: { res_spiritual: 12, res_shadow: 6 } }),
  severance: G("Separação", "w", 1, "epic", "O corte não pode ser curado por 10 s."),
  // bênçãos
  restoration: G("Bênção da Restauração", "any", 1, "bless", "O item se conserta sozinho, gastando EP."),
  transcendence: G("Bênção da Transcendência", "any", 1, "bless", "O item ganha outra gravação a cada 500.000 EP."),
  vitality: G("Bênção da Vitalidade", "any", 3, "bless", "Cura você e quem está por perto; defesa e resistência mágica altas.", { stats: { res_magic: 6, defense: 4 } }),
  growth: G("Bênção do Crescimento", "any", 1, "bless", "Dobra a energia que o item ganha."),
  vigor: G("Bênção do Vigor", "any", 1, "bless", "Mais energia para o item e para você.", { stats: { xp: 10, manaRegen: 10 } }),
  // maldições
  stagnation: G("Maldição da Estagnação", "any", 1, "curse", "Interrompe a evolução do item."),
  lethargy: G("Maldição da Letargia", "any", 1, "curse", "O item e você ganham menos energia.", { stats: { xp: -15, manaRegen: -15 } }),
  ruination: G("Maldição da Ruína", "any", 1, "curse", "O item não gera energia e consome o XP que você obtém.", { stats: { xp: -1000 } }),
  enervation: G("Maldição do Enfraquecimento", "any", 3, "curse", "Drena a sua vida e a de quem está por perto em troca de defesa.", { stats: { res_magic: 10, defense: 7 } }),
  sealing: G("Maldição do Selamento", "any", 1, "curse", "Nenhuma gravação pode ser posta ou tirada."),
  // herança (de fábrica)
  dead_end_rainbow: G("Dead End Rainbow", "w", 1, "born", "O sétimo golpe no mesmo alvo zera a vida espiritual dele."),
  magic_interference: G("Interferência Mágica", "any", 1, "born", "Enfraquece a magia dos outros e fura parte das barreiras.", { stats: { res_magic: 12 } }),
  holy_coat: G("Manto Sagrado", "any", 2, "born", "Multiplica o dano contra monstros."),
  tsukumogami: G("Tsukumogami", "any", 1, "born", "Só o dono usa todo o potencial da arma."),
};
export const RAR_COL = { common: "§f", uncommon: "§a", rare: "§9", epic: "§5", curse: "§c", bless: "§e", born: "§6" };
export const POOL_NAME = { common: "Comum", uncommon: "Incomum", rare: "Rara", epic: "Épica", curse: "Maldição", bless: "Bênção", born: "Herança" };
export const gravCol = (id) => RAR_COL[GRAVINGS[id].pool[0]];
// de fábrica: os equivalentes no addon dos itens do guia
export const FACTORY = {
  "etheria:tt_dead_end_rainbow": { dead_end_rainbow: 1, intangibility: 1 }, "etheria:tt_sword_of_tempest": { magic_interference: 1 },
  "etheria:rimuru_katana": { magic_interference: 1 }, "etheria:rimuru_sword": { magic_interference: 1 }, "etheria:sea_dragons_trident": { barrier_piercing: 2, holy_coat: 2, severance: 1 },
  "etheria:re_sword_10": { holy_coat: 1 }, "etheria:celestial_blade": { holy_coat: 2 }, "etheria:archangel_lance": { holy_coat: 2 }, "etheria:kusanagi": { tsukumogami: 1 }, "etheria:yamato": { tsukumogami: 1 },
};
// núcleos da Inserção (materiais que já existem no addon)
export const CORES = {
  earth: { item: "etheria:earth_core", name: "Terra", col: "§6", stats: { earth: 18 }, fx: "slow" }, ice: { item: "etheria:frost_core", name: "Gelo", col: "§b", stats: { ice: 18 }, fx: "chill" },
  lightning: { item: "etheria:storm_core", name: "Tempestade", col: "§e", stats: { lightning: 18 }, fx: "arc" }, void: { item: "etheria:void_fragment", name: "Espaço", col: "§5", stats: { void: 18 }, fx: "pull" },
  light: { item: "etheria:celestial_crystal", name: "Luz", col: "§f", stats: { light: 18 }, fx: "heal" }, fire: { item: "etheria:demonite_shard", name: "Fogo", col: "§c", stats: { fire: 18 }, fx: "burn" },
};
// gravar no menu: grau mínimo do item, moedas e materiais por raridade
export const INSCRIBE = {
  common: { grade: 0, coins: 800, mats: [["etheria:mana_crystal", 4]] }, uncommon: { grade: 1, coins: 2500, mats: [["etheria:arcane_ingot", 4]] },
  rare: { grade: 2, coins: 7000, mats: [["etheria:demonite_shard", 6]] }, epic: { grade: 3, coins: 18000, mats: [["etheria:void_fragment", 4], ["etheria:celestial_crystal", 4]] },
  bless: { grade: 1, coins: 9000, mats: [["etheria:evolution_core", 1]] },
};
export const REMOVE = { coins: 1500, curse: { coins: 5000, mats: [["etheria:celestial_crystal", 3]] } };
export const slotsOf = (grade, grav) => 2 + grade + (grav?.transcendence ? 1 : 0);

// data/tomes.js - 8.31: TOMOS MÁGICOS e MANUAL DE ESPÍRITO DE LUTA (guia do Tensura: Reincarnated: "O que vem em cada tomo e manual").
// Cada item sorteia UMA magia/arte da própria lista, entre as que o jogador ainda não tem e já alcança pelo nível. Ensina sem gastar pontos e sem exigir pré-requisito.
// Listas = as do guia, na ordem baixo > médio > alto/superior (só as magias que existem no addon). O épico não tem lista de venda no guia: leva as que só saem nas Torres de Mago.
import { ITEMS } from "./items.gen.js";

export const TOME_AHEAD = 5;   // o tomo ensina até N níveis antes do que o menu de aprender exige
const T = (id, name, short, rarity, price, sell, col, weight, pool, desc) => ({ id: "etheria:" + id, name, short, rarity, price, sell, col, weight, pool, desc });
export const TOMES = [
  T("magic_tome_basic", "Tomo Mágico Básico", "básico", "uncommon", 1500, 300, "§a", 59,
    ["water_surge", "mg_wind_gust", "mg_earth_wall", "mg_fire_wall", "mg_earth_jail", "mg_fire_lance", "mg_wind_protection", "mg_mud_hand", "mg_airflow_shut", "mg_sleep_mist",
      "fireball", "mg_stone_shot", "water_prison", "mg_acid_shell", "mg_fire_storm", "mg_tornado_blade", "mg_mud_spears"], "Fogo, água, terra e vento."),
  T("magic_tome_adv", "Tomo Mágico Avançado", "avançado", "rare", 3200, 640, "§9", 25,
    ["ice_lance", "mg_lighten", "mg_grav_burden", "mg_float", "mg_thunder_lance", "mg_ice_wall", "mg_icicle_rain", "mg_gate", "space_travel",
      "mg_thunder", "mg_icicle_spear", "mg_thunder_orb", "mg_ice_breaker", "dimension_cut", "gsm_thunder_storm"], "Gelo, raio, gravidade e espaço."),
  T("magic_tome_rare", "Tomo Mágico Raro", "raro", "epic", 4500, 900, "§5", 8,
    ["heal", "mg_healthcare", "mg_flight", "barrier", "mg_reinforcement", "mg_agility", "mg_strength", "mg_protection", "mg_antidote", "mg_confusion", "mg_invisible", "mg_healing_rain", "multi_barrier", "mg_full_recovery"],
    "Cura, reforço, barreiras e ilusão."),
  T("magic_tome_epic", "Tomo Mágico Épico", "épico", "legendary", 0, 2500, "§6", 3,
    ["mg_lesser_undead", "mg_curse", "mg_dominate", "mg_anti_shock", "mg_greater_undead", "mg_mental_crush", "mg_explosion", "mg_anti_magic", "mg_hypnos", "mg_curse_bind", "mg_chain_explosion"],
    "Magias proibidas das Torres de Mago: explosão, mente, maldição e campos anulares."),
  T("battlewill_manual", "Manual de Espírito de Luta", "de luta", "rare", 2200, 440, "§6", 0,
    ["bw_aura_sword", "bw_instant_move", "bw_violent_break", "bw_aura_slash", "bw_formhide", "bw_earthshatter_kick", "bw_magic_bullet", "bw_aura_shield", "bw_air_flight", "bw_battlewill", "bw_diamond_path"],
    "Artes de luta com aura (gastam stamina)."),
];
export const TOME_BY_ID = Object.fromEntries(TOMES.map((t) => [t.id, t]));
for (const t of TOMES) ITEMS[t.id] ??= { id: t.id, name: t.name, rarity: t.rarity, kind: "consumable", use: { tome: true }, desc: t.desc, ...(t.price ? { price: t.price } : {}), sell: t.sell };
// sorteio dos baús: as mesmas proporções das Torres de Mago do guia (59 / 25 / 8 / 3; os 4% do Tomo Desvinculado viram "nada")
export const TOME_LOOT = {
  torre: { rolls: [1, 3], chance: 1, w: { magic_tome_basic: 59, magic_tome_adv: 25, magic_tome_rare: 8, magic_tome_epic: 3, "": 4 } },
  1: { rolls: [1, 1], chance: 0.05, w: { magic_tome_basic: 3, battlewill_manual: 1 } },
  2: { rolls: [1, 1], chance: 0.17, w: { magic_tome_basic: 6, magic_tome_adv: 2, battlewill_manual: 4 } },
  3: { rolls: [1, 1], chance: 0.4, w: { magic_tome_basic: 20, magic_tome_adv: 15, magic_tome_rare: 8, magic_tome_epic: 2, battlewill_manual: 8 } },
};

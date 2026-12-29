// config.js - Constantes e balanceamento (edite aqui, sem mexer na lógica)
export const BUILD_PROFILE = "quality"; // o build troca para "performance" na versão leve
export const VERSION = "8.31.1";
export const PROP_KEY = "etheria:data";
export const WORLD_RANK_KEY = "etheria:ranking";
export const DATA_VERSION = 3;          // v3: hotbar de habilidades (loadout, instâncias, recargas salvas)

export const MAX_LEVEL = 100;
export const ATTR_POINTS_PER_LEVEL = 3;
export const SKILL_POINT_EVERY = 2;       // 1 ponto de habilidade a cada N níveis
export const SAVE_INTERVAL_TICKS = 100;   // salva só jogadores "sujos"
export const MASTER_TICK = 20;            // laço principal: HUD, regen, buffs (1x por segundo)
export const MENU_ITEM = "minecraft:clock";
export const ADMIN_TAG = "etheria_admin";
export const ALLY_TAG = "etheria_ally";
export const MAX_SLOTS = 9;               // máximo de habilidades equipadas (cada uma vira um item físico no inventário)
export const HOTBAR_SIZE = 9;             // slots da hotbar do Minecraft
export const INV_SIZE = 36;               // slots do inventário do jogador (0-8 hotbar, 9-35 mochila)
export const AUTO_EQUIP = 4;              // ao aprender, equipa sozinha até N habilidades (o resto fica desbloqueado; equipe pelo menu)

// ---------------------------------------------------------------- Hotbar de habilidades (itens)
export const SKILLBAR = {
  itemPrefix: "etheria:sk_",              // etheria:sk_<id da habilidade>
  cdPrefix: "etheria_cd_",                // categoria de recarga nativa (1 por habilidade) -> animação de recarga no slot
  sidKey: "etheria:sid",                  // propriedade dinâmica: id único da instância (anti-duplicação)
  sigKey: "etheria:sig",                  // propriedade dinâmica: assinatura do texto (lore) para só atualizar quando mudar
  syncTicks: 40,                          // varredura de conferência do inventário (2 s)
  pollTicks: 2,                           // detecção de troca de slot (não existe evento nativo)
  useDebounce: 3,                         // ticks mínimos entre dois usos do mesmo jogador
  noResourceCooldown: 30,                 // ticks entre avisos de "Recursos insuficientes."
  sageVoiceGap: 300,                      // ticks mínimos entre falas do Sábio por falta de recurso
  special: ["Única", "Ultimate", "Manas"],// categorias que anunciam o uso por padrão
  defaults: { announce: false, selectSound: true, selectInfo: true, blockInteract: true, strip: true, staged: true },
};

export const ATTRIBUTES = {
  strength:     { label: "Força" },
  defense:      { label: "Defesa" },
  intelligence: { label: "Inteligência" },
  agility:      { label: "Agilidade" },
  vitality:     { label: "Vitalidade" },
};
export const STAT_LABELS = {
  atk: "Ataque", strength: "Força", defense: "Defesa", intelligence: "Inteligência", agility: "Agilidade", vitality: "Vitalidade",
  crit: "Crítico %", critDmg: "Dano crítico %", lifesteal: "Roubo de vida %", manaRegen: "Regen. mana %", manaCost: "Custo de mana -%",
  cdr: "Recarga -%", hp: "Vida", mana: "Mana", stamina: "Stamina", xp: "XP %", coin: "Moedas %",
  fire: "Dano de fogo %", ice: "Dano de gelo %", lightning: "Dano de raio %", wind: "Dano de vento %", water: "Dano de água %", earth: "Dano de terra %",
  light: "Dano de luz %", void: "Dano do vazio %", shadow: "Dano sombrio %", blood: "Dano de sangue %", arcane: "Dano arcano %", physical: "Dano físico %",
  res_fire: "Res. fogo %", res_ice: "Res. gelo %", res_lightning: "Res. raio %", res_void: "Res. vazio %", res_magic: "Res. mágica %", res_physical: "Res. física %",
};
export const ELEMENTS = ["fire", "ice", "lightning", "wind", "water", "earth", "light", "void", "shadow", "blood", "arcane", "physical"];

// Raridades: mult = multiplicador de atributos; drop = multiplicador de chance de drop
export const RARITY = {
  common:    { name: "Comum",    color: "§f", mult: 1.0,  drop: 1.0 },
  uncommon:  { name: "Incomum",  color: "§a", mult: 1.15, drop: 0.7 },
  rare:      { name: "Raro",     color: "§9", mult: 1.35, drop: 0.45 },
  epic:      { name: "Épico",    color: "§5", mult: 1.6,  drop: 0.25 },
  legendary: { name: "Lendário", color: "§6", mult: 2.0,  drop: 0.1 },
  mythic:    { name: "Mítico",   color: "§c", mult: 2.6,  drop: 0.04 },
  divine:    { name: "Divino",   color: "§b", mult: 3.4,  drop: 0.01 },
};
export const STARTER_WEIGHT = { rare: 14, epic: 10, legendary: 3.5, mythic: 1.2 };
// 6.87: Únicas mais difíceis para quem NÃO tem a linha do Predador (Predador/Gula/Beelzebuth). Quem tem o Predador mantém as regras antigas.
//   mult: requisitos numéricos de descoberta (abates, análises, chefes, distância...) · levelAdd: nível extra · masteryAdd: +nível de maestria
//   starterChance: chance de nascer com uma Única · starterRare: peso das Únicas lendárias/míticas no sorteio inicial
export const UNIQUE_HARD = { mult: 3.0, levelAdd: 20, masteryAdd: 2, starterChance: 0.15, starterRare: { legendary: 0.25, mythic: 0.15 },
  predMult: 1.8, predLevelAdd: 8, predMasteryAdd: 1,          // 6.98: a linha do Predador também tem requisitos maiores (só que menos)
  capBase: 1, capPerLevels: 30, capPred: 1, cooldownMin: 90 };   // limite de Únicas por nível e espera entre descobertas // sorteio da Única inicial (usa a raridade existente)
export const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary", "mythic", "divine"];

// Combate (tudo balanceável aqui)
export const COMBAT = {
  melee_stamina: 2,           // custo de stamina por golpe
  exhausted_mult: 0.5,        // dano com stamina zerada
  base_crit: 5,               // % base
  base_crit_dmg: 150,         // % do dano
  def_k: 60,                  // reduction = def/(def+def_k)
  max_reduction: 0.75,
  pvp_full_spells: true,      // 8.31.1: habilidade/magia de jogador em jogador entra com o dano CHEIO (sem Defesa, armadura, resistência, anulação nem esquiva); false = defesas voltam a cortar
  mob_crit_chance: 0.05,
  boss_crit_chance: 0.10,
  mob_crit_mult: 0.5,         // dano extra no crítico recebido
  skill_base: 8,              // skill dmg = power*(skill_base + stat + level*skill_lvl)
  skill_lvl: 0.4,
  forge_bonus: 0.06,          // +6% de stats por nível de forja
  max_forge: 10,
};
export const REGEN = { mana_base: 2, mana_int: 0.15, stamina_base: 5, stamina_agi: 0.15, combat_pause_ticks: 100 };

// XP necessário para sair do nível `level` para o próximo
// 6.14: curva ~25% mais leve (antes 50*L^1.5 + 25*L) para subir de nível um pouco mais rápido
export function xpToNext(level) { return Math.floor(38 * Math.pow(level, 1.5) + 19 * level); }
// bônus global de XP por abate (mobs e bosses); somado ao bônus de stats (xpPct)
export const XP_RATE = 1.25;

export const DEFAULT_MOB_XP = 5;
export const VANILLA_MOB_XP = {
  "minecraft:zombie": 8, "minecraft:skeleton": 8, "minecraft:spider": 7, "minecraft:creeper": 10, "minecraft:enderman": 25,
  "minecraft:witch": 20, "minecraft:blaze": 20, "minecraft:wither_skeleton": 30, "minecraft:ender_dragon": 1500,
  "minecraft:wither": 1200, "minecraft:warden": 2000,
};

/** Cinemática de evolução em 3ª pessoa (câmera livre + controle bloqueado só durante a cena; jogador pode desligar em settings.cinematic) */
export const CINEMATIC = { enabled: true, camera: true, length: 1 };

export const SOUNDS = {
  levelup: "random.levelup", hit: "random.orb", crit: "random.anvil_land", cast: "mob.evocation_illager.cast_spell",
  heal: "random.levelup", error: "note.bass", ok: "random.orb", boss: "mob.enderdragon.growl", coins: "random.orb",
  teleport: "mob.endermen.portal", forge: "random.anvil_use", quest: "random.toast",
  evolve: "etheria.sage.ceremony.true_demon_lord", rare: "etheria.sage.tier.unique", learn: "etheria.sage.sfx.skill", open: "etheria.sage.sfx.open", fail: "etheria.sage.sfx.fail", mythic: "etheria.sage.tier.ultimate",
};

// 8.6: MAGIAS COLOSSAIS (systems/colossal.js): partículas/tick de cada lançamento no nível "Alto" (escala com o nível de detalhe),
// máx. de alvos por golpe (os mais próximos), tremor máximo da câmera e alcance do tremor. Nenhuma quebra blocos.
export const COLOSSAL = { perTick: 70, maxTargets: 14, shake: 0.4, shakeRadius: 48 };
// 8.28: CRATERAS/MARCAS das magias em GRANDE ESCALA (systems/grandcrater.js). PADRÃO DESLIGADO. Ligado, mexe SÓ em blocos fracos de
// superfície (grama alta, flores, folhas, neve fina; grama queimada vira terra nas de fogo) num disco pequeno, em lotes por tick;
// nunca rocha, bedrock, baús, estruturas ou blocos com dados. Respeita a regra mobGriefing do mundo.
export const GRAND_BLOCKS = { enabled: false, perTick: 24, maxBlocks: 160, radius: 7 };
// 10.x: BARREIRAS REAIS no mundo (systems/barrier.js, exec.kind "barrier"): domo/muralha com vida própria, duração, empurrão e bloqueio de projéteis
export const BARRIER = {
  every: 2,              // ticks entre as checagens físicas (só roda com barreira ativa)
  perPlayer: 1,          // barreiras simultâneas por dono (a nova substitui a antiga)
  global: 24,            // teto no mundo inteiro
  hpBase: 40, hpLevel: 2, hpInt: 1.5,   // vida = (base + nível*hpLevel + inteligência*hpInt) * exec.hp
  hpMobFrac: 0.2,        // barreira de chefe/mob: fração da vida máxima dele (mín. hpBase*2)
  contact: 2,            // vida perdida por contato de um inimigo empurrado (chefe x3); 1x a cada contactCd ticks por inimigo
  contactCd: 10,
  projectile: 5,         // vida perdida por projétil bloqueado (bola de fogo / caveira do Wither x2.5, tridente x2)
  push: 0.9, pushUp: 0.25,              // empurrão para fora
  crack: 0.5,            // abaixo desta fração aparecem rachaduras
  shellEvery: 10,        // ticks entre as emissões da casca
  shellN: 46,            // partículas da casca por emissão (FX alto; escala com o nível de FX)
};
export const FX_LEVELS = ["extreme", "ultra", "high", "medium", "low", "off"];
export const FX_LABELS = { extreme: "EXTREMO (versão visual mais completa)", ultra: "Ultra (todos os detalhes)", high: "Alto (bonito)", medium: "Médio (menos partículas)", low: "Reduzido (simplificado)", off: "Desligado" };
export const DEFAULT_FX = BUILD_PROFILE === "performance" ? "low" : "high";

// ---------------------------------------------------------------- Sábio -> Grande Sábio -> Raphael -> Ciel
// Requisitos CONFIGURÁVEIS. Marcação: [CANÔNICO] vem da obra · [ADAPTAÇÃO] foi inventado para este addon (não é oficial).
export const SAGE_EVO = {
  // Sábio -> Grande Sábio  [ADAPTAÇÃO: na obra o Grande Sábio nasce da fusão de habilidades do Rimuru]
  gs:   { level: 20, analyses: 20, knowledge: 10, masteryTotal: 6, ach: 3 },
  // Grande Sábio -> Raphael  [CANÔNICO: evolução ocorre após a evolução do mestre (Demon Lord) · ADAPTAÇÃO: números e itens]
  raph: { level: 40, analyses: 80, knowledge: 30, masteryTotal: 20, coins: 1000, item: "etheria:void_fragment", n: 3, ach: 12, rare: 1 },
  // Raphael -> Ciel (Manas)  [CANÔNICO: consciência/ego surge do vínculo com o mestre · ADAPTAÇÃO: vínculo, despertar e chefes como requisito]
  ciel: { level: 70, analyses: 300, knowledge: 80, bond: 60, awakened: 1, bossKills: 5, ach: 25, legend: 1 },
};
// Aprendizado por uso: análises -> benefício [ADAPTAÇÃO]
export const SAGE_LEARN = [
  { at: 100, text: "Análise 25% mais rápida", speed: 0.75 },
  { at: 500, text: "Alcance de análise ampliado (24 blocos)", range: 24 },
  { at: 1000, text: "Análise avançada (ameaça e dano estimado)", adv: true },
];
export const SAGE_BASE = { analyzeTicks: 48, range: 16, mana: 8 };

// ---- Voo Livre (systems/flight.js). Tudo configurável aqui.
export const FLIGHT = {
  skill: "free_flight",
  tick: 1,              // período do controlador (ticks) — 1 tick = voo suave
  // decolagem (10.x): tocar pular 2x rápido (2º toque no ar) ou SEGURAR pular no ar holdJump ticks seguidos (pulos normais não decolam)
  holdJump: 9,
  tapWindow: 8,         // ticks entre os 2 toques
  takeoffRise: 0.3,     // impulso de decolagem (blocos/tick), alcançado em rampa durante liftTicks
  liftTicks: 12,
  riseAmp: 2,           // (reserva sem applyKnockback) levitação ao subir
  speedAmp: 0,          // efeito de velocidade enquanto voa (-1 = desligado); nunca rebaixa um efeito mais forte já ativo
  staminaPerSec: 0,     // custo opcional contínuo (0 = voo gratuito, padrão)
  safeTicks: 100,       // queda lenta após desligar/pousar (sem dano de queda)
  hoverBand: 0.03,      // (reserva por levitação) tolerância vertical
  // horizontal (blocos/tick). Velocidade de cruzeiro ~11 b/s; correndo ~18 b/s; multiplicada pelo estágio da raça (stageMul)
  speed: 0.55,
  sprintSpeed: 0.9,
  easeIn: 10,           // ticks até o impulso inicial chegar à aceleração plena (arrancada progressiva)
  accMin: 0.03,         // aceleração máxima por tick (fração da velocidade-alvo): accMax parado -> accMin perto do limite
  accMax: 0.085,
  decLin: 0.012,        // inércia ao soltar: perde decLin + decExp*v por tick (para em ~0,6-1 s)
  decExp: 0.07,
  stageMul: [1, 1, 1, 1.1, 1.2, 1.3, 1.4],   // por profundidade do estágio na árvore da raça (0 = raiz)
  lordBonus: 0.1,
  dragonFormMul: 1.35,
  // vertical
  rise: 0.42,           // subir/descer (blocos/tick) — escala um pouco com o estágio
  vAccUp: 0.035,        // rampa vertical (blocos/tick por tick): troca subir/pairar/descer sem tranco
  vAccDown: 0.04,
  hoverLift: 0.0098,    // compensação inicial do peso (depois é aprendida pelo controle de altitude)
  kp: 0.12, ki: 0.004, kv: 0.25, dead: 0.015,   // pairar: manter altitude (ganho, integral do peso, zona morta em blocos)
  cushion: 3.5,         // pouso: a partir desta altura a descida desacelera...
  touch: 0.07,          // ...até esta velocidade ao tocar o chão
  lookDead: 18, lookFull: 40,        // andando e olhando para cima/baixo: zona morta e ângulo de efeito pleno (graus)
  // entrada (estimador): menor/maior "sobra" de velocidade reconhecida como entrada; ticks sem entrada para considerar que soltou
  inputMin: 0.012,
  inputMax: 0.04,
  inputOff: 5,
  sneakMax: 80,         // ticks máximos de "descer" por toque em agachar (celular: agachar alternado não prende o voo)
  landTicks: 6,         // ticks no chão (descendo/parado) para pousar
  modeHold: 4,          // estado visual (etheria:fly) só troca depois de estável por estes ticks (histerese)
  leanMax: 30,          // inclinação para frente na velocidade máxima (graus)
  // Progressão: estágios de raça que concedem a habilidade (sem duplicar efeitos; só concede, nunca dá a todos)
  stages: ["demon_3a", "demon_3b", "demon_4", "dragonoid_3a", "dragonoid_3b", "angel_3", "angel_4", "angel_5", "angel_f3", "angel_f4", "angel_f5", "fall_3", "fall_4", "fall_5", "vampire_3", "slime_3a", "slime_3b"],
  trueDragonForm: true, // linhagem dracônica na Forma Verdadeira (ou Dracônica) também concede
};

// ---- Anti-Skill (systems/antiskill.js). Regras EXPLÍCITAS do que pode ser neutralizado.
export const ANTISKILL = {
  // habilidades (por raridade/categoria): anulável | parcialmente resistida | imune
  partialRarity: ["epic", "legendary"],          // dano x partialMul, sem efeitos secundários; mana x partialCost sob Selo
  immuneRarity: ["mythic", "divine"],
  immuneCat: ["Única"],                          // Habilidades Únicas/Supremas nunca são anuladas
  immuneIds: ["predator", "gluttony", "beelzebuth", "anti_skill", "chaos_king", "legend_resolve", "dragon_transform"],
  partialMul: 0.5, partialCost: 1.5,
  // Selo (contra jogadores): duração máxima, janela de imunidade depois (sem encadear) e campo do Yuuki
  sealSec: 6, sealImmuneSec: 10, fieldSec: 8,
  // efeitos nativos POSITIVOS que a Anti-Skill remove de alvos (anulável) ou remove em parte (chefes)
  positive: ["strength", "speed", "resistance", "regeneration", "absorption", "invisibility", "fire_resistance", "jump_boost", "haste", "night_vision", "health_boost"],
  positivePartial: ["strength", "speed", "regeneration", "absorption", "invisibility"],
  negative: ["poison", "wither", "weakness", "slowness", "nausea", "mining_fatigue", "blindness", "hunger"],   // anuláveis no usuário da aura
  rpgPartial: ["stun", "paralyze", "degenerate"],                                                          // debuffs do RPG: duram no máx. 1 s sob a aura
  immuneEntities: ["etheria:veldora", "etheria:velzard", "etheria:velgrynd", "etheria:veldanava", "etheria:chronoa", "etheria:milim_nava", "etheria:guy_crimson", "etheria:rimuru_senhor_demonio", "etheria:yuuki_kagurazaka"],
};

// 8.1: SUPER VOO (estilo herói): em voo, segurar o movimento (~1 s) ou correr -> voa na direção da câmera, acelerando; estrondo sônico,
// rastro, mergulho com IMPACTO (cratera + onda de choque), agarrar/arremessar mobs. systems/superflight.js
export const TURBO = {
  on: true,
  holdTicks: 30,        // ticks (~1,5 s) segurando o movimento no ar para entrar no super voo (correndo: na hora)
  start: 0.8,           // referência do FOV (a velocidade parte da atual, mín. minStart)
  minStart: 0.3,
  accel: 0.045,         // ganho por tick (em rampa: rampIn ticks até o ganho pleno)
  rampIn: 14,
  turn: 0.16,           // curva: rad/tick que a direção pode girar rumo à câmera (turnSlow = fração a menos na velocidade máxima)
  turnSlow: 0.45,
  idleTicks: 3,         // ticks sem movimento (além da histerese da entrada) para começar a frear
  brake: 0.1, brakeSneak: 0.2, brakeMin: 0.04,   // frenagem por tick (fração da velocidade; agachado freia mais)
  leanIn: 7,            // ticks inclinando o corpo antes da pose de herói
  max: 2.2,             // ~44 blocos/s
  boom: 1.5,            // estrondo sônico ao passar desta velocidade
  impactMin: 1.0,       // velocidade mínima de mergulho para o impacto
  craterMax: 4,         // raio máximo da cratera (blocos)
  craterBlocks: 90,     // limite de blocos removidos por impacto (celular)
  staminaPerSec: 3,     // custo enquanto em super voo
  carryMaxHp: 400,      // só agarra alvos com até esta vida (chefes grandes não)
};

// 9.0: ESTRUTURAS NATIVAS — ruínas, acampamentos goblin, postos dos homens-lagarto, as 5 masmorras de chefe e 3 estruturas portadas nascem
// pelo próprio gerador de mundo (BP/features/etheria + feature_rules/etheria, tools/native_worldgen.py), junto com os chunks NOVOS.
// systems/natgen.js só "ativa" (guardas/chefe + registro) quando um jogador chega perto. O colocador por script ficou desligado:
//   script: true  -> volta a colocar TODAS as estruturas por script ao explorar (como antes; útil em mundo antigo já explorado)
//   large:  true  -> as grandes demais para o gerador nativo (reinos, vilas de ogros, domínios, Igreja/Escola/Templo grandes) continuam
//                    por script, raras e sem mensagem no chat. false = só com !gerar.
//   scanEvery/scanChunks/scanRadius: reconhecimento das estruturas nativas (raio de 3 chunks). 9.3: SEM bloco marcador (âncora + assinatura
//   dos próprios blocos) e sem varredura periódica: só os chunks NOVOS em volta de quem anda entram na fila; no máximo 2 por 1,25 s.
//   tileGap: estruturas grandes por script em ladrilhos de 32x32 colunas (tools/wg_tiles.py).
// ESTRUTURAS "PRONTAS" (pós-8.21): a estrutura grande fica COMPLETA antes de o jogador chegar perto:
//   farEdge: o local é escolhido LONGE, à frente do movimento (ou da visão): borda da pegada a 200/168/136 blocos (centro a ~180-260);
//            nearEdge só se nada longe servir. Carrega no máximo autoForceMax chunks ainda não carregados (1 tickingarea
//            de até 9x9 chunks, só durante a colocação); acima de autoMaxSpeed blocos/tick (12 b/s: élitros/super voo) só onde JÁ está carregado.
//   budgetMs: longe, vários ladrilhos por tick enquanto couber em budgetMs (medido com Date.now(); sempre pelo menos 1); se um tick passar
//            de heavyMs (aparelho lento), descansa tileGap ticks (= ritmo antigo, sem pico maior). maxTickCells: teto de posições/tick.
//   nearAll: jogador a menos disto da pegada (chegada repentina, !gerar, arena de chefe) -> o que falta sai TUDO de uma vez, num tick;
//            fxDist: com clarão/fumaça breve para quem estiver a menos disto. autoGap 0: sem espera mínima entre colocações (uma por vez).
//   tempestNear: ladrilhos de Tempest colocados (um a um, o mais perto primeiro; até 5x5 chunks forçados por vez) quando a borda do ladrilho
//            está a menos disto do jogador: a cidade fica pronta antes de ~128 blocos.
export const WORLDGEN = { script: false, large: true, scanEvery: 25, scanChunks: 2, scanRadius: 3, tileGap: 2, autoGap: 0, autoMaxSpeed: 0.6, autoForceMax: 81,
  farEdge: [200, 168, 136], nearEdge: [104, 80], budgetMs: 3, heavyMs: 12, maxTickCells: 600000, nearAll: 64, fxDist: 96, tempestNear: 480, decideEvery: 200 };

// 7.x: SPAWNS / LAG — poucos mobs do addon ativos ao mesmo tempo. Os mobs nascem pelas regras naturais (BP/spawn_rules, ajustadas por
// tools/spawn_tune.py) e com as estruturas do mundo; o chefe "errante" por script ficou raro e sem arena instantânea.
export const SPAWN = {
  roamFirst: [6000, 9600],     // 1º chefe errante: 5-8 min depois de entrar (antes 2-3,5 min)
  roamEvery: [7200, 12000],    // depois, a cada 6-10 min por jogador (antes 2-4 min)
  roamWorldMax: 3,             // chefes errantes vivos no mundo (antes 6)
  roamNear: 150,               // 1 por jogador neste raio
  roamSkipNear: 96,            // não chama outro se já houver chefe/lendário natural por perto
  roamAbandon: 6000,           // some depois de 5 min sem ninguém perto (antes 20 min)
  roamAbandonDist: 96,         // (antes 128)
  roamArena: false,            // arena instantânea só no Altar de Invocação / !boss (colocar estrutura grande é o que mais trava)
  capPerPlayer: 18,            // mobs comuns/incomuns/raros do addon num raio de 64 blocos de cada jogador
  capWorld: 48,                // total carregado no mundo
  capKeepDist: 40,             // nunca remove o que está a menos disto de algum jogador (sem sumir na sua frente)
  capEvery: 200,               // verificação a cada 10 s
  regionEveryMult: 1.5,        // 8.7: no Vazio/Inferno/Oceano o chefe errante da região vem a cada 9-15 min (mais raro)
  barEvery: 5,                 // 8.7: barra de vida do alvo atualizada a cada 5 ticks (só com alvo em combate/mirado)
  barRange: 24,                // alcance da mira para mostrar a barra
  barHold: 160,                // depois do último golpe, a barra fica 8 s
};

// ---------------------------------------------------------------- 10.x: NOMEAÇÃO, CORREDOR DA ALMA E DEMÔNIOS (Tensura)
// PROVISÓRIO: as regras vieram de docs/tensura_pesquisa.md, onde quase tudo está marcado "(memória)"/"[incerto]" (a wiki não pôde ser lida).
// Nenhum número abaixo é canônico: são escolhas de jogo para ajustar à vontade.
export const NAMING = {
  minLevel: 20,                 // provisório: nível mínimo de quem nomeia
  races: null,                  // provisório: null = qualquer raça; ou lista, ex.: ["slime", "demon"]
  lordFree: true,               // provisório: Lord Demônio (estágio *_ld / demon_4) e Slime nomeiam sem o nível mínimo
  minMana: 40,                  // provisório: mana mínima para tentar
  costBase: 30,                 // provisório: custo = max(costBase + nívelDoAlvo x costPerLevel, manaAtual x costFrac)
  costPerLevel: 2,
  costFrac: 0.5,
  maxBase: 3, maxPerLevels: 20, // provisório: limite de nomeados ativos = maxBase + floor(nível / maxPerLevels)
  cooldownSec: 600,             // provisório: recarga entre nomeações (10 min)
  exhaustBaseSec: 60,           // provisório: esgotamento = base + nívelDoAlvo x perLevel (limitado a max)
  exhaustPerLevelSec: 4,
  exhaustMaxSec: 600,
  requestSec: 30,               // provisório: tempo para o amigo aceitar
  range: 16,                    // alcance para escolher o alvo
  nameMax: 20,
  bonusAttr: 5, bonusSkill: 2,  // provisório: pontos dados ao jogador nomeado (só na 1ª nomeação)
  bonusLevels: 1,               // provisório: níveis extras ao nomeado (nunca passa do nível do nomeador)
  raceStep: true,               // provisório: tenta 1 passo de evolução de raça (paga o custo em moedas; exige o nível do estágio; nunca Lord Demônio)
  mobCostMult: 0.6,             // provisório: criatura custa menos (nível equivalente = vida máx / 10)
  mobSubmit: 0.5,               // provisório: monstro do addon precisa estar com <= 50% de vida (submissão)
  mobBoost: { health_boost: 4, strength: 1, resistance: 0, regeneration: 0 },   // provisório: amplificadores da evolução da criatura
  mobFollow: 28,                // criatura nomeada longe mais que isso é trazida para perto do dono
  breakWeakSec: 30,             // provisório: fraqueza de quem rompe o vínculo
  primordialMinLevel: 80,       // provisório: nível para nomear um Primordial
};
export const SOUL = {
  every: 40,                    // laço do Corredor da Alma (ticks)
  maxDist: 64,                  // provisório: distância máx. para o fluxo (0 = qualquer distância na mesma dimensão)
  shareMana: 0.10,              // provisório: fração da regeneração de mana do parceiro que você recebe
  hpFlow: 1,                    // provisório: vida recuperada a cada laço quando o parceiro está acima de 50%
  blessPer20: 1, blessMax: 5,   // provisório: bônus de atributos do nomeado = floor(nívelDoNomeador / 20) x blessPer20 (máx. blessMax)
  tpCooldownSec: 300, tpMana: 20,   // provisório
  breakOnDeath: false,          // provisório: morrer rompe o vínculo?
  hud: true,
};
export const DEMONS = {
  moveTol: 1.6,                 // sair do círculo mais que isso cancela o ritual
  stayAfterSec: 40,             // demônio que não fechou contrato vai embora depois disso
  markSec: 300,                 // provisório: "marca do demônio" quando o ritual falha
  failHurt: 6,                  // provisório: dano da explosão de falha
  intFailCut: 0.002,            // provisório: cada ponto de Inteligência reduz a chance de falha (até metade)
  primordialFailBoss: true,     // falha no ritual primordial chama o PRÓPRIO Primordial como chefe
};

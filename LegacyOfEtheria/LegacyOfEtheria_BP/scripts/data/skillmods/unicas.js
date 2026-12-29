// data/skillmods/unicas.js - 8.31: HABILIDADES ÚNICAS do guia que faltavam (28). Números do guia convertidos para a escala do addon (vida de jogador, mana, recarga curta).
// Não se compram com pontos: vêm no sorteio da Única inicial ou pela descoberta (unlock, ver systems/discovery.js).
// exec.kind próprios em systems/unicas.js. trait = parte que vale sempre, só por ter a habilidade:
//   dodge/dodgeM esquiva de golpes (normal / maestria 10) · pdodge esquiva de projéteis · sense raio que avisa de inimigo pelas costas · truesight revela invisíveis
//   mastery maestria mais rápida · gearEp EP do equipamento · second segunda chance · feed ganha energia por abate · malice força por abate
// "Agachado" = segundo modo da mesma habilidade. Já existiam no addon com outro nome: Analista, Atacante Sombrio, Curador, Degenerador, Fera Real, Gula, Impiedoso, Inveja, Ira, Separação...
const LV = { rare: 1, epic: 2, legendary: 3, mythic: 3 };
const U = (id, name, rarity, element, mana, cd, desc, exec, unlock, o = {}) => ({ id: "uq_" + id, type: exec ? "active" : "passive", cat: "Única", name, element, rarity, level: 1, sp: 0, req: [], mana, stamina: 0, cd, desc, ...(exec ? { exec } : {}), unlock, lv: LV[rarity], ...o });
const INT = "intelligence", STR = "strength";
export default {
  id: "unicas", name: "Habilidades Únicas", color: "§d",
  skills: [
    // ---------------- corpo
    U("engorger", "Amplificador", "epic", "physical", 30, 55, "Engorger: seu corpo cresce de verdade e todos os atributos físicos sobem por 40s.",
      { kind: "boost", sec: 40, grow: true, buff: { id: "uq_engorger", stats: { strength: 14, vitality: 10, defense: 8, atk: 6 } }, snd: "mob.ravager.roar" }, { level: 18, kills: 180 }),
    U("divine_berserker", "Berserker Divino", "mythic", "light", 120, 240, "Divine Berserker: 60s (120s dominada) de força divina. Cuidado com o preço: no fim o corpo cobra com 15s de fraqueza e lentidão e toda a stamina.",
      { kind: "boost", sec: 60, secM: 120, buff: { id: "uq_divine_berserker", stats: { strength: 30, agility: 16, atk: 14, crit: 10, res_physical: 15 } }, after: 15, snd: "mob.enderdragon.growl" }, { level: 45, kills: 800, skills: ["berserker"] }),
    U("fighter", "Lutador", "epic", "physical", 0, 0, "Fighter: maestria pela disciplina. +8 Força, +5 Agilidade, +5 Ataque, +5% de crítico, e toda habilidade ganha maestria duas vezes mais rápido.",
      null, { level: 20, kills: 200, mastery_total: 15 }, { stats: { strength: 8, agility: 5, atk: 5, crit: 5 }, trait: { mastery: 2 } }),
    U("unyielding", "Inquebrável", "legendary", "light", 40, 40, "Unyielding: tira poder dos aliados leais a até 30 blocos (você e eles ficam mais fortes por 30s; quanto mais aliados, mais força). Agachado: Reserva, troca de lugar com um servo e recupera vida.",
      { kind: "unyield", radius: 30, sec: 30, snd: "beacon.power_select" }, { level: 34, hurt: 400, mastery_total: 30 }, { stats: { defense: 4, vitality: 6 } }),
    U("tuner", "Sintonizador", "legendary", "light", 0, 0, "Tuner: muda o próprio destino. Quando a vida cai abaixo de 25%, você volta na hora para 60%, sem efeitos negativos (uma vez a cada 5 min). Habilidade inimiga que mataria deixa você vivo. +6% de crítico e +20 de vida.",
      null, { level: 36, hurt: 600, bossKills: 1 }, { stats: { crit: 6, hp: 20 }, trait: { second: { below: 0.25, to: 0.6, cd: 300 } } }),
    // ---------------- sombra e morte
    U("murderer", "Assassino", "legendary", "shadow", 35, 24, "Murderer: some nas sombras por 8s sem fazer som. O primeiro golpe que sair das sombras causa 2,4 vezes o dano.",
      { kind: "boost", sec: 8, hideSec: 8, ambush: 2.4, buff: { id: "uq_murderer", stats: { agility: 10, crit: 30, critDmg: 40 } }, snd: "mob.phantom.swoop" }, { level: 28, kills: 350 }),
    U("reaper", "Ceifador", "mythic", "shadow", 45, 10, "Reaper: ceifa o alvo a até 14 blocos; abaixo de 30% da vida ele recebe o triplo. Agachado: Devorador Infinito, consome a essência de todos a 9 blocos e cura você. Só por ter: 15% de esquiva (30% dominada) e aviso de inimigos pelas costas.",
      { kind: "reap", range: 14, radius: 9, power: 3.6, stat: INT, low: 0.3, mult: 3, leech: 0.25, snd: "mob.wither.shoot" }, { level: 36, kills: 700 }, { trait: { dodge: 0.15, dodgeM: 0.3, sense: 10 } }),
    U("villain", "Vilão", "mythic", "shadow", 45, 25, "Villain: Haki de Lorde Demônio, apavora e empurra todos a 15 blocos. Agachado: Carisma do Vilão, a criatura na mira luta por você por 2 min (jogador: obedece por 6s). Cada abate dá +2 de Força por 60s (até +20).",
      { kind: "villain", radius: 15, sec: 6, range: 20, control: 120, cap: 2, maxRank: 4, power: 1.4, stat: INT, snd: "mob.enderdragon.growl" }, { level: 44, kills: 1000 }, { trait: { malice: 10 } }),
    U("gourmand", "Guloso", "epic", "blood", 20, 9, "Gourmand: suga a energia de todos a 8 blocos; cada um devolve mana e vida para você. Cada abate restaura 6% da mana e dá +1 de Força e Inteligência por 60s (até +10).",
      { kind: "siphon", radius: 8, power: 1.9, stat: INT, manaEach: 7, manaMax: 42, leech: 0.2, snd: "mob.evocation_illager.cast_spell" }, { level: 24, kills: 260, analyses: 5 }, { trait: { feed: 0.06 } }),
    U("greed", "Ganância", "mythic", "shadow", 60, 20, "Greed: Desejo de Morte. O alvo a até 20 blocos com menos de 35% da vida morre na hora (chefes: só dano pesado) e a vontade dele vira sua mana. +25% de moedas e +8% de XP.",
      { kind: "desire", range: 20, power: 4.6, stat: INT, below: 0.35, gain: 0.2, snd: "mob.wither.death" }, { level: 42, coins: 15000, kills: 600 }, { stats: { coin: 25, xp: 8 } }),
    // ---------------- à distância
    U("thrower", "Arremessador", "epic", "physical", 16, 3, "Thrower: arremessa pedra da mochila com força de catapulta (gasta 1 pedra, pedregulho ou bola de neve). Sem pedra, ou agachado, empurra o próprio ar como projétil. Maestria 10: muito mais dano.",
      { kind: "throw", range: 36, power: 2.4, itemK: 1.6, masterK: 1.5, stat: STR, knock: 1.5, snd: "mob.irongolem.throw" }, { level: 16, kills: 140 }),
    U("sniper", "Franco-Atirador", "legendary", "arcane", 22, 3, "Sniper: cria uma arma de magia e dispara um tiro que atravessa 64 blocos. Agachado: granada que explode em 6 blocos. Só por ter: 10% de esquiva.",
      { kind: "snipe", range: 64, power: 3.4, stat: INT, boomR: 6, boomPower: 2.9, snd: "mob.shulker.shoot" }, { level: 30, kills: 450 }, { trait: { dodge: 0.1, pdodge: 0.1 } }),
    U("fusionist", "Fusionista", "legendary", "fire", 45, 8, "Fusionist: funde o ambiente em bombas. Normal: granada (raio 6). Agachado: mina no chão (raio 9, dura 25s) que explode quando um inimigo chega perto. Com pedra, terra ou areia na mochila (gasta 4) a explosão fica 40% mais forte. Não quebra blocos.",
      { kind: "fuse", range: 32, radius: 6, power: 3.2, stat: INT, mineR: 9, minePower: 4.8, mineSec: 25, knock: 1.1, snd: "random.fuse" }, { level: 32, kills: 300, discoveries: 8 }),
    U("absolute_severance", "Separação Absoluta", "mythic", "void", 50, 8, "Absolute Severance: um corte que separa tudo em 38 blocos e ignora barreira, esquiva e resistência. Agachado: Revestimento Absoluto, sua arma corta assim por 40s.",
      { kind: "sever", range: 38, width: 2.6, power: 5, stat: STR, coat: { sec: 40, stats: { atk: 14, critDmg: 25 } }, snd: "mob.player.attack.sweep" }, { level: 40, kills: 600, mastery: { severer: 5 } }),
    U("cook", "Cozinheiro", "mythic", "void", 60, 30, "Cook: Destino Caótico. Decide que o golpe já acertou: o alvo a até 28 blocos é atingido na hora e, por 12s, nada seu pode ser desviado, barrado por barreira ou resistido.",
      { kind: "fate", range: 28, power: 4.2, stat: INT, sec: 12, snd: "beacon.activate" }, { level: 48, bossKills: 3, kills: 900 }),
    // ---------------- mente e espaço
    U("bewilder", "Desorientação", "epic", "void", 35, 16, "Bewilder: Charme, a criatura de Etheria na mira obedece a você por 5 min (jogador: 6s). Sem alvo que sirva, ou agachado: confunde todos a 10 blocos por 8s.",
      { kind: "bewilder", range: 18, radius: 10, sec: 8, control: 300, cap: 2, maxRank: 3, snd: "mob.evocation_illager.prepare_wololo" }, { level: 20, analyses: 10 }),
    U("falsifier", "Falsificador", "rare", "shadow", 30, 35, "Falsifier: esconde a presença por 20s e deixa uma ilusão sua no lugar. Com menos de 30% da vida vira Morte Falsa: 3s sem receber quase nenhum dano. Só por ter: inimigos invisíveis a 16 blocos ficam marcados.",
      { kind: "falsify", sec: 20, low: 0.3, fake: 3, snd: "mob.illusioner.mirror_move" }, { level: 12, hurt: 120 }, { trait: { truesight: 16 } }),
    U("infinity_prison", "Prisão Infinita", "mythic", "void", 80, 25, "Infinity Prison: tranca o alvo a até 30 blocos numa gaiola dimensional por 10s (20s dominada; chefes e jogadores: 3,5s). Agachado: Espaço Imaginário, uma barreira dimensional o envolve por 12s.",
      { kind: "prison", range: 30, sec: 10, secM: 20, power: 2.2, stat: INT, dome: { radius: 4, sec: 12, hp: 1.6 }, snd: "mob.wither.ambient" }, { level: 46, bossKills: 3 }),
    U("suppressor", "Supressor", "epic", "void", 24, 7, "Suppressor: Movimento Espacial, pisca até 30 blocos (50 dominada). Agachado e mirando num inimigo: troca de lugar com ele, que fica confuso e sem poder se teleportar por 10s.",
      { kind: "suppress", range: 30, rangeM: 50, lock: 10, snd: "mob.endermen.portal" }, { level: 20, distance: 4 }),
    U("reverser", "Reversor", "epic", "void", 30, 25, "Reverser: Fusão Invertida. Seus efeitos ruins viram bons (veneno vira regeneração, lentidão vira velocidade...) e os efeitos bons dos inimigos a 10 blocos viram ruins.",
      { kind: "reverse", radius: 10, snd: "block.end_portal_frame.fill" }, { level: 26, discoveries: 8 }),
    // ---------------- defesa e aliados
    U("reflector", "Refletor", "epic", "light", 35, 24, "Reflector: por 8s você sofre só 40% de cada golpe e devolve o golpe inteiro a quem bateu. No fim, Contra-Eco: tudo o que recebeu explode a 9 blocos.",
      { kind: "reflect", sec: 8, radius: 9, keep: 0.4, power: 1.2, stat: INT, snd: "random.anvil_use" }, { level: 24, hurt: 300 }),
    U("guardian", "Guardião", "legendary", "light", 45, 50, "Guardian: Conceder Proteção. Por 30s os aliados a 25 blocos sofrem 40% menos dano (metade disso vem para você, que nunca morre por eles) e Muralha de Ferro dá +16 de Defesa a você. +6 de Defesa só por ter.",
      { kind: "guard", radius: 25, sec: 30, share: 0.4, stats: { defense: 16, res_physical: 10 }, snd: "random.anvil_land" }, { level: 28, hurt: 500 }, { stats: { defense: 6 } }),
    U("commander", "Comandante", "legendary", "light", 40, 45, "Commander: lidera a investida. Você e os aliados a 30 blocos (jogadores e criaturas) ganham força, defesa e velocidade por 30s. Agachado: chama suas criaturas para perto do inimigo na mira. Só por ter: 10% de esquiva.",
      { kind: "rally", radius: 30, sec: 30, range: 40, stats: { strength: 8, defense: 6, agility: 5, atk: 4 }, snd: "raid.horn" }, { level: 26, mastery_total: 20 }, { trait: { dodge: 0.1, pdodge: 0.1 } }),
    U("chef", "Chefe", "rare", "light", 28, 12, "Chef: purifica e renova. Você e os aliados a 9 blocos perdem todos os efeitos negativos e recuperam vida.",
      { kind: "heal", radius: 9, amount: 9, scale: 0.55, cleanse: true, snd: "random.potion.brewed" }, { level: 10, discoveries: 4 }),
    // ---------------- percepção e ofício
    U("seeker", "Buscador", "legendary", "arcane", 20, 18, "Seeker: pensamento acelerado. Analisa o alvo a até 24 blocos e por 20s suas magias recarregam 20% mais rápido e custam 15% menos. Só por ter: 6% menos recarga e +15% de regeneração de mana.",
      { kind: "mark", range: 24, sec: 12, analyze: true, buffSelf: { id: "uq_seeker", sec: 20, stats: { cdr: 20, manaCost: 15, intelligence: 10 } }, snd: "random.orb" }, { level: 22, analyses: 12 }, { stats: { cdr: 6, manaRegen: 15 } }),
    U("seer", "Vidente", "epic", "light", 24, 22, "Seer: por 10s (20s dominada) você vê o golpe antes dele vir: 25% de esquiva (50% dominada), +25% de crítico e +20% de dano crítico.",
      { kind: "boost", sec: 10, secM: 20, buff: { id: "uq_seer", stats: { crit: 25, critDmg: 20 } }, snd: "beacon.ambient" }, { level: 12, analyses: 6, hurt: 100 }, { trait: { visionDodge: 0.25, visionDodgeM: 0.5 } }),
    U("observer", "Observador", "legendary", "arcane", 0, 0, "Observer: nada escapa ao seu olhar. Desvia de todas as flechas e projéteis comuns, de 20% dos outros golpes, e é avisado de inimigos pelas costas a até 20 blocos.",
      null, { level: 25, hurt: 350, analyses: 8 }, { stats: { agility: 5 }, trait: { dodge: 0.2, pdodge: 1, sense: 20 } }),
    U("godly_craftsman", "Artesão Divino", "legendary", "light", 0, 0, "Godly Craftsman: mãos que fazem obras-primas. Seu equipamento ganha 50% mais EP (evolui mais rápido) e você tem +4 de Inteligência e +10% de moedas.",
      null, { level: 24, coins: 6000, mastery: { artisan: 3 } }, { stats: { intelligence: 4, coin: 10 }, trait: { gearEp: 1.5 } }),
  ],
};

# Magias do Tensura: inventário e fichas de fidelidade

Base: `docs/tensura_pesquisa.md`. A wiki não pôde ser lida na íntegra, então a descrição "no anime" vem de **memória** e está marcada **(memória)**. Quando não há certeza, aparece **[incerto]**.
Código: `systems/tensuramagic.js` (assinaturas), `tools/tensura_magic_fx.py` (texturas `etheria_tsm*.png` e emissores `tsm_*`), ligação em `systems/spellhq.js`, `spellstage.js`, `skillfx.js` e `spellcine.js`.
Medição: `node tools/sim/tsmbench.mjs` (simulador, não é o jogo).

## 1. Inventário

| id | nome no jogo | forma | elemento | tier | reformulada |
|---|---|---|---|---|---|
| black_flame | Chama Negra | esfera + pilar | trevas/fogo | 1 (épica) | sim |
| hellflame | Chama Infernal (Hell Flare) | chuva do céu + domo | fogo | 1 | sim |
| dark_flare | Chama Sombria (Dark Flare) | esfera | trevas | 1 | sim |
| hell_gate | Portão do Inferno (Hell Gate) | círculo no chão / portal | vazio | 2 | sim |
| dimension_cut | Corte Dimensional | lâmina de espaço | espaço | 2 | sim |
| spatial_move | Movimento Espacial | teleporte curto | espaço | 1 | sim |
| space_travel | Viagem Espacial | teleporte longo | espaço | 2 | sim |
| gravity_collapse | Colapso de Gravidade | esfera (buraco negro) | gravidade | 2 | sim |
| gravity_manip | Manipulação da Gravidade | esfera (menor) | gravidade | 1 | sim |
| death_storm | Tempestade da Morte | tempestade / domo | vento sombrio | 2 | sim |
| black_thunder | Trovão Negro | chuva do céu | tempestade | 2 | sim (nuvem + paleta) |
| black_lightning | Raio Negro | feixe | tempestade | 1 | sim (núcleo preto) |
| meteor_rain | Chuva de Meteoros | chuva do céu | fogo/terra | 2 | sim |
| gs_meteor | Meteoro Celestial | chuva do céu (grande feitiço) | fogo | 2 | não (coreografia própria em grandspells) |
| heat_wave | Onda de Calor | onda | fogo | 1 | sim |
| water_prison | Prisão de Água | esfera | água | 1 | sim |
| multi_barrier | Barreira Múltipla | barreira | arcano | 1 | sim |
| holy_wall | Muralha Sagrada | barreira | luz | 1 | sim |
| lunar_barrier | Barreira Lunar | barreira | luz | 1 | sim |
| mist_sword | Espada da Névoa | corte | vento | 1 | sim |
| sakura | Sakura | corte em volta | físico | 1 | sim |
| disintegration | Desintegração | esfera + coluna | espaço/luz | 1 | sim |
| spirit_summon | Invocação de Espírito | círculo de invocação | fogo | 1 | sim |
| summon_demons | Invocar Demônios | círculo de invocação | trevas | 1 | sim (só visual da habilidade) |
| megiddo | Megiddo | feixe do céu | luz | 3 (cutscene) | sim (tema "círculo" + agulhas) |
| world_end | Fim do Mundo | esfera do céu | vazio | 3 (cutscene) | sim (esfera negra) |
| drago_nova | Drago Nova | onda / domo | vazio | 3 (cutscene) | sim (anéis) |
| storm_dragon | Dragão da Tempestade | corrente | raio | 3 (cutscene) | não (já fiel: raio saltando) |
| genesis_ray | Raio da Gênese | feixe | luz | 3 (cutscene) | não (não é do anime) |

## 2. Fichas

Formato: **Anime** (cor, forma, sequência conjuração > disparo > impacto > resíduo) / **Jogo** (adaptação).

**Chama Negra (Black Flame).** Anime (memória): Benimaru e Rimuru acendem chamas negras de borda roxa/avermelhada que consomem o alvo e não se apagam fácil. Jogo: chama negra acende na palma e línguas negras brotam do círculo; o projétil sai com rastro negro e uma fila de pequenas chamas corre pelo chão até o alvo (persegue); no impacto sobe um pilar de chama negra com borda roxa, coluna interna e fumaça escura; resíduo de brasas roxas. Som: fogo e bola de fogo de ghast.

**Hell Flare (Chama Infernal).** Anime (memória): Benimaru lança uma esfera que forma uma cúpula de chamas que incinera tudo dentro [incerto: cor exata da cúpula]. Jogo: selo vermelho no céu acima do conjurador; ao disparar, um selo gigante aparece sobre a área e uma esfera rubra desce dele; no dano, cúpula de chamas com miolo negro, anel de choque, faíscas; resíduo de fumaça e brasas.

**Dark Flare.** Anime (memória): magia de demônio, esfera de fogo negro que explode em área. Jogo: esfera negra com dois anéis girando se forma na mão; no impacto a esfera se expande engolindo a área com três anéis inclinados girando, depois colapsa em chama negra com anel de choque.

**Hell Gate.** Anime (memória) [incerto]: portão de morte em área. Jogo: selo infernal carmesim no chão, chamas negras sobem pela borda, riscas puxadas para o centro e um olho de vazio no meio.

**Corte Dimensional (Dimension Cut).** Anime (memória): o espaço é cortado por uma linha, sem projétil. Jogo: linha branca fina atravessa o ar e, 2 ticks depois, fendas pretas com borda branca, rachaduras e estrelas se abrem ao longo dela; estilhaços no meio do caminho; fecha com som de vidro.

**Movimento / Viagem Espacial.** Anime (memória): deslocamento instantâneo. Jogo: mantém o círculo espacial antigo da conjuração; o corpo se desfaz em estilhaços e reaparece com um lampejo, estrelas convergindo e uma fenda vertical rápida. A Viagem tem anel de chegada.

**Colapso de Gravidade / Manipulação da Gravidade.** Anime (memória): Velgrynd comprime o espaço em um ponto (buraco negro). Jogo: selo gravitacional em espiral; esfera preta, disco de acreção roxo-branco girando, matéria e rochas puxadas em espiral; implosão com clarão e anel branco. A Manipulação é a versão menor.

**Tempestade da Morte (Death Storm).** Anime (memória) [incerto]: tempestade mortal em área. Adaptação pedida: tempestade de lâminas de vento verde-escuras. Jogo: nuvem negra sobre a área, vórtice de lâminas verdes subindo, cortes aleatórios e riscas; repete em 3 pulsos enquanto o dano dura.

**Trovão Negro (Black Thunder).** Anime (memória): Veldora, trovões negros caindo. Jogo: mantém os raios em zigue-zague da camada HQ com paleta preto-violeta e soma uma nuvem negra com relâmpagos internos.

**Raio Negro (Black Lightning).** Anime (memória): raio negro de Veldora. Jogo: feixe com núcleo PRETO e contorno violeta, não amarelo.

**Chuva de Meteoros (Meteor Rain).** Anime (memória): meteoros caindo do céu. Jogo: selo laranja no céu; até 9 meteoros (rocha + cauda de fogo) caem inclinados em sequência, cada um explode com clarão, cúpula de fogo, anel e pedras; fumaça no fim. No FX médio caem 6, no baixo 4.

**Onda de Calor (Heat Wave).** Anime (memória): onda de calor de Rimuru. Jogo: sem labareda; 4 ondas concêntricas em leque (ar tremulando laranja), brasas e anéis de calor no chão.

**Prisão de Água (Water Prison).** Anime (memória): esfera d'água que prende o alvo. Jogo: esfera com película e cáusticas, bolhas subindo por dentro; estoura em respingos depois de 1,8 s.

**Barreira Múltipla (Multi Barrier).** Anime (memória): várias camadas de barreira sobrepostas. Jogo: selo hexagonal no chão, 3 domos de hexágonos concêntricos se fecham em sequência, com som de ametista; pulsa de novo em 3 e 7 s.

**Muralha Sagrada (Holy Wall).** Jogo: selo hexagonal dourado, anel de 8 colunas de luz, véu de favo subindo e clarão de raios.

**Barreira Lunar (Lunar Barrier).** Anime (memória) [incerto]: estilo Moonlight de Hinata. Jogo: luas crescentes prateadas orbitando em 3 planos e halo de estrelas.

**Espada da Névoa (Mist Sword).** Anime (memória): Hakurou corta escondido na névoa. Jogo: névoa em arco à frente e 5 cortes finos que aparecem dentro dela em sequência.

**Sakura.** Anime (memória) [incerto]: técnica de Hakurou com muitos cortes. Jogo: tempestade de pétalas de cerejeira girando, cortes brancos em meia-lua, riscas e anel; pétalas caem devagar no fim.

**Desintegração (Disintegration).** Anime (memória): a matéria do alvo se desfaz em partículas de luz [incerto: no anime é sagrada]. Jogo: esfera de luz que se fecha no alvo, coluna fina e estilhaços subindo.

**Invocação de Espírito (Spirit Summoning).** Anime (memória): Shizu invoca Ifrit, espíritos elementais. Jogo: círculo de invocação laranja, orbes espirituais girando e subindo, coluna de fogo no ponto onde nascem.

**Invocar Demônios.** Jogo: círculo carmesim, chamas negras na borda e fumaça escura no ponto de invocação. Só o visual da habilidade mudou; `demonsummon.js` não foi tocado.

**Megiddo (tier 3, cutscene).** Anime (memória): Rimuru concentra a luz do sol com gotas d'água no céu e dispara feixes finos. Jogo: tema da cutscene trocado de "espadas" para "círculo" (selo no céu + coluna de luz) e, no impacto, gotas-lente no alto e 6 agulhas de luz caindo.

**Fim do Mundo / Drago Nova (tier 3).** Jogo: no Fim do Mundo uma esfera negra desaba do céu e engole a área; no Drago Nova, 3 anéis de energia se expandem. A cutscene continua igual.

## 3. Orçamento medido (simulador, `tools/sim/tsmbench.mjs` e `spellbench.mjs`)

Teto de partículas vivas por magia: 430/240/110 (alto/médio/baixo), incluindo a camada HQ e os acentos `cin_*` da mesma magia, mais o teto por jogador (`particlewings.liveBudget`). Vida máxima de 2 s. Pico de vivas no FX alto, antes > depois: Chama Negra 648 > 352, Hell Flare 642 > 313, Corte Dimensional 618 > 332, Colapso 775 > 409, Tempestade 568 > 409, Meteoros 845 > 196, Onda de Calor 760 > 331, Prisão de Água 623 > 335. Média de chamadas de spawnParticle por magia: 210 > 31.

## 4. 8.29: qualidade de VFX (sem mudar forma, cor ou fases)

Pedido: "partículas de cinema/editor de vídeo", com a regra "sem inventar, fiel ao anime". Por isso esta versão só troca a QUALIDADE das
peças que cada ficha acima já descreve; nenhuma magia ganhou elemento novo de cena e nenhuma cor saiu da paleta da magia.

- Texturas pintadas por código (`tools/vfx_paint.py`, ruído de gradiente com fBm e domain warping, alfa que some antes da borda do quadro):
  fogo volumétrico em laço de 8 quadros, chama negra (miolo preto, borda clara tingida de roxo) em laço, fumaça com auto-sombra que se
  desfaz ao longo da vida, explosão por vida (bola de fogo -> anel -> fumaça), onda de choque por vida (frente nítida + degradê + poeira),
  raios ramificados com halo, clarão (bloom pintado), faísca com rastro, rocha de meteoro com fissuras incandescentes, cauda de meteoro,
  lâmina de vento, cristal de gelo, fenda negra, esfera do vazio.
- Atlas: `etheria_tsm.png` 8x8 de 128 px (antes 8x4), `etheria_spellhq.png` com sprites de 128 px (antes 64), `etheria_cine.png` repintado.
- Emissores: flipbook por tempo (laço) ou por vida em `tsm_shell/streak/ring/column/fall`; partícula nasce menor e cresce (`v.bud`);
  `tsm_trail`/`tsm_traild` = rastro de fogo e fumaça no caminho de quem cai (meteoros, esfera do Hell Flare).
- Fidelidade: o clarão deixou de ser estrela de 4 pontas (bloom macio); `flare4/flare8/star/cross` da camada HQ e da cutscene viraram
  brilho redondo; as "estrelas" do Julgamento e do Zero Absoluto (magias de 8.28 sem ficha do anime) viraram brilho/estilhaço de gelo.
  Ficam as estrelas que as fichas descrevem (Corte Dimensional, Barreira Lunar).
- Explosão (`boom`) só onde a ficha diz que a magia explode: Hell Flare (impacto), impactos de meteoro, Nuclear Flare.
- Hell Flare: a pesquisa em `data/tensura_codex.js` descreve a obra de Benimaru como barreira em cúpula cheia de Chama Negra; o jogo
  mantém a cúpula rubra com miolo negro de 8.28. [incerto: cor da cúpula; precisa de frame do anime para decidir.]
- Prévia (`tools/spell_cine_preview.py`): modo GAME é o padrão (sem bloom, soma aditiva cortada em 1, textura por ponto) para não
  mostrar mais brilho do que o jogo mostra. `GAME=0` volta ao modo antigo.

# Magias em grande escala (8.28)

Objetivo: as magias de Tensura com a escala do anime (domos, chuvas de meteoros, cortes
dimensionais e selos de dezenas de blocos) sem estourar o orçamento de partículas.

Dados: `LegacyOfEtheria_BP/scripts/data/grandscale.js` (tabela `GRAND_SCALE` + magias novas
`GRAND_NEW`). Efeitos: `systems/tensuramagic.js` (selos, domos, colunas, meteoros e ondas),
gerados por `tools/grand_scale_fx.py` (textura de selos 4x2 + `tsm_seal`/`tsm_vseal` + ícones).

## Regras gerais

- **Área visual = área de dano.** O selo no chão tem cerca de 2 vezes o raio real e a borda marca
  onde o dano termina.
- **Escala por maestria.** A magia grande começa em 85% do raio e chega a 100% com maestria 10
  (`grandK`). As outras magias continuam com `1 + 0.01 * maestria`.
- **Queda com a distância.** `mult = 1 - fall * (d/R)^1.5`. No centro o dano é total; na borda
  sobra 55–65% do dano.
- **Aviso (telegraph).** A preparação dura 18–30 ticks (`grand.wind`, encurta 2% por nível de
  maestria). Durante esse tempo aparecem o selo no chão ou no céu e um anel de borda, que se
  renovam a cada 36 ticks.
- **Repulsão.** As magias em área sem puxão empurram os alvos para fora do centro
  (`knock` na tabela).
- **Mana e recarga** sobem junto com o tamanho (tabela abaixo). Os níveis de desbloqueio não mudaram.
- **Dano a blocos:** `GRAND_BLOCKS` em `config.js` vem **DESLIGADO**. Ligado, só afeta blocos
  fracos (grama alta, flores, folhas, neve fina, vinhas…); com fogo, grama vira terra; com gelo,
  água vira gelo. Respeita `mobGriefing`, processa 24 blocos por tick e no máximo 160 por
  conjuração (`systems/grandcrater.js`).
- **Custo:** poucas partículas grandes e de vida longa. O nível de FX reduz a quantidade de
  detalhes, nunca o tamanho. Cada magia grande tem um teto de vivas (`GCAP` 560/300/130). Durante
  a cutscene, a camada da magia fica limitada a 220/100/30 (`tsmCineCap`).
- **Cutscene** (`spellcine.js`): o enquadramento, a altura do selo no céu, o comprimento do feixe
  e o tremor de câmera acompanham o tamanho da magia. Só usa APIs estáveis (camera fade e
  camerashake).

## Escala antes → depois (raio de dano / alcance; maestria 10)

| magia | antes | depois | selo | altura | mana / cd | forma (anime) |
|---|---|---|---|---|---|---|
| Hell Flare (hellflame) | r7.5, alc22 | r16, alc32 | 34 | 44 | 36/12 → 50/18 | domo hexagonal de chamas negras + coluna |
| Black Flame | r3.5 | r6 | 12 | 18 | 30/7 → 34/8 | esfera de chama negra |
| Dark Flare | r7.5, alc24 | r13, alc30 | 26 | 22 | 40/12 → 52/16 | esfera de vazio que colapsa |
| Meteor Rain | r13.5, alc30 | r22, alc42 | 46 (céu) | 60 | 90/40 → 115/48 | 12 meteoros de 4–6 blocos, crateras |
| Heat Wave | cone 9 | cone 16 / 120° | – | – | 24/8 → 30/9 | frente de calor |
| Hell Gate | r12, alc26 | r18, alc32 | 38 (vertical) | 18 | 80/35 → 95/40 | portal vertical + pilares + sucção |
| Dimension Cut | feixe 26 × 2.4 | 50 × 3.4 | 14 | – | 55/16 → 65/18 | fenda no chão ao longo da linha |
| Gravity Collapse | r10.5, alc24 | r15, alc30 | 32 | 26 | 70/28 → 85/32 | singularidade + disco de acreção |
| Gravity Manip | r7.5 | r10 | 20 | – | 34/14 → 40/15 | campo de puxão |
| Death Storm | r15, alc24 | r30, alc36 | 30 | – | 80/40 → 110/50 | nuvem + vórtice, 26 golpes de r5 |
| Disintegration | r4.4 | r7 | – | 40 | 40/14 → 46/15 | coluna que desintegra |
| Black Thunder | r9, alc26 | r18, alc32 | 30 | 40 | 55/18 → 70/20 | nuvem negra, 12 raios de r4 |
| Black Lightning | feixe 30 × 1.1 | 44 × 1.8 | – | – | 28/8 → 32/9 | raio com halo |
| Megiddo | feixe 40 × 4.6 | 60 × 6 | 40 (céu) | 70 | 120/60 → 140/60 | selo sagrado no céu, lentes + agulhas |
| Genesis Ray | feixe 40 × 3.9 | 56 × 5 | 26 | 50 | 110/50 → 125/50 | coluna de luz |
| World End | r21, alc30 | r30, alc40 | 60 | 60 | 140/120 → 160/120 | esfera de vazio caindo |
| Drago Nova | r21 | r30 | 56 | 40 | 100/55 → 115/55 | anéis + domo |
| Storm Dragon | saltos padrão | 10 saltos, alc20 | – | – | 90/45 → 100/45 | – |
| Grandspells gs_* | r9–13 | r15–22 | – | – | sem mudança | só o raio aumenta |

Antes, os selos tinham de 8 a 22 blocos e as colunas, cerca de 15.

## Magias novas (categoria "Extra", com fases cast → windup → release → impact)

| id | nome | elemento / raridade / nv | forma | raio | mana / cd |
|---|---|---|---|---|---|
| gsm_flare_circle | Flare Circle | fogo / épica / 40 | campo de chamas por 5 s | 13 | 58/22 |
| gsm_judgment | Judgment | luz / lendária / 58 | lanças de luz caindo de um selo | 15 | 95/38 |
| gsm_thunder_storm | Thunder Storm | raio / lendária / 56 | tempestade com 24 golpes | 24 | 100/42 |
| gsm_absolute_zero | Absolute Zero | gelo / lendária / 55 | congelamento em área | 16 | 92/40 |
| gsm_gaia_quake | Gaia Quake | terra / lendária / 52 | terremoto ao redor do conjurador | 20 | 90/40 |
| gsm_wind_storm | Wind Storm | vento / lendária / 50 | furacão que puxa | 20 | 88/38 |
| gsm_nuclear_flare | Nuclear Flare | fogo / mítica / 70 | explosão nuclear | 20 | 150/70 |

## Medições (simulador `tools/sim/tsmbench.mjs`, pico de partículas vivas alto/médio/baixo)

| magia | antes (alto/baixo) | depois alto/médio/baixo | chamadas/tick |
|---|---|---|---|
| hellflame | 313/85 | 470/265/126 | 18 |
| meteor_rain | 196/52 | 345/171/75 | 30 |
| gravity_collapse | 409/107 | 560/300/130 | 16 |
| death_storm | 409/108 | 560/300/130 | 12 |
| dimension_cut | 332/88 | 383/215/103 | 10 |
| hell_gate | 407/105 | 537/288/125 | 27 |
| megiddo | 430/110 | 560/300/130 | 12 |
| black_thunder | 435/113 | 565/303/133 | 19 |
| black_lightning | 458/119 | 599/321/141 | 9 |
| world_end | 430/110 | 476/267/122 | 17 |
| drago_nova | 430/110 | 560/300/130 | 13 |
| genesis_ray | – | 667/383/183 | 36 |
| gsm_nuclear_flare | novo | 515/286/122 | 13 |
| gsm_thunder_storm | novo | 565/303/133 | 17 |

As demais magias ficam abaixo desses números. Na cutscene (`cinebench`), o total entre cena e
magia ficou assim:

| | alto | médio | baixo |
|---|---|---|---|
| megiddo / world_end / genesis | ≤ 802 | ≤ 427 | ≤ 190 |
| drago_nova / storm_dragon / chaos_king (antes) | 1036/1196/1093 | 573/700/632 | 267/351/304 |
| drago_nova / storm_dragon / chaos_king (depois) | 938/906/889 | 497/517/489 | 213/247/215 |

Ainda passa da meta de 900/480/200 porque a camada da própria cena (já existente) consome sozinha
556–707 partículas no nível alto.

Validação feita apenas no simulador e no renderizador de prévias, não no jogo.

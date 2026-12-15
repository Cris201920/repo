# Auditoria — raça Fera (Beastkin) e transformações

## O que já existia (antes desta etapa)
- **Raça** `beastkin` (data/races.js): Beastkin (1) → Lobo-Guerreiro (2a) → Licantropo (3a) · Caçador (2b) → Predador (3b) · Lorde Demônio (`_ld`).
  Aparência humanoide: corpo Etheria `beastkin` (orelhas + cauda, `etheria:race`), estilo de postura `etheria:rstyle = beast`.
- **Formas** (data/beastforms.js + systems/beastforms.js, executor `beastform`): Forma Fera (nv 10), Rei Besta (nv 40, estágio 2),
  Besta Real (nv 70, estágio 3). Habilidades ativas (itens `etheria:sk_*`), buffs, rugido/pisada com dano, aura de brasas, HUD.
- **Corpo**: propriedade `etheria:bform` 0..3 (client_sync) → 3 geometrias únicas de Carrion (leão) geradas por tools/beast_bodies.py
  (fera/rei/real), render controller `etheria_player_beastform`, 2 animações (vida e ataque), hitbox maior (`etheria:bform_N`).
- **Transição**: só `playTransform(p, "evo")` (animação genérica de evolução da raça) + troca instantânea da geometria 6 ticks depois.
- Menu: Raça → "Transformações de Carrion" (systems/ui/menus.js `openBeastForms`).

## O que faltava frente ao pedido
| Pedido | Situação antes |
|---|---|
| Espécies próprias (lobo, tigre…) | **Não**: um único modelo (leão de Carrion) para todas as linhagens |
| Formas intermediárias (parcial/híbrida/completa/evoluída/desperta) | Parcial: 3 corpos prontos, sem crescimento progressivo |
| Surgimento progressivo de orelhas/focinho/garras/presas/cauda/juba/chifres | **Não** (troca instantânea) |
| Animações de transição (humanoide→híbrida, híbrida→completa, retorno, evolução, despertar) | **Não** (só a animação genérica "evo") |
| Manifestação de poder no fim | Rugido/partículas sem pose sincronizada |
| Locomoção por espécie (andar/correr/saltar/atacar/idle) | Uma animação de vida + um ataque, iguais para tudo |
| Olhos brilhantes, ondas de impacto, pouso, aura por espécie | Só brasas/anéis genéricos; sem pouso; olhos sem brilho |
| Voltar à forma humana com animação / desfazer | Volta instantânea ao fim do tempo; sem botão de desfazer |
| Dragão-kin/serpente | Não pertence à raça Fera: é a raça Dragonoide/linhagens (formas dracônicas próprias, fora desta área) |

## Plano aplicado (ver tools/beast_species.py)
- Espécie pela linhagem: **Leão** (Beastkin/Carrion), **Lobo** (Lobo-Guerreiro/Licantropo), **Tigre** (Caçador/Predador) —
  propriedade `etheria:bsp` 0..2. Formas: híbrida (Forma Fera), completa (Rei Besta), desperta (Besta Real); "evoluída" = peças
  extras (osso `evo`) que aparecem no estágio 3+/Lorde (`etheria:tier`/`etheria:lord`, já sincronizadas).
- Mesmo esqueleto para as 9 geometrias, com ossos de traço escaláveis (focinho, orelhas, garras, dedos, cauda, pelagem, juba,
  chifres, espinhos) → a animação de transição faz o surgimento progressivo.
- Transição por `etheria:btr` 0..6 (1 humanoide→híbrida, 2 →completa, 3 retorno, 4 evolução, 5 despertar, 6 retorno exausto);
  efeitos do script sincronizados aos mesmos tempos.

## Estado após a implementação (simulador; não testado no jogo)
- Feito: 9 corpos (3 espécies x 3 formas, 129–245 cubos, texturas 256 px indexadas), traços surgindo por escala de osso, 6 animações de
  transição + marcha/ataque por espécie, olhos e marcas brilhantes (`Material.tr_glow`), efeitos sincronizados (energia, garras, coluna,
  rugido/ondas/tremor, dano do rugido no instante da pose), retorno animado, desfazer no menu, evolução de forma, poeira e onda no pouso.
- Testes: `node tools/sim/beastsim.mjs` (lógica + referências cruzadas), smoke/hitsim/namesim, prévias em `tools/beast_preview.py`.
- Limitações: a geometria troca no 1º tick (o corpo da fera nasce com os traços recolhidos e escala ~0,74, não é um "morph" contínuo do
  modelo do jogador); passadas usam o balanço vanilla (pela distância, sem deslizar) + postura por espécie; sem som de uivo vanilla
  (lobo usa rosnado); dragão/serpente continua na raça Dragonoide.

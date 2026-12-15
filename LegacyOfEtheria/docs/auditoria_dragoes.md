# Auditoria dos dragões remodelados

Veldora, Velgrynd, Velzard, Veldanava (+ dragon_carmim, void_dragon, dragon_gelo, dragon_tempestade e o jogador transformado).
Geradores: `tools/dragons_ref.py` (modelos, texturas, controladores, entidades), `tools/dragon_states.py` (estados novos),
`tools/dragon_fx.py` (partícula `etheria:dragonfx` + âncoras `scripts/data/dragonfx.gen.js`). Conferência: `node tools/sim/dragonanimsim.mjs`.

## Estados (antes → agora)

| Estado | Antes | Agora | Gatilho |
|---|---|---|---|
| parado / andar | sim | sim (piscar, sobrancelhas, dedos) | movimento |
| correr | não | `run` | modified_move_speed > 0,3 |
| descanso | não | `rest` | `etheria:dpose` 1 (parado, sem jogador perto / jogador agachado) |
| defesa (asas recolhidas) | não | `defend` | `dpose` 2 (3 golpes em 2 s / jogador agachado ferido) |
| morte | sim | sim | `is_alive` |
| mordida / garra / cauda | sim | sim (mandíbula, dedos) | `etheria:dact` 1/2/3 |
| preparo + bote | não | `lunge` | dact 13 (golpe corpo a corpo, habilidade "lunge") |
| rugido / sopro | sim | sim (preparo, pescoço, olhos) | dact 4/5 |
| decolagem (abertura gradual das asas) | parcial | `lift` 1,2 s | chão → ar, dact 6 |
| bater asas / voo contínuo / subida / planar e curvas | sim | sim (+ inclinação `bank`) | `etheria:fly` 1..3 |
| descida | mergulho | `fly_dive` (pernas baixas, asas em V) | fly 4 |
| voo rápido | não | `fly_fast` | `dpose` 3 (velocidade no ar) |
| pouso | sim | `land` 1 s (frenagem com as asas) | ar → chão, dact 7 |
| rugido intimidador | não | `intimidate` | dact 11 (haki/aura) |
| investida aérea | não | `aircharge` | dact 12 (golpe/bote no ar) |
| expansão das asas | não | `wings` | dact 14 |
| aura / poder | não | `aura` / `power` | dact 10 / 9 |
| pisão (onda de choque) | não | `stomp` | dact 15 |

## Ossos novos (nomes antigos mantidos)

`rb_eye_l/r` (olhos, brilho `entity_emissive_alpha`), `rb_brow_l/r`, `rb_crest` (Veldora, Veldanava), dedos/garras
`<pé>0..3` (ocidentais) e `rb_alf0..4` (serpentes). Ossos: Veldora 81, Velgrynd 67, Velzard 80, Veldanava 85.

## Limites

- Velgrynd e Velzard são serpentes sem asas nem patas traseiras (design): estados de asa usam leque/juba e o corpo.
- O limiar de corrida (0,3) é estimado; z-fighting dos ocidentais já existia.
- Âncoras dos efeitos vêm de poses amostradas (aproximadas). Conferido só no simulador.

# Auditoria: cidades, vilas e estruturas geradas

Escopo: `systems/settlements.js` (as 4 cidades procedurais: Dwargon, Cidadela Carmesim, Acampamento da Horda e Santuário),
`systems/worldgen.js` (reinos, vilas de ogros, acampamentos e ruínas em `.mcstructure`), `systems/structures.js` (estruturas clássicas),
`systems/placer.js` (núcleo de colocação), `systems/tempest.js` (só a escolha do local), `systems/natgen.js` (estruturas nativas:
só ativação, nada é colocado por script).

Os números de linha abaixo são da versão **anterior** à correção (commit `4a64c01`). Todos os defeitos marcados "reproduzido" foram
medidos no simulador (Node), não no jogo.

## 1. Causas-raiz

### 1.1 Cidades procedurais (`settlements.js`)

| # | Sintoma | Causa-raiz (arquivo:linha) | Reprodução |
|---|---------|----------------------------|-----------|
| C1 | **Cidadela Carmesim sem telhados, sem praça, sem acabamento**; "construída" mesmo assim | Paleta `guy` com nomes de bloco que não existem no Bedrock: `red_nether_bricks` e `nether_bricks` (corretos: `red_nether_brick`, `nether_brick`) (`settlements.js:94`). O `fill` falha com exceção, é repetido 40 vezes (`:184`), entra na lista de pulados e, depois de 3 rodadas, a cidade é marcada `built = 1` com os comandos faltando (`:251`, `:304`). | 78 de 154 comandos da Carmesim têm bloco inválido (51%). |
| C2 | Cidade **flutuando** (floresta) | O local é amostrado com `getTopmostBlock` sem pular folhas/troncos (`sample`, `:59`): em floresta a "altura do chão" é a copa das árvores. | A altura média da amostra vira a copa (≈ +5). |
| C3 | Cidade **flutuando/enterrada** em encosta | Um único nível `y` para a pegada inteira; a base só desce 4 blocos (`:122`) e a limpeza só sobe 13 (`:121`). O local aceito é o de menor desnível entre 9 candidatos, **sem limite** (`:82`): um morro de 30 blocos é aceito se for o "melhor". Só 7 pontos são lidos (`sample`). | Desnível > 4 = vão sob a borda; > 13 = morro atravessando prédios. |
| C4 | **Ruas interrompidas** | As 4 faixas de rua vão até `R+2` (`:124`), mas a muralha fecha os 4 lados e só o sul tem portão. | 3 de 4 ruas terminam numa parede. |
| C5 | **Casas/torres sobrepostas**, telhado quebrado | Posições fixas sem reserva de pegada: telhados das casas em `(±16,±16)` (`:147`) atravessam as torres de canto (`:138`); no acampamento, dois telhados se cruzam. | 2 telhados atravessando torre/salão em Dwargon. |
| C6 | **Caminhos sem conexão** | Portas das casas viradas para leste/oeste sem nenhuma trilha até a rua em cruz. | — |
| C7 | **Geração parcial em limite de chunk** | `loadArea` confere só o bloco do CENTRO (`:40`) com tickingarea circular de raio 3; os chunks da borda podem não estar prontos e o fill falha (vira C1). Tickingarea própria (`etheria_st`) fora do núcleo `placer.js` (soma com as 6 do placer + Tempest + origem: risco de passar de 10). | — |
| C8 | **Cidade incompleta para sempre / retomada** | Progresso não é salvo: reinício no meio refaz tudo; com falha, `built = 1` após 3 tentativas (`:251`) e nunca é concluída. | — |
| C9 | **Sobreposição com outras estruturas / duplicação** | `findSite` não confere Tempest, estruturas do worldgen, arenas nem blocos já construídos; Tempest (700-1300 do spawn) também não confere as cidades (`tempest.js:79`) e pode cair sobre a Carmesim (760) ou o Santuário (940). | — |
| C10 | **NPCs presos** | `standAt` só procura na altura `y` fixa (`:202`); com o terreno diferente do plano o NPC não nasce ou nasce dentro de bloco; luz de teto em `y+2` dentro das casas ocupa a altura da cabeça. | — |

### 1.2 Estruturas `.mcstructure` (worldgen / structures / placer)

| # | Sintoma | Causa-raiz | Reprodução |
|---|---------|-----------|-----------|
| W1 | Reinos/vilas **flutuando ou enterrados** na borda | `checkSite` amostra só ±38% da pegada (`worldgen.js:120`) e usa a altura do CENTRO (`:129`): borda em declive não é vista; um buraco/morrinho no centro afunda/levanta tudo. Nenhum calço depois de colocar. | Análise dos `.mcstructure`: a fundação própria tem `floor` camadas (3-14); acima do piso, 33-50% das células são `structure_void` (o morro fica dentro). |
| W2 | Estrutura clássica **sobre a copa** / em encosta | `surfaceY` usa `getTopmostBlock` sem pular folhas (`structures.js:100`) e o local automático não confere desnível nenhum (`:118`). | — |
| W3 | Estrutura grande **nunca gerada em voo** (structsim "NÃO" com R=12, "ok" com R=16) | `pickFarSite` (`placer.js:270`): jogador rápido = nenhum chunk pode ser forçado, então a pegada INTEIRA tinha de estar carregada com a borda a 136-200 blocos; Milim (117 de largura) precisa de ~260 blocos carregados à frente. Com 12 chunks (192 blocos) isso é impossível; com 16 (256) cabe. Ou seja: em celular (8-12 chunks) os reinos só nasciam com o jogador parado/lento. | structsim: `R=12 milim_reino NÃO`, `R=12 guy_dominio NÃO`. |
| W4 | Guardas **presos em paredes** | Mobs da estrutura clássica nascem em ponto aleatório ±5 sem conferir o bloco (`structures.js:90`). | — |
| W5 | Trava de duplicação falha | `tag = id + x + z` concatena sem separador (`structures.js:35`, `:55`): `"a"+1+23` = `"a"+12+3`; a versão bloco a bloco usava outra chave que nunca batia. | — |

Estruturas nativas (`natgen.js`): o gerador do jogo já usa `grounded`/`unburied` com `adjustment_radius 4`; fora do alcance do script.

## 2. O que foi reconstruído

### 2.1 `systems/citygen.js` (novo, puro e determinístico)
* **Levantamento** de toda a pegada + 12 de margem, de 2 em 2 blocos: chão sem folhas/troncos/plantas, topo com árvores, água/lava e
  blocos artificiais. Salvo compactado (1 caractere por amostra) em `etheria:settle_s_<id>`.
* **Nota do local**: rejeita água > 6%, construções > 2%, desvio médio > 3,5 e desnível > 16.
* **Traçado por estilo** (identidade): Dwargon = muralha quadrada de tijolo de ardósia profunda, grade de travessas, telhados de duas águas, chaminés de forja;
  Carmesim = muralha alta de pedra-negra com portões largos, agulhas íngremes, lanternas de alma, obelisco; Horda = paliçada circular de
  toras, raios a partir da fogueira, tendas de lã/feno; Santuário = sem muralha, anel de trilha, pagodes de cerejeira, 8 pilares de quartzo.
* **Distritos**: salão (norte), quartel (junto ao portão), mercado (leste da praça), forja(s), taverna, casas; torres nos cantos e ao lado
  de cada portão; postes de luz a cada ~7 blocos junto às ruas; decoração só em células livres (nunca na rua nem na frente de porta).
* **Ruas como grafo**: praça -> avenidas -> portões (e estrada de acesso), anel interno, travessas só no que sobra; trechos sem ligação são
  podados. Toda porta encosta numa rua ou ganha uma trilha de 1 bloco.
* **Sem sobreposição**: lote = pegada livre + 1 bloco de folga (tabela de somas, O(1)); torres reservadas antes.
* **Relevo**: alvo = chão real limitado a y0 ± dev; superfície 1-Lipschitz (degrau <= 1) por envoltórias; ruas com a praça fixa (cone);
  cada lote é um patamar na altura da rua em frente à porta. Fundação `fill ... keep` até o chão real (-2) + troca de água/lava;
  limpeza até o topo real (árvores, morro). Fora da cidade, transição suave e terreno intocado onde não precisa.
* **NPCs**: ponto em rua livre perto do prédio do papel (guarda no portão, ferreiro na forja, comerciante no mercado...), sem repetir.

### 2.2 `systems/settlements.js`
* Candidatos (base + anéis de 70 e 150) filtrados por conflito com Tempest, outras cidades, estruturas do worldgen e arenas.
* Tudo passa pela **fila única do `placer.js`** (`holdRegion` confere todos os chunks; sem tickingarea própria).
* Obra com **orçamento** (6000 blocos e 16 comandos por tick; 24000/64 só quando o jogador espera na origem/viagem); comando cujo chunk
  não está carregado **espera** (e pede a área de novo após 5 s), nunca é pulado; **progresso salvo** a cada 30 comandos (retoma depois
  de reiniciar, sem duplicar: as operações são idempotentes e a ordem é fixa).
* **Verificação**: cada coluna de fundação é conferida no mundo e calçada até o chão; piso faltando -> uma passada completa de reparo.
  Só então `built = 1`.
* Saves antigos: cidade v1 construída fica como está; v1 incompleta é concluída com o gerador novo no mesmo lugar; `!aldeia refazer <id>`
  reconstrói no mesmo lugar; `!aldeia diag` mostra o registro da obra.

### 2.3 Outras correções
* `worldgen.checkSite`: grade 7x7 cobrindo a pegada inteira, altura = mediana, rejeita vala maior que a fundação própria; calço
  (`placer.underpinBox`) depois de colocar.
* `structures.js`: chão sem folhas (`groundAt`), conferência de desnível da pegada (`siteFlat`), calço, guardas só em chão + 2 de ar,
  chaves de trava com separador.
* `placer.pickFarSite`: para quem voa, a faixa é reduzida até a pegada caber no alcance REALMENTE carregado naquela direção
  (`loadedReach`, mínimo `WORLDGEN.fastMinEdge` = 56).
* `tempest.js`: candidatos perto de uma cidade são pulados.

## 3. Testes (simulador)
* `node tools/sim/citysim.mjs [--dump <dir>]` — mundo de voxels com fill real; planos de 4 estilos x 6 terrenos x 5 sementes; pipeline do
  jogo em plano/colinas/montanha/vale com rio/lago/floresta/ruína; chunks longe + tickingareas removidas no meio; reinício no meio
  (mundo final idêntico à obra sem interrupção); refazer (idempotente); chamada dupla; laço normal.
* `python3 tools/city_preview.py <dir> <saida>` — vista de cima + cortes de terreno.
* `node tools/sim/structsim.mjs` — voo rápido com R=12 passa a gerar.

## 4. Limitações
* Simulador, não o jogo: custo real dos comandos, tempo de carregamento de chunk e o comportamento exato do `fill` no Bedrock são aproximações.
* Planejamento roda uma vez por cidade por sessão (~25 ms no Node com JIT, ~100-150 ms sem JIT; no QuickJS do celular deve ser maior).
* Cidades v1 já construídas não são apagadas nem trocadas automaticamente (use `!aldeia refazer`); a nova obra sobrescreve só a pegada.
* Estruturas nativas (feature rules) continuam dependendo do posicionamento do gerador do jogo.

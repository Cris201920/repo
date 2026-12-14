# Pesquisa Tensura para o Legacy of Etheria

Objetivo: levantar magias, ataques, Nomeação e contato com demônios de *Tensei Shitara Slime Datta Ken* para guiar alterações no addon.
Nenhum código do jogo foi alterado. Este arquivo é só pesquisa.

Legenda de confiança:
- **[web]** confirmado por trecho de resultado de busca (URL ao lado).
- **(memória, não verificado online)** conhecimento do autor da pesquisa, sem checagem online.
- **[incerto]** não confirmado; verificar antes de implementar.

---

## 1. Fontes consultadas

**Limitação importante:** o `WebFetch` não abriu NENHUM site (tensura.fandom.com, minecraft-guides.com, en.wikipedia.org, breezewiki.discard.no: todos `getaddrinfo ENOTFOUND`, host fora da lista de rede liberada da sessão). Só o `WebSearch` funcionou, e ele devolve apenas resumos curtos. Ou seja: **nenhuma página da wiki foi lida na íntegra**. Para ler as páginas, o usuário precisa liberar na rede da sessão: `tensura.fandom.com`, `www.minecraft-guides.com`, `en.wikipedia.org` (e, se quiser, `breezewiki.discard.no`).

Fontes que apareceram na busca e das quais há trecho/resumo (não a página lida):

| Fonte | O que deu |
|---|---|
| https://tensura.fandom.com/wiki/Magic | existência de Dark magic (usada por daemons) |
| https://tensura.fandom.com/wiki/Aspectual_magic | Gravity magic: aumenta/reduz gravidade num objeto ou área |
| https://tensura.fandom.com/wiki/Dark_Lightning | Raio Negro como magia de Tempestade inerente a Veldora |
| https://tensura.fandom.com/wiki/Battle_at_the_Goblin_Village | nomear goblins/lobos os fez evoluir; Rigurd virou Hobgoblin; Ranga virou Tempest Wolf |
| https://tensura.fandom.com/wiki/Daemon , /Testarossa , /Black_Numbers | existência dos 7 Primordiais e da Black Numbers |
| https://www.minecraft-guides.com/mod/tensura-reincarnated/wiki/naming-monsters/ | adaptação do mod: mob precisa se submeter; escolhas Subdue / Evolve / Endow; custo sai da magicule atual |
| https://www.moocota.com/tensura-akuma-ichiran/ | lista de Primordiais, nomes em francês cores |
| https://quotetheanime.com/reincarnated-as-a-slime/diablo-wiki/ , https://myanimelist.net/character/203535 | Diablo recrutou Ultima/Testarossa/Carrera |
| https://myanimethoughts.com/unraveling-tensuras-celestial-tapestry-gods-dragons-primordial-devils-family-tree-explained | árvore de dragões/primordiais (só título) |
| https://mystiqora.com/?p=14077 | "Seven Primordial Demons" (só título) |

Itens abaixo sem marcação de URL vêm de **memória**. Importante: o addon do usuário já tem um "código de pesquisa" feito em sessão anterior (`data/tensura_codex.js`) que cita "tensura.fandom.com ... × lang do mod tensura-neoforge-2.0.1.5". Isso é dado do usuário, não verificado de novo aqui.

---

## 2. Magias e ataques (tabela)

Tudo desta seção é **(memória, não verificado online)** salvo onde há [web]. Colunas: tipo = projétil / feixe / área / invocação / buff / controle / espacial. Custos e tempos canônicos quase nunca são numéricos na obra; a coluna "escala" sugere como mapear no jogo.

### 2.1 Magia elemental e aspectual (magias normais)

| Nome (canônico) | Usuário | Efeito | Elemento | Tipo | Escala sugerida |
|---|---|---|---|---|---|
| Fire Ball / Flame Lance / Fire Storm | maioria dos magos | bola, lança e tempestade de fogo | fogo | projétil / feixe / área | tier 1-3 por mana |
| Water Blade / Water Cutter / Water Prison | magos de água, Rimuru | corte, prisão aquática | água | projétil / controle | tier 1-2 |
| Wind Blade / Air Buster [web: aspectual] | magos de vento | corte de ar, cone comprimido | vento | cone | tier 1-2 |
| Earth magic (Stone Shot, Earth Wall, Quicksand) | magos de terra | tiro, parede, areia movediça | terra | projétil / barreira | tier 1-2 |
| Thunder Lance / Thunder Storm | magos de raio | lança e chuva de raios | raio | feixe / área | tier 2-3 |
| Gravity magic [web: aspectual] / Gravity Collapse | Rimuru, magos | aumenta/reduz gravidade; Collapse implode a área | gravidade | área | tier 3-4 |
| Dark Flare | daemons, Rimuru | explosão de fogo negro em área | trevas/fogo | área | tier 4 |
| Hell Flare / Black Flame | Benimaru (arte mística), Rimuru | cúpula/prisão de chama negra que consome; Hell Flare vai até a área mirada | trevas/fogo | área, controle | tier 4-5 |
| Dark Lightning / Black Lightning [web: Veldora] | Veldora; Rimuru copiou | raio negro, dano alto | tempestade | feixe | tier 4 |
| Death Storm / Black Thunder (memória) | Veldora/Rimuru (storm) | nuvem negra, trovões caem em área | tempestade | área | tier 4-5 |
| Nuclear Cannon / Nuclear Flame / Bunker Break / Death Streak | magia nuclear (Rimuru, Milim, Diablo) | feixe térmico, estaca perfurante, esfera de morte | nuclear | feixe/área | tier 4-5 |
| Abyss Annihilation (Final Collapse Annihilation) (memória) | nuclear suprema | implosão em área enorme | nuclear | área | tier 5 (divino) |
| Cocytus (memória) | magia de gelo avançada | congelamento em catedral de gelo | gelo | área | tier 4-5 |
| Thunderstorm / Storm Blast (memória) | magia dos Dragões Verdadeiros | onda elétrica/elemental em cone | dragão | cone/área | tier 5 |
| Meteor Rain / Meteor (memória) | magos supremos | chuva de meteoros | fogo/terra | área | tier 5 |
| Spirit magic (Spirit Summoning, Elemental Colossus) (memória) | Shizu/Ifrit, Rimuru, Ramiris | invoca espírito elemental; Ifrit; elementais maiores | elemental | invocação | por mana + rank do espírito |
| Hakurou "Sakura" / Mist Sword (memória) | Hakurou | cortes em névoa; golpes múltiplos | físico | corte | escala por habilidade |

### 2.2 Magia espacial, cura, barreira e sagrada

| Nome | Usuário | Efeito | Tipo |
|---|---|---|---|
| Spatial Movement (memória) | Rimuru, Diablo | teleporte curto | espacial/mobilidade |
| Dimension Cut / Spatial Slash (memória) | Rimuru, Hinata (variante) | corte que ignora defesa | corte espacial |
| Gate / Hell Gate (memória) | Rimuru | portal; Hell Gate é portão de morte em área | espacial/invocação |
| Spatial Storage (memória) | vários | inventário dimensional | utilitário |
| Heal / Full Recovery (memória) | magos de cura, Rimuru | cura | cura |
| Multi Barrier / Holy Wall / Holy Field [Holy Field existe no addon] (memória) | Rimuru, Hinata (Holy Field) | barreira múltipla e santuário que anula magia inimiga | barreira |
| Disintegration (Fúria de Deus: Megiddo) (memória) | Hinata/ Rimuru | feixe sagrado que desfaz o alvo | feixe |
| Holy Ray (memória) | Rimuru, Hinata | feixe sagrado de espiritrons | feixe |
| Anti-Magic Area (memória) | Rimuru | zona que nega magia | buff/área |

### 2.3 Skills únicas / extras / ultimates

| Nome | Usuário | Efeito | Tipo | Observação |
|---|---|---|---|---|
| Predator → Gluttony → Beelzebuth (Senhor da Gula) (memória) | Rimuru | devora e isola; Beelzebuth devora skills e almas | devorar/absorver | existe no addon |
| Great Sage → Raphael (Senhor da Sabedoria) (memória) | Rimuru | cálculo/análise; Raphael altera a lei do mundo | suporte | existe (`greatsage.js`) |
| Heat Wave / Black Flame / Hell Gate (memória) | Rimuru | onda de calor, chama negra, portão | área | verificar quais já existem |
| Storm Breath / Storm Dragon (Veldora) (memória) | Veldora | sopro de tempestade, dragão de tempestade | feixe/cone | `gs_dragon_storm` no addon |
| Water Manipulation (memória) | Rimuru | controla água | controle | |
| Gravity Core / Death Storm / Dragon Eruption (memória) | Veldora/Rimuru/dragões | varia (esfera de gravidade, erupção) | área | [incerto] exatidão dos nomes |

### 2.4 Técnicas de espada

| Nome | Usuário | Efeito |
|---|---|---|
| Mist Sword / Neo / Ten (memória) | Hakurou | cortes de névoa, ilusão; "Neo" e "Ten" são evoluções [incerto] |
| Hakurou Sakura / Tempest Serpent (memória) | Hakurou, Rimuru | golpe múltiplo; "Tempest Serpent" (Rimuru) [incerto] |
| Hinata: Moonlight Style / Jade Sword / Lunar Barrier (memória) | Hinata | estilo Moonlight, Jade, Barreira Lunar [incerto] |
| Severing / Dimension Cut (memória) | Rimuru | corte espacial |
| Star Wind Dragon (memória) | Veldora (dragão) | [incerto] |

### 2.4 Mapeamento do mod "Tensura: Reincarnated"
Só 1 resumo [web] (minecraft-guides): o mod usa categorias de magia (Darkness, Dark, Gravity, Storm Creation etc.) e a Nomeação tem 3 modos (Subdue/Evolve/Endow). Sem lista de magias lida.

---

## 3. Nomeação canônica

Regras abaixo = **(memória, não verificado online)** exceto [web].

1. **Quem nomeia:** seres de alto nível, em especial Demon Lords e criaturas com muita magicule; o nomeado precisa estar dentro da capacidade do nomeador. Rimuru nomeou goblins, lobos [web: Battle at the Goblin Village], ogros, lizardmen etc.
2. **Custo:** gasta magicules (energia mágica) do nomeador; quanto mais forte o nomeado, mais caro. Nomear muitos de uma vez esgota. [web: Magicule] [web: minecraft-guides: o custo sai da magicule atual].
3. **Esgotamento do nomeador:** Rimuru entrou em "sleep mode / low-activity mode" (cerca de 3 dias) após nomear dezenas de goblins e lobos [web: Sportskeeda/ wiki resumo].
4. **O nomeado evolui:** Hobgoblin / Goblinas, Tempest Wolf, Kijin (ogros) [web].
5. **Corredor da Alma (Soul Corridor):** vínculo entre nomeador e nomeado que permite fluxo de magicule/ ecos de poder; nomeado se fortalece enquanto o nomeador está bem; comunicação por pensamento. **[incerto]** nem a obra nem a busca confirmaram detalhes; nenhum resultado de busca citou "soul corridor".
6. **Bênção do nomeador:** o nomeado ganha parte das proteções (Divine Protection) do nomeador. (memória, parcial)
7. **Falha:** se o alvo for fraco demais pode não suportar a evolução (risco de morte/colapso) [incerto]; se o nomeador não tem magicule, falha ou ele desmaia.
8. **Demônios:** nomear demônios (daemons) altera a "alma"; só funciona com consentimento/necessidade; Rimuru nomeou Diablo, Testarossa, Ultima, Carrera [web: quotetheanime/MAL]. Nomear primordiais gera ganhos enormes. Detalhes de regra [incerto].
9. **Mod Minecraft (adaptação):** mob precisa se submeter primeiro; 3 modos: Subdue (apenas subjugar), Evolve (evolui), Endow (evolui e ensina skills) [web: minecraft-guides].

---

## 4. Proposta: Nomeação entre jogadores amigos

Base: o addon do usuário na linha alternativa já tem `systems/naming.js` (ver seção 7). A proposta estende esse modelo.

### 4.1 Regras
- **Nomeador:** exige nível/tier mínimo (ex.: nível 30) OU raça Lord/estágio alto. Menu "Nomear" (abre menu: alvo próximo, mob/pet/NPC ou jogador).
- **Consentimento (jogador-alvo):** o alvo recebe um formulário (`MessageFormData`): "X quer te nomear `<nome>`. Aceitar / Recusar" com timeout de ~30 s. Sem aceite, nada é gasto.
- **Custo:** `mana = clamp(50% da mana atual, min 30)`, escala com o nível do alvo. Se faltar, falha sem gastar.
- **Esgotamento do nomeador:** Fraqueza II + Lentidão II por ~5 s (como já existe) + opcional "Modo Baixa Atividade" (Fraqueza longa) quando nomear acima do limite do dia.
- **Limite e recarga:** máx. N nomeados ativos (ex.: 3 + nível/20); recarga global de 10 min entre nomeações; 1 nome por alvo.
- **Efeitos no nomeado:** nome exibido (`givenName`), título "Nomeado por X", +atributos (+5) e +habilidades (+2) só na 1ª vez, **evolução**: avança 1 estágio de raça se elegível (ver `race.js`), buff "Bênção do Nome" (regen leve).
- **Aliança:** nomeado não toma dano das habilidades do nomeador (filtrar em `combat.js`/execução de skills por `namedBy`/`namedList`).
- **Corredor da Alma (vínculo):** enquanto ambos online e < 64 blocos: compartilha 5-10% de regen de HP/mana; botão "Teleportar até o nomeador" (recarga 5 min); chat privado (`!sussurro`); nomeador vê HP do nomeado no HUD.
- **Rompimento:** menu "Romper vínculo" de qualquer lado; nomeador recebe penalidade curta (Fraqueza) e nomeado perde bônus compartilhado mas mantém o nome. Reversível por operador (`!desnomear`).
- **Mob/NPC/pet:** nomear um pet domado ou mob dócil: evolui para variante forte, vira seguidor persistente (vínculo `tameOwner`).

### 4.2 Estruturas de dados
```
playerData.givenName: string | null
playerData.namedBy: { id, name } | null
playerData.named: [{ id, name, givenName, since, kind: "player"|"entity" }]   // máx N
playerData.nameCooldownUntil: tick
playerData.soulCorridor: { with: id, shareHp: 0.05, shareMana: 0.05, tpCd: tick } | null
world dynamic: pendingNaming Map<targetId, { from, name, expires }>
entityDynamicProperty "etheria:given_name", "etheria:named_by" (mobs/pets)
```

### 4.3 Eventos
- `entityHurt`: bloquear dano entre nomeador↔nomeado (opcional, só de habilidades).
- Loop de 2 s (padrão do `racial_soul.js`): aplica buffs de vínculo renovados (some sozinho ao desvincular).
- `playerSpawn`: reexibir nome (já existe).

---

## 5. Demônios e invocação canônica

Tudo **(memória, não verificado online)**, exceto [web].

- **Hierarquia (daemons):** Lesser (menores) → Greater → Arch Demon → Demon Peer/Lord candidate → **Primordiais (7 Primordial Demons)** [web: Daemon / moocota].
- **Primordiais por cor [web: busca / moocota, mystiqora]:** Rouge (vermelho) = Guy Crimson; Blanc (branco) = Testarossa; Noir (preto) = Diablo; Vert (verde) = Misery (alguns textos: Mizari); Jaune (amarelo) = Carrera; Violet (roxo) = Ultima; Bleu (azul) = Rain (um texto escreve Rhein). **[incerto]**: a alocação cor↔nome varia por fonte; Testarossa, Ultima e Carrera fazem parte do grupo dos "Black Numbers" de Diablo [web].
- **Ramiris não é demônio** (é espírito/Demon Lord, dragoa não; **[incerto]**: é uma fada/espírito labirinto). Veldora é Dragão Verdadeiro.
- **Invocação:** magia de invocação de demônios (Demon Summoning) cria um corpo temporário ("avatar") de um daemon do mundo espiritual. Invocação por ritual, com círculo mágico e oferenda. Demônios invocados cobram pagamento (contrato). Nome e essência: demônio aceita nome em troca de poder/serviço.
- **Pactos:** demônio entrega poder em troca de nome/sacrifício/serviço; ao ser nomeado evolui e fica ligado ao nomeador.
- **Espíritos:** invocação de espíritos elementais (por afinidade); rank menor → maior (Ifrit, etc.).

---

## 6. Proposta: contato com demônios (jogo)

### 6.1 Ritual
1. Item "Cristal de Convocação" + círculo (estrutura 5x5 de blocos ou item "Giz de Invocação") em local escuro; 3 oferendas (ex.: demonite fragment, osso, esmeralda) conforme o rank.
2. Canalização de 5-15 s (barra de ação, fumaça/partículas; interrupção cancela).
3. Resultado: sucesso → demônio aparece; falha → demônio hostil menor ou apenas explosão de partículas e dano (sem quebrar blocos).

### 6.2 Níveis (rank)
| Rank | Nome | Requisito sugerido | Dificuldade |
|---|---|---|---|
| 1 | Lesser | nível 10 | fácil |
| 2 | Greater | nível 30 | média |
| 3 | Arch Demon | nível 50 + oferenda rara | alta |
| 4 | Primordial | só via evento/boss + Nome (nunca invocação comum) | muito alta |

### 6.3 Contrato / barganha
Menu (ActionForm) com 3 ofertas aleatórias: (a) +habilidade temporária por vida máxima; (b) aliado por N minutos em troca de itens; (c) nome em troca de poder (vira aliado nomeado permanente, ver seção 4). Recusar encerra o ritual.

### 6.4 Demônio aliado nomeado
Usa a mesma estrutura de Nomeação de mob/entidade (`named[]`). Segue o jogador, usa skills do próprio rank, evolui ao nomear.

### 6.5 Riscos
Falha do ritual (5-25% por rank); demônio hostil se faltar oferenda; "marca do demônio": efeito negativo por 5 min.

### 6.6 Estruturas de dados
```
DEMONS = { id, name, rank, color, mobType, skills[], offerings[{item,count}], hostileChance, bargains[] }
playerData.pacts: [{ demonId, since, terms }]
playerData.summonedDemon: entityId | null
```

---

## 7. Mapeamento do que já existe

### 7.1 Repositório principal (`/home/user/repo/LegacyOfEtheria/LegacyOfEtheria_BP/scripts`)
- **Nomeação: não existe.** `grep` por `givenName`, `namedBy`, `naming`, `nomear` não retorna nada nos scripts.
- **Códex Tensura (`tsa_*`) e `tsm_*`: não existem aqui.** Só estão no outro projeto (ver 7.2).
- **Skills:** `data/skills.js` (308 linhas, `SKILLS`, `def(A(...))`, `exec.kind` = projectile, target_aoe, aoe_self, cone, beam, chain, heal, buff, dash, teleport, summon; mais devour/stomach), Predador/Glutonaria/Estômago presentes; `data/ultimates.js` (79 linhas: `ult_*` e `gs_*` grandes feitiços: meteor, dragon_storm, void_explosion, celestial_lance, glacial_prison, demonic_inferno, absolute_destruction); `data/powers.js` (linhas de poder: common/unique/supreme); Sábio: `sage*.js` + `greatsage.js` (Raphael via `ult_raphael`).
- **Demônios:** raça Demônio com estágios até Lord Demônio (`race.js`, `lordevo.js`, `particlewings.js`); Demonite Fragment como item de evolução; `demonic_inferno` como grande feitiço. **Sem** invocação ritual nem contratos.
- **Invocações:** existe `exec.kind: "summon"` (`systems/skills.js`, `skillkinds.js`) usado em skills de criação/summon.
- `systems/tempest.js` e `data/tempest.gen.js` existem (Tempest).

### 7.2 Outra linha do projeto do usuário (`/tmp/claude-0/s/959584226195/scratchpad/up_parts/full/LegacyOfEtheria_BP/scripts`)
- **`systems/naming.js` (58 linhas):** menu "NOMEAÇÃO": lista jogadores a até 16 blocos; formulário para digitar nome (até 20 letras); `nameTarget` custa max(30, metade da mana atual); nomeador ganha Lentidão III e Fraqueza II por 5 s; nomeado ganha `givenName`, `namedBy`, +5 pontos de atributo e +2 de habilidade, Regeneração e título na tela; 1 nome por jogador; `unname` para operador; nome reaparece ao entrar no mundo. **Sem** consentimento, evolução de raça, vínculo, limite, recarga.
- **`systems/racial_soul.js` (246 linhas):** passivas raciais vivas ("Alma Racial") com laço de 2 s e buffs renovados de 3 s; 5 graus de evolução; dados em `RACE_SOULS`. Padrão ideal para o Corredor da Alma.
- **`data/tensura_codex.js` (354 linhas):** `TENSURA_NEW` (napalm_burst, air_buster, nuclear_cannon, bunker_break, holy_ray, death_streak, hell_flare + colossais: nuclear_flame, cocytus, thunderstorm, abyss_annihilation, storm_blast, holy_field), `LORE`, `loreFor/sheetFor`, `SIG`, `RACE_SOULS`.
- **`data/tensuramagic.gen.js` (2695 linhas, gerado por `tools/magic_build.py`):** ~120 magias (Área Antimagia/Antichoque, Barreiras, Terra/Fogo/Gelo/Vento/Água/Raio/Trevas/Luz, Dominação/Marionete Demoníaca, Hipnos, Clarividência, Doppelgänger, Cuidado da Saúde, Reencarnação, Cortador Dimensional, Portão, Armazenamento Espacial, Criar Morto-Vivo, Maldição, **Invocar Demônio, Invocar Elemental/Elemental Maior, Invocar Basilisco, Invocar Cão de Caça, Invocar Otherworlder**), kinds: buff, projectile, summon, field, bind, target_aoe, beam, storm, cone, wave, heal, teleport, sense, link, enderchest.
- **`systems/magicbar/` (689 linhas):** hotbar mágica: `state.js` (gerenciador + persistência), `input.js` (gatilhos), `cast.js` (adaptador para castSkill), `hud.js`, `menu.js`.

---

## 8. Lacunas vs. addon

**Magias (canônicas que faltam ou não foram verificadas no repo principal):** Dark Flare, Death Storm (confirmar), Meteor Rain como magia normal, Spatial Movement/Dimension Cut (existe "Cortador Dimensional" só na outra linha), Hell Gate, Heat Wave, Multi Barrier / Holy Wall (separados), Lunar Barrier / Moonlight Style (Hinata), Mist Sword / Sakura, Tempest Serpent, espíritos elementais (Ifrit, etc.), Dragon Eruption, Star Wind Dragon, Gravity Core.

**Nomeação:** consentimento do amigo, evolução da raça, nomear mob/NPC/pet, vínculo (Corredor da Alma), limites e recarga, esgotamento longo, rompimento, imunidade entre nomeador e nomeado, falha por alvo fraco, regras para demônios, modos Subdue/Evolve/Endow.

**Demônios:** ritual, círculo e oferendas, ranks, contrato/barganha, demônio hostil em falha, demônios Primordiais como NPC/boss, Black Numbers, espíritos (Spirit Summoning).

---

## 9. Lista priorizada de alterações em arquivos

1. **Portar o que já existe da outra linha** para o repo principal (baixo risco, alto ganho): `systems/naming.js`, `data/tensuramagic.gen.js` (+ `tools/magic_build.py`), `data/tensura_codex.js`, `systems/racial_soul.js`, registrar em `main.js`/`registry` e em `data/skills.js` via `registerSkillModule`.
2. **Nomeação v2** (`systems/naming.js` + `core/db.js`): consentimento via `MessageFormData`; `named[]`, limite e recarga; evolução de raça (chamar função de `race.js`); imunidade nomeador↔nomeado (em `systems/combat.js` e execução de skills em `systems/skills.js`).
3. **Corredor da Alma** (novo `systems/soulcorridor.js` no padrão do `racial_soul.js`): regen compartilhada, TP, chat, HUD; botão "Romper".
4. **Nomear mob/pet/NPC** (`systems/naming.js` + `data/characters.js`/`tamedragons.js`): `etheria:given_name`, seguidor persistente.
5. **Demônios e invocação** (novos `data/demons.js`, `systems/demonsummon.js`; menu em `systems/ui/menus.js`): círculo, oferendas, ranks, contrato, falha hostil; mobs em `data/mobs.gen.js`/BP entities.
6. **Magias faltantes** em `data/skills.js` / `data/tensura_codex.js`: Dark Flare, Spatial Movement, Dimension Cut, Hell Gate, Heat Wave, Multi Barrier, Holy Wall, Lunar Barrier, Mist Sword, Sakura, Meteor Rain, Spirit Summoning.
7. **Primordiais** como bosses/NPCs nomeáveis (`data/bosses.js`, `systems/bossspawn.js`), só após 2-5.
8. **Texto/HUD e achievements** (`data/achievements.js`, `systems/hudhooks.js`, `systems/sagetips.js`): títulos "Nomeado por X", Primordial convocado.
9. **Pesquisa pendente:** liberar `tensura.fandom.com` e `minecraft-guides.com` na rede para confirmar todos os itens marcados (memória)/[incerto] antes de implementar números.

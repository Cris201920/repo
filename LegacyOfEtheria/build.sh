#!/bin/sh
# Gera em dist/: LegacyOfEtheria.mcaddon (BP + RP juntos), os .mcpack separados e (se existir) LegacyOfEtheria_Voz.mcpack — pacote de vozes em japonês, uso pessoal.
# 8.x: + LegacyOfEtheria_SageUI.mcpack — visual OPCIONAL do Grande Sábio (telas verdes). Antes de empacotar, a cópia do server_form.json dele é
# refeita a partir do principal e validada (tools/gen_sage_ui.py --sync); se a validação falhar, o pacote opcional fica FORA do .mcaddon.
cd "$(dirname "$0")" && mkdir -p dist && rm -f dist/*.mcaddon dist/*.mcpack
# texturas/modelos de reserva desenhados por código para o que o RP referencia e não existe (eram derivados de jars, fora do git);
# só cria o que falta — se os originais estiverem na pasta, eles ganham
python3 tools/fill_missing_textures.py || true
# 10.x: itens/ícones/traduções das magias do Tensura (data/skillmods/tensura.js); idempotente
python3 tools/guia_assets.py || echo "AVISO: tools/guia_assets.py falhou - corpos 3D das magias do guia não foram regerados"
python3 tools/tensura_spells.py || echo "AVISO: tools/tensura_spells.py falhou - magias do Tensura sem item na hotbar"
python3 tools/guia_icons.py || echo "AVISO: tools/guia_icons.py falhou - magias e artes do guia sem ícone próprio"
python3 tools/tomes.py || echo "AVISO: tools/tomes.py falhou - tomos ficam como estavam"
# dragões verdadeiros (Veldora, Velgrynd, Velzard, Veldanava): modelos/texturas/animações desenhados por código (prefixo etheria_ref_)
python3 tools/dragons_ref.py || echo "AVISO: tools/dragons_ref.py falhou - dragões verdadeiros ficam como estavam"
# 8.31: corpo do jogador que cresce (Amplificador)
python3 tools/unicas.py || echo "AVISO: tools/unicas.py falhou - Amplificador não muda o tamanho do corpo"
SAGEUI=""
if false && [ -d LegacyOfEtheria_SageUI ]; then   # 8.12: o visual do Sábio agora está DENTRO do pacote principal (RP/ui/server_form.json + textures/ui/etheria_sg); o pacote opcional não é mais gerado
  if python3 tools/gen_sage_ui.py --sync; then SAGEUI=LegacyOfEtheria_SageUI; else echo "AVISO: Sábio UI não passou na validação — fora do pacote."; fi
fi
# 8.32: covis de TODOS os chefes (structures/etheria_l, gerados por código e fora do git) + arenas do Altar (as 14 casas novas em escala). Antes dos ladrilhos.
python3 tools/lairs.py >/dev/null && python3 tools/lairs.py --check >/dev/null || { echo "ERRO: tools/lairs.py falhou - o mundo ficaria sem os covis"; exit 1; }
python3 tools/arena_void.py --check || { echo "ERRO: arenas com cratera (rode tools/arena_void.py)"; exit 1; }
python3 tools/keep_event.py --check || { echo "ERRO: chefe sem etheria:keep (rode tools/keep_event.py)"; exit 1; }
python3 tools/boss_home.py --check || { echo "ERRO: chefe sem construção própria ou nascendo solto (rode tools/boss_home.py)"; exit 1; }
# 8.32: comandos (/function etheria/...), item de barra rápida de toda habilidade ativa, retrato de todo chefe e ícone de todo item
node tools/gen_functions.mjs --check || { echo "ERRO: functions desatualizadas (rode tools/gen_functions.mjs)"; exit 1; }
for t in skill_items_missing boss_icons item_icon_map; do python3 tools/$t.py --check || { echo "ERRO: tools/$t.py --check"; exit 1; }; done
# 9.3: estruturas grandes em LADRILHOS (structures/etheria_t, gerados e fora do git; colocação sem pico de lag). As originais já ladrilhadas
# ficam fora do pacote (o jogo usa os ladrilhos; mesmo resultado bloco a bloco). Se a geração/validação falhar, vão as originais (como antes).
# KEEP_ORIG=1 bash build.sh mantém as originais também.
EXCL=""
if python3 tools/wg_tiles.py >/dev/null && python3 tools/wg_tiles.py --check >/dev/null; then
  [ "${KEEP_ORIG:-0}" = "1" ] || EXCL=$(python3 tools/wg_tiles.py --originals)
else
  echo "AVISO: ladrilhos das estruturas grandes não validaram — pacote com as originais."; rm -rf LegacyOfEtheria_BP/structures/etheria_t
fi
for p in LegacyOfEtheria_BP LegacyOfEtheria_RP LegacyOfEtheria_Voz $SAGEUI; do
  X=""; [ "$p" = LegacyOfEtheria_BP ] && X="$EXCL"
  [ -d "$p" ] && (cd "$p" && zip -9 -qr -X "../dist/$p.mcpack" . ${X:+-x $X})
done
# 6.55: o pacote de vozes originais (se existir) vai junto no .mcaddon — um único arquivo para importar
EXTRA=""; [ -d LegacyOfEtheria_Voz ] && EXTRA="LegacyOfEtheria_Voz"
XA=""; for f in $EXCL; do XA="$XA LegacyOfEtheria_BP/$f"; done
zip -9 -qr -X dist/LegacyOfEtheria.mcaddon LegacyOfEtheria_BP LegacyOfEtheria_RP $EXTRA $SAGEUI ${XA:+-x $XA}
ls -la dist

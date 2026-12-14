# Prévia dos FORMULÁRIOS da Nomeação e do Pacto a partir do texto REAL montado pelos scripts (node tools/sim/namesim.mjs --dump forms.json).
# Desenha um cartão parecido com a tela de formulário do Bedrock (painel cinza, título, corpo com códigos de cor §, botões). Fonte Unifont (pixel).
# NÃO é a tela do jogo (o tema do pacote de recursos, ui/server_form.json, muda o visual): serve para conferir texto, cores e quebras de linha.
# Uso: python3 tools/form_preview.py forms.json saida_prefixo   -> <prefixo>_nomeacao.png, <prefixo>_pacto.png
import json, re, sys
from PIL import Image, ImageDraw, ImageFont
FONT = ImageFont.truetype("/usr/share/fonts/opentype/unifont/unifont.otf", 16)
COL = {"0": (0, 0, 0), "1": (0, 0, 170), "2": (0, 170, 0), "3": (0, 170, 170), "4": (170, 0, 0), "5": (170, 0, 170), "6": (255, 170, 0), "7": (170, 170, 170),
       "8": (85, 85, 85), "9": (85, 85, 255), "a": (85, 255, 85), "b": (85, 255, 255), "c": (255, 85, 85), "d": (255, 85, 255), "e": (255, 255, 85), "f": (255, 255, 255)}
HIDDEN = re.compile(r"^(§e§t§h)?(§j§q)?(§t§[a-z])*(§r)?")

def runs(text, base=(255, 255, 255)):
    col, bold, out = base, False, []
    i = 0
    while i < len(text):
        if text[i] == "§" and i + 1 < len(text):
            k = text[i + 1].lower()
            if k in COL: col, bold = COL[k], False
            elif k == "l": bold = True
            elif k == "r": col, bold = base, False
            i += 2; continue
        out.append((text[i], col, bold)); i += 1
    return out
def draw_text(d, xy, text, base=(255, 255, 255), maxw=10000, center_w=None):
    x0, y = xy; lines = []
    for raw in text.split("\n"):
        cur, w = [], 0
        for ch, col, b in runs(raw, base):
            cw = FONT.getlength(ch) + (1 if b else 0)
            if w + cw > maxw and cur: lines.append(cur); cur, w = [], 0
            cur.append((ch, col, b)); w += cw
        lines.append(cur)
    for ln in lines:
        x = x0
        if center_w: x = x0 + (center_w - sum(FONT.getlength(c) + (1 if b else 0) for c, _, b in ln)) / 2
        for ch, col, b in ln:
            sh = tuple(c // 4 for c in col)
            d.text((x + 2, y + 2), ch, font=FONT, fill=sh); d.text((x, y), ch, font=FONT, fill=col)
            if b: d.text((x + 1, y), ch, font=FONT, fill=col)
            x += FONT.getlength(ch) + (1 if b else 0)
        y += 18
    return y
def button(d, box, text, dark=False):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=(48, 48, 52) if dark else (198, 198, 198), outline=(0, 0, 0), width=2)
    d.line([(x0 + 2, y0 + 2), (x1 - 2, y0 + 2)], fill=(90, 90, 96) if dark else (240, 240, 240), width=2)
    d.line([(x0 + 2, y1 - 3), (x1 - 2, y1 - 3)], fill=(28, 28, 30) if dark else (120, 120, 120), width=3)
    lines = text.split("\n"); h = 18 * len(lines); y = y0 + (y1 - y0 - h) / 2
    for ln in lines:
        draw_text(d, (x0, y), ln, base=(255, 255, 255) if dark else (50, 50, 50), center_w=x1 - x0); y += 18

def message_form(f, out):
    W, H = 720, 560; im = Image.new("RGB", (W, H), (20, 18, 28)); d = ImageDraw.Draw(im)
    for yy in range(H): d.line([(0, yy), (W, yy)], fill=(22 + yy // 30, 18 + yy // 40, 30 + yy // 25))
    px, py, pw, ph = 60, 30, 600, 500
    d.rectangle([px, py, px + pw, py + ph], fill=(49, 50, 51), outline=(0, 0, 0), width=3)
    d.rectangle([px + 3, py + 3, px + pw - 3, py + 40], fill=(72, 73, 75))
    draw_text(d, (px, py + 12), HIDDEN.sub("", f["title"]), center_w=pw)
    d.rectangle([px + 14, py + 52, px + pw - 14, py + ph - 130], fill=(30, 31, 33), outline=(18, 18, 18), width=2)
    draw_text(d, (px + 26, py + 64), f["body"], base=(255, 255, 255), maxw=pw - 60)
    button(d, (px + 20, py + ph - 116, px + pw - 20, py + ph - 70), f["b1"]); button(d, (px + 20, py + ph - 62, px + pw - 20, py + ph - 16), f["b2"])
    ImageDraw.Draw(im).text((10, H - 20), "prévia aproximada da MessageFormData (texto real dos scripts; não é a tela do jogo)", font=FONT, fill=(120, 115, 135))
    im.save(out)
def action_form(f, out):
    W, H = 720, 520; im = Image.new("RGB", (W, H), (25, 6, 8)); d = ImageDraw.Draw(im)
    for yy in range(H): d.line([(0, yy), (W, yy)], fill=(30 + yy // 18, 6, 10 + yy // 40))
    px, py, pw, ph = 50, 26, 620, 460
    d.rectangle([px, py, px + pw, py + ph], fill=(36, 14, 16), outline=(150, 30, 30), width=3)
    d.rectangle([px + 3, py + 3, px + pw - 3, py + 40], fill=(90, 18, 20))
    draw_text(d, (px, py + 12), HIDDEN.sub("", f["title"]), center_w=pw)
    y = draw_text(d, (px + 22, py + 58), f["body"].replace("§8", "§7"), maxw=pw - 44) + 10
    for b in f["buttons"]:
        n = b.count("\n") + 1; button(d, (px + 22, y, px + pw - 22, y + 18 * n + 22), b, dark=True); y += 18 * n + 30
    ImageDraw.Draw(im).text((10, H - 20), "prévia aproximada do menu de pacto (tema 'world' do pacote não reproduzido)", font=FONT, fill=(150, 110, 110))
    im.save(out)

if __name__ == "__main__":
    j = json.load(open(sys.argv[1])); out = sys.argv[2]
    if j.get("naming"): message_form(j["naming"], out + "_nomeacao.png")
    if j.get("pact"): action_form(j["pact"], out + "_pacto.png")
    print("ok")

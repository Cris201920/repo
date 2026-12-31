#!/usr/bin/env python3
"""Renderizador APROXIMADO de JSON UI (subconjunto usado em eth_sg_form / eth_sg_arch_form) para prévias. NÃO é o motor do jogo.
8.32: usa o texto, os ícones e a ordem REAIS das telas (node tools/sim/cmdsim.mjs --dump telas.json).
Uso: ui_preview.py <server_form.json> <saida.png> <telas.json> <tela> [RP] [pular N botões]
old = textos como o JS da 8.24 manda (botões claros/legible, barras de texto); new = 8.25 (botões escuros/bright, cartão de status)."""
import json, re, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sf_path, out, scen, mode = sys.argv[1:5]
RP = sys.argv[5] if len(sys.argv) > 5 else "/home/user/repo/LegacyOfEtheria/LegacyOfEtheria_RP"
SW, SH, S = 364, 168, 5.5
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"; FONTB = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
MC = {"0": (0, 0, 0), "1": (0, 0, 170), "2": (0, 170, 0), "3": (0, 170, 170), "4": (170, 0, 0), "5": (170, 0, 170), "6": (255, 170, 0), "7": (170, 170, 170),
      "8": (85, 85, 85), "9": (85, 85, 255), "a": (85, 255, 85), "b": (85, 255, 255), "c": (255, 85, 85), "d": (255, 85, 255), "e": (255, 255, 85), "f": (255, 255, 255)}
SF = json.load(open(sf_path, encoding="utf8"))
DEFS = {k.split("@")[0]: (v, k.split("@", 1)[1] if "@" in k else None) for k, v in SF.items() if k != "namespace"}

# ---------------------------------------------------------------- dados (como o JS manda)
J = json.load(open(scen, encoding="utf8"))[mode]; title, body, buttons = J["title"], J["body"], [(t, i) for t, i in J["buttons"]]; SKIP = int(sys.argv[6]) if len(sys.argv) > 6 else 0; buttons = buttons[SKIP:]
# ---------------------------------------------------------------- utilidades
def eval_vis(expr):
    py = re.sub(r"\(#title_text - '([^']*)'\) = #title_text", lambda m: repr(m.group(1) not in title), expr)
    try: return bool(eval(py, {"__builtins__": {}}, {}))
    except Exception: return True
def visible(node, ctx):
    for b in node.get("bindings", []) or []:
        if b.get("target_property_name") == "#visible":
            e = b.get("source_property_name", "")
            if "#title_text" in e: return eval_vis(e)
            if "#texture" in e: return bool(ctx.get("icon"))
    return True
def dim(v, parent, other=None):
    if isinstance(v, (int, float)): return float(v)
    if v in ("default", "fill"): return parent
    tot = 0.0
    for sign, term in re.findall(r"([+-]?)\s*([\d.]+(?:%[a-z]*|px)?)", v.replace(" - ", " -").replace(" + ", " +")):
        m = re.match(r"([\d.]+)(%[a-z]*|px)?", term); n = float(m.group(1)); u = m.group(2) or "px"
        x = n if u == "px" else (other or 0) * n / 100 if u in ("%y", "%x") else 0 if u in ("%c", "%cm") else parent * n / 100
        tot += -x if sign == "-" else x
    return tot
AN = {"top_left": (0, 0), "top_middle": (.5, 0), "top_right": (1, 0), "left_middle": (0, .5), "center": (.5, .5), "right_middle": (1, .5), "bottom_left": (0, 1), "bottom_middle": (.5, 1), "bottom_right": (1, 1)}
_font = {}
def font(px, bold):
    k = (round(px), bold)
    if k not in _font: _font[k] = ImageFont.truetype(FONTB if bold else FONT, max(4, round(px)))
    return _font[k]
CW = 5.6   # largura média de caractere (UI) na escala 1
def runs(text, base):
    col, bold, out = base, False, []
    for p in re.split(r"(§.)", text):
        if p.startswith("§") and len(p) == 2:
            c = p[1].lower()
            if c in MC: col = MC[c]; bold = False
            elif c == "l": bold = True
            elif c == "r": col = base; bold = False
            continue
        if p: out.append((p, col, bold))
    return out
plain = lambda t: re.sub(r"§.", "", t)
def last_codes(s): return "".join(re.findall(r"§.", s)[-3:])
def wrap(text, wmax, scale):
    maxc = max(1, int(wmax / (CW * scale))); lines = []; carry = ""
    for raw in text.split("\n"):
        cur, curlen = "", 0
        for w in raw.split(" "):
            wl = len(plain(w))
            if curlen and curlen + 1 + wl > maxc: lines.append(carry + cur); carry = last_codes(carry + cur); cur, curlen = w, wl
            else: cur = (cur + " " + w) if (curlen or cur) else w; curlen += (1 if curlen else 0) + wl
        lines.append(carry + cur); carry = last_codes(carry + cur)
    return lines
def draw_text(img, x, y, w, text, scale, base, align="left", maxh=None, shadow=False, clip=None):
    lh = 10 * scale; lines = wrap(text, w, scale)
    if maxh is not None:
        n = max(1, int((maxh + 0.5) // lh))
        if len(lines) > n: lines = lines[:n]; lines[-1] = lines[-1][:max(0, len(lines[-1]) - 3)] + "..."
    lay = Image.new("RGBA", img.size); d = ImageDraw.Draw(lay); yy = y
    for L in lines:
        tw = len(plain(L)) * CW * scale
        cx = x if align == "left" else (x + w - tw if align == "right" else x + (w - tw) / 2)
        for seg, col, bold in runs(L, base):
            f = font(CW * scale / 0.6 * S, bold); p = (cx * S, yy * S + 0.6 * scale * S)
            if shadow: d.text((p[0] + scale * S * 0.8, p[1] + scale * S * 0.8), seg, font=f, fill=tuple(int(c * 0.25) for c in col))
            d.text(p, seg, font=f, fill=col); cx += len(seg) * CW * scale
        yy += lh
    paste_clip(img, lay, clip)
    return len(lines) * lh
def paste_clip(img, lay, clip):
    if clip:
        m = Image.new("L", img.size, 0); ImageDraw.Draw(m).rectangle([clip[0] * S, clip[1] * S, clip[2] * S - 1, clip[3] * S - 1], fill=255)
        a = Image.fromarray(np.minimum(np.array(lay.split()[3]), np.array(m))); lay.putalpha(a)
    img.alpha_composite(lay)
_tex = {}
def tex(path):
    if path not in _tex:
        p = os.path.join(RP, path + ".png")
        if not os.path.exists(p): _tex[path] = (None, 0)
        else:
            im = Image.open(p).convert("RGBA"); js = os.path.join(RP, path + ".json"); ns = 0
            if os.path.exists(js): ns = json.load(open(js)).get("nineslice_size", 0)
            _tex[path] = (im, ns)
    return _tex[path]
def paste_img(img, path, x, y, w, h, color=None, alpha=1.0, clip=None):
    W, H = max(1, round(w * S)), max(1, round(h * S))
    if w <= 0 or h <= 0: return
    if path in ("textures/ui/White", "textures/ui/Black"):
        c = (255, 255, 255) if path.endswith("White") else (0, 0, 0)
        if color: c = tuple(int(255 * v) for v in color[:3])
        r = Image.new("RGBA", (W, H), c + (255,))
    else:
        im, ns = tex(path)
        if im is None: return
        if ns:
            l, t, rr, b = (ns, ns, ns, ns) if isinstance(ns, int) else tuple(ns)
            iw, ih = im.size; r = Image.new("RGBA", (W, H))
            L_, T_, R_, B_ = (max(1, round(v * S)) for v in (l, t, rr, b))
            xs = [(0, l, 0, L_), (l, iw - rr, L_, W - R_), (iw - rr, iw, W - R_, W)]; ys = [(0, t, 0, T_), (t, ih - b, T_, H - B_), (ih - b, ih, H - B_, H)]
            for (sx0, sx1, dx0, dx1) in xs:
                for (sy0, sy1, dy0, dy1) in ys:
                    if dx1 > dx0 and dy1 > dy0 and sx1 > sx0 and sy1 > sy0: r.paste(im.crop((sx0, sy0, sx1, sy1)).resize((dx1 - dx0, dy1 - dy0), Image.BILINEAR), (dx0, dy0))
        else: r = im.resize((W, H), Image.BILINEAR)
        if color: r = Image.fromarray(np.uint8(np.array(r) * np.array(list(color[:3]) + [1.0])))
    if alpha < 1: r.putalpha(r.split()[3].point(lambda v: int(v * alpha)))
    lay = Image.new("RGBA", img.size); lay.paste(r, (round(x * S), round(y * S)), r)
    paste_clip(img, lay, clip)

def resolve(key, node):
    """aplica herança @server_form.X (recursiva) e devolve (nó, vanilla)"""
    if "@" not in key: return node, None
    base = key.split("@", 1)[1]
    if base.startswith("server_form."):
        bn, bk = DEFS[base.split(".", 1)[1]]
        b, van = resolve((base.split(".", 1)[1] + "@" + bk) if bk else "x", bn)
        m = dict(b); m.update(node); return m, van
    return node, base
def content_h(node, w, ctx):
    if node.get("factory"):
        row, rk = DEFS[node["factory"]["control_name"].split(".", 1)[1]]
        return sum(dim(row["size"][1], 0) for _ in ctx["buttons"])
    if node.get("type") == "label":
        sc = node.get("font_scale_factor", 1.0); txt = ctx["body"] if node.get("text") == "#form_text" else node.get("text", "")
        return len(wrap(txt, w, sc)) * 10 * sc
    acc = []
    for c in node.get("controls", []) or []:
        (k, v), = c.items(); v, _ = resolve(k, v)
        sz = v.get("size", ["100%", "100%"]); cw = dim(sz[0], w)
        hh = content_h(v, cw, ctx) if (isinstance(sz[1], str) and "%c" in sz[1]) else dim(sz[1], 0)
        acc.append(hh + (dim(v.get("offset", [0, 0])[1], 0)))
    if node.get("type") == "stack_panel": return sum(acc)
    return max(acc) if acc else 0
def inter(a, b):
    if a is None: return b
    if b is None: return a
    return (max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3]))

def layout(img, key, node, px, py, pw, ph, ctx, clip=None):
    node, van = resolve(key, node)
    if not visible(node, ctx): return
    sz = node.get("size", ["100%", "100%"])
    hpc = isinstance(sz[1], str) and "%c" in sz[1]
    h = None if hpc else dim(sz[1], ph)
    w = dim(sz[0], pw, other=h)
    if hpc: h = content_h(node, w, ctx)
    if node.get("max_size"): w = min(w, dim(node["max_size"][0], pw)); h = min(h, dim(node["max_size"][1], ph))
    if van == "common.close_button": w, h = 16, 16
    off = node.get("offset", [0, 0]); ox, oy = dim(off[0], pw), dim(off[1], ph)
    af, at = AN[node.get("anchor_from", "center")], AN[node.get("anchor_to", "center")]
    t = node.get("type")
    if t == "label" and sz[0] == "default": w = len(plain(node.get("text", ""))) * CW * node.get("font_scale_factor", 1.0) + 2
    if t == "label" and sz[1] == "default": h = 10 * node.get("font_scale_factor", 1.0)
    x = px + pw * af[0] - w * at[0] + ox; y = py + ph * af[1] - h * at[1] + oy
    if van == "common.close_button":
        lay = Image.new("RGBA", img.size); d = ImageDraw.Draw(lay)
        d.rectangle([x * S, y * S, (x + w) * S, (y + h) * S], fill=(60, 64, 78, 255), outline=(20, 20, 26, 255), width=3)
        d.line([((x + 4.5) * S, (y + 4.5) * S), ((x + 11.5) * S, (y + 11.5) * S)], fill=(235, 235, 240), width=int(1.6 * S)); d.line([((x + 11.5) * S, (y + 4.5) * S), ((x + 4.5) * S, (y + 11.5) * S)], fill=(235, 235, 240), width=int(1.6 * S))
        paste_clip(img, lay, clip); return
    if van == "common.scrolling_panel":
        cname = node["$scrolling_content"].split(".", 1)[1]; cn, ck = DEFS[cname]
        layout(img, cname + ("@" + ck if ck else ""), cn, x, y, w - 5, h, ctx, inter(clip, (x, y, x + w, y + h)))
        ch = content_h(cn, w - 5, ctx)
        if ch > h + 1:
            lay = Image.new("RGBA", img.size); ImageDraw.Draw(lay).rectangle([(x + w - 3) * S, y * S, (x + w - 1) * S, (y + h * h / ch) * S], fill=(150, 160, 185, 200)); paste_clip(img, lay, clip)
        return
    if van == "common_buttons.light_text_button":
        st = ctx.get("state", "")
        texk = {"": "$default_button_texture", "h": "$hover_button_texture", "p": "$pressed_button_texture"}[st]
        paste_img(img, node[texk], x, y, w, h, clip=clip)
        mw = dim(node["$button_text_max_size"][0], w); mh = dim(node["$button_text_max_size"][1], h)
        lo = node.get("$new_ui_label_offset", [0, 0]); sc = node.get("$button_font_scale_factor", 1.0)
        col = tuple(int(255 * c) for c in node.get({"": "$default_text_color", "h": "$hover_text_color", "p": "$pressed_text_color"}[st], [1, 1, 1]))
        th = min(len(wrap(ctx["btn"], mw, sc)) * 10 * sc, mh)
        left = node.get("$anchor") == "left_middle"
        draw_text(img, x + lo[0] + (0 if left else (w - mw) / 2), y + (h - th) / 2 + lo[1], mw, ctx["btn"], sc, col, align="left" if left else "center", maxh=mh, clip=clip)
        return
    if t == "image":
        if "texture" in node: paste_img(img, node["texture"], x, y, w, h, node.get("color"), node.get("alpha", 1.0), clip)
        elif "#texture" in json.dumps(node.get("bindings", [])) and ctx.get("icon"): paste_img(img, ctx["icon"], x, y, w, h, clip=clip)
    if t == "label":
        txt = node.get("text", "")
        if txt == "#title_text": txt = title
        if txt == "#form_text": txt = ctx["body"]
        col = tuple(int(255 * c) for c in node.get("color", [1, 1, 1]))
        draw_text(img, x, y, w, txt, node.get("font_scale_factor", 1.0), col, align=node.get("text_alignment", "left"), shadow=node.get("shadow", False), clip=clip)
    cclip = inter(clip, (x, y, x + w, y + h)) if node.get("clips_children") else clip
    kids = []
    for c in node.get("controls", []) or []:
        (k, v), = c.items(); kids.append((resolve(k, v)[0].get("layer", 0), k, v))
    if node.get("factory"):
        rowname = node["factory"]["control_name"].split(".", 1)[1]; row, _ = DEFS[rowname]; yy = y
        for i, (bt, ic) in enumerate(ctx["buttons"]):
            c2 = dict(ctx, btn=bt, icon=("textures/ui/etheria/" + ic) if ic else None, state=ctx.get("states", {}).get(i, ""))
            rh = dim(row["size"][1], h); layout(img, rowname, dict(row, anchor_from="top_left", anchor_to="top_left", offset=[0, 0]), x, yy, w, rh, c2, cclip); yy += rh
        return
    if t == "stack_panel":
        yy = y
        for _, k, v in kids:
            v2, _ = resolve(k, v); s2 = v2.get("size", ["100%", "100%"])
            hh = content_h(v2, dim(s2[0], w), ctx) if isinstance(s2[1], str) and "%c" in s2[1] else dim(s2[1], h)
            layout(img, k, dict(v, anchor_from="top_left", anchor_to="top_left", size=[s2[0], hh]), x, yy, w, hh, ctx, cclip); yy += hh
        return
    for _, k, v in sorted(kids, key=lambda q: q[0]):
        layout(img, k, v, x, y, w, h, ctx, cclip)

img = Image.new("RGBA", (round(SW * S), round(SH * S)), (0, 0, 0, 255))
# fundo: "mundo" desfocado aproximado (céu + grama)
bg = np.zeros((img.size[1], img.size[0], 4), np.uint8); yy = np.linspace(0, 1, img.size[1])[:, None]
bg[..., 0] = (90 + 40 * yy).astype(np.uint8); bg[..., 1] = (140 + 20 * yy).astype(np.uint8); bg[..., 2] = (200 - 120 * yy).astype(np.uint8); bg[..., 3] = 255
bg[int(img.size[1] * 0.62):, :, :3] = (70, 110, 50); img = Image.fromarray(bg)
lay = Image.new("RGBA", img.size)
root = "eth_sg_arch_form" if scen == "arch" else "eth_sg_form"
rn, rk = DEFS[root]
states = {1: "h", 3: "p"} if mode == "new" else {}
layout(lay, root, rn, 0, 0, SW, SH, {"body": body, "buttons": buttons, "states": states})
img.alpha_composite(lay)
d = ImageDraw.Draw(img); f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
lab = f"PRÉVIA APROXIMADA (simulador, não é o jogo) - {scen} - {'8.24 antes' if mode == 'old' else '8.25 depois'}" + ("  [botão 2 = hover, 4 = pressionado]" if states else "")
d.rectangle([0, img.size[1] - 30, len(lab) * 13, img.size[1]], fill=(0, 0, 0, 190)); d.text((8, img.size[1] - 28), lab, font=f, fill=(255, 255, 255))
img.convert("RGB").save(out)
print("ok", out)

# Gráfico do simulador de voo (tools/sim/flightsim.mjs): altura, velocidade e estado etheria:fly, antes x depois (PIL, sem matplotlib).
# Uso: python3 tools/sim/flightplot.py result.json saida.png
import json, sys, math, unicodedata
from PIL import Image, ImageDraw
R = json.load(open(sys.argv[1])); out = sys.argv[2]
VAR = "A·lag1"
W, PH, M = 1500, 190, 60
COL = {"antes": (220, 70, 60), "depois": (40, 120, 230)}
panels = [("normal", "y", "altura (blocos) - decolar > pairar > planar > soltar > descer > pousar"), ("normal", "sp", "velocidade (blocos/tick)"),
          ("normal", "fly", "estado etheria:fly (0 chão 1 pairar 2 subir 3 planar 4 descer)"),
          ("super", "y", "SUPER VOO - altura"), ("super", "sp", "SUPER VOO - velocidade (blocos/tick)")]
img = Image.new("RGB", (W, len(panels) * (PH + 40) + 70), (250, 250, 252)); d = ImageDraw.Draw(img)
_t = d.text
d.text = lambda xy, t, **k: _t(xy, unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode().replace('  ', ' '), **k)
d.text((M, 10), f"Voo refinado - simulador físico simples (modelo {VAR}: atraso 1+1 tick, 15% pacotes atrasados). Vermelho = antes, azul = depois. Não é o jogo.", fill=(20, 20, 20))
for i, (scen, key, title) in enumerate(panels):
    top = 40 + i * (PH + 40); d.text((M, top), title, fill=(30, 30, 30)); y0 = top + 16
    series = {}
    for ver in ("antes", "depois"):
        tr = [e for e in R["traces"][f"{scen}|{ver}|{VAR}"] if "t" in e]
        series[ver] = [(e["t"], e["y"] if key == "y" else math.hypot(e["vx"], e["vy"], e["vz"]) if key == "sp" else e["fly"]) for e in tr]
    allv = [v for s in series.values() for _, v in s]; lo, hi = min(allv), max(allv)
    if hi - lo < 1e-6: hi = lo + 1
    tmax = max(t for s in series.values() for t, _ in s)
    d.rectangle([M, y0, W - 20, y0 + PH], outline=(180, 180, 190))
    for k in range(5):
        v = lo + (hi - lo) * k / 4; yy = y0 + PH - (v - lo) / (hi - lo) * PH
        d.line([M, yy, W - 20, yy], fill=(228, 228, 234)); d.text((5, yy - 6), f"{v:.2f}", fill=(90, 90, 90))
    for ts in range(0, tmax + 1, 20):
        xx = M + ts / tmax * (W - 20 - M); d.line([xx, y0 + PH, xx, y0 + PH + 4], fill=(120, 120, 120))
        if ts % 40 == 0: d.text((xx - 6, y0 + PH + 5), f"{ts // 20}s", fill=(90, 90, 90))
    for ver, s in series.items():
        pts = [(M + t / tmax * (W - 20 - M), y0 + PH - (v - lo) / (hi - lo) * PH) for t, v in s]
        d.line(pts, fill=COL[ver], width=2)
img.save(out); print("salvo:", out)

"""python3 video.py <dragão> <saida.mp4> [variante] : sequência de animações com transições, a partir dos arquivos FINAIS do RP"""
import math, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import states as S
from render import pose_of, Rig
SEQ = [("idle", 2.6, "Parado"), ("walk", 2.0, "Andando"), ("run", 1.8, "Correndo"), ("bite", 0.8, "Mordida"), ("claw", 0.8, "Garra"), ("tail", 1.1, "Cauda"), ("roar", 1.5, "Rugido"), ("breath", 1.7, "Sopro"), ("defend", 1.6, "Defesa"),
       ("fly_rise", 1.6, "Decolando"), ("fly_hover", 2.0, "Voo parado"), ("fly_glide", 2.0, "Planando"), ("fly_fast", 1.8, "Voo rápido"), ("aircharge", 1.3, "Investida aérea"), ("fly_dive", 1.2, "Descendo"), ("land", 1.0, "Pouso"),
       ("power", 2.7, "Demonstração de poder"), ("rest", 2.4, "Descanso"), ("death", 3.0, "Morte")]
FPS, W, H, YAW, PIT = 20, 720, 540, 42, 12
def main(n, out, tex=None):
    rig, A = S.game(n, tex); V = rig.view(YAW, PIT); f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
    def pose(k, t, g): 
        p = pose_of([(a, (g if a.get("loop") else t), w) for a, _, w in S.combo(n, A, k, t)], S.ctx_of(k)); return p
    def fit(k, d):
        lo, hi = np.full(3, 1e9), np.full(3, -1e9)
        for u in np.linspace(0.1, d, 5):
            q = rig.world(pose(k, u, u))[0].reshape(-1, 3) @ V.T; lo = np.minimum(lo, q.min(0)); hi = np.maximum(hi, q.max(0))
        return (lo + hi) / 2, 0.88 * min(W / (hi[0] - lo[0]), H / (hi[1] - lo[1]))
    F = [fit(k, d) for k, d, _ in SEQ]; pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-movflags", "faststart", "-pix_fmt", "yuv420p", "-crf", "21", out], stdin=subprocess.PIPE)
    g = 0.0; cam = [F[0][0].copy(), F[0][1]]; last = None; Z = (np.zeros(3), np.zeros(3), np.ones(3))
    for (k, d, lab), (c, s) in zip(SEQ, F):
        prev = last
        for i in range(int(d * FPS)):
            t = i / FPS; p = pose(k, t, g); u = min(1, t / 0.3); u = u * u * (3 - 2 * u)
            if prev is not None and u < 1:
                q = {}
                for b in set(p) | set(prev):
                    a0, a1 = prev.get(b, Z), p.get(b, Z); q[b] = tuple(np.asarray(x) * (1 - u) + np.asarray(y) * u for x, y in zip(a0[:2], a1[:2])) + ((a1 if u > 0.5 else a0)[2],)
                p = q
            last = p; cam[0] += (c - cam[0]) * 0.16; cam[1] *= (s / cam[1]) ** 0.16
            im = rig.render(p, YAW, PIT, (W, H), center=cam[0], scale=cam[1], ss=2); ImageDraw.Draw(im).text((16, 12), lab, font=f, fill=(255, 255, 255)); pr.stdin.write(im.tobytes()); g += 1 / FPS
    pr.stdin.close(); pr.wait()
if __name__ == "__main__": main(*sys.argv[1:4])

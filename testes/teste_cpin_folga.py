"""Fixar cantos encolhendo a camada (passa-baixa): fora da tela presa o alfa tem de ser 0.
Antes (Comp do Carlinhos, 2026-12-16) a caixa inteira ficava com alfa 1-3% e escurecia o fundo em retângulos."""
import os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from Functions import video_cutter as vc  # noqa: E402
from Functions.midia import ffmpeg  # noqa: E402

MW, MH = 1920, 1080
v = {"x1": 10, "y1": 30, "x2": 40, "y2": 32, "x3": 11, "y3": 50, "x4": 41, "y4": 49}
f = vc._cpin_filtro(v, MW, MH)
assert f and "scale=" in f, "caso precisa do passa-baixa (redução)"
r = subprocess.run([ffmpeg(), "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s={MW}x{MH}:d=0.1", "-frames:v", "1",
                    "-vf", f + ",format=rgba", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True, check=True)
n = len(r.stdout) // 4
a = np.frombuffer(r.stdout, np.uint8)[3::4]
fracos = int(((a > 0) & (a < 20)).sum())
print("alfa fraco (1-19):", fracos, "de", a.size)
if fracos > a.size * 0.01:
    print("REPROVADO: sobra de alfa fora da tela presa"); sys.exit(1)
print("ok")

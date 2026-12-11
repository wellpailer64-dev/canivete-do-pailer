"""Folha de quadros de vários vídeos numa imagem só (escolher insert/B-roll sem abrir um por um).
    py -3.13 tools/agente/folha_quadros.py "pasta ou glob" saida.jpg [--pontos 0.25 0.7] [--colunas 6]
Usa PIL para o rótulo (o ffmpeg daqui não tem fontconfig: drawtext falha). Lição 29/11, Reel 16."""
import argparse, glob, io, os, subprocess
from PIL import Image, ImageDraw
a = argparse.ArgumentParser(); a.add_argument("origem"); a.add_argument("saida")
a.add_argument("--pontos", type=float, nargs="+", default=[0.25, 0.7]); a.add_argument("--colunas", type=int, default=6)
a.add_argument("--largura", type=int, default=180); o = a.parse_args()
fs = sorted(glob.glob(os.path.join(o.origem, "*")) if os.path.isdir(o.origem) else glob.glob(o.origem))
fs = [f for f in fs if f.lower().endswith((".mov", ".mp4", ".m4v", ".mkv", ".webm"))]
W = o.largura; H = W * 16 // 9; C = o.colunas; L = (len(fs) + C - 1) // C; K = len(o.pontos)
F = Image.new("RGB", (W * C, H * K * L))
for i, f in enumerate(fs):
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout or 0)
    for k, p in enumerate(o.pontos):
        b = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(d * p), "-i", f, "-frames:v", "1", "-vf",
                            f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2",
                            "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
        if not b: continue
        im = Image.open(io.BytesIO(b)).convert("RGB")
        ImageDraw.Draw(im).text((4, 4), f"{os.path.basename(f)} {d:.0f}s @{d * p:.1f}", fill="yellow")
        F.paste(im, ((i % C) * W, (i // C) * K * H + k * H))
F.save(o.saida, quality=80); print(o.saida, len(fs), "vídeos")

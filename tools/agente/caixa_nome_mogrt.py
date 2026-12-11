"""Caixinha de nome (intro do podcast Ciência Delas) → MOGRT editável no Premiere. 1920x1080, 4 s, 30 qps.

    py -3.13 tools/agente/caixa_nome_mogrt.py [--saida "X.mogrt"] [--nome "Vera Lúcia"] [--cargo "CoopMaris"]

Caixa creme (#fff4e0, raio 12) + Nome (Montserrat ExtraBold 34) + Cargo (Inter Bold 20, caixa alta, #c2410c).
A caixa ajusta a largura ao maior texto por EXPRESSÃO (sourceRectAtTime). Tudo nativo: sem PNG, sem mídia offline.
Fontes que precisam estar instaladas: Montserrat ExtraBold e Inter.
"""
import argparse
import base64
import math
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "Functions"))
PACOTE = Path(r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\COLAB\DAD\03 - Producoes de Video Ciencia Delas"
              r"\01 - REELS REDES SOCIAIS\02 - ASSETS\PACOTE ASSETS - TMB MCTI")
W, H, FPS, DUR = 1920, 1080, 30, 4.0
CX, CY, CH = 232, 935, 80            # centro da caixa e altura (posição da Vera na intro)
NOME_BASE, CARGO_BASE = 932, 962     # linhas de base dos textos

cl = lambda x: max(0.0, min(1.0, x))
seg = lambda t, a, b: cl((t - a) / (b - a))
expoIn = lambda x: 0.0 if x <= 0 else 2 ** (10 * x - 10)
def backOut(x):
    c = 1.70158; c3 = c + 1
    return 1 + c3 * (x - 1) ** 3 + c * (x - 1) ** 2

def chaves(fn):
    return [{"t": round(i / FPS, 5), "v": fn(i / FPS), "i": "lin"} for i in range(int(DUR * FPS) + 1)]

caixa_s = lambda t: backOut(seg(t, 0, .45)) * (1 - expoIn(seg(t, 3.45, 3.85)))
txt_op = lambda t: 100 * seg(t, .25, .55) * (1 - seg(t, 3.3, 3.55))
txt_dy = lambda t: 14 * (1 - backOut(seg(t, .25, .65)))


def thumb(nome, cargo):
    from playwright.sync_api import sync_playwright
    html = f"""<body style="margin:0;width:640px;height:360px;background:#f4793b;display:flex;align-items:center;justify-content:center">
    <div style="background:#fff4e0;color:#1a0e05;border-radius:12px;height:80px;box-sizing:border-box;padding:9px 22px 0;text-align:center;box-shadow:0 6px 18px rgba(80,25,0,.35);
    font-family:Montserrat">
    <b style="display:block;font-weight:800;font-size:34px;letter-spacing:1px;line-height:36px">{nome}</b>
    <i style="display:block;font-style:normal;font-family:Inter;font-weight:700;font-size:20px;line-height:22px;margin-top:3px;letter-spacing:3px;color:#c2410c;text-transform:uppercase">{cargo}</i></div></body>"""
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 640, "height": 360})
        pg.set_content(html); pg.evaluate("document.fonts.ready")
        png = pg.screenshot(); b.close()
    return "data:image/png;base64," + base64.b64encode(png).decode()


def montar(nome, cargo):
    LW = ('var a = thisComp.layer("Nome").sourceRectAtTime(time, false).width, '
          'b = thisComp.layer("Cargo").sourceRectAtTime(time, false).width; var LW = Math.max(a, b) + 44; ')
    zero = {"ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100}
    camadas = [
        dict(uid="caixa", nome="Caixa", tipo="forma", ini=0, fim=DUR,
             forma={"t": "ret", "w": 300, "h": CH, "cor": "#fff4e0", "raio": 12, "pos": [0, 0]},
             p={"x": CX, "y": CY, **zero},
             k={"esc": chaves(lambda t: [caixa_s(t) * 100] * 2)},
             expr={"tam": LW + f"[LW, {CH}];"}),
        dict(uid="nome", nome="Nome", tipo="texto", ini=0, fim=DUR,
             texto={"t": nome, "fonte": "Montserrat", "peso": 800, "tam": 34, "alin": "center", "cor": "#1a0e05", "esp": 1 / 34 * 1000},
             p={"x": CX, "y": NOME_BASE, **zero},
             k={"y": chaves(lambda t: NOME_BASE + txt_dy(t)), "op": chaves(txt_op)}),
        dict(uid="cargo", nome="Cargo", tipo="texto", ini=0, fim=DUR,
             texto={"t": cargo, "fonte": "Inter", "peso": 700, "tam": 20, "alin": "center", "cor": "#c2410c",
                    "esp": 3 / 20 * 1000, "caps": True},
             p={"x": CX, "y": CARGO_BASE, **zero},
             k={"y": chaves(lambda t: CARGO_BASE + txt_dy(t)), "op": chaves(txt_op)}),
    ]
    return {"nome": "CAIXA NOME - Ciencia Delas", "w": W, "h": H, "fps": FPS, "dur": DUR, "thumb": thumb(nome, cargo),
            "camadas": camadas,
            "campos": [{"uid": "nome", "prop": "texto", "nome": "Nome"}, {"uid": "cargo", "prop": "texto", "nome": "Cargo"}]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=str(PACOTE / "05 - MOGRT" / "CAIXA NOME - Ciencia Delas.mogrt"))
    ap.add_argument("--nome", default="Nome Sobrenome")
    ap.add_argument("--cargo", default="Cargo")
    a = ap.parse_args()
    import mogrt_export
    r = mogrt_export.exportar(montar(a.nome, a.cargo), a.saida)
    print({k: v for k, v in r.items() if k != "trace"})


if __name__ == "__main__":
    main()

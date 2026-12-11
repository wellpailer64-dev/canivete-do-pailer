"""MOGRTs da Bosch Car Service Gordinhos: DESTAQUE (brasão sem ícones girando lento + caixa azul abrindo) e GC NOME.

    py -3.13 tools/agente/gc_gordinhos_mogrt.py [--qual destaque|nome|ambos] [--saida PASTA]

Sem expressão (o Kanivete não lê expressão de .mogrt): caixa de largura fixa, texto centralizado/editável no
Gráficos essenciais. Brasão = hexágono da marca sem ícones (03 - MOTION/brasao_sem_icones.png).
Cores: #0d5c91 azul tarja, #e2152f vermelho, #0a141a escuro. Fonte SF Pro Display.
"""
import argparse, base64, math, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "Functions"))
OP = Path(r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\01 - CLIENTES\ALESSANDRO BARBOSA\BOSCH GORDINHOS\01 - IDENTIDADE VISUAL")
SAIDA = OP / "03 - MOTION"
FPS = 30
LAR, AZU, ESC = "#e2152f", "#0d5c91", "#0a141a"  # LAR = acento (vermelho)

cl = lambda x: max(0.0, min(1.0, x))
seg = lambda t, a, b: cl((t - a) / (b - a))
expoOut = lambda x: 1.0 if x >= 1 else 1 - 2 ** (-10 * x)
expoIn = lambda x: 0.0 if x <= 0 else 2 ** (10 * x - 10)
def backOut(x):
    c = 1.70158; c3 = c + 1
    return 1 + c3 * (x - 1) ** 3 + c * (x - 1) ** 2


def engrenagem(cor=None, lado=800) -> Path:
    """Brasão sem ícones (gerado por D:/Kanivete/Testes/scripts/brasao_gord.py), quadrado, centro = eixo."""
    return SAIDA / "brasao_sem_icones.png"


def chaves(fn, dur):
    return [{"t": round(i / FPS, 5), "v": fn(i / FPS), "i": "lin"} for i in range(int(dur * FPS) + 1)]


P0 = {"ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100}


def thumb(spec_png: Path):
    return "data:image/png;base64," + base64.b64encode(spec_png.read_bytes()).decode()


def destaque(texto: str):
    """Caixa azul que abre do centro + faixa laranja + texto que sobe de dentro; engrenagem laranja girando à esquerda."""
    DUR, CY, BW, BH, CX = 3.5, 1280, 720, 128, 590
    gear = engrenagem(LAR)
    abre = lambda t: expoOut(seg(t, .15, .7)) * (1 - expoIn(seg(t, 3.0, 3.35)))
    tx = lambda t: (1 - expoOut(seg(t, .35, .85))) + expoIn(seg(t, 2.9, 3.2))
    gs = lambda t: backOut(seg(t, 0, .45)) * (1 - expoIn(seg(t, 3.15, 3.5)))
    cam = []
    def ret(uid, nome, cor, h, dy=0, op=100):
        cam.append({"uid": uid, "nome": nome, "tipo": "forma", "ini": 0, "fim": DUR,
                    "forma": {"t": "ret", "w": BW, "h": h, "cor": cor, "raio": 22 if h > 20 else 4, "pos": [CX, CY + dy]},
                    "p": {**P0, "x": 0, "y": 0, "op": op},
                    "k": {"tam": chaves(lambda t: [max(1.0, BW * abre(t)), h], DUR)}})
    ret("caixa", "Caixa", AZU, BH)
    ret("faixa", "Faixa", LAR, 8, dy=BH / 2 - 4)
    ret("fosco", "Fosco Texto", "#ffffff", BH)
    base = CY + 22
    cam.append({"uid": "texto", "nome": "Texto", "tipo": "texto", "ini": 0, "fim": DUR, "matte": {"uid": "fosco", "tipo": "alfa"},
                "texto": {"t": texto, "fonte": "SF Pro Display", "peso": 700, "tam": 62, "alin": "center", "cor": "#ffffff"},
                "p": {**P0, "x": CX + 40, "y": base}, "k": {"y": chaves(lambda t: base + tx(t) * BH, DUR)}})
    GL = 190
    GX = CX - BW / 2 + 10
    cam.append({"uid": "gear", "nome": "Engrenagem", "tipo": "imagem", "arquivo": str(gear), "w": 800, "h": 800, "ini": 0, "fim": DUR,
                "p": {**P0, "x": GX, "y": CY, "ax": 400, "ay": 400},
                "k": {"esc": chaves(lambda t: [gs(t) * GL / 8] * 2, DUR), "rot": chaves(lambda t: t * 18, DUR)}})
    return {"nome": "GORDINHOS - DESTAQUE", "w": 1080, "h": 1920, "fps": FPS, "dur": DUR, "camadas": cam,
            "campos": [{"uid": "texto", "prop": "texto", "nome": "Texto"}]}


def nome(n: str, cargo: str):
    """GC delicado: placa escura translúcida, engrenagem pequena girando, nome branco + cargo laranja."""
    DUR, X0, Y0, BW, BH = 4.5, 70, 1640, 720, 140
    gear = engrenagem(LAR)
    abre = lambda t: expoOut(seg(t, .2, .8)) * (1 - expoIn(seg(t, 3.9, 4.3)))
    sobe = lambda t, a: (1 - expoOut(seg(t, a, a + .5))) + expoIn(seg(t, 3.7, 4.0))
    gs = lambda t: backOut(seg(t, 0, .4)) * (1 - expoIn(seg(t, 4.1, 4.5)))
    cam = []
    def ret(uid, nm, cor, h, y, op=100, w=BW, x=X0):
        cam.append({"uid": uid, "nome": nm, "tipo": "forma", "ini": 0, "fim": DUR,
                    "forma": {"t": "ret", "w": w, "h": h, "cor": cor, "raio": 18 if h > 20 else 2, "pos": [x + w / 2, y + h / 2]},
                    "p": {**P0, "x": 0, "y": 0, "op": op},
                    "k": {"tam": chaves(lambda t: [max(1.0, w * abre(t)), h], DUR)}})
    ret("placa", "Placa", ESC, BH, Y0)
    ret("linha", "Linha", LAR, 4, Y0 + BH - 4)
    ret("fosco", "Fosco Textos", "#ffffff", BH, Y0)
    TX = X0 + 140
    for uid, nm, t, peso, tam, cor, yb, a in (("nome", "Nome", n, 700, 52, "#ffffff", Y0 + 66, .35),
                                               ("cargo", "Cargo", cargo, 500, 34, LAR, Y0 + 114, .5)):
        cam.append({"uid": uid, "nome": nm, "tipo": "texto", "ini": 0, "fim": DUR, "matte": {"uid": "fosco", "tipo": "alfa"},
                    "texto": {"t": t, "fonte": "SF Pro Display", "peso": peso, "tam": tam, "alin": "left", "cor": cor},
                    "p": {**P0, "x": TX, "y": yb}, "k": {"y": chaves(lambda t, yb=yb, a=a: yb + sobe(t, a) * BH, DUR)}})
    cam.append({"uid": "gear", "nome": "Engrenagem", "tipo": "imagem", "arquivo": str(gear), "w": 800, "h": 800, "ini": 0, "fim": DUR,
                "p": {**P0, "x": X0 + 70, "y": Y0 + BH / 2, "ax": 400, "ay": 400},
                "k": {"esc": chaves(lambda t: [gs(t) * 92 / 8] * 2, DUR), "rot": chaves(lambda t: t * 15, DUR)}})
    return {"nome": "GORDINHOS - GC NOME", "w": 1080, "h": 1920, "fps": FPS, "dur": DUR, "camadas": cam,
            "campos": [{"uid": "nome", "prop": "texto", "nome": "Nome"}, {"uid": "cargo", "prop": "texto", "nome": "Cargo"}]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--qual", default="ambos")
    ap.add_argument("--saida", default=str(SAIDA))
    ap.add_argument("--texto", default="Solução Definitiva")
    ap.add_argument("--nome", default="Alessandro Barbosa")
    ap.add_argument("--cargo", default="Bosch Car Service Gordinhos")
    a = ap.parse_args()
    import mogrt_export
    Path(a.saida).mkdir(parents=True, exist_ok=True)
    specs = []
    if a.qual in ("destaque", "ambos"):
        specs.append(destaque(a.texto))
    if a.qual in ("nome", "ambos"):
        specs.append(nome(a.nome, a.cargo))
    for s in specs:
        r = mogrt_export.exportar(s, str(Path(a.saida) / f"{s['nome']}.mogrt"))
        print(s["nome"], {k: v for k, v in r.items() if k != "trace"})


if __name__ == "__main__":
    main()

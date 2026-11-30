"""MOGRTs da Oficina Produtiva (Alessandro Barbosa): DESTAQUE central (engrenagem girando + caixa) e GC NOME delicado.

    py -3.13 tools/agente/gc_op_mogrt.py [--qual destaque|nome|ambos] [--saida PASTA]

Sem expressão (o Kanivete não lê expressão de .mogrt): caixa de largura fixa, texto centralizado/editável no
Gráficos essenciais. Engrenagem = logo OP sem o gráfico (Identidade-21 com o laranja removido), recolorida.
Cores da marca: #e88213 laranja, #2d5770 azul, #0a141a escuro, #ebebeb claro. Fonte SF Pro Display.
"""
import argparse, base64, math, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "Functions"))
OP = Path(r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\01 - CLIENTES\ALESSANDRO BARBOSA\OFICINA PRODUTIVA\01 - IDENTIDADE VISUAL")
SRC = OP / "01 - PNG E JPG" / "Oficina Produtiva - Identidade - Copia-21.png"
SAIDA = OP / "03 - MOTION"
FPS = 30
LAR, AZU, ESC = "#e88213", "#2d5770", "#0a141a"

cl = lambda x: max(0.0, min(1.0, x))
seg = lambda t, a, b: cl((t - a) / (b - a))
expoOut = lambda x: 1.0 if x >= 1 else 1 - 2 ** (-10 * x)
expoIn = lambda x: 0.0 if x <= 0 else 2 ** (10 * x - 10)
def backOut(x):
    c = 1.70158; c3 = c + 1
    return 1 + c3 * (x - 1) ** 3 + c * (x - 1) ** 2


def engrenagem(cor: str, lado=600) -> Path:
    """Logo OP sem o gráfico, numa cor só, quadrado (centro = eixo de giro)."""
    from PIL import Image
    SAIDA.mkdir(parents=True, exist_ok=True)
    out = SAIDA / f"engrenagem_{cor.strip('#')}.png"
    a = Image.open(SRC).convert("RGBA")
    r_, g_, b_ = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
    px = a.load()
    for y in range(a.size[1]):
        for x in range(a.size[0]):
            r, g, b, al = px[x, y]
            if al == 0:
                continue
            if r > 150 and r - b > 80:          # barras laranja do gráfico: fora
                px[x, y] = (0, 0, 0, 0)
            else:
                px[x, y] = (r_, g_, b_, al)
    a = a.crop(a.getbbox())
    s = max(a.size)
    q = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    q.paste(a, ((s - a.size[0]) // 2, (s - a.size[1]) // 2))
    q.resize((lado, lado), Image.LANCZOS).save(out)
    return out


def chaves(fn, dur):
    return [{"t": round(i / FPS, 5), "v": fn(i / FPS), "i": "lin"} for i in range(int(dur * FPS) + 1)]


P0 = {"ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100}


def thumb(spec_png: Path):
    return "data:image/png;base64," + base64.b64encode(spec_png.read_bytes()).decode()


def destaque(texto: str):
    """Caixa azul que abre do centro + faixa laranja + texto que sobe de dentro; engrenagem laranja girando à esquerda."""
    DUR, CY, BW, BH, CX = 3.5, 1380, 720, 128, 590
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
    cam.append({"uid": "miolo", "nome": "Miolo", "tipo": "forma", "ini": 0, "fim": DUR,
                "forma": {"t": "elipse", "w": GL * .62, "h": GL * .62, "cor": AZU, "pos": [GX, CY]},
                "p": {**P0, "x": 0, "y": 0}, "k": {"tam": chaves(lambda t: [max(1.0, GL * .62 * gs(t))] * 2, DUR)}})
    cam.append({"uid": "gear", "nome": "Engrenagem", "tipo": "imagem", "arquivo": str(gear), "w": 600, "h": 600, "ini": 0, "fim": DUR,
                "p": {**P0, "x": GX, "y": CY, "ax": 300, "ay": 300},
                "k": {"esc": chaves(lambda t: [gs(t) * GL / 6] * 2, DUR), "rot": chaves(lambda t: t * 60, DUR)}})
    return {"nome": "OP - DESTAQUE", "w": 1080, "h": 1920, "fps": FPS, "dur": DUR, "camadas": cam,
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
    cam.append({"uid": "gear", "nome": "Engrenagem", "tipo": "imagem", "arquivo": str(gear), "w": 600, "h": 600, "ini": 0, "fim": DUR,
                "p": {**P0, "x": X0 + 70, "y": Y0 + BH / 2, "ax": 300, "ay": 300},
                "k": {"esc": chaves(lambda t: [gs(t) * 92 / 6] * 2, DUR), "rot": chaves(lambda t: t * 45, DUR)}})
    return {"nome": "OP - GC NOME", "w": 1080, "h": 1920, "fps": FPS, "dur": DUR, "camadas": cam,
            "campos": [{"uid": "nome", "prop": "texto", "nome": "Nome"}, {"uid": "cargo", "prop": "texto", "nome": "Cargo"}]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--qual", default="ambos")
    ap.add_argument("--saida", default=str(SAIDA))
    ap.add_argument("--texto", default="Líder centralizador")
    ap.add_argument("--nome", default="Alessandro Barbosa")
    ap.add_argument("--cargo", default="Mentor Oficina Produtiva")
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

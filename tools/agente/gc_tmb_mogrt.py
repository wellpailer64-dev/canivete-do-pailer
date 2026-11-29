"""GC Ciência Delas / TMB (gc_nome.html) → MOGRT editável no Premiere, fiel à animação do HTML.

    py -3.13 tools/agente/gc_tmb_mogrt.py [--saida "X.mogrt"] [--nome "Dad Matos"] [--cargo "Cargo"]

Balão, logo, megafone e riscos de som: PNG (3x) animados por quadro-chave (amostrados do HTML, 30 qps).
Faixa, linha e textos: nativos. A faixa cresce até a largura do maior texto por EXPRESSÃO (sourceRectAtTime):
no Premiere, trocar Nome/Cargo ajusta a faixa e o megafone sozinhos. Nome/cargo sobem de dentro da faixa com
fosco de trilha (retângulos que acompanham a faixa). Fontes: Montserrat ExtraBold e Inter SemiBold instaladas.
"""
import argparse
import base64
import math
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "Functions"))
PACOTE = Path(r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\COLAB\DAD\03 - Producoes de Video Ciencia Delas"
              r"\01 - REELS REDES SOCIAIS\02 - ASSETS\PACOTE ASSETS - TMB MCTI")
HTML = PACOTE / "04 - FONTE EDITAVEL" / "gc_nome.html"
LOGO = PACOTE / "01 - IDENTIDADE" / "LOGOS" / "logo_tmb.png"
FPS, DUR, K = 30, 4.0, 3          # K = resolução dos PNG (px por px da Comp)

# ── animação (mesmas funções do base.js) ──
cl = lambda x: max(0.0, min(1.0, x))
seg = lambda t, a, b: cl((t - a) / (b - a))
expoOut = lambda x: 1.0 if x >= 1 else 1 - 2 ** (-10 * x)
expoIn = lambda x: 0.0 if x <= 0 else 2 ** (10 * x - 10)
def backOut(x):
    c = 1.70158; c3 = c + 1
    return 1 + c3 * (x - 1) ** 3 + c * (x - 1) ** 2

def anim(t):
    ent, sai = backOut(seg(t, 0, .45)), expoIn(seg(t, 3.45, 3.85))
    m = backOut(seg(t, .75, 1.15)) * (1 - expoIn(seg(t, 3.0, 3.3)))
    som = []
    for i in range(3):
        k = ((t * 1.6 - i * .22) % 1 + 1) % 1
        v = math.sin(math.pi * k)
        som.append((v if m > .5 else 0.0, .5 + .7 * v))
    so = expoIn(seg(t, 3.0, 3.35))
    return {
        "s": ent * (1 - sai), "logo": 1 + .02 * math.sin(t * 3),
        "f": expoOut(seg(t, .25, .9)) * (1 - expoIn(seg(t, 3.15, 3.6))),
        "m": m, "rot": -24 + (1 - m) * 40 + math.sin(t * 6) * 3, "som": som,
        "n": (1 - expoOut(seg(t, .45, .95))) - so, "c": (1 - expoOut(seg(t, .55, 1.05))) - so,
    }

TEMPOS = [i / FPS for i in range(int(DUR * FPS) + 1)]
def chaves(fn):
    return [{"t": round(t, 5), "v": fn(anim(t)), "i": "lin"} for t in TEMPOS]

# ── medidas e PNG pelo navegador (o mesmo HTML) ──
MEGA_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="-10 0 150 130">{conteudo}</svg>"""
MEGA_CORPO = """<rect x="2" y="62" width="22" height="16" rx="5" fill="#F06206"/>
 <path d="M18 54 L58 40 L58 100 L18 84 Z" fill="#F06206" stroke="#FBF2E0" stroke-width="3" stroke-linejoin="round"/>
 <path d="M58 30 Q66 70 58 110 Q92 70 58 30 Z" fill="#FBF2E0" stroke="#FBF2E0" stroke-width="6" stroke-linejoin="round"/>
 <ellipse cx="60" cy="70" rx="11" ry="38" fill="#FAB40D" stroke="#FBF2E0" stroke-width="3"/>
 <rect x="26" y="88" width="12" height="20" rx="4" fill="#F06206" stroke="#FBF2E0" stroke-width="3" transform="rotate(-10 32 98)"/>"""
RISCOS = [(82, 38, 104, 20), (88, 70, 116, 68), (82, 102, 104, 118)]
BALAO = """<div style="padding:40px;width:200px;height:170px"><svg viewBox="0 0 200 170" width="200" height="170"
 style="filter:drop-shadow(0 6px 10px rgba(0,0,0,.22));overflow:visible"><path d="M30 8 C70 0 130 4 170 10 C192 14 198 30 196 60
 C198 90 194 118 188 132 C182 146 166 148 150 148 L74 150 L30 168 L42 146 C20 144 8 136 6 116 C2 90 6 50 8 34 C10 16 18 10 30 8 Z"
 fill="#FAB40D"/></svg></div>"""


def preparar(pasta: Path, nome, cargo):
    from playwright.sync_api import sync_playwright
    pasta.mkdir(parents=True, exist_ok=True)
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1080, "height": 1920})
        q = "?" + "&".join(f"{k}={v}" for k, v in (("nome", nome), ("cargo", cargo)) if v) if (nome or cargo) else ""
        pg.goto(HTML.as_uri() + q.replace(" ", "%20"))
        pg.evaluate("document.fonts.ready")
        pg.evaluate("kvTempo(1.5)")
        out.update(pg.evaluate("""() => {
            const base = el => { const s = document.createElement('span'); s.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
                                 el.appendChild(s); const y = s.getBoundingClientRect().top; s.remove(); return y; };
            const r = el => { const q = el.getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; };
            return { LW: Math.max(nome.offsetWidth, cargo.offsetWidth) + 150, nomeW: nome.offsetWidth, cargoW: cargo.offsetWidth,
                     nomeT: nome.textContent, cargoT: cargo.textContent, cargoFs: parseFloat(getComputedStyle(cargo).fontSize),
                     cargoLs: parseFloat(getComputedStyle(cargo).letterSpacing), nomeBase: base(nome), cargoBase: base(cargo),
                     l1: r(l1), l2: r(l2), faixa: r(faixa), gc: r(gc), logo: r(atomo), logoNat: [atomo.naturalWidth, atomo.naturalHeight] };
        }"""))
        # miniatura: o quadro aberto
        pg.screenshot(path=str(pasta / "thumb.png"), omit_background=False, clip={"x": 0, "y": 1300, "width": 1080, "height": 400})
        # PNG em K x
        pg2 = b.new_page(viewport={"width": 600, "height": 600}, device_scale_factor=K)
        pg2.set_content(f"<body style='margin:0;background:transparent'>{BALAO}</body>")
        pg2.locator("div").first.screenshot(path=str(pasta / "gc_balao.png"), omit_background=True)
        for nm, cont in [("gc_megafone", MEGA_CORPO)] + [(f"gc_risco{i + 1}", f'<line x1="{a}" y1="{b_}" x2="{c}" y2="{d}" stroke="#FAB40D" stroke-width="7" stroke-linecap="round" fill="none"/>')
                                                          for i, (a, b_, c, d) in enumerate(RISCOS)]:
            pg2.set_content(f"<body style='margin:0;background:transparent'>{MEGA_SVG.format(W=150, H=130, conteudo=cont)}</body>")
            pg2.locator("svg").first.screenshot(path=str(pasta / f"{nm}.png"), omit_background=True)
        b.close()
    return out


def montar_spec(pasta: Path, M: dict, nome_mogrt: str):
    LW0 = M["LW"]
    gcx, gcy = M["gc"][0], M["gc"][1]                  # canto do #gc (70, 1450)
    fx, fy = M["faixa"][0], M["faixa"][1]               # faixa (170, 1466)
    S = 132 / 130                                      # viewBox do megafone → px (meet)
    my0 = gcy - 58 + (112 - 110 * S) / 2               # topo do viewBox do megafone
    # largura da faixa: maior texto + 150 (offsetWidth do HTML conta o espaçamento depois da última letra;
    # sourceRectAtTime não: a diferença medida vai somada)
    LW = ('var a = thisComp.layer("Nome").sourceRectAtTime(time, false).width, '
          'b = thisComp.layer("Cargo").sourceRectAtTime(time, false).width; '
          f'var LW = Math.max(a + {{CN}}, b + {{CC}}) + 150; var f = thisComp.layer("Faixa").effect("Abre")("Slider") / 100;')
    camadas = []
    def cam(**kw):
        kw.setdefault("ini", 0); kw.setdefault("fim", DUR); kw.setdefault("k", {})
        camadas.append(kw)

    # megafone (atrás de tudo) + riscos presos a ele
    cam(uid="mega", nome="Megafone", tipo="imagem", arquivo=str(pasta / "gc_megafone.png"), w=150 * K, h=130 * K,
        p={"x": fx + LW0 - 58, "y": my0, "ax": 10 * K, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100},
        k={"esc": chaves(lambda a: [a["m"] * S * 100 / K] * 2), "rot": chaves(lambda a: a["rot"])},
        expr={"pos": LW + f" [{fx - 58} + LW * f, {my0}];"})
    for i, (x1, y1, x2, y2) in enumerate(RISCOS):
        ox, oy = min(x1, x2), (y1 + y2) / 2           # transform-box fill-box, origem 0% 50%
        cam(uid=f"som{i}", nome=f"Risco {i + 1}", tipo="imagem", arquivo=str(pasta / f"gc_risco{i + 1}.png"), w=150 * K, h=130 * K, pai="mega",
            p={"x": (ox + 10) * K, "y": oy * K, "ax": (ox + 10) * K, "ay": oy * K, "sx": 100, "sy": 100, "rot": 0, "op": 100},
            k={"esc": chaves(lambda a, i=i: [a["som"][i][1] * 100] * 2), "op": chaves(lambda a, i=i: a["som"][i][0] * 100)})

    def ret(uid, nome, cor, y0, h, x0=None, raio=0, matte=None, sliders=None, visivel=True):
        larg = f"Math.max(0, {fx} + LW * f - {x0})" if x0 is not None else "LW * f"
        xa = x0 if x0 is not None else fx
        cam(uid=uid, nome=nome, tipo="forma", forma={"t": "ret", "w": 10, "h": h, "cor": cor, "raio": raio, "pos": [xa + 5, y0 + h / 2]},
            p={"x": 0, "y": 0, "ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100},
            expr={"tam": LW + f" [{larg}, {h}];", "pos_forma": LW + f" [{xa} + ({larg}) / 2, {y0 + h / 2}];"},
            **({"matte": matte} if matte else {}), **({"sliders": sliders} if sliders else {}))

    ret("faixa", "Faixa", "#F06206", fy, 118, raio=20, sliders=[{"nome": "Abre", "v": 0, "k": chaves(lambda a: a["f"] * 100)}])
    ret("fosco_linha", "Fosco Linha", "#ffffff", fy, 118, raio=20)
    ret("linha", "Linha", "#FAB40D", fy + 118 - 7, 7, matte={"uid": "fosco_linha", "tipo": "alfa"})
    l1, l2 = M["l1"], M["l2"]
    ret("fosco_nome", "Fosco Nome", "#ffffff", l1[1], l1[3], x0=l1[0])
    cam(uid="nome", nome="Nome", tipo="texto", matte={"uid": "fosco_nome", "tipo": "alfa"},
        texto={"t": M["nomeT"], "fonte": "Montserrat", "peso": 800, "tam": 50, "alin": "left", "cor": "#ffffff", "esp": -0.3 / 50 * 1000},
        p={"x": l1[0], "y": M["nomeBase"], "ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100},
        k={"y": chaves(lambda a: M["nomeBase"] + a["n"] * l1[3])})
    ret("fosco_cargo", "Fosco Cargo", "#ffffff", l2[1], l2[3], x0=l2[0])
    cam(uid="cargo", nome="Cargo", tipo="texto", matte={"uid": "fosco_cargo", "tipo": "alfa"},
        texto={"t": M["cargoT"], "fonte": "Inter", "peso": 600, "tam": M["cargoFs"], "alin": "left", "cor": "#FBF2E0",
               "esp": M["cargoLs"] / M["cargoFs"] * 1000, "caps": True},
        p={"x": l2[0], "y": M["cargoBase"], "ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": 100},
        k={"y": chaves(lambda a: M["cargoBase"] + a["c"] * l2[3])})

    # balão (com sombra) e logo preso a ele; escala em volta do centro do disco
    pad = 40
    cam(uid="balao", nome="Balão", tipo="imagem", arquivo=str(pasta / "gc_balao.png"), w=280 * K, h=250 * K,
        p={"x": gcx + 100, "y": gcy + 85, "ax": (pad + 100) * K, "ay": (pad + 85) * K, "sx": 100, "sy": 100, "rot": 0, "op": 100},
        k={"esc": chaves(lambda a: [a["s"] * 100 / K] * 2)})
    lg, (nw, nh) = M["logo"], M["logoNat"]
    lcx, lcy = lg[0] - gcx + lg[2] / 2, lg[1] - gcy + lg[3] / 2        # centro do logo no disco (escala 1 em t=1.5)
    base_sc = 166 / nw * 100 * K
    cam(uid="logo", nome="Logo TMB", tipo="imagem", arquivo=str(LOGO), w=nw, h=nh, pai="balao",
        p={"x": (pad + lcx) * K, "y": (pad + lcy) * K, "ax": nw / 2, "ay": nh / 2, "sx": 100, "sy": 100, "rot": 0, "op": 100},
        k={"esc": chaves(lambda a: [base_sc * a["logo"]] * 2)})

    thumb = "data:image/png;base64," + base64.b64encode((pasta / "thumb.png").read_bytes()).decode()
    return {"nome": nome_mogrt, "w": 1080, "h": 1920, "fps": FPS, "dur": DUR, "thumb": thumb, "camadas": camadas,
            "campos": [{"uid": "nome", "prop": "texto", "nome": "Nome"}, {"uid": "cargo", "prop": "texto", "nome": "Cargo"}]}, LW


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=str(PACOTE / "05 - MOGRT" / "GC NOME - TMB.mogrt"))
    ap.add_argument("--nome", default="Nome Sobrenome")
    ap.add_argument("--cargo", default="Cargo · Instituição")
    ap.add_argument("--assets", default=str(PACOTE / "05 - MOGRT" / "assets"))
    ap.add_argument("--corr-nome", type=float, default=0.0, help="px somados à largura do nome (sourceRect × offsetWidth)")
    ap.add_argument("--corr-cargo", type=float, default=0.0)
    a = ap.parse_args()
    import mogrt_export
    pasta = Path(a.assets)
    M = preparar(pasta, a.nome, a.cargo)
    spec, _ = montar_spec(pasta, M, "GC NOME - TMB")
    for c in spec["camadas"]:
        for ch, e in list((c.get("expr") or {}).items()):
            c["expr"][ch] = e.replace("{CN}", str(a.corr_nome)).replace("{CC}", str(a.corr_cargo))
    r = mogrt_export.exportar(spec, a.saida)
    print({k: v for k, v in r.items() if k != "trace"}, {k: M[k] for k in ("LW", "nomeW", "cargoW", "nomeBase", "cargoBase")})


if __name__ == "__main__":
    main()

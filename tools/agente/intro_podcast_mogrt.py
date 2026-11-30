"""Intro do Podcast Ciência Delas (intro.html) → MOGRT para o Premiere, com foto, nome e cargo trocáveis.

    py -3.13 tools/agente/intro_podcast_mogrt.py [--saida "X.mogrt"] [--intro "…/INTRO"]

A animação é AMOSTRADA do próprio HTML (Web Animations, 30 qps): posição, escala, rotação e opacidade de cada camada.
Campos no Gráficos essenciais: Foto 1/2 (substituir mídia), Nome 1/2 e Cargo 1/2 (texto; a caixinha de nome ajusta a
largura sozinha por expressão). Cada foto tem um fosco de alfa (esmaecido das bordas) pré-assado em PNG.
Não vão (limites do py-aep/MOGRT): desfoque de entrada e inclinação (skew) do selo PODCAST.
"""
import argparse
import base64
import math
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "Functions"))
PODCAST = Path(r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\COLAB\DAD\03 - Producoes de Video Ciencia Delas\02 - PODCAST"
               r"\01 - Allisson IFAL e Vera CoopMaris\02 - ASSETS")
INTRO = PODCAST / "INTRO"
FPS, DUR = 30, 6.0
N = int(DUR * FPS) + 1

JS = """(args) => {
  const fps = args.fps, n = args.n;
  const ids = ['ceu','mangue','mar','cie','conchas','cdl','t2','tmb','folhaE','folhaD','preto'];
  const els = Object.fromEntries(ids.map(i => [i, document.getElementById(i)]));
  const nms = {mar: document.querySelector('#mar .nm'), cie: document.querySelector('#cie .nm')};
  const out = {frames: {}, rest: {}};
  const lay = e => ({w: e.offsetWidth, h: e.offsetHeight, l: e.offsetLeft, t: e.offsetTop});
  const baseOf = el => { const s = document.createElement('span'); s.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      el.appendChild(s); const y = s.getBoundingClientRect().top; s.remove(); return y; };
  const estado = (e) => {
    const cs = getComputedStyle(e), m = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
    const o = cs.transformOrigin.split(' ').map(parseFloat), L = lay(e);
    const px = L.w / 2, py = L.h / 2;                            // centro do layout
    const dx = px - o[0], dy = py - o[1];
    const cx = L.l + o[0] + m.a * dx + m.c * dy + m.e, cy = L.t + o[1] + m.b * dx + m.d * dy + m.f;
    const sx = Math.hypot(m.a, m.b), det = m.a * m.d - m.b * m.c;
    return {x: cx, y: cy, sx: sx, sy: det / (sx || 1), rot: Math.atan2(m.b, m.a) * 180 / Math.PI, op: parseFloat(cs.opacity)};
  };
  for (const i of ids) out.frames[i] = [];
  out.frames.nm_mar = []; out.frames.nm_cie = [];
  for (let f = 0; f < n; f++) {
    document.getAnimations().forEach(a => { a.pause(); a.currentTime = f / fps * 1000; });
    for (const i of ids) out.frames[i].push(estado(els[i]));
    for (const k of ['mar','cie']) { const r = nms[k].getBoundingClientRect(); out.frames['nm_' + k].push({cx: r.left + r.width / 2, cy: r.top + r.height / 2}); }
  }
  // repouso (t = 5 s): medidas das caixinhas e linhas de base
  document.getAnimations().forEach(a => { a.pause(); a.currentTime = 5000; });
  for (const k of ['mar','cie']) {
    const nm = nms[k], r = nm.getBoundingClientRect(), b = nm.querySelector('b'), i = nm.querySelector('i');
    const sc = estado(els[k]).sx;
    out.rest[k] = {w: nm.offsetWidth / 1, h: nm.offsetHeight, cx: r.left + r.width / 2, cy: r.top + r.height / 2,
      nome: b.textContent, cargo: i.textContent, bn: baseOf(b), bc: baseOf(i), sc: sc,
      fsN: parseFloat(getComputedStyle(b).fontSize), lsN: parseFloat(getComputedStyle(b).letterSpacing) || 0,
      fsC: parseFloat(getComputedStyle(i).fontSize), lsC: parseFloat(getComputedStyle(i).letterSpacing) || 0,
      wN: b.getBoundingClientRect().width, wC: i.getBoundingClientRect().width,
      padX: parseFloat(getComputedStyle(nm).paddingLeft), foto: lay(els[k])};
  }
  const t2 = els.t2, t2r = t2.getBoundingClientRect();
  out.rest.t2 = {w: t2.offsetWidth, h: t2.offsetHeight, cy: t2r.top + t2r.height / 2, base: baseOf(t2), txt: t2.textContent,
    fs: parseFloat(getComputedStyle(t2).fontSize), ls: parseFloat(getComputedStyle(t2).letterSpacing),
    raio: parseFloat(getComputedStyle(t2).borderTopLeftRadius), cor: getComputedStyle(t2).color, bg: getComputedStyle(t2).backgroundColor};
  out.rest.nat = Object.fromEntries(ids.filter(i => els[i].tagName === 'IMG').map(i => [i, [els[i].naturalWidth, els[i].naturalHeight, els[i].offsetWidth]]));
  out.rest.cargoCor = getComputedStyle(nms.mar.querySelector('i')).color;
  out.rest.nomeCor = getComputedStyle(nms.mar.querySelector('b')).color;
  out.rest.tagCor = getComputedStyle(nms.mar).backgroundColor;
  return out;
}"""


def amostrar(pasta_trabalho: Path):
    from playwright.sync_api import sync_playwright
    pasta_trabalho.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1920, "height": 1080})
        pg.goto((INTRO / "intro.html").as_uri())
        pg.evaluate("document.fonts.ready")
        pg.wait_for_timeout(800)
        dados = pg.evaluate(JS, {"fps": FPS, "n": N})
        pg.evaluate("document.getAnimations().forEach(a => { a.pause(); a.currentTime = 4200; })")
        pg.screenshot(path=str(pasta_trabalho / "thumb.png"))
        b.close()
    return dados


def matte(pasta: Path, lado: str):
    """Esmaecido das bordas do HTML (mask-image), pré-assado: Vera some à direita e em cima; Allisson à esquerda e em cima."""
    from PIL import Image
    W, H = 1024, 1536
    im = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    px = im.load()
    for y in range(H):
        ay = min(1.0, (y / H) / 0.07)
        for x in range(W):
            ax = min(1.0, ((1 - x / W) if lado == "dir" else (x / W)) / 0.30)
            px[x, y] = (255, 255, 255, int(255 * ax * ay))
    arq = pasta / f"intro_fosco_{lado}.png"
    im.save(arq)
    return arq


def compactar(chaves, eps):
    """Tira quadros que a interpolação linear dos vizinhos já reproduz (dentro de eps)."""
    if len(chaves) < 3:
        return chaves
    def v(c):
        return c["v"] if isinstance(c["v"], list) else [c["v"]]
    saida = [chaves[0]]
    for j in range(1, len(chaves) - 1):
        a, c = saida[-1], chaves[j]
        # confere todos os quadros entre a e o próximo, usando c como candidato a ser removido
        prox = chaves[j + 1]
        ok = True
        for q in chaves[chaves.index(a) + 1: j + 2]:
            f = (q["t"] - a["t"]) / (prox["t"] - a["t"])
            for va, vb, vq in zip(v(a), v(prox), v(q)):
                if abs(va + (vb - va) * f - vq) > eps:
                    ok = False
        if not ok:
            saida.append(c)
    saida.append(chaves[-1])
    return saida


NOMES = False


def chaves(serie, fn, eps):
    ks = [{"t": round(i / FPS, 5), "v": fn(s), "i": "lin"} for i, s in enumerate(serie)]
    vs = [k["v"] if isinstance(k["v"], list) else [k["v"]] for k in ks]
    if all(all(abs(a - b) < 1e-6 for a, b in zip(vs[0], x)) for x in vs):
        return []                                  # constante: sem quadros-chave
    return compactar(ks, eps)


def montar_spec(D, pasta: Path, thumb: Path):
    F, R, nat = D["frames"], D["rest"], D["rest"]["nat"]
    camadas = []
    def cam(**kw):
        kw.setdefault("ini", 0); kw.setdefault("fim", DUR); kw.setdefault("k", {})
        camadas.append(kw)

    def media(uid, nome, arq, id_, extra=None, **kw):
        nw, nh, ow = nat.get(id_, [0, 0, 0]) if id_ in nat else (None, None, None)
        return nw, nh, ow

    def imagem(uid, nome, arq, id_, w, h, css_w, serie=None, **kw):
        s0 = (serie or F[id_])
        base = css_w / w * 100                    # escala que leva o PNG ao tamanho do CSS
        k = {"x": chaves(s0, lambda s: s["x"], .05), "y": chaves(s0, lambda s: s["y"], .05),
             "esc": chaves(s0, lambda s: [s["sx"] * base, s["sy"] * base], .02),
             "rot": chaves(s0, lambda s: s["rot"], .02), "op": chaves(s0, lambda s: s["op"] * 100, .1)}
        k = {a: b for a, b in k.items() if b}
        p = {"x": s0[0]["x"], "y": s0[0]["y"], "sx": s0[0]["sx"] * base, "sy": s0[0]["sy"] * base, "rot": s0[0]["rot"],
             "op": s0[0]["op"] * 100}
        cam(uid=uid, nome=nome, tipo="imagem", arquivo=str(arq), w=w, h=h, p=p, k=k, **kw)

    imagem("ceu", "Céu", INTRO / "fundo_ceu.png", "ceu", nat["ceu"][0], nat["ceu"][1], nat["ceu"][2])
    imagem("mangue", "Mangue", INTRO / "mangue.png", "mangue", nat["mangue"][0], nat["mangue"][1], nat["mangue"][2])

    campos = []
    fotos = {"mar": ("Vera", INTRO / "fotos" / "vera_perfil.png", "dir", "1"), "cie": ("Allisson", INTRO / "fotos" / "allisson_perfil.png", "esq", "2")}
    for k_, (quem, arq, lado, n_) in fotos.items():
        Rk = R[k_]
        W0, H0 = 1024, 1536
        css_w = Rk["foto"]["w"]
        fm = matte(pasta, lado)
        # foto (campo "Foto n") + fosco de alfa logo acima (some sozinho); o fosco acompanha a foto por pai
        imagem(f"foto_{k_}", f"Foto {n_}", arq, k_, W0, H0, css_w, serie=F[k_], matte={"uid": f"fosco_{k_}", "tipo": "alfa"})
        campos.append({"uid": f"foto_{k_}", "prop": "midia", "nome": f"Foto {n_} (PNG sem fundo, 1024x1536)"})
        s0 = F[k_]
        base = css_w / W0 * 100
        cam(uid=f"fosco_{k_}", nome=f"Fosco foto {n_}", tipo="imagem", arquivo=str(fm), w=W0, h=H0, pai=f"foto_{k_}",
            p={"x": W0 / 2, "y": H0 / 2, "ax": W0 / 2, "ay": H0 / 2, "sx": 100, "sy": 100, "rot": 0, "op": 100})
        if not NOMES:
            continue
        # caixinha do nome: retângulo com largura por expressão + dois textos
        sc = Rk["sc"]
        dyN, dyC = (Rk["bn"] - Rk["cy"]) / sc, (Rk["bc"] - Rk["cy"]) / sc
        nm = F["nm_" + k_]
        ser = [{"x": a["cx"], "y": a["cy"], "sx": b["sx"], "rot": b["rot"], "op": b["op"]} for a, b in zip(nm, F[k_])]
        big = (f'var a = thisComp.layer("Nome {n_}").sourceRectAtTime(time, false).width, '
               f'b = thisComp.layer("Cargo {n_}").sourceRectAtTime(time, false).width; '
               f'var LW = Math.max(a + {Rk["lsN"]}, b + 3) + 2 * {Rk["padX"]};')
        kk = {"x": chaves(ser, lambda s: s["x"], .05), "y": chaves(ser, lambda s: s["y"], .05),
              "esc": chaves(ser, lambda s: [s["sx"] * 100, s["sx"] * 100], .02), "rot": chaves(ser, lambda s: s["rot"], .02),
              "op": chaves(ser, lambda s: s["op"] * 100, .1)}
        kk = {a: b for a, b in kk.items() if b}
        p0 = {"x": ser[0]["x"], "y": ser[0]["y"], "sx": ser[0]["sx"] * 100, "sy": ser[0]["sx"] * 100, "rot": ser[0]["rot"], "op": ser[0]["op"] * 100}
        cam(uid=f"tag_{k_}", nome=f"Caixa nome {n_}", tipo="forma",
            forma={"t": "ret", "w": Rk["w"], "h": Rk["h"], "cor": "#fff4e0", "raio": 12, "pos": [0, 0]},
            p={**p0, "ax": 0, "ay": 0}, k=kk, expr={"tam": big + f" [LW, {Rk['h']}];"})
        for uid, nome, texto, dy, fs, ls, peso, cor, caps in (
                (f"nome_{k_}", f"Nome {n_}", Rk["nome"], dyN, Rk["fsN"], Rk["lsN"], 900, "#1a0e05", False),
                (f"cargo_{k_}", f"Cargo {n_}", Rk["cargo"], dyC, Rk["fsC"], Rk["lsC"], 700, "#c2410c", True)):
            tser = [{"x": s["x"], "y": s["y"] + dy * s["sx"], "sx": s["sx"], "rot": s["rot"], "op": s["op"]} for s in ser]
            kt = {"x": chaves(tser, lambda s: s["x"], .05), "y": chaves(tser, lambda s: s["y"], .05),
                  "esc": chaves(tser, lambda s: [s["sx"] * 100, s["sx"] * 100], .02), "rot": chaves(tser, lambda s: s["rot"], .02),
                  "op": chaves(tser, lambda s: s["op"] * 100, .1)}
            kt = {a: b for a, b in kt.items() if b}
            cam(uid=uid, nome=nome, tipo="texto",
                texto={"t": texto, "fonte": "Montserrat", "peso": peso, "tam": fs, "alin": "center", "cor": cor,
                       "esp": ls / fs * 1000, "caps": caps},
                p={"x": tser[0]["x"], "y": tser[0]["y"], "ax": 0, "ay": 0, "sx": tser[0]["sx"] * 100, "sy": tser[0]["sx"] * 100,
                   "rot": tser[0]["rot"], "op": tser[0]["op"] * 100}, k=kt)
            campos.append({"uid": uid, "prop": "texto", "nome": nome})

    # imagem("conchas", "Conchas", INTRO / "conchas.png", "conchas", nat["conchas"][0], nat["conchas"][1], nat["conchas"][2])
    cdl = PODCAST / "LOGO" / "ciencia_delas_logo.png"
    imagem("cdl", "Logo Ciência Delas", cdl, "cdl", nat["cdl"][0], nat["cdl"][1], nat["cdl"][2])
    # selo PODCAST (sem skew)
    T = R["t2"]
    ser = F["t2"]
    dyT = T["fs"] * 0.36   # baseline = centro do selo + meia altura de maiúscula
    kk = {"x": chaves(ser, lambda s: s["x"], .05), "y": chaves(ser, lambda s: s["y"], .05), "op": chaves(ser, lambda s: s["op"] * 100, .1)}
    kk = {a: b for a, b in kk.items() if b}
    cam(uid="selo", nome="Selo Podcast", tipo="forma", forma={"t": "ret", "w": max(T["w"], len(T["txt"]) * T["fs"] * 0.8 + len(T["txt"]) * T["ls"] + 70), "h": T["h"], "cor": "#ffb347", "raio": T["raio"], "pos": [0, 0]},
        p={"x": ser[0]["x"], "y": ser[0]["y"], "ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": ser[0]["op"] * 100}, k=kk)
    kt = {"x": [dict(q, v=q["v"] + T["ls"] / 2) for q in kk.get("x", [])], "y": chaves(ser, lambda s: s["y"] + dyT, .05), "op": kk.get("op", [])}
    kt = {a: b for a, b in kt.items() if b}
    cam(uid="selo_txt", nome="Texto Podcast", tipo="texto",
        texto={"t": T["txt"], "fonte": "Montserrat", "peso": 900, "tam": T["fs"], "alin": "center", "cor": "#2b1a0c", "esp": T["ls"] / T["fs"] * 1000},
        p={"x": ser[0]["x"] + T["ls"] / 2, "y": ser[0]["y"] + dyT, "ax": 0, "ay": 0, "sx": 100, "sy": 100, "rot": 0, "op": ser[0]["op"] * 100}, k=kt)
    imagem("tmb", "Logo TMB", PODCAST / "logo_tmb_branco.png", "tmb", nat["tmb"][0], nat["tmb"][1], nat["tmb"][2])
    DESCE = 120   # bloco de logos mais ao centro do quadro
    for c in camadas:
        if c["uid"] in ("cdl", "selo", "selo_txt", "tmb"):
            c["p"]["y"] += DESCE
            if c["k"].get("y"):
                c["k"]["y"] = [dict(q, v=q["v"] + DESCE) for q in c["k"]["y"]]
    # folhas de entrada: no HTML saem borradas (desfoque 30 px); sem desfoque no MOGRT, somem em 0,73 s
    for uid, nome in (("folhaE", "Folhas esquerda"), ("folhaD", "Folhas direita")):
        ser = [dict(q, op=max(0.0, 1 - (i / FPS) / 0.73) * q["op"]) for i, q in enumerate(F[uid])]
        imagem(uid, nome, INTRO / "folhas.png", uid, nat[uid][0], nat[uid][1], nat[uid][2], serie=ser)
    # preto de entrada e saída
    s = F["preto"]
    cam(uid="preto", nome="Preto", tipo="cor", cor="#000000", w=1920, h=1080,
        p={"x": 960, "y": 540, "ax": 960, "ay": 540, "sx": 100, "sy": 100, "rot": 0, "op": s[0]["op"] * 100},
        k={"op": chaves(s, lambda q: q["op"] * 100, .1)})
    thumb_b64 = "data:image/png;base64," + base64.b64encode(thumb.read_bytes()).decode()
    return {"nome": "INTRO PODCAST - CIENCIA DELAS", "w": 1920, "h": 1080, "fps": FPS, "dur": DUR, "thumb": thumb_b64,
            "camadas": camadas, "campos": campos}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=r"D:\Kanivete\Testes\assets_pailer\pacote\04 - Intro do Podcast\INTRO PODCAST - CIENCIA DELAS.mogrt")
    ap.add_argument("--trabalho", default=r"D:\Kanivete\Testes\assets_pailer\intro_trab")
    a = ap.parse_args()
    import json
    import mogrt_export
    pasta = Path(a.trabalho)
    D = amostrar(pasta)
    (pasta / "amostra.json").write_text(json.dumps(D), encoding="utf-8")
    spec = montar_spec(D, pasta, pasta / "thumb.png")
    (pasta / "spec.json").write_text(json.dumps({k: v for k, v in spec.items() if k != "thumb"}, ensure_ascii=False), encoding="utf-8")
    r = mogrt_export.exportar(spec, a.saida)
    print({k: v for k, v in r.items() if k != "trace"})
    print("camadas:", len(spec["camadas"]), "chaves:", sum(len(v) for c in spec["camadas"] for v in c["k"].values()))


if __name__ == "__main__":
    main()

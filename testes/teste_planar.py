"""Rastreador planar (Functions/rastreador.rastrear_planar) contra gabarito sintético: superfície texturizada em
perspectiva que gira, aproxima e sai parcialmente do quadro, sobre fundo com movimento próprio (que deve ser
ignorado), com ruído e compressão H.264. Mede o erro dos 4 cantos (px) para frente e para trás.

    py -3.13 testes/teste_planar.py [--app] [--porta 9333] [--sem-abrir]
--app: também no app de verdade — Rastreador › Planar no vídeo, Aplicar a uma Cor sólida por cima (efeito Fixar
cantos), cantos na agulha × gabarito, a cor no monitor × quadrilátero verdadeiro e exportação × prévia.
"""
import json
import math
import os
import subprocess
import sys
import time

import numpy as np
import cv2

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from Functions.midia import ffmpeg  # noqa: E402
from Functions.rastreador import rastrear_planar  # noqa: E402

BASE = "D:/Kanivete/Testes/planar/"
W, H, N, FPS = 1920, 1080, 120, 30
erros = []


def ok(c, nome, det=""):
    print(("  ok    " if c else "  FALHOU ") + nome + (f" ({det})" if det else ""))
    if not c:
        erros.append(nome)


def textura(w, h, sem):
    r = np.random.default_rng(sem)
    img = cv2.resize(r.integers(0, 255, (h // 16, w // 16, 3), dtype=np.uint8), (w, h), interpolation=cv2.INTER_CUBIC)
    for _ in range(60):
        c = tuple(int(x) for x in r.integers(0, 255, 3))
        p = (int(r.integers(0, w)), int(r.integers(0, h)))
        if r.random() < 0.5:
            cv2.circle(img, p, int(r.integers(8, 60)), c, -1, cv2.LINE_AA)
        else:
            cv2.putText(img, "KNV%d" % r.integers(0, 99), p, cv2.FONT_HERSHEY_SIMPLEX, float(r.uniform(1, 3)), c, 3, cv2.LINE_AA)
    return img


def cantos_verdade(i):
    """4 cantos [sup.esq, sup.dir, inf.esq, inf.dir] no quadro i: anda, gira, aproxima, inclina, sai pela direita."""
    u = i / (N - 1)
    cx, cy = 700 + 900 * u, 520 + 120 * math.sin(u * 3.0)
    s = 1.0 + 0.6 * u
    a = math.radians(-12 + 30 * u)
    hw, hh = 300 * s, 180 * s
    incl = 0.35 * math.sin(u * 2.2)   # perspectiva: um lado maior que o outro
    base = [(-hw, -hh * (1 - incl)), (hw, -hh * (1 + incl)), (-hw, hh * (1 - incl)), (hw, hh * (1 + incl))]
    return np.float32([[cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)] for x, y in base])


def gerar():
    arq = BASE + "planar.mp4"
    gab = BASE + "gabarito.json"
    if os.path.exists(arq) and os.path.exists(gab):
        return arq, json.load(open(gab))
    sup = textura(960, 600, 1)
    fundo = textura(W + 400, H + 300, 2)
    src = np.float32([[0, 0], [960, 0], [0, 600], [960, 600]])
    r = np.random.default_rng(3)
    p = subprocess.Popen([ffmpeg(), "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS),
                          "-i", "-", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", arq], stdin=subprocess.PIPE)
    G = []
    for i in range(N):
        ox, oy = int(200 - 150 * i / N), int(150 + 100 * math.sin(i / 15))
        fr = fundo[oy:oy + H, ox:ox + W].copy()
        k = cantos_verdade(i)
        M = cv2.getPerspectiveTransform(src, k)
        ws = cv2.warpPerspective(sup, M, (W, H), flags=cv2.INTER_LINEAR)
        wm = cv2.warpPerspective(np.full((600, 960), 255, np.uint8), M, (W, H), flags=cv2.INTER_LINEAR)[..., None] / 255.0
        fr = (fr * (1 - wm) + ws * wm)
        fr = np.clip(fr + r.normal(0, 3, fr.shape), 0, 255).astype(np.uint8)
        p.stdin.write(fr.tobytes())
        G.append(k.tolist())
    p.stdin.close()
    p.wait()
    json.dump(G, open(gab, "w"))
    return arq, G


def medir(itens, G, t0):
    e = []
    for it in itens:
        i = int(round(it[0] * FPS))
        if 0 <= i < N:
            d = np.linalg.norm(np.float32(it[1:9]).reshape(4, 2) - np.float32(G[i]), axis=1)
            e.append(d)
    e = np.array(e)
    return float(e.mean()), float(e.max()), len(e)


MONTAR = """() => {
    if (VE.playing) veStop();
    vePushHistory();
    VE.clips = VE.clips.filter(c => !veIsAudio(c)).slice(0, 1);
    VE.clips[0].fx = []; VE.clips[0].k = {};
    const m = vePjAddMidia({ kind: 'cor', name: 'Cor sólida', fill: '#ff00ff', nome: 'tela planar' }, null);
    veEnsureTrackIndex(1);
    const c = { tr: 1, st: 0, s: 0, e: VE.clips[0].e - VE.clips[0].s, m: m.id };
    c.p = veDefProps(c);
    VE.clips.push(c);
    VE.sel = 0;
    veRefresh();
    return VE.clips.indexOf(c);
}"""

MONITOR = """async T => { veSeek(T); for (let k = 0; k < 20; k++) { await new Promise(r => setTimeout(r, 100)); veDrawMonitor(); }
    const cv = $ve('ve-canvas'), m = document.createElement('canvas'); m.width = 960; m.height = 540;
    m.getContext('2d').drawImage(cv, 0, 0, 960, 540); return m.toDataURL('image/png'); }"""


def png(url):
    import base64
    import io
    from PIL import Image
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB"), np.float32)


def magenta(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    return (r > 200) & (b > 200) & (g < 60)


def no_app(arq, G, porta, abrir):
    import urllib.request
    env = dict(os.environ, APPDATA="D:/Kanivete/Testes/appdata", TEMP="D:/Kanivete/Testes/tmp", TMP="D:/Kanivete/Testes/tmp",
               LOCALAPPDATA="D:/Kanivete/Testes/localappdata")
    app = subprocess.Popen([sys.executable, os.path.join(RAIZ, "main.py"), f"--agente={porta}"], cwd=RAIZ, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) if abrir else None
    from playwright.sync_api import sync_playwright
    try:
        for _ in range(90):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{porta}/json", timeout=1)
                break
            except Exception:
                time.sleep(1)
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(f"http://127.0.0.1:{porta}")
            pg = None
            for _ in range(60):
                pg = next((x for c in b.contexts for x in c.pages if "index.html" in x.url and x.evaluate("typeof VE") == "object"), None)
                if pg:
                    break
                time.sleep(1)
            pg.wait_for_function("!!(window.pywebview && window.pywebview.api && window.pywebview.api.ve_rastrear) && !!window.VERT_API && !!window.VECP_API", timeout=90000)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.evaluate("document.getElementById('app-update-banner')?.remove(); document.querySelector('.menu-item[data-tool=\"video-cutter\"]')?.click()")
            time.sleep(1)
            if pg.evaluate("VE.ready ? (VE.path || '').replace(/\\\\/g, '/') : ''") != arq:
                pg.evaluate("p => veOpenPath(p)", arq)
                pg.wait_for_function("VE.ready && VE.clips.length > 0 && $ve('ve-loading').hidden", timeout=120000)
            pg.evaluate("window.vePrSegEm = () => null; window.vePrAutoTick = () => {}; window.veCacheGet = () => null;")
            ic = pg.evaluate(MONTAR)
            pg.evaluate("veSeek(0)")
            time.sleep(0.5)
            pg.evaluate("VERT_API.abrir(0)")
            ok(pg.evaluate("VERT_API.modo('planar')"), "modo Planar no Rastreador")
            ok("Planar" in pg.evaluate("VERT.bar.querySelector('[data-rt=modo]').selectedOptions[0].textContent"), "barra mostra Planar")
            pg.evaluate("q => VERT_API.cantos(q)", G[0])
            t = time.time()
            pg.evaluate("VERT_API.rastrear(1)")
            time.sleep(0.5)
            pg.wait_for_function("!VERT_API.rodando()", timeout=300000, polling=300)
            rt = pg.evaluate("VERT_API.dados()")
            q = [x for x in rt["pts"] if len(x) >= 10]
            ok(len(q) >= N - 1, "rastreou no app", f"{len(q)} quadros em {time.time() - t:.1f} s")
            med, mx, _ = medir(q, G, 0)
            ok(med < 0.6 and mx < 2.5, "app: erro dos cantos", f"média {med:.2f} px · pior {mx:.2f} px")
            r = pg.evaluate("i => VERT_API.aplicar(i)", ic)
            ok(r == ic, "Aplicar ao clipe de cima (Fixar cantos)")
            for i in (10, 60, 110):
                cs = pg.evaluate("async ([i, T]) => { veSeek(T); await new Promise(r => setTimeout(r, 200)); return VECP_API.cantos(i); }", [ic, i / FPS])
                d = np.linalg.norm(np.float32(cs) - np.float32(G[i]), axis=1).max() if cs else 99
                ok(d < 1.0, f"cantos do alvo × gabarito (quadro {i})", f"pior {d:.2f} px")
            pg.evaluate("VERT_API.fechar()")
            import cv2 as _cv
            img = png(pg.evaluate(MONITOR, 60 / FPS))
            mm = magenta(img)
            gt = np.zeros((540, 960), np.uint8)
            _cv.fillConvexPoly(gt, np.round(np.float32(G[60])[[0, 1, 3, 2]] / 2).astype(np.int32), 1)
            iou = float((mm & (gt > 0)).sum() / max(1, (mm | (gt > 0)).sum()))
            ok(iou > 0.97, "prévia: a cor cobre a superfície", f"IoU {iou:.3f}")
            # Dedos por cima com Limite 0: a cópia cobre tudo, mas só dentro da superfície (fosco = alfa do alvo)
            pg.evaluate("VERT_API.abrir(0)")
            trd = pg.evaluate("i => VERT_API.dedos(i, 0, 1)", ic)
            pg.evaluate("VERT_API.fechar()")
            ok(isinstance(trd, int), "Dedos por cima cria a cópia", f"V{trd}")
            img2 = png(pg.evaluate(MONITOR, 60 / FPS))
            m2 = magenta(img2)
            dentro = float((m2 & (gt > 0)).sum() / max(1, (gt > 0).sum()))
            dif_fora = float(np.abs(img2.astype(int) - img.astype(int))[gt == 0].mean())
            ok(dentro < 0.02 and dif_fora < 2, "Dedos por cima: cópia só dentro da superfície", f"cor restante {dentro:.3f} · fora mudou {dif_fora:.2f}")
            # Limite 100: a cópia some inteira e o clipe preso continua visível (o fosco não pode esconder o alvo)
            pg.evaluate("() => { const c = VE.clips.find(c => c.mt && (c.fx || []).some(f => f.t === 'luma')); c.fx = c.fx.map(f => f.t === 'luma' ? { ...f, v: { ...f.v, lim: 100, suave: 1 } } : f); }")
            m3 = magenta(png(pg.evaluate(MONITOR, 60 / FPS)))
            iou3 = float((m3 & (gt > 0)).sum() / max(1, (m3 | (gt > 0)).sum()))
            ok(iou3 > 0.97, "Dedos por cima: alvo continua visível", f"IoU {iou3:.3f}")
            ok(not errs, "sem erro de JS", "; ".join(errs)[:300])
    finally:
        if app:
            app.terminate()


REAL_VID = "D:/Kanivete/Testes/tmp/palm.mp4"          # celular na mão, tela com reflexo, giro rápido no fim
REAL_GAB = "D:/Kanivete/Testes/scripts/palm/gab_bordas.json"   # gabarito por bordas (palm_gab_bordas.py, ~0,3 px)


def real():
    if not (os.path.exists(REAL_VID) and os.path.exists(REAL_GAB)):
        print("  (vídeo real ausente: pulei)")
        return
    G = np.array(json.load(open(REAL_GAB))["cantos"], np.float64)[:101]   # TL TR BR BL; depois de 101 o gabarito não vale
    fps = cv2.VideoCapture(REAL_VID).get(cv2.CAP_PROP_FPS)
    c = G[0].tolist()
    fr = rastrear_planar(REAL_VID, 0, (len(G) - 0.5) / fps, [c[0], c[1], c[3], c[2]], fps, reflexo=True, bordas=True)
    e = np.array([np.linalg.norm(np.array(it[1:9]).reshape(4, 2)[[0, 1, 3, 2]] - G[k], axis=1) for k, it in enumerate(fr[:len(G)])])
    ok(e.mean() < 0.7 and np.mean(e.max(1) > 2) < 0.03, "vídeo real (reflexo + ajustar às bordas)",
       f"média {e.mean():.2f} px · quadros > 2 px: {int((e.max(1) > 2).sum())}/{len(e)}")


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--app", action="store_true")
    ap.add_argument("--porta", type=int, default=9333)
    ap.add_argument("--sem-abrir", action="store_true")
    a = ap.parse_args()
    os.makedirs(BASE, exist_ok=True)
    arq, G = gerar()
    t = time.time()
    fr = rastrear_planar(arq, 0.0, (N - 1) / FPS, G[0], FPS)
    dt = time.time() - t
    med, mx, n = medir(fr, G, 0)
    ok(n == N, "para frente: todos os quadros", f"{n}/{N}")
    ok(med < 0.6 and mx < 2.5, "para frente: erro dos cantos", f"média {med:.2f} px · pior {mx:.2f} px · {N / dt:.0f} q/s")
    tr = rastrear_planar(arq, (N - 1) / FPS, 0.0, G[N - 1], FPS)
    med, mx, n = medir(tr, G, 0)
    ok(n == N, "para trás: todos os quadros", f"{n}/{N}")
    ok(med < 0.6 and mx < 2.5, "para trás: erro dos cantos", f"média {med:.2f} px · pior {mx:.2f} px")
    ok(min(it[9] for it in fr) > 0.3, "confiança alta em todo o trecho", f"mín {min(it[9] for it in fr):.2f}")
    if a.app:
        no_app(arq, G, a.porta, not a.sem_abrir)
    real()
    print("REPROVADO: " + ", ".join(erros) if erros else "TUDO OK")
    sys.exit(1 if erros else 0)


if __name__ == "__main__":
    main()

"""Fixar cantos (efeito 'cpin', editor-cpin.js + video_cutter._cpin_*) no app de verdade: vídeo xadrez 1280x720,
efeito com cantos fixos (dentro e saindo da mídia) e animados; prévia do monitor × deformação de referência do OpenCV,
alças no monitor (arrasto de mouse muda o canto) e exportação × prévia.

    py -3.13 testes/teste_cpin.py [--porta 9333] [--sem-abrir]
"""
import argparse
import base64
import io
import os
import subprocess
import sys
import time
import urllib.request

import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from Functions.midia import ffmpeg  # noqa: E402

BASE = "D:/Kanivete/Testes/cpin/"
W, H = 1280, 720
MW, MH = 960, 540   # tamanho da captura do monitor
erros = []


def ok(c, nome, det=""):
    print(("  ok    " if c else "  FALHOU ") + nome + (f" ({det})" if det else ""))
    if not c:
        erros.append(nome)


def fonte():
    """Vídeo xadrez com gradiente (3 s, 30 fps)."""
    arq = BASE + "xadrez.mp4"
    if os.path.exists(arq):
        return arq
    import cv2
    img = np.zeros((H, W, 3), np.uint8)
    for y in range(0, H, 80):
        for x in range(0, W, 80):
            img[y:y + 80, x:x + 80] = (40, 200, 255) if (x // 80 + y // 80) % 2 else (255, 255, 255)
    img[:, :, 1] = np.clip(img[:, :, 1].astype(int) * np.linspace(0.4, 1, W)[None, :], 0, 255).astype(np.uint8)
    cv2.imwrite(BASE + "xadrez.png", img)
    subprocess.run([ffmpeg(), "-v", "error", "-y", "-loop", "1", "-i", BASE + "xadrez.png", "-t", "3", "-r", "30",
                    "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", arq], check=True)
    return arq


MONITOR = """async T => { veSeek(T); for (let k = 0; k < 20; k++) { await new Promise(r => setTimeout(r, 100)); veDrawMonitor(); }
    const cv = $ve('ve-canvas'), m = document.createElement('canvas'); m.width = 960; m.height = 540;
    m.getContext('2d').drawImage(cv, 0, 0, 960, 540); return m.toDataURL('image/png'); }"""

EXPORTAR = """async ([dest, nome]) => {
    window.__cpFim = null;
    if (!window.__cpHook) {
        const orig = window.veOnExport;
        window.veOnExport = ev => { let e = ev; if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) {} } if (e && e.done) window.__cpFim = e; try { orig(ev); } catch (x) {} };
        window.__cpHook = true;
    }
    VE._txPng = null;
    const plano = veExportPlan(true), lim = veMasterLim();
    window.pywebview.api.video_cutter_export(VE.path, plano.base, 'mp4', 'medium', 'original', false, dest, false,
        plano.camadas, plano.audio, plano.dur, lim ? [...plano.mix, { master: lim }] : plano.mix, veTxExport(plano.faixa),
        [VE.seqW, VE.seqH], { nome });
    return plano.camadas.length;
}"""


def png(url):
    from PIL import Image
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB"), np.float32)


def quadro(arq, t):
    r = subprocess.run([ffmpeg(), "-v", "error", "-ss", f"{t:.3f}", "-i", arq, "-frames:v", "1", "-vf", f"scale={MW}:{MH}",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(MH, MW, 3).astype(np.float32)


def refer(base, v):
    """O que o monitor deve mostrar: quadro sem efeito deformado para os cantos (% da mídia), fundo preto."""
    import cv2
    k = np.float32([[v[f"x{i}"] / 100 * MW, v[f"y{i}"] / 100 * MH] for i in (1, 2, 3, 4)])
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [MW, 0], [0, MH], [MW, MH]]), k)
    return cv2.warpPerspective(base, M, (MW, MH), flags=cv2.INTER_LINEAR), \
        cv2.warpPerspective(np.full((MH, MW), 255, np.uint8), M, (MW, MH), flags=cv2.INTER_NEAREST)


def compara(img, ref, masc):
    import cv2
    dentro = cv2.erode((masc > 0).astype(np.uint8), np.ones((9, 9))) > 0
    fora = cv2.dilate((masc > 0).astype(np.uint8), np.ones((9, 9))) == 0
    fora[:2, :] = fora[-2:, :] = fora[:, :2] = fora[:, -2:] = False   # moldura de 1 px do monitor
    d = np.abs(img - ref).mean(axis=2)
    return float(d[dentro].mean()), float(img[fora].mean()) if fora.any() else 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--porta", type=int, default=9333)
    ap.add_argument("--sem-abrir", action="store_true")
    a = ap.parse_args()
    os.makedirs(BASE + "saida", exist_ok=True)
    vid = fonte()
    app = None
    if not a.sem_abrir:
        env = dict(os.environ, APPDATA=BASE + "appdata", TEMP=BASE + "tmp", TMP=BASE + "tmp", LOCALAPPDATA=BASE + "localappdata")
        for k in ("appdata", "tmp", "localappdata"):
            os.makedirs(BASE + k, exist_ok=True)
        app = subprocess.Popen([sys.executable, os.path.join(RAIZ, "main.py"), f"--agente={a.porta}"], cwd=RAIZ, env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    from playwright.sync_api import sync_playwright
    try:
        for _ in range(90):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{a.porta}/json", timeout=1)
                break
            except Exception:
                time.sleep(1)
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(f"http://127.0.0.1:{a.porta}")
            pg = None
            for _ in range(60):
                pg = next((x for c in b.contexts for x in c.pages if "index.html" in x.url and x.evaluate("typeof VE") == "object"), None)
                if pg:
                    break
                time.sleep(1)
            pg.wait_for_function("!!(window.pywebview && window.pywebview.api) && window.VECP_API", timeout=90000)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.evaluate("document.getElementById('app-update-banner')?.remove(); document.querySelector('.menu-item[data-tool=\"video-cutter\"]')?.click()")
            time.sleep(1)
            if pg.evaluate("VE.ready ? (VE.path || '').replace(/\\\\/g, '/') : ''") != vid:
                pg.evaluate("p => veOpenPath(p)", vid)
                pg.wait_for_function("VE.ready && VE.clips.length > 0 && $ve('ve-loading').hidden", timeout=120000)
            pg.evaluate("window.vePrSegEm = () => null; window.vePrAutoTick = () => {}; window.veCacheGet = () => null;")
            pg.evaluate("veStop(); vePushHistory(); VE.clips = VE.clips.filter(c => !veIsAudio(c)).slice(0, 1); VE.clips.forEach(c => { c.fx = []; c.k = {}; }); VE.sel = 0; veRelayout(); veRefresh();")
            ok(pg.evaluate("'cpin' in VE_FX && VE_FX.cpin.nome") == "Fixar cantos", "efeito no catálogo")
            base = png(pg.evaluate(MONITOR, 1.0))

            casos = {"dentro": dict(x1=10, y1=20, x2=80, y2=10, x3=15, y3=90, x4=95, y4=80),
                     "fora": dict(x1=-20, y1=-10, x2=110, y2=5, x3=0, y3=120, x4=90, y4=100)}
            for nome, v in casos.items():
                cantos = [[v[f"x{i}"] / 100 * W, v[f"y{i}"] / 100 * H] for i in (1, 2, 3, 4)]
                pg.evaluate("([c]) => { VE.clips[0].fx = []; VE.clips[0].k = {}; VECP_API.aplicar(0, c); }", [cantos])
                img = png(pg.evaluate(MONITOR, 1.0))
                ref, m = refer(base, v)
                di, fo = compara(img, ref, m)
                from PIL import Image
                Image.fromarray(img.astype(np.uint8)).save(BASE + f"saida/previa_{nome}.png")
                ok(di < 12 and fo < 6, f"prévia × OpenCV ({nome})", f"miolo dif {di:.1f} · fora {fo:.1f}")

            # animado: x1 0→30 % e y2 0→40 % entre 0,5 s e 2,5 s
            pg.evaluate("""() => { const c = VE.clips[0]; c.fx = []; c.k = {}; const id = VECP_API.aplicar(0);
                const t0 = c.st + 0.5 - c.st, t1 = 2.5; c.k = { [`fx.${id}.x1`]: [{ t: 0.5, v: 0, i: 'lin' }, { t: 2.5, v: 30, i: 'lin' }],
                [`fx.${id}.y2`]: [{ t: 0.5, v: 0, i: 'lin' }, { t: 2.5, v: 40, i: 'lin' }] }; veRefresh(); }""")
            v15 = dict(x1=15, y1=0, x2=100, y2=20, x3=0, y3=100, x4=100, y4=100)
            img = png(pg.evaluate(MONITOR, 1.5))
            ref, m = refer(base, v15)
            di, fo = compara(img, ref, m)
            ok(di < 12 and fo < 6, "prévia animada no meio (1,5 s)", f"miolo dif {di:.1f} · fora {fo:.1f}")
            cs = pg.evaluate("VECP_API.cantos(0)")
            ok(abs(cs[0][0] - 0.15 * W) < 2 and abs(cs[1][1] - 0.20 * H) < 2, "cantos na agulha (API)", str([[round(x) for x in q] for q in cs]))

            # alças: abrir edição e arrastar o canto 4 com o mouse (sem cronômetro → valor fixo)
            pg.evaluate("() => { const c = VE.clips[0]; c.fx = []; c.k = {}; VECP_API.aplicar(0); VECP_API.abrir(0); }")
            time.sleep(0.6)
            pg.evaluate(MONITOR, 1.0)
            r = pg.evaluate("""() => { const cv = $ve('ve-canvas').getBoundingClientRect();
                return { x: cv.x, y: cv.y, w: cv.width, h: cv.height, bar: !!(VECPIN.bar && !VECPIN.bar.hidden) }; }""")
            ok(r["bar"], "barra de edição dos cantos visível")
            # canto inf. dir. fica no canto da imagem; a imagem ocupa o canvas inteiro (mesma proporção)
            x0, y0 = r["x"] + r["w"] - 2, r["y"] + r["h"] - 2
            pg.mouse.move(x0, y0)
            pg.mouse.down()
            for k in range(1, 11):
                pg.mouse.move(x0 - k * r["w"] * 0.02, y0 - k * r["h"] * 0.02)
                time.sleep(0.03)
            pg.mouse.up()
            time.sleep(0.3)
            cs = pg.evaluate("VECP_API.cantos(0)")
            ok(abs(cs[3][0] - 0.8 * W) < W * 0.03 and abs(cs[3][1] - 0.8 * H) < H * 0.03, "arrastar alça move o canto",
               str([round(x) for x in cs[3]]))
            pg.evaluate("VECP_API.fechar()")

            # exportação × prévia (animado de novo)
            pg.evaluate("""() => { const c = VE.clips[0]; c.fx = []; c.k = {}; const id = VECP_API.aplicar(0);
                c.k = { [`fx.${id}.x1`]: [{ t: 0.5, v: 0, i: 'lin' }, { t: 2.5, v: 30, i: 'lin' }],
                [`fx.${id}.y2`]: [{ t: 0.5, v: 0, i: 'lin' }, { t: 2.5, v: 40, i: 'lin' }] }; veRefresh(); }""")
            prev = png(pg.evaluate(MONITOR, 1.5))
            dest = (BASE + "saida/").replace("/", "\\")
            pg.evaluate(EXPORTAR, [dest, "cpin_anim"])
            fim = None
            for _ in range(240):
                fim = pg.evaluate("window.__cpFim")
                if fim:
                    break
                time.sleep(1)
            arq = (fim or {}).get("output_path") or ""
            ok(bool(fim) and fim.get("success", True) and os.path.exists(arq), "exportação terminou", str(fim)[:200])
            if arq and os.path.exists(arq):
                exp = quadro(arq, 1.5)
                from PIL import Image
                Image.fromarray(exp.astype(np.uint8)).save(BASE + "saida/export_1500.png")
                d = float(np.abs(exp - prev).mean())
                ok(d < 8, "exportação × prévia (1,5 s)", f"dif média {d:.2f}")
            ok(not errs, "sem erro de JS", "; ".join(errs)[:300])
    finally:
        if app:
            app.terminate()
    print("REPROVADO: " + ", ".join(erros) if erros else "TUDO OK")
    sys.exit(1 if erros else 0)


if __name__ == "__main__":
    main()

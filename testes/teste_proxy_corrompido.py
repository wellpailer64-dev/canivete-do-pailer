"""Prévia leve (proxy) corrompida nunca chega ao monitor (tela preta de 02/12/2026: NVENC devolveu H.264
embaralhado com código 0). Reprova se sumir: a conferência após gerar, a de proxy já existente, a da prévia
parcial ou a recuperação do player.  py -3.13 testes/teste_proxy_corrompido.py"""
import os, sys, shutil, subprocess, tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
from Functions import video_cutter as vc

falhas = []


def checa(cond, msg):
    print(("ok   " if cond else "FALHOU ") + msg)
    if not cond:
        falhas.append(msg)


def corromper(p):
    """Embaralha bytes depois do cabeçalho, como a prévia ruim real."""
    tam = os.path.getsize(p)
    with open(p, "r+b") as f:
        for pos in range(4096, tam - 4096, max(1, tam // 40)):
            f.seek(pos)
            f.write(os.urandom(512))


tmp = tempfile.mkdtemp(prefix="proxy_corr_", dir=os.environ.get("TEMP"))
try:
    fonte = os.path.join(tmp, "fonte.mp4")
    subprocess.run([vc.ffmpeg_path(), "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=10",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "15", fonte], check=True)

    # 1) conferência reconhece boa e ruim
    checa(vc._proxy_decodifica(fonte, 10), "prévia boa passa")
    ruim = os.path.join(tmp, "ruim.mp4")
    shutil.copy(fonte, ruim)
    corromper(ruim)
    checa(not vc._proxy_decodifica(ruim, 10), "prévia embaralhada é reprovada")

    # 2) proxy já existente corrompido é posto de lado (vira .corrompido) e não é usado
    work = os.path.join(tmp, "work")
    os.makedirs(work)
    shutil.copy(ruim, os.path.join(work, "proxy_v3_720.mp4"))
    checa(vc._proxy_existente(work, 720) is None, "proxy existente corrompido não é usado")
    checa(os.path.isfile(os.path.join(work, "proxy_v3_720.mp4.corrompido")), "proxy ruim vira .corrompido")

    # 3) gerar_proxy: 1ª tentativa (placa) sai com código 0 mas embaralhada → refaz e entrega prévia boa
    orig_run, orig_hw = vc._run_progress, vc._detectar_hw_encoder
    chamadas = []

    def run_falso(cmd, *a, **k):
        rc, err = orig_run(cmd, *a, **k)
        chamadas.append(cmd)
        if len(chamadas) == 1 and rc == 0:
            corromper(cmd[-1] if os.path.isfile(cmd[-1]) else next(x for x in cmd if str(x).endswith(".mp4") and x != fonte))
        return rc, err

    vc._run_progress = run_falso
    vc._detectar_hw_encoder = lambda: "libx264"   # caminho só de processador: 1 tentativa + refazer
    try:
        info = vc.probe(fonte)
        out = os.path.join(tmp, "saida.mp4")
        ok, err, _ = vc.gerar_proxy(fonte, info, out, lambda p: None, None, lado=720)
    finally:
        vc._run_progress, vc._detectar_hw_encoder = orig_run, orig_hw
    checa(ok and vc._proxy_decodifica(out, 10), "gerar_proxy refaz a prévia corrompida e entrega boa")
    checa(len(chamadas) >= 2, "houve nova tentativa após a corrompida")

    # 4) a prévia parcial passa pela conferência e o player pede para refazer
    src = open(os.path.join(RAIZ, "Functions", "video_cutter.py"), encoding="utf-8").read()
    checa("prévia parcial corrompida" in src, "prévia parcial conferida antes de usar")
    js = open(os.path.join(RAIZ, "frontend", "js", "editor.js"), encoding="utf-8").read()
    ini = js.index("function veDeckRecuperar")
    checa("ve_preparar_midia" in js[ini:ini + 2500], "player com erro repetido pede para refazer a prévia")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("REPROVADO" if falhas else "APROVADO")
sys.exit(1 if falhas else 0)

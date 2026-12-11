"""Abre projeto no app de teste 9333 e confirma o arquivo carregado.
    py -3.13 tools/agente/abrir_teste.py projeto.vknv [--reabrir]
    py -3.13 tools/agente/abrir_teste.py --fechar
Falha sem repetir ou reiniciar o app; timeout não comprova travamento.
"""
import argparse
import asyncio
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

RAIZ = Path(__file__).resolve().parents[2]
URL = "http://127.0.0.1:9333"


def normalizar(caminho):
    return str(caminho or "").replace("\\", "/").rstrip("/").casefold()


def ler_projeto(arquivo):
    caminho = Path(arquivo).resolve()
    if not caminho.is_file():
        raise ValueError(f"projeto não existe: {caminho}; não abri nem reiniciei o app")
    dados = json.loads(caminho.read_text(encoding="utf-8-sig"))
    sequencias = dados.get("sequences") or []
    ativa = next((s for s in sequencias if s.get("id") == dados.get("activeSequence")), None)
    clipes = (ativa or dados).get("clips") or []
    if not clipes:
        raise ValueError("projeto sem clipes na timeline ativa")
    return caminho, len(clipes)


def no_ar():
    try:
        with urllib.request.urlopen(URL + "/json/version", timeout=2):
            return True
    except OSError:
        return False


def confirmar(estado, caminho, clipes):
    if not estado.get("ready") or normalizar(estado.get("path")) != normalizar(caminho):
        raise ValueError(f"projeto solicitado não carregou; estado: {estado}")
    if estado.get("clipes") != clipes:
        raise ValueError(f"timeline diverge do disco: esperados {clipes} clipes, carregados {estado.get('clipes')}; não exporte")


async def abrir(caminho, clipes, reabrir=False):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        nav = await pw.chromium.connect_over_cdp(URL, timeout=8000)
        try:
            pg = None
            for contexto in nav.contexts:
                for pagina in contexto.pages:
                    if "index.html" not in pagina.url:
                        continue
                    editor = await asyncio.wait_for(pagina.evaluate("typeof VE !== 'undefined' && typeof abrirProjetoExterno === 'function' && !!window.pywebview?.api"), 3)
                    if editor:
                        pg = pagina
                        break
                if pg is not None:
                    break
            if pg is None:
                raise ValueError("porta respondeu, mas a página principal do editor não foi encontrada")
            estado = await pg.evaluate("""() => ({dirty: VE.dirty, exportando: !!VE.exportRunning,
                ocupado: typeof veApBloqueado === 'function' && veApBloqueado(),
                path: VE.projectPath, ready: VE.ready,
                abas: typeof VEAP !== 'undefined' ? VEAP.abas.map(a => ({path:a.path, dirty:a.dirty})) : []})""")
            if estado['dirty'] or estado['exportando'] or estado['ocupado']:
                raise ValueError(f"editor ocupado ou com alterações sem salvar: {estado}; preservei o projeto")
            existente = next((a for a in estado['abas'] if normalizar(a.get('path')) == normalizar(caminho)), None)
            if existente and existente.get('dirty'):
                raise ValueError("a aba do projeto solicitado tem alterações sem salvar; preservei a aba")
            if existente or normalizar(estado['path']) == normalizar(caminho):
                if not reabrir:
                    raise ValueError("projeto já aberto; a aba pode conter versão antiga do disco. Use --reabrir para reler uma aba salva")
                await pg.evaluate(r"""async p => {
                    const norm = x => String(x || '').replaceAll('\\', '/').toLowerCase();
                    const a = typeof VEAP !== 'undefined' && VEAP.abas.find(a => norm(a.path) === norm(p));
                    if (a) { if (a.dirty || VE.dirty) throw new Error('alterações sem salvar'); await veApFechar(a.id); }
                    else if (VE.ready) veCloseProject();
                }""", str(caminho))
            await pg.evaluate("p => { abrirProjetoExterno(p); }", str(caminho))
            await pg.wait_for_function(r"""p => VE.ready &&
                String(VE.projectPath || '').replaceAll('\\', '/').toLowerCase() === p.toLowerCase()""",
                arg=str(caminho).replace("\\", "/"), timeout=40000)
            estado = await pg.evaluate("() => ({path:VE.projectPath, ready:VE.ready, clipes:VE.clips.length, timeline:VE.activeSequence})")
            confirmar(estado, caminho, clipes)
            print("aberto:", json.dumps(estado, ensure_ascii=False))
        finally:
            await asyncio.wait_for(nav.close(), 3)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("projeto", nargs="?")
    ap.add_argument("--reabrir", action="store_true")
    ap.add_argument("--fechar", action="store_true")
    args = ap.parse_args()
    if args.fechar:
        subprocess.run(["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -match 'agente=9333' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"], check=True)
        print("app de teste fechado")
        return 0
    if not args.projeto:
        ap.error("informe o projeto")
    try:
        caminho, clipes = ler_projeto(args.projeto)
        if not no_ar():
            amb = {**os.environ, "APPDATA": r"D:\Kanivete\Testes\appdata", "TEMP": r"D:\Kanivete\Testes\tmp", "TMP": r"D:\Kanivete\Testes\tmp", "LOCALAPPDATA": r"D:\Kanivete\Testes\localappdata", "CANIVETE_PERFIL_COMUM": "1"}
            processo = subprocess.Popen([sys.executable, "main.py", "--agente=9333"], cwd=RAIZ, env=amb, creationflags=subprocess.CREATE_NO_WINDOW)
            print("aguardando app de teste na 9333...", flush=True)
            fim = time.monotonic() + 120
            while not no_ar():
                if processo.poll() is not None:
                    raise ValueError(f"app encerrou na inicialização: {processo.returncode}")
                if time.monotonic() >= fim:
                    raise ValueError("app não respondeu em 120 s; confira diagnóstico antes de repetir")
                time.sleep(1)
        asyncio.run(asyncio.wait_for(abrir(caminho, clipes, args.reabrir), 55))
        return 0
    except Exception as erro:
        print(f"ERRO de abertura: {type(erro).__name__}: {erro}. Não exporte; confira o estado antes de repetir. App preservado.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())

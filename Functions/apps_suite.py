"""Aplicativos da suíte KANIVETE (Vídeo, Photo, Vetor, KaniBoard...): instalar, desinstalar e saber de onde carregar.

Cada app empacotado tem a fonte em frontend/apps/<id>/ (app.json lista css/js). Pode chegar de dois jeitos:
- EMBUTIDO: veio dentro da suíte (frontend/apps/<id>), como sempre foi para quem já tem o KANIVETE;
- BAIXADO: <pasta do app>/apps/<id>/, fora do _internal (o updater espelha o _internal e apagaria).
O baixado tem prioridade. Desinstalar = marca como removido (some do menu) e apaga a pasta baixada; o embutido nunca é
apagado (no Runapp ele é o código-fonte). Os modelos de IA NUNCA vão no pacote: ficam em modelos_ia, que todos acham.
Pacotes no mesmo release do GitHub: apps.json (versão, sha256, tamanho) + app-<id>.zip (tools/empacotar_apps.py).
"""
import hashlib
import json
import os
import shutil
import tempfile
import urllib.request
import zipfile

from Functions import midia

REPO = "wellpailer64-dev/canivete-do-pailer"
URL_BASE = f"https://github.com/{REPO}/releases/latest/download/"
_UA = {"User-Agent": "CaniveteDoPailer-Apps"}


def _pasta_frontend():
    base = getattr(__import__("sys"), "_MEIPASS", None)
    if base and os.path.isdir(os.path.join(base, "frontend")):
        return os.path.join(base, "frontend")
    return os.path.join(midia.app_dir(), "frontend")


def pasta_baixados():
    return os.path.join(midia.app_dir(), "apps")


def _arq_estado():
    d = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "CaniveteDoPailer")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "apps_suite.json")


def _ler_estado():
    try:
        with open(_arq_estado(), encoding="utf-8") as f:
            e = json.load(f)
        return {"removidos": list(e.get("removidos", []))}
    except (OSError, ValueError):
        return {"removidos": []}


def _gravar_estado(e):
    with open(_arq_estado(), "w", encoding="utf-8") as f:
        json.dump(e, f, ensure_ascii=False, indent=1)


def _manifesto(pasta):
    try:
        with open(os.path.join(pasta, "app.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def ler(aid, nome):
    """Texto de um arquivo do app BAIXADO (a página é servida por http a partir do frontend e não enxerga apps/;
    o JS monta um blob com isto). Só arquivos listados no app.json."""
    pasta = os.path.join(pasta_baixados(), aid)
    m = _manifesto(pasta) or {}
    if nome not in (m.get("css", []) + m.get("js", [])):
        return {"success": False, "error": "arquivo fora do pacote"}
    with open(os.path.join(pasta, nome), encoding="utf-8") as f:
        return {"success": True, "texto": f.read()}


def estado():
    """{removidos: [...], apps: {id: {origem, versao, css: [nome], js: [nome]}}} — só apps com pacote presente.
    Embutido: o JS carrega por apps/<id>/<nome> (servido junto do frontend); baixado: por ler()."""
    e = _ler_estado()
    apps = {}
    fontes = [("embutido", os.path.join(_pasta_frontend(), "apps")), ("baixado", pasta_baixados())]
    for origem, raiz in fontes:      # baixado vem depois e sobrescreve o embutido
        if not os.path.isdir(raiz):
            continue
        for aid in os.listdir(raiz):
            pasta = os.path.join(raiz, aid)
            m = _manifesto(pasta)
            if not m:
                continue
            apps[aid] = {"origem": origem, "versao": m.get("versao", ""),
                         "css": list(m.get("css", [])), "js": list(m.get("js", []))}
    return {"success": True, "removidos": e["removidos"], "apps": apps}


def marcar(aid, removido):
    e = _ler_estado()
    s = set(e["removidos"])
    (s.add if removido else s.discard)(aid)
    e["removidos"] = sorted(s)
    _gravar_estado(e)


def _baixar(url, destino, timeout=60):
    req = urllib.request.Request(url, headers=_UA)
    with urllib.request.urlopen(req, timeout=timeout) as r, open(destino, "wb") as f:
        shutil.copyfileobj(r, f)


def catalogo(url_base=URL_BASE):
    tmp = tempfile.mktemp(suffix=".json")
    try:
        _baixar(url_base + "apps.json", tmp, timeout=20)
        with open(tmp, encoding="utf-8") as f:
            return json.load(f)
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass


def instalar(aid, url_base=URL_BASE):
    """Baixa app-<id>.zip do release, confere sha256 e tamanho, extrai em apps/<id> (troca atômica)."""
    try:
        try:
            info = (catalogo(url_base).get("apps") or {}).get(aid)
        except Exception:
            info = None
        if not info:     # sem pacote no release (ou sem internet): vale o que veio embutido na suíte, se houver
            if aid in estado()["apps"] or not os.path.isdir(os.path.join(_pasta_frontend(), "apps")):
                marcar(aid, False)
                return {"success": True, "origem": "embutido"}
            return {"success": False, "error": "Não consegui baixar esse aplicativo agora. Confira a internet."}
        os.makedirs(pasta_baixados(), exist_ok=True)
        zip_tmp = os.path.join(pasta_baixados(), f".{aid}.baixando.zip")
        _baixar(url_base + info["arquivo"], zip_tmp, timeout=300)
        h = hashlib.sha256()
        with open(zip_tmp, "rb") as f:
            for bloco in iter(lambda: f.read(1 << 20), b""):
                h.update(bloco)
        if os.path.getsize(zip_tmp) != info["tamanho"] or h.hexdigest() != info["sha256"]:
            os.remove(zip_tmp)
            return {"success": False, "error": "O download chegou incompleto. Tente de novo."}
        novo = os.path.join(pasta_baixados(), f".{aid}.novo")
        shutil.rmtree(novo, ignore_errors=True)
        with zipfile.ZipFile(zip_tmp) as z:
            for n in z.namelist():     # nada fora da pasta do app
                alvo = os.path.abspath(os.path.join(novo, n))
                if not alvo.startswith(os.path.abspath(novo) + os.sep):
                    raise ValueError(f"caminho inválido no pacote: {n}")
            z.extractall(novo)
        os.remove(zip_tmp)
        if not _manifesto(novo):
            shutil.rmtree(novo, ignore_errors=True)
            return {"success": False, "error": "Pacote sem app.json."}
        final = os.path.join(pasta_baixados(), aid)
        shutil.rmtree(final, ignore_errors=True)
        os.replace(novo, final)
        marcar(aid, False)
        return {"success": True, "origem": "baixado", "versao": info.get("versao", "")}
    except Exception as ex:
        return {"success": False, "error": f"Não consegui baixar: {ex}"}


def desinstalar(aid):
    marcar(aid, True)
    shutil.rmtree(os.path.join(pasta_baixados(), aid), ignore_errors=True)
    return {"success": True}

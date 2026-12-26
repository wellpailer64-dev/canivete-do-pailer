"""nuvem_board.py — KaniBoard na nuvem (mesma conta Google e fila de Functions/nuvem_projetos.py).

Um quadro é uma pasta (board.json, thumb.png, midia/). Para a nuvem ele vira um pacote .bknv (zip com datas fixas:
mesmo conteúdo = mesmo md5) no espelho <raiz>/KANIVETE Uploads/KaniBoard Kanivete/. O pacote sobe pela fila comum
(conflito vira cópia, igual às outras ferramentas). A sincronia baixa os pacotes de outros aparelhos e `importar()`
abre cada um na pasta do quadro:
  - quadro não existe aqui (e nunca foi apagado aqui) → cria;
  - pacote mudou e o quadro local não mudou desde a última troca → atualiza por cima;
  - os dois mudaram → o da nuvem entra como quadro novo "(nuvem)", nada se perde.
Estado em <raiz KaniBoard>/_nuvem.json: {id: {pack, zip_md5, local_md5}}.
"""
import hashlib
import json
import logging
import os
import shutil
import threading
import time
import uuid
import zipfile

from Functions import kaniboard as kb
from Functions import nuvem_projetos as n

EXT = ".bknv"
_TRAVA = threading.RLock()
_TIMERS = {}
ESPERA_ENVIO = 20       # s depois do último salvar (o editor salva a cada 0,7 s enquanto mexe)
_DATA = (2020, 1, 1, 0, 0, 0)


def _estado():
    try:
        with open(os.path.join(kb.raiz(), "_nuvem.json"), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _gravar_estado(e):
    kb._gravar_json(os.path.join(kb.raiz(), "_nuvem.json"), e)


def _md5_arq(p):
    try:
        return n._md5(p)
    except OSError:
        return ""


def _pasta_pacotes():
    p = n.raiz_espelho("board")
    os.makedirs(p, exist_ok=True)
    return p


def empacotar(bid):
    """Gera/atualiza o pacote do quadro. Devolve o caminho (ou '' se nada mudou de verdade)."""
    pasta = kb._pasta(bid)
    if not os.path.isfile(os.path.join(pasta, "board.json")):
        return ""
    with _TRAVA:
        est = _estado()
        e = est.get(bid) or {}
        pack = e.get("pack") if e.get("pack") and os.path.isdir(os.path.dirname(e["pack"])) else \
            os.path.join(_pasta_pacotes(), bid + EXT)
        arquivos = ["board.json"] + (["thumb.png"] if os.path.isfile(os.path.join(pasta, "thumb.png")) else [])
        midia = os.path.join(pasta, "midia")
        if os.path.isdir(midia):
            arquivos += ["midia/" + m for m in sorted(os.listdir(midia)) if os.path.isfile(os.path.join(midia, m))]
        tmp = pack + ".tmp"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
            for rel in arquivos:
                zi = zipfile.ZipInfo(rel, _DATA)
                zi.compress_type = zipfile.ZIP_DEFLATED
                with open(os.path.join(pasta, rel.replace("/", os.sep)), "rb") as f:
                    z.writestr(zi, f.read())
        novo = _md5_arq(tmp)
        if novo and novo == e.get("zip_md5") and os.path.isfile(pack):
            os.remove(tmp)
            return ""
        os.replace(tmp, pack)
        est[bid] = {**e, "pack": pack, "zip_md5": novo, "local_md5": _md5_arq(os.path.join(pasta, "board.json"))}
        _gravar_estado(est)
    return pack


def _enviar_agora(bid):
    _TIMERS.pop(bid, None)
    try:
        if not n._conta():
            return
        pack = empacotar(bid)
        if pack:
            n.enfileirar(pack, "board")
    except Exception:
        logging.exception("nuvem_board: enviar %s", bid)


def apos_salvar(bid):
    """Gancho do kb_salvar: agenda o envio (junta vários salvamentos seguidos). Nunca derruba o salvar."""
    try:
        if not n._conta():
            return
        with _TRAVA:
            t = _TIMERS.pop(bid, None)
            if t:
                t.cancel()
            t = threading.Timer(ESPERA_ENVIO, _enviar_agora, (bid,))
            t.daemon = True
            _TIMERS[bid] = t
            t.start()
    except Exception:
        logging.exception("nuvem_board: apos_salvar")


def enviar_pendentes():
    """Ao fechar o app/quadro: manda já o que estava esperando."""
    for bid in list(_TIMERS):
        t = _TIMERS.pop(bid, None)
        if t:
            t.cancel()
        _enviar_agora(bid)


def _pacotes_baixados():
    idx = n._ler("indice.json", {})
    return [v["path"] for v in idx.values()
            if v.get("ferramenta") == "board" and str(v.get("path", "")).lower().endswith(EXT)
            and os.path.isfile(v["path"])]


def _extrair(pack, destino):
    tmp = destino + ".nuvem-tmp"
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(pack) as z:
        for nome in z.namelist():
            alvo = os.path.normpath(os.path.join(tmp, nome))
            if not alvo.startswith(os.path.normpath(tmp) + os.sep):
                raise ValueError("pacote inválido")
        z.extractall(tmp)
    os.makedirs(os.path.join(tmp, "midia"), exist_ok=True)
    if os.path.isdir(destino):
        velho = destino + ".nuvem-velho"
        shutil.rmtree(velho, ignore_errors=True)
        os.replace(destino, velho)
        os.replace(tmp, destino)
        shutil.rmtree(velho, ignore_errors=True)
    else:
        os.replace(tmp, destino)


def importar():
    """Abre nos quadros locais os pacotes que vieram da nuvem. Rápido (só disco). Devolve quantos mudaram."""
    mudou = 0
    with _TRAVA:
        est = _estado()
        for pack in _pacotes_baixados():
            try:
                with zipfile.ZipFile(pack) as z:
                    doc = json.loads(z.read("board.json").decode("utf-8"))
                bid = doc.get("id") or os.path.splitext(os.path.basename(pack))[0]
                kb._pasta(bid)          # valida o id
                zmd5 = _md5_arq(pack)
                e = est.get(bid) or {}
                if e.get("zip_md5") == zmd5:
                    if e.get("pack") != pack:
                        est[bid] = {**e, "pack": pack}
                    continue
                pasta = os.path.join(kb.raiz(), bid)
                bj = os.path.join(pasta, "board.json")
                if not os.path.isfile(bj):
                    if e.get("apagado"):
                        continue        # apagado aqui: não ressuscita
                    _extrair(pack, pasta)
                elif e and _md5_arq(bj) == e.get("local_md5"):
                    _extrair(pack, pasta)
                else:                    # mudou dos dois lados: o da nuvem vira quadro novo
                    novo = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]
                    _extrair(pack, os.path.join(kb.raiz(), novo))
                    d = kb._ler(novo)
                    d.update(id=novo, nome=(d.get("nome") or "Sem título") + " (nuvem)")
                    kb._gravar_json(os.path.join(kb.raiz(), novo, "board.json"), d)
                    est[bid] = {**e, "zip_md5": zmd5, "pack": e.get("pack") or pack}
                    mudou += 1
                    continue
                est[bid] = {"pack": pack, "zip_md5": zmd5, "local_md5": _md5_arq(bj)}
                mudou += 1
            except Exception:
                logging.exception("nuvem_board: importar %s", pack)
        _gravar_estado(est)
    return mudou


def marcar_apagado(bid):
    with _TRAVA:
        est = _estado()
        if bid in est:
            est[bid]["apagado"] = True
            _gravar_estado(est)


def subir_todos():
    """Primeira vez: manda todos os quadros locais."""
    c = 0
    for b in kb.listar():
        try:
            pack = empacotar(b["id"])
            if pack and n.enfileirar(pack, "board"):
                c += 1
        except Exception:
            logging.exception("nuvem_board: subir %s", b["id"])
    return c

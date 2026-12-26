"""Projetos na nuvem: login Google do KANIVETE e sincronia dos projetos (Photo primeiro) pelo Google Drive.

Cada pessoa entra com a PRÓPRIA conta ("Entrar com Google"). O escopo é só `drive.file`: o app enxerga apenas o que
ele mesmo criou no Drive (nada do resto da conta) — escopo não sensível, sem a auditoria paga que o escopo "drive"
exige. Mesma conta em dois aparelhos = mesmos projetos.

Organização no Drive (criada pelo app):
    KANIVETE Uploads/<Photo Kanivete>/<Cliente | Sem cliente>/<AAAA-MM Mês>/<projeto>.iknv

Segurança contra perda de trabalho:
- O arquivo local é sempre o principal; a nuvem é cópia. Tudo funciona sem internet (fila persistente, tenta de novo).
- Cada projeto guarda o md5 do que foi enviado/baixado por último (`indice.json`). Se a nuvem mudou desde então
  (outro aparelho salvou), o envio vira CÓPIA "(conflito <aparelho> <data>)": nunca sobrescreve o trabalho do outro.
- Ao abrir: se só a nuvem mudou, baixa por cima (o local não tinha mudança); se os dois mudaram, baixa como cópia.
- Token protegido pelo DPAPI do Windows (só este usuário deste PC lê); tokens nunca viajam entre aparelhos.

CLI (teste):  py -3.13 -m Functions.nuvem_projetos status | entrar | sair | enviar ARQ [--cliente X] | fila |
              listar [photo] | baixar ID | conferir ARQ
"""
import base64
import ctypes
import datetime as dt
import hashlib
import json
import logging
import os
import re
import secrets
import socket
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, HTTPServer

ESCOPOS = ("openid", "email", "https://www.googleapis.com/auth/drive.file")
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
API = "https://www.googleapis.com/drive/v3/"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
PASTA_MIME = "application/vnd.google-apps.folder"
RAIZ_NOME = "KANIVETE Uploads"
SEM_CLIENTE = "Sem cliente"
FERRAMENTAS = {"photo": {"pasta": "Photo Kanivete", "ext": (".iknv",)},
               "vetor": {"pasta": "Vetor Kanivete", "ext": (".aknv",)},
               "slider": {"pasta": "Slider Kanivete", "ext": (".dknv",)},
               "board": {"pasta": "KaniBoard Kanivete", "ext": (".bknv",)}}
MESES = ("Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro",
         "Novembro", "Dezembro")
PEDACO = 8 * 1024 * 1024        # envio retomável em pedaços de 8 MB (múltiplo de 256 KB, exigência do Drive)

_TRAVA = threading.RLock()
_LOGIN = {"andando": False, "mensagem": "", "erro": False, "cancelar": None}
_FILA_EVT = threading.Event()
_WORKER = [None]
_ENVIO = {"arquivo": "", "pct": 0, "erro": "", "ultimo": ""}


class FalhaNuvem(RuntimeError):
    def __init__(self, mensagem, codigo=None):
        super().__init__(mensagem)
        self.codigo = codigo


# ─────────────────────────── arquivos de estado ───────────────────────────
def _dir():
    base = os.environ.get("APPDATA") or os.path.expanduser("~")
    p = os.path.join(base, "CaniveteDoPailer", "nuvem")
    os.makedirs(p, exist_ok=True)
    return p


def _arq(nome):
    return os.path.join(_dir(), nome)


def _ler(nome, padrao):
    try:
        with open(_arq(nome), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return padrao


def _gravar(nome, valor):
    tmp = _arq(nome) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(valor, f, ensure_ascii=False, indent=1)
    for i in range(10):
        try:
            os.replace(tmp, _arq(nome))
            return
        except PermissionError:
            if i == 9:
                raise
            time.sleep(0.05)


def pasta_local():
    """Raiz do espelho do Drive neste aparelho (<raiz>/KANIVETE Uploads/<Ferramenta>/<cliente>/<mês>/<projeto>)."""
    return os.path.join(config()["raiz"] or _raiz_padrao(), RAIZ_NOME)


# ─────────────────────────── pasta espelho e preferências ───────────────────────────
def config():
    """auto: baixa sozinho tudo o que estiver na nuvem; raiz: pasta geral do espelho ('' = padrão);
    raizes: {ferramenta: pasta} para quem quiser separar uma ferramenta em outro disco."""
    c = _ler("config.json", {})
    return {"auto": c.get("auto", True) is not False, "raiz": c.get("raiz") or "",
            "raizes": {k: v for k, v in (c.get("raizes") or {}).items() if k in FERRAMENTAS and v}}


def definir_config(dados):
    c = config()
    dados = dados or {}
    if "auto" in dados:
        c["auto"] = bool(dados["auto"])
    if "raiz" in dados:
        c["raiz"] = str(dados["raiz"] or "")
    for k, v in (dados.get("raizes") or {}).items():
        if k in FERRAMENTAS:
            if v:
                c["raizes"][k] = str(v)
            else:
                c["raizes"].pop(k, None)
    _gravar("config.json", c)
    if c["auto"]:
        acordar_sinc()
    return config_completa()


def config_completa():
    c = config()
    return {**c, "padrao": _raiz_padrao(), "pasta_local": pasta_local(),
            "pastas": {f: raiz_espelho(f) for f in FERRAMENTAS}, "sinc": dict(_SINC)}


def _raiz_padrao():
    """Disco que já tem a pasta mestra Kanivete (fora do sistema) ganha; senão o disco fixo fora do sistema com mais
    espaço livre (20 GB+); senão Documentos do usuário."""
    import shutil
    import string
    sist = (os.environ.get("SystemDrive") or "C:").upper()[:2]
    melhor, livre = None, -1
    try:
        tipo = ctypes.windll.kernel32.GetDriveTypeW
    except Exception:
        tipo = None
    for letra in string.ascii_uppercase[2:]:
        d = f"{letra}:\\"
        if d[:2] == sist or not tipo or tipo(d) != 3:      # 3 = disco fixo
            continue
        if os.path.isdir(os.path.join(d, "Kanivete")):
            return os.path.join(d, "Kanivete")
        try:
            f = shutil.disk_usage(d).free
        except OSError:
            continue
        if f > livre:
            melhor, livre = d, f
    if melhor and livre > 20 * 2 ** 30:
        return os.path.join(melhor, "Kanivete")
    return os.path.join(os.path.expanduser("~"), "Documents", "Kanivete")


def raiz_espelho(ferramenta):
    c = config()
    base = c["raizes"].get(ferramenta) or c["raiz"] or _raiz_padrao()
    return os.path.join(base, RAIZ_NOME, FERRAMENTAS.get(ferramenta, {"pasta": ferramenta})["pasta"])


# ─────────────────────────── sincronia automática ───────────────────────────
_SINC = {"andando": False, "atual": "", "baixados": 0, "quando": 0, "erro": "", "pendentes_conflito": 0}
_SINC_EVT = threading.Event()
_SINC_T = [None]


def _iniciar_sinc():
    with _TRAVA:
        if not _SINC_T[0] or not _SINC_T[0].is_alive():
            _SINC_T[0] = threading.Thread(target=_laco_sinc, name="nuvem-sinc", daemon=True)
            _SINC_T[0].start()


def acordar_sinc():
    _iniciar_sinc()
    _SINC_EVT.set()


def _laco_sinc():
    _SINC_EVT.wait(15)          # deixa o app abrir antes da primeira volta (ou já vai, se pediram agora)
    while True:
        _SINC_EVT.clear()
        if config()["auto"] and _conta():
            try:
                sincronizar()
            except Exception as e:
                logging.exception("nuvem: sincronia")
                _SINC["erro"] = str(e)
        _SINC_EVT.wait(600)     # a cada 10 min (ou na hora, com acordar_sinc)


def sincronizar(ferramentas=None):
    """Espelho: baixa o que está na nuvem e falta aqui, e atualiza o que mudou só na nuvem. Projeto que mudou nos dois
    lados fica como está (decide ao abrir, sem perder nada)."""
    if _SINC["andando"]:
        return dict(_SINC)
    _SINC.update(andando=True, erro="", baixados=0, pendentes_conflito=0)
    try:
        for f in ferramentas or FERRAMENTAS:
            for it in listar(f)["itens"]:
                por_id = {v.get("id"): v for v in _ler("indice.json", {}).values() if v.get("id")}
                e = por_id.get(it["id"])
                if e and os.path.isfile(e["path"]):
                    if e.get("remoto_md5") == it.get("md5Checksum"):
                        continue
                    if _md5(e["path"]) != e.get("local_md5"):
                        _SINC["pendentes_conflito"] += 1
                        continue
                _SINC["atual"] = it["name"]
                try:
                    baixar(it["id"])
                    _SINC["baixados"] += 1
                except FalhaNuvem as err:
                    _SINC["erro"] = f"{it['name']}: {err}"
        if not ferramentas or "board" in ferramentas:     # quadros: abre os pacotes baixados
            try:
                from Functions import nuvem_board
                _SINC["quadros"] = nuvem_board.importar()
            except Exception as err:
                logging.exception("nuvem: quadros")
                _SINC["erro"] = f"quadros: {err}"
        if not ferramentas:     # identidade visual de cada cliente (logo, paleta, fontes) junto
            _SINC["atual"] = "identidade visual"
            try:
                from Functions import nuvem_identidade
                _SINC["identidade"] = nuvem_identidade.sincronizar_todos()
            except Exception as err:
                logging.exception("nuvem: identidade")
                _SINC["erro"] = f"identidade: {err}"
    finally:
        _SINC.update(andando=False, atual="", quando=time.time())
    return dict(_SINC)


def _aparelho():
    return re.sub(r"[^\w .-]", "", socket.gethostname() or "aparelho")[:30] or "aparelho"


# ─────────────────────────── credenciais ───────────────────────────
def _cliente():
    from Functions import gdrive_dumper as gd
    if not gd.CLIENT_SECRET:
        raise FalhaNuvem("Esta instalação não tem a credencial do Google (atualize o KANIVETE).")
    return {"client_id": gd.CLIENT_ID, "client_secret": gd.CLIENT_SECRET}


def _dpapi(data, proteger=True):
    class Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_byte))]
    buf = ctypes.create_string_buffer(data)
    entrada = Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte)))
    saida = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    func = crypt.CryptProtectData if proteger else crypt.CryptUnprotectData
    func.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                     ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    func.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    if not func(ctypes.byref(entrada), None, None, None, None, 1, ctypes.byref(saida)):
        raise FalhaNuvem("Não deu para ler o login protegido deste usuário do Windows. Entre de novo.")
    try:
        return ctypes.string_at(saida.pbData, saida.cbData)
    finally:
        kernel.LocalFree(saida.pbData)


def _conta():
    try:
        with open(_arq("conta.bin"), "rb") as f:
            return json.loads(_dpapi(f.read(), False).decode("utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError, FalhaNuvem):
        return None


def _guardar_conta(conta):
    bruto = _dpapi(json.dumps(conta).encode("utf-8"))
    tmp = _arq("conta.bin") + ".tmp"
    with open(tmp, "wb") as f:
        f.write(bruto)
    os.replace(tmp, _arq("conta.bin"))


# ─────────────────────────── HTTP ───────────────────────────
def _http(url, form=None, token=None, corpo=None, metodo=None, dados=None, headers=None, timeout=30, bruto=False):
    h = {"Accept": "application/json", **(headers or {})}
    data = dados
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        h["Content-Type"] = "application/x-www-form-urlencoded"
    if corpo is not None:
        data = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json; charset=utf-8"
    if token:
        h["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, data=data, headers=h, method=metodo)
    try:
        if bruto:     # resposta aberta para ler em pedaços (quem chama fecha)
            return urllib.request.urlopen(req, timeout=timeout)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            corpo_r = r.read()
            return (json.loads(corpo_r) if corpo_r.strip() else {}), r.headers
    except urllib.error.HTTPError as e:
        # o corpo pode trazer código OAuth: nunca repassar inteiro
        if url == TOKEN_URL and e.code in (400, 401):
            raise FalhaNuvem("O Google recusou o login. Entre com Google de novo.", "login") from None
        if e.code == 401:
            raise FalhaNuvem("O login expirou ou foi revogado. Entre com Google de novo.", "login") from None
        if e.code == 404:
            raise FalhaNuvem("Arquivo não encontrado no Drive.", 404) from None
        if e.code == 403:
            raise FalhaNuvem("O Google recusou o acesso (403). Tente de novo mais tarde.", 403) from None
        raise FalhaNuvem(f"Google Drive respondeu HTTP {e.code}.", e.code) from None
    except (OSError, ValueError):
        raise FalhaNuvem("Sem conexão com o Google Drive.", "rede") from None


def _token():
    """Token de acesso válido (renova sozinho)."""
    with _TRAVA:
        conta = _conta()
        if not conta or not conta.get("refresh_token"):
            raise FalhaNuvem("Entre com Google para usar os projetos na nuvem.", "login")
        if conta.get("expira", 0) > time.time() + 60 and conta.get("access_token"):
            return conta["access_token"]
        novo, _ = _http(TOKEN_URL, {**_cliente(), "refresh_token": conta["refresh_token"],
                                    "grant_type": "refresh_token"})
        conta["access_token"] = novo["access_token"]
        conta["expira"] = time.time() + int(novo.get("expires_in", 3600))
        _guardar_conta(conta)
        return conta["access_token"]


# ─────────────────────────── login ───────────────────────────
def status():
    conta = _conta()
    fila = _ler("fila.json", [])
    if fila and conta and (not _WORKER[0] or not _WORKER[0].is_alive()):
        acordar()     # envios pendentes de outra sessão (sem internet, app fechado...)
    if conta and config()["auto"]:
        _iniciar_sinc()
    return {"conectado": bool(conta and conta.get("refresh_token")), "email": (conta or {}).get("email", ""),
            "entrando": _LOGIN["andando"], "mensagem": _LOGIN["mensagem"], "erro": _LOGIN["erro"],
            "pendentes": len(fila), "enviando": dict(_ENVIO), "pasta_local": pasta_local(), "sinc": dict(_SINC),
            "auto": config()["auto"]}


def entrar():
    """Abre o navegador para o login (em segundo plano). Acompanhe por status()."""
    with _TRAVA:
        if _LOGIN["andando"]:
            return status()
        _cliente()   # falha já aqui se a instalação não tem credencial
        _LOGIN.update(andando=True, mensagem="Conclua o login no navegador (até 3 minutos).", erro=False,
                      cancelar=threading.Event())
        threading.Thread(target=_entrar, args=(_LOGIN["cancelar"],), daemon=True).start()
    return status()


def cancelar_login():
    if _LOGIN.get("cancelar"):
        _LOGIN["cancelar"].set()
    return status()


def _entrar(cancelar):
    try:
        conta = _login(cancelar)
        _guardar_conta(conta)
        _LOGIN.update(mensagem=f"Conectado como {conta.get('email', '')}.", erro=False)
        acordar()
    except FalhaNuvem as e:
        _LOGIN.update(mensagem=str(e), erro=True)
    except Exception:
        logging.exception("nuvem: login")
        _LOGIN.update(mensagem="Não foi possível entrar. Tente de novo.", erro=True)
    finally:
        _LOGIN["andando"] = False


def _login(cancelar):
    c = _cliente()
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    resposta = {}

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            u = urllib.parse.urlsplit(self.path)
            q = urllib.parse.parse_qs(u.query)
            ok = u.path == "/oauth" and secrets.compare_digest(q.get("state", [""])[0], state)
            if ok:
                resposta.update(code=q.get("code", [""])[0], erro=bool(q.get("error")))
            self.send_response(200 if ok else 400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            msg = "Login recebido. Pode fechar esta aba e voltar ao KANIVETE." if ok else "Solicitação inválida."
            self.wfile.write(f"<html><body style='font-family:sans-serif;background:#111;color:#eee;"
                             f"display:flex;height:90vh;align-items:center;justify-content:center'>"
                             f"<h2>{msg}</h2></body></html>".encode("utf-8"))

    with HTTPServer(("127.0.0.1", 0), Callback) as srv:
        srv.timeout = 1
        redirect = f"http://127.0.0.1:{srv.server_port}/oauth"
        params = {"client_id": c["client_id"], "redirect_uri": redirect, "response_type": "code",
                  "scope": " ".join(ESCOPOS), "access_type": "offline", "prompt": "consent select_account",
                  "state": state, "code_challenge": challenge, "code_challenge_method": "S256"}
        if not webbrowser.open(AUTH_URL + "?" + urllib.parse.urlencode(params)):
            raise FalhaNuvem("Não deu para abrir o navegador para entrar com Google.")
        limite = time.monotonic() + 180
        while not resposta and not cancelar.is_set() and time.monotonic() < limite:
            srv.handle_request()
    if cancelar.is_set():
        raise FalhaNuvem("Login cancelado.")
    if not resposta:
        raise FalhaNuvem("O tempo do login acabou. Tente de novo.")
    if resposta.get("erro") or not resposta.get("code"):
        raise FalhaNuvem("O login foi cancelado no Google.")
    tok, _ = _http(TOKEN_URL, {**c, "code": resposta["code"], "code_verifier": verifier, "redirect_uri": redirect,
                               "grant_type": "authorization_code"})
    if "drive.file" not in tok.get("scope", "") or not tok.get("refresh_token"):
        raise FalhaNuvem("Faltou marcar a permissão do Google Drive. Entre de novo e aceite o acesso aos arquivos "
                         "do KANIVETE.")
    email = ""
    try:
        email = _jwt_email(tok.get("id_token", ""))
    except Exception:
        pass
    return {"refresh_token": tok["refresh_token"], "access_token": tok["access_token"],
            "expira": time.time() + int(tok.get("expires_in", 3600)), "email": email}


def _jwt_email(idt):
    meio = idt.split(".")[1]
    meio += "=" * (-len(meio) % 4)
    return json.loads(base64.urlsafe_b64decode(meio)).get("email", "")


def perfil(forcar=False):
    """Nome, e-mail e foto da conta Google logada (para o canto da Home). Vem do Drive (about.user), que já está
    no escopo drive.file: sem pedir permissão nova. Guardado por um dia; sem internet devolve o último."""
    conta = _conta()
    if not conta or not conta.get("refresh_token"):
        return {"conectado": False}
    p = _ler("perfil.json", {})
    foto = _arq("foto.jpg")
    if forcar or p.get("conta") != conta.get("email") or time.time() - p.get("quando", 0) > 86400:
        try:
            r, _ = _http(API + "about?fields=user(displayName,emailAddress,photoLink)", token=_token(), timeout=8)
            u = r.get("user") or {}
            p = {"conta": conta.get("email"), "quando": time.time(), "nome": u.get("displayName", ""),
                 "email": u.get("emailAddress") or conta.get("email", "")}
            link = u.get("photoLink") or ""
            if link:
                link = re.sub(r"=s\d+(-c)?$", "", link) + "=s160-c"
                try:
                    with urllib.request.urlopen(link, timeout=8) as f:
                        dados = f.read(2_000_000)
                    with open(foto, "wb") as f:
                        f.write(dados)
                except OSError:
                    pass
            elif os.path.exists(foto):
                os.remove(foto)
            _gravar("perfil.json", p)
        except (FalhaNuvem, OSError):
            pass
    img = ""
    try:
        with open(foto, "rb") as f:
            dados = f.read()
        tipo = "png" if dados[:4] == b"\x89PNG" else "webp" if dados[8:12] == b"WEBP" else "jpeg"
        img = f"data:image/{tipo};base64," + base64.b64encode(dados).decode()
    except OSError:
        pass
    email = p.get("email") or conta.get("email", "")
    return {"conectado": True, "email": email, "nome": p.get("nome") or email.split("@")[0], "foto": img}


def sair():
    """Desconecta: revoga no Google (se der) e apaga o login local. Projetos locais e na nuvem ficam intactos."""
    conta = _conta()
    if conta and conta.get("refresh_token"):
        try:
            _http(REVOKE_URL, {"token": conta["refresh_token"]}, timeout=10)
        except FalhaNuvem:
            pass
    for nome in ("conta.bin", "pastas.json", "perfil.json", "foto.jpg"):
        try:
            os.remove(_arq(nome))
        except OSError:
            pass
    _LOGIN.update(mensagem="", erro=False)
    return status()


# ─────────────────────────── cliente e mês ───────────────────────────
def _norm(t):
    t = unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def _limpar_nome(t):
    t = re.sub(r"^\s*\d+\s*[-.]\s*", "", t or "").strip()       # "11 - DOIS NEGUIM" → "DOIS NEGUIM"
    t = re.sub(r'[\\/:*?"<>|]', "-", t)
    return t[:60].strip(" .") or SEM_CLIENTE


def clientes():
    return _ler("clientes.json", [])


def sugestoes():
    return _ler("sugestoes.json", [])


def sugerir_clientes(nomes):
    """Nomes que provavelmente são clientes (grupos de Amostras do Photo): entram na identificação automática."""
    nomes = sorted({str(x).strip()[:60] for x in nomes if str(x).strip()}, key=_norm)
    if nomes and nomes != sugestoes():
        _gravar("sugestoes.json", nomes)


def definir_cliente(caminho, cliente):
    """Fixa o cliente do projeto (e ensina o nome para os próximos). '' volta para a identificação automática."""
    cliente = _limpar_nome(cliente) if (cliente or "").strip() else ""
    with _TRAVA:
        idx = _ler("indice.json", {})
        e = idx.setdefault(_chave(caminho), {"path": os.path.abspath(caminho)})
        e["cliente_fixo"] = cliente
        _gravar("indice.json", idx)
        if cliente and cliente != SEM_CLIENTE:
            lista = clientes()
            if _norm(cliente) not in [_norm(x) for x in lista]:
                lista.append(cliente)
                _gravar("clientes.json", sorted(lista, key=_norm))
    return {"success": True, "cliente": cliente or identificar_cliente(caminho)}


def identificar_cliente(caminho):
    """Cliente do projeto: o fixado à mão; senão um cliente conhecido citado no caminho (pasta mais perto do arquivo
    ganha); senão a pasta acima do mês/card no padrão do Pailer (cliente → mês → peça); senão 'Sem cliente'."""
    e = _ler("indice.json", {}).get(_chave(caminho)) or {}
    if e.get("cliente_fixo"):
        return e["cliente_fixo"]
    partes = [p for p in os.path.normpath(os.path.dirname(os.path.abspath(caminho))).split(os.sep) if p][1:]
    conhecidos = {_norm(c): c for c in sugestoes()}
    conhecidos.update({_norm(c): c for c in clientes()})     # o fixado à mão vence a sugestão
    for parte in reversed(partes):
        n = _norm(_limpar_nome(parte))
        if n in conhecidos:
            return conhecidos[n]
        junto = n.replace(" ", "")
        for nc, c in conhecidos.items():   # "PandaLab" acha "01 - PANDA LAB"; "Dois Neguim" acha "DOIS NEGUIM - 2026"
            if nc and len(nc) >= 4 and (re.search(r"\b" + re.escape(nc) + r"\b", n) or
                                        (len(nc) >= 6 and nc.replace(" ", "") in junto)):
                return c
    return SEM_CLIENTE


def _mes(quando=None):
    d = dt.datetime.fromtimestamp(quando or time.time())
    return f"{d.year}-{d.month:02d} {MESES[d.month - 1]}"


# ─────────────────────────── pastas no Drive ───────────────────────────
def _q(t):
    return t.replace("\\", "\\\\").replace("'", "\\'")


def _pasta(nome, pai, token):
    cache = _ler("pastas.json", {})
    chave = f"{pai}/{nome}"
    if cache.get(chave):
        return cache[chave]
    q = f"name='{_q(nome)}' and mimeType='{PASTA_MIME}' and '{pai}' in parents and trashed=false"
    r, _ = _http(API + "files?" + urllib.parse.urlencode({"q": q, "fields": "files(id,createdTime)",
                                                          "orderBy": "createdTime", "spaces": "drive"}), token=token)
    if r.get("files"):
        pid = r["files"][0]["id"]
    else:
        novo, _ = _http(API + "files?fields=id", token=token,
                        corpo={"name": nome, "mimeType": PASTA_MIME, "parents": [pai]})
        pid = novo["id"]
        # outro aparelho criou ao mesmo tempo? fica com a mais antiga (todos chegam na mesma)
        r, _ = _http(API + "files?" + urllib.parse.urlencode({"q": q, "fields": "files(id)", "orderBy": "createdTime",
                                                              "spaces": "drive"}), token=token)
        if r.get("files"):
            pid = r["files"][0]["id"]
    cache[chave] = pid
    _gravar("pastas.json", cache)
    return pid


def _pasta_destino(ferramenta, cliente, mes, token, conferir=True):
    destino = _caminho_pastas(ferramenta, cliente, mes, token)
    if conferir:   # pasta guardada no cache foi para a lixeira (ou apagada) no Drive? refaz o caminho do zero
        try:
            r, _ = _http(API + f"files/{destino}?fields=trashed", token=token)
            ok = not r.get("trashed")
        except FalhaNuvem as e:
            if e.codigo != 404:
                raise
            ok = False
        if not ok:
            _gravar("pastas.json", {})
            destino = _caminho_pastas(ferramenta, cliente, mes, token)
    return destino


def _caminho_pastas(ferramenta, cliente, mes, token):
    raiz = _pasta(RAIZ_NOME, "root", token)
    f = _pasta(FERRAMENTAS[ferramenta]["pasta"], raiz, token)
    c = _pasta(cliente, f, token)
    return _pasta(mes, c, token)


# ─────────────────────────── envio ───────────────────────────
def _chave(caminho):
    return os.path.normcase(os.path.abspath(caminho))


def _md5(caminho):
    h = hashlib.md5()
    with open(caminho, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest()


def ferramenta_de(caminho):
    ext = os.path.splitext(caminho)[1].lower()
    for nome, f in FERRAMENTAS.items():
        if ext in f["ext"]:
            return nome
    return None


def enfileirar(caminho, ferramenta=None):
    """Chamado depois de salvar: põe o projeto na fila de envio (não bloqueia; sem login, não faz nada)."""
    try:
        ferramenta = ferramenta or ferramenta_de(caminho)
        if not ferramenta or not os.path.isfile(caminho) or not _conta():
            return False
        with _TRAVA:
            fila = _ler("fila.json", [])
            k = _chave(caminho)
            fila = [x for x in fila if _chave(x["path"]) != k] + [{"path": os.path.abspath(caminho),
                                                                   "ferramenta": ferramenta, "tentativas": 0}]
            _gravar("fila.json", fila)
        acordar()
        return True
    except Exception:
        logging.exception("nuvem: enfileirar")
        return False


def acordar():
    with _TRAVA:
        if not _WORKER[0] or not _WORKER[0].is_alive():
            _WORKER[0] = threading.Thread(target=_trabalhador, name="nuvem-projetos", daemon=True)
            _WORKER[0].start()
    _FILA_EVT.set()


def _trabalhador():
    espera = 0
    while True:
        _FILA_EVT.wait(timeout=espera or None)
        _FILA_EVT.clear()
        fila = _ler("fila.json", [])
        if not fila:
            espera = 0
            continue
        if not _conta():
            espera = 0
            continue
        item = fila[0]
        try:
            if os.path.isfile(item["path"]):
                enviar(item["path"], item.get("ferramenta"))
            _remover_da_fila(item["path"])
            espera = 0.1
            _ENVIO["erro"] = ""
        except FalhaNuvem as e:
            _ENVIO["erro"] = str(e)
            if e.codigo == "login":
                espera = 0            # só volta com login novo (entrar() acorda)
            else:
                item["tentativas"] = int(item.get("tentativas", 0)) + 1
                _atualizar_fila(item)
                espera = min(300, 15 * 2 ** min(item["tentativas"], 5))
        except Exception as e:
            logging.exception("nuvem: envio")
            _ENVIO["erro"] = str(e)
            espera = 120
        finally:
            _ENVIO.update(arquivo="", pct=0)


def _remover_da_fila(caminho):
    with _TRAVA:
        k = _chave(caminho)
        _gravar("fila.json", [x for x in _ler("fila.json", []) if _chave(x["path"]) != k])


def _atualizar_fila(item):
    with _TRAVA:
        k = _chave(item["path"])
        _gravar("fila.json", [item if _chave(x["path"]) == k else x for x in _ler("fila.json", [])])


def _subir(caminho, token, metadados, arquivo_id=None):
    """Envio retomável em pedaços. Devolve os campos do arquivo no Drive."""
    tam = os.path.getsize(caminho)
    campos = "id,name,md5Checksum,modifiedTime,parents,appProperties"
    if arquivo_id:
        url = f"{UPLOAD}/{arquivo_id}?uploadType=resumable&fields={campos}"
        metodo = "PATCH"
    else:
        url = f"{UPLOAD}?uploadType=resumable&fields={campos}"
        metodo = "POST"
    _, h = _http(url, token=token, corpo=metadados, metodo=metodo,
                 headers={"X-Upload-Content-Type": "application/octet-stream", "X-Upload-Content-Length": str(tam)})
    sessao = h.get("Location")
    if not sessao:
        raise FalhaNuvem("O Drive não abriu o envio.")
    enviado = 0
    with open(caminho, "rb") as f:
        while True:
            bloco = f.read(PEDACO)
            fim = enviado + len(bloco) - 1
            hdr = {"Content-Type": "application/octet-stream",
                   "Content-Range": f"bytes {enviado}-{fim}/{tam}" if bloco else f"bytes */{tam}"}
            req = urllib.request.Request(sessao, data=bloco, headers=hdr, method="PUT")
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    return json.loads(r.read() or b"{}")
            except urllib.error.HTTPError as e:
                if e.code != 308:
                    raise FalhaNuvem(f"Envio recusado pelo Drive (HTTP {e.code}).", e.code) from None
            except OSError:
                raise FalhaNuvem("A conexão caiu no envio; tento de novo sozinho.", "rede") from None
            enviado += len(bloco)
            _ENVIO["pct"] = int(enviado * 100 / max(1, tam))


def enviar(caminho, ferramenta=None, cliente=None):
    """Sobe (ou atualiza) um projeto. Nunca sobrescreve mudança feita por outro aparelho: vira cópia de conflito."""
    ferramenta = ferramenta or ferramenta_de(caminho)
    if ferramenta not in FERRAMENTAS:
        raise FalhaNuvem("Tipo de projeto ainda sem nuvem.")
    caminho = os.path.abspath(caminho)
    _ENVIO.update(arquivo=os.path.basename(caminho), pct=0)
    token = _token()
    md5 = _md5(caminho)
    idx = _ler("indice.json", {})
    k = _chave(caminho)
    e = idx.get(k) or {}
    if e.get("id") and e.get("local_md5") == md5:
        with _TRAVA:      # salvo sem mudar nada: marca a data para o card não ficar como "mudou"
            idx = _ler("indice.json", {})
            if idx.get(k):
                idx[k]["quando"] = time.time()
                _gravar("indice.json", idx)
        return {"success": True, "id": e["id"], "sem_mudanca": True}
    if cliente:
        definir_cliente(caminho, cliente)
        idx = _ler("indice.json", {})
        e = idx.get(k) or {}
    cli = identificar_cliente(caminho)
    nome = os.path.basename(caminho)
    props = {"kanivete": "1", "ferramenta": ferramenta, "cliente": cli[:100], "aparelho": _aparelho()}
    dica = _dica_miniatura(caminho)
    remoto = None
    if e.get("id"):
        try:
            remoto, _ = _http(API + f"files/{e['id']}?fields=id,md5Checksum,trashed,parents", token=token)
            if remoto.get("trashed"):
                remoto = None
        except FalhaNuvem as err:
            if err.codigo != 404:
                raise
            remoto = None
    conflito = False
    if remoto and e.get("remoto_md5") and remoto.get("md5Checksum") != e["remoto_md5"]:
        conflito = True        # outro aparelho salvou depois da última sincronia deste
    if remoto and not conflito:
        mes = e.get("mes") or _mes()
        props["mes"] = mes
        destino = _pasta_destino(ferramenta, cli, mes, token)
        meta = {"name": nome, "appProperties": props, **dica}
        r = _subir(caminho, token, meta, remoto["id"])
        if destino not in (remoto.get("parents") or []):     # cliente mudou: move de pasta
            antigos = ",".join(remoto.get("parents") or [])
            _http(API + f"files/{remoto['id']}?" + urllib.parse.urlencode(
                {"addParents": destino, "removeParents": antigos, "fields": "id"}), token=token, corpo={},
                metodo="PATCH")
    else:
        mes = _mes()
        props["mes"] = mes
        destino = _pasta_destino(ferramenta, cli, mes, token)
        if conflito:
            base, ext = os.path.splitext(nome)
            nome = f"{base} (conflito {_aparelho()} {dt.datetime.now():%Y-%m-%d %H%M}){ext}"
        r = _subir(caminho, token, {"name": nome, "parents": [destino], "appProperties": props, **dica})
    if conflito:
        _ENVIO["ultimo"] = f"{nome}: a nuvem tinha mudança de outro aparelho; enviei como cópia."
        return {"success": True, "id": r["id"], "conflito": True, "nome": nome}
    with _TRAVA:
        idx = _ler("indice.json", {})
        idx[k] = {**(idx.get(k) or {}), "path": caminho, "id": r["id"], "ferramenta": ferramenta, "mes": mes,
                  "local_md5": md5, "remoto_md5": r.get("md5Checksum") or md5, "quando": time.time()}
        _gravar("indice.json", idx)
    _ENVIO["ultimo"] = f"{nome} enviado ({cli} · {mes})."
    return {"success": True, "id": r["id"], "cliente": cli, "mes": mes}


# ─────────────────────────── listar, baixar, conferir ───────────────────────────
def listar(ferramenta="photo"):
    token = _token()
    q = ("trashed=false and appProperties has { key='kanivete' and value='1' } and "
         f"appProperties has {{ key='ferramenta' and value='{_q(ferramenta)}' }}")
    itens, pagina = [], None
    while True:
        p = {"q": q, "fields": "nextPageToken,files(id,name,md5Checksum,modifiedTime,size,appProperties,thumbnailLink)",
             "orderBy": "modifiedTime desc", "pageSize": 200, "spaces": "drive"}
        if pagina:
            p["pageToken"] = pagina
        r, _ = _http(API + "files?" + urllib.parse.urlencode(p), token=token)
        itens += r.get("files", [])
        pagina = r.get("nextPageToken")
        if not pagina:
            break
    por_id = {v.get("id"): v for v in _ler("indice.json", {}).values() if v.get("id")}
    for it in itens:
        ap = it.get("appProperties") or {}
        loc = por_id.get(it["id"])
        it.update(cliente=ap.get("cliente", SEM_CLIENTE), aparelho=ap.get("aparelho", ""),
                  local=loc["path"] if loc and os.path.isfile(loc["path"]) else "",
                  atualizado=bool(loc and loc.get("remoto_md5") == it.get("md5Checksum")))
        it.pop("appProperties", None)
    return {"success": True, "itens": itens}


def _dica_miniatura(caminho):
    """Miniatura dos Recentes vai junto como thumbnail do Drive: o outro aparelho mostra o card com imagem."""
    try:
        from Functions import editor_imagem
        arq = editor_imagem._arq_miniatura(caminho)
        if not (os.path.isfile(arq) and os.path.getmtime(arq) >= os.path.getmtime(caminho)):
            editor_imagem.miniaturas([caminho])      # refaz da previa.png do zip (Photo, Vetor, Slider)
        if os.path.isfile(arq) and os.path.getsize(arq) < 1_900_000:
            import base64
            with open(arq, "rb") as f:
                img = base64.urlsafe_b64encode(f.read()).decode("ascii")
            return {"contentHints": {"thumbnail": {"image": img, "mimeType": "image/jpeg"}}}
    except Exception:
        pass
    return {}


def estado_locais(caminhos):
    """Estado de cada projeto dos Recentes: 'ok' (igual à nuvem), 'enviando' (na fila), 'mudou' (salvo depois do
    último envio) ou '' (ainda não está na nuvem). Barato: só índice, fila e data do arquivo."""
    idx = _ler("indice.json", {})
    fila = {_chave(x["path"]) for x in _ler("fila.json", [])}
    out = {}
    for p in caminhos or []:
        try:
            if not ferramenta_de(p) or not os.path.isfile(p):
                continue
            k = _chave(p)
            e = idx.get(k) or {}
            if k in fila:
                out[p] = "enviando"
            elif e.get("id"):
                out[p] = "ok" if os.path.getmtime(p) <= float(e.get("quando") or 0) + 2 else "mudou"
            else:
                out[p] = ""
        except Exception:
            continue
    return {"success": True, "conectado": bool(_conta()), "estados": out, "erro": _ENVIO.get("erro", ""),
            "enviando": _ENVIO.get("arquivo", "")}


def subir_varios(caminhos):
    """Põe na fila os Recentes que ainda não estão iguais na nuvem (botão 'Subir todos' do lobby)."""
    if not _conta():
        return {"success": False, "error": "Entre com Google primeiro."}
    est = estado_locais(caminhos)["estados"]
    n = sum(1 for p, e in est.items() if e in ("", "mudou") and enfileirar(p))
    return {"success": True, "enfileirados": n}


def miniaturas(itens):
    """{id: data URL} das miniaturas dos projetos só da nuvem ([{id, md5Checksum, thumbnailLink}]); guardadas no disco."""
    import base64
    pasta = os.path.join(_dir(), "miniaturas")
    os.makedirs(pasta, exist_ok=True)
    out, token = {}, None
    locais = [it["local"] for it in (itens or [])[:40] if it.get("local") and os.path.isfile(it["local"])]
    if locais:
        try:
            from Functions import editor_imagem
            m = editor_imagem.miniaturas(locais)
            for it in itens:
                if it.get("local") in m:
                    out[it["id"]] = m[it["local"]]
        except Exception:
            logging.exception("nuvem: miniatura local")
    for it in (itens or [])[:40]:
        if it.get("id") in out:
            continue
        try:
            arq = os.path.join(pasta, re.sub(r"[^\w-]", "", f"{it.get('id')}_{it.get('md5Checksum') or ''}")[:120] + ".jpg")
            if not os.path.isfile(arq):
                if not it.get("thumbnailLink"):
                    continue
                token = token or _token()
                r = _http(it["thumbnailLink"], token=token, bruto=True, timeout=20)
                try:
                    dados = r.read()
                finally:
                    r.close()
                with open(arq, "wb") as f:
                    f.write(dados)
            with open(arq, "rb") as f:
                out[it["id"]] = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii")
        except Exception:
            continue
    return out


def _baixar_para(arquivo_id, destino, token, md5_esperado=None):
    """Baixa para .baixando e só troca o arquivo se o conteúdo bater com o md5 do Drive (nunca grava pela metade)."""
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    tmp = destino + ".baixando"
    h = hashlib.md5()
    try:
        r = _http(API + f"files/{arquivo_id}?alt=media", token=token, bruto=True, timeout=120)
        try:
            with open(tmp, "wb") as f:
                for bloco in iter(lambda: r.read(1 << 20), b""):
                    f.write(bloco)
                    h.update(bloco)
        except OSError:
            raise FalhaNuvem("A conexão caiu no download; o arquivo local não foi mexido.", "rede") from None
        finally:
            r.close()
        if md5_esperado and h.hexdigest() != md5_esperado:
            raise FalhaNuvem("O download veio incompleto; o arquivo local não foi mexido.", "rede")
        os.replace(tmp, destino)
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass
    return h.hexdigest()


def _mes_remoto(meta, token):
    """Mês do projeto no Drive: o gravado ao subir; senão o nome da pasta-mãe (AAAA-MM Mês); senão a data dele."""
    ap = meta.get("appProperties") or {}
    if re.match(r"^\d{4}-\d{2} ", ap.get("mes") or ""):
        return ap["mes"]
    nomes = _ler("nomes_pastas.json", {})
    for pai in meta.get("parents") or []:
        if pai not in nomes:
            try:
                r, _ = _http(API + f"files/{pai}?fields=name", token=token)
                nomes[pai] = r.get("name", "")
                _gravar("nomes_pastas.json", nomes)
            except FalhaNuvem:
                continue
        if re.match(r"^\d{4}-\d{2} ", nomes[pai]):
            return nomes[pai]
    try:
        return _mes(dt.datetime.fromisoformat(meta["modifiedTime"].replace("Z", "+00:00")).timestamp())
    except Exception:
        return _mes()


def _copia_conflito(caminho):
    base, ext = os.path.splitext(caminho)
    return f"{base} (nuvem {dt.datetime.now():%Y-%m-%d %H%M}){ext}"


def baixar(arquivo_id):
    """Traz um projeto da nuvem. Já existe aqui sem mudança local → atualiza por cima; com mudança local → cópia."""
    token = _token()
    meta, _ = _http(API + f"files/{arquivo_id}?fields=id,name,md5Checksum,modifiedTime,appProperties,parents",
                    token=token)
    ap = meta.get("appProperties") or {}
    ferramenta = ap.get("ferramenta", "photo")
    idx = _ler("indice.json", {})
    k, e = next(((k, v) for k, v in idx.items() if v.get("id") == arquivo_id), (None, None))
    if e and os.path.isfile(e["path"]):
        if e.get("remoto_md5") == meta.get("md5Checksum"):
            return {"success": True, "path": e["path"], "sem_mudanca": True}
        if _md5(e["path"]) != e.get("local_md5"):
            destino = _copia_conflito(e["path"])
            _baixar_para(arquivo_id, destino, token, meta.get("md5Checksum"))
            return {"success": True, "path": destino, "conflito": True, "original": e["path"]}
        destino = e["path"]
    else:
        nome = re.sub(r'[\\/:*?"<>|]', "-", meta["name"])
        destino = os.path.join(raiz_espelho(ferramenta), _limpar_nome(ap.get("cliente", SEM_CLIENTE)),
                               _mes_remoto(meta, token), nome)
        if os.path.exists(destino):
            destino = _copia_conflito(destino)
    md5 = _baixar_para(arquivo_id, destino, token, meta.get("md5Checksum"))
    with _TRAVA:
        idx = _ler("indice.json", {})
        if k and k != _chave(destino):
            idx.pop(k, None)
        anterior = idx.get(_chave(destino)) or e or {}
        idx[_chave(destino)] = {**anterior, "path": destino, "id": arquivo_id, "ferramenta": ferramenta,
                                "local_md5": md5, "remoto_md5": meta.get("md5Checksum") or md5,
                                "quando": time.time()}
        if ap.get("cliente") and ap["cliente"] != SEM_CLIENTE and not anterior.get("cliente_fixo"):
            idx[_chave(destino)]["cliente_fixo"] = ap["cliente"]
        _gravar("indice.json", idx)
    return {"success": True, "path": destino}


def apos_salvar(r, ferramenta):
    """Gancho de main.py depois de salvar um projeto: põe na fila de envio. Nunca derruba o salvar."""
    try:
        if r and r.get("success") and r.get("path"):
            r["nuvem"] = enfileirar(r["path"], ferramenta)
    except Exception:
        logging.exception("nuvem: apos_salvar")
    return r


def antes_de_abrir(caminho):
    """Gancho de main.py antes de abrir: traz a versão mais nova da nuvem. Devolve um aviso curto ('' = nada)."""
    try:
        if not caminho or not ferramenta_de(caminho):
            return ""
        n = conferir_ao_abrir(caminho)
        if n.get("acao") == "atualizado":
            return "Atualizado com a versão mais nova da nuvem."
        if n.get("acao") == "conflito":
            return "A nuvem tinha outra versão deste projeto: ficou ao lado como " + os.path.basename(n["copia"])
    except Exception:
        logging.exception("nuvem: antes_de_abrir")
    return ""


def conferir_ao_abrir(caminho, timeout=6):
    """Antes de abrir um projeto sincronizado: a nuvem tem versão mais nova? Baixa (por cima, se o local não mudou;
    como cópia, se mudou). Sem internet ou sem login: abre o local, sem travar."""
    resultado = {"path": caminho, "acao": "local"}
    try:
        e = _ler("indice.json", {}).get(_chave(caminho))
        if not e or not e.get("id") or not _conta():
            return resultado
        box = {}

        def _ver():
            try:
                tok = _token()
                box["meta"], _ = _http(API + f"files/{e['id']}?fields=md5Checksum,trashed", token=tok, timeout=timeout)
            except Exception as err:
                box["erro"] = err
        t = threading.Thread(target=_ver, daemon=True)
        t.start()
        t.join(timeout + 1)
        meta = box.get("meta")
        if not meta or meta.get("trashed") or meta.get("md5Checksum") == e.get("remoto_md5"):
            return resultado
        r = baixar(e["id"])
        if r.get("conflito"):   # os dois mudaram: abre o trabalho local; a versão da nuvem fica ao lado, como cópia
            resultado.update(acao="conflito", copia=r["path"])
        elif not r.get("sem_mudanca"):
            resultado.update(acao="atualizado")
    except Exception:
        logging.exception("nuvem: conferir ao abrir")
    return resultado


# ─────────────────────────── CLI ───────────────────────────
if __name__ == "__main__":
    import sys
    a = sys.argv[1:] or ["status"]
    cmd = a[0]
    if cmd == "status":
        out = status()
    elif cmd == "entrar":
        entrar()
        while _LOGIN["andando"]:
            time.sleep(0.5)
        out = status()
    elif cmd == "sair":
        out = sair()
    elif cmd == "enviar":
        cli = a[a.index("--cliente") + 1] if "--cliente" in a else None
        out = enviar(a[1], cliente=cli)
    elif cmd == "fila":
        out = _ler("fila.json", [])
    elif cmd == "listar":
        out = listar(a[1] if len(a) > 1 else "photo")
    elif cmd == "baixar":
        out = baixar(a[1])
    elif cmd == "conferir":
        out = conferir_ao_abrir(a[1])
    elif cmd == "sinc":
        out = sincronizar()
    elif cmd == "identidade":
        from Functions import nuvem_identidade
        out = nuvem_identidade.sincronizar(a[1]) if len(a) > 1 else nuvem_identidade.sincronizar_todos()
    elif cmd == "config":
        out = config_completa()
    elif cmd == "cliente":
        out = {"cliente": identificar_cliente(a[1])}
    else:
        out = {"erro": "comando desconhecido"}
    print(json.dumps(out, ensure_ascii=False, indent=1))

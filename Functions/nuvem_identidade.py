"""Identidade visual do cliente na nuvem: pasta padrão '01 - IDENTIDADE VISUAL' na raiz do cliente (local e Drive).

Estrutura fixa (nunca muda, para não virar bagunça):
  01 - IDENTIDADE VISUAL/
    01 - LOGO      (PNG com e sem fundo, PDF, variações de cor)
    02 - PALETA    (cores de referência; o documento padrão PALETA.md + paleta.json fica na raiz da pasta)
    03 - FONTES    (ttf/otf/woff)
    04 - FOTOS     (fotos de referência da marca)

Drive: KANIVETE Uploads/Clientes/<cliente>/01 - IDENTIDADE VISUAL (uma cópia por cliente, servindo Photo/Vetor/Slider).
Local: no PC, a pasta real do cliente no Panda Lab; noutro aparelho, o espelho <raiz>/KANIVETE Uploads/Clientes/<cliente>.
Pasta que já existe com organização própria é respeitada (as subpastas padrão só entram em pasta nova/vazia).
Sobe só material de identidade (imagem, vetor, PDF, fonte, texto) até 60 MB por arquivo; vídeo e _DUPLICADOS ficam.
A sincronia sobe só o que mudou e baixa o que falta; nada é apagado de nenhum lado.
"""
import json
import os
import re

from Functions import nuvem_projetos as N

PASTA = "01 - IDENTIDADE VISUAL"
SUB = ("01 - LOGO", "02 - PALETA", "03 - FONTES", "04 - FOTOS")
CLIENTES_DRIVE = "Clientes"
BASE_PC = r"D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\01 - CLIENTES"
FICHAS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "Instructions", "agente", "clientes")
IGNORAR = (".baixando", ".tmp", "desktop.ini", "thumbs.db")
EXT_OK = (".png", ".jpg", ".jpeg", ".webp", ".svg", ".pdf", ".ai", ".eps", ".psd", ".iknv", ".aknv", ".ttf", ".otf",
          ".woff", ".woff2", ".md", ".txt", ".json")
MAX_MB = 60


def _pasta_cliente_pc(cliente):
    if not os.path.isdir(BASE_PC):
        return None
    alvo = N._norm(N._limpar_nome(cliente))
    for nome in os.listdir(BASE_PC):
        if N._norm(N._limpar_nome(nome)) == alvo and os.path.isdir(os.path.join(BASE_PC, nome)):
            return os.path.join(BASE_PC, nome)
    return None


def pasta_local(cliente):
    """Onde fica a identidade deste cliente neste aparelho (cria a estrutura padrão, vazia se nada existir)."""
    base = _pasta_cliente_pc(cliente)
    if not base:
        base = os.path.join(N.config()["raiz"] or N._raiz_padrao(), N.RAIZ_NOME, CLIENTES_DRIVE, N._limpar_nome(cliente))
    raiz = os.path.join(base, PASTA)
    os.makedirs(raiz, exist_ok=True)
    if not os.listdir(raiz):          # pasta nova: já nasce organizada
        for s in SUB:
            os.makedirs(os.path.join(raiz, s), exist_ok=True)
    return raiz


def _sobe(rel, caminho):
    partes = rel.lower().split("/")
    if any(p.startswith("_duplicados") for p in partes) or not caminho.lower().endswith(EXT_OK):
        return False
    return os.path.getsize(caminho) <= MAX_MB * 2 ** 20


# ─────────────────────────── paleta ───────────────────────────
def _cores_do_logo(raiz, maximo=6):
    try:
        from PIL import Image
    except ImportError:
        return []
    contagem = {}
    logos = []
    for d, _, arqs in os.walk(raiz):
        rel = os.path.relpath(d, raiz).upper()
        if "_DUPLICADOS" in rel or not ("LOGO" in rel or "MARCA" in rel):
            continue
        logos += [os.path.join(d, a) for a in sorted(arqs) if a.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))]
    for caminho in logos[:12]:
        try:
            im = Image.open(caminho).convert("RGBA")
        except Exception:
            continue
        im.thumbnail((200, 200))
        for (r, g, b, a) in im.getdata():
            if a < 200:
                continue
            k = (r // 16 * 16 + 8, g // 16 * 16 + 8, b // 16 * 16 + 8)   # junta tons quase iguais
            contagem[k] = contagem.get(k, 0) + 1
    escolhidas = []
    for cor, _ in sorted(contagem.items(), key=lambda x: -x[1]):
        if all(sum(abs(a - b) for a, b in zip(cor, e)) > 90 for e in escolhidas):
            escolhidas.append(cor)
        if len(escolhidas) >= maximo:
            break
    return ["#%02X%02X%02X" % c for c in escolhidas]


def gravar_paleta(cliente, cores, nomes=None, origem="manual"):
    """Documento padrão da paleta (PALETA.md legível + paleta.json para as ferramentas)."""
    raiz = pasta_local(cliente)
    cores = [c.upper() if c.startswith("#") else "#" + c.upper() for c in cores]
    nomes = nomes or [f"Cor {i + 1}" for i in range(len(cores))]
    dados = {"cliente": cliente, "origem": origem, "cores": [{"nome": n, "hex": c} for n, c in zip(nomes, cores)]}
    pasta = raiz
    with open(os.path.join(pasta, "paleta.json"), "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    linhas = [f"# Paleta · {cliente}", "", f"Origem: {origem}", "", "| Nome | Hex |", "|---|---|"]
    linhas += [f"| {n} | `{c}` |" for n, c in zip(nomes, cores)]
    with open(os.path.join(pasta, "PALETA.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(linhas) + "\n")
    return dados


def paleta(cliente):
    arq = os.path.join(pasta_local(cliente), "paleta.json")
    try:
        with open(arq, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _paleta_auto(cliente, raiz):
    """Sem paleta (ou só a automática) e com logo novo: tira as cores do logo e grava no documento padrão."""
    atual = paleta(cliente)
    if atual and atual.get("origem") != "automática (logo)":
        return False
    cores = _cores_do_logo(raiz)
    if not cores or (atual and [c["hex"] for c in atual["cores"]] == cores):
        return False
    gravar_paleta(cliente, cores, origem="automática (logo)")
    return True


# ─────────────────────────── ficha do cliente ───────────────────────────
def _anotar_ficha(cliente, raiz, drive_id):
    reg = N._ler("identidade.json", {})
    reg[cliente] = {"local": raiz, "drive_id": drive_id,
                    "drive": f"{N.RAIZ_NOME}/{CLIENTES_DRIVE}/{N._limpar_nome(cliente)}/{PASTA}"}
    N._gravar("identidade.json", reg)
    if not os.path.isdir(FICHAS):
        return
    alvo = N._norm(cliente).replace(" ", "-")
    arq = os.path.join(FICHAS, alvo + ".md")
    if not os.path.isfile(arq):
        return
    with open(arq, encoding="utf-8") as f:
        txt = f.read()
    linha = (f"**Identidade visual (logo, paleta, fontes):** local `{raiz}` · Drive "
             f"`{reg[cliente]['drive']}` (sem no aparelho? a sincronia da nuvem baixa)")
    if "**Identidade visual (logo, paleta, fontes):**" in txt:
        novo = re.sub(r"\*\*Identidade visual \(logo, paleta, fontes\):\*\*.*", lambda m: linha, txt)
    else:
        novo = txt.rstrip("\n") + "\n\n" + linha + "\n"
    if novo != txt:
        with open(arq, "w", encoding="utf-8") as f:
            f.write(novo)


# ─────────────────────────── sincronia ───────────────────────────
def _listar_remoto(pasta_id, token, rel=""):
    """{caminho relativo: arquivo} de tudo dentro da pasta do Drive (recursivo)."""
    out, pastas, pag = {}, {}, None
    while True:
        q = {"q": f"'{pasta_id}' in parents and trashed=false", "spaces": "drive", "pageSize": 1000,
             "fields": "nextPageToken,files(id,name,mimeType,md5Checksum)"}
        if pag:
            q["pageToken"] = pag
        r, _ = N._http(N.API + "files?" + N.urllib.parse.urlencode(q), token=token)
        for f in r.get("files", []):
            caminho = f"{rel}/{f['name']}" if rel else f["name"]
            if f["mimeType"] == N.PASTA_MIME:
                pastas[caminho] = f["id"]
                sub, subp = _listar_remoto(f["id"], token, caminho)
                out.update(sub)
                pastas.update(subp)
            else:
                out[caminho] = f
        pag = r.get("nextPageToken")
        if not pag:
            return out, pastas


def sincronizar(cliente):
    """Garante a pasta (local e Drive), gera a paleta do logo se faltar, sobe o que mudou e baixa o que falta."""
    token = N._token()
    raiz = pasta_local(cliente)
    paleta_nova = _paleta_auto(cliente, raiz)
    drive_raiz = N._pasta(N.RAIZ_NOME, "root", token)
    c = N._pasta(N._limpar_nome(cliente), N._pasta(CLIENTES_DRIVE, drive_raiz, token), token)
    pid = N._pasta(PASTA, c, token)
    ids = {"": pid}
    remoto, pastas_r = _listar_remoto(pid, token)
    ids.update(pastas_r)
    reg = N._ler("identidade_arquivos.json", {})
    subidos = baixados = 0

    def _pasta_id(rel_dir):
        if rel_dir in ids:
            return ids[rel_dir]
        pai = _pasta_id(rel_dir.rsplit("/", 1)[0] if "/" in rel_dir else "")
        ids[rel_dir] = N._pasta(rel_dir.rsplit("/", 1)[-1], pai, token)
        return ids[rel_dir]

    # sobe: arquivo local que não está no Drive ou mudou aqui desde a última volta
    for d, _, arqs in os.walk(raiz):
        for a in arqs:
            if a.lower().endswith(IGNORAR) or a.lower() in IGNORAR:
                continue
            p = os.path.join(d, a)
            rel = os.path.relpath(p, raiz).replace(os.sep, "/")
            if not _sobe(rel, p):
                continue
            md5 = N._md5(p)
            r = remoto.get(rel)
            chave = f"{cliente}|{rel}"
            if r and r.get("md5Checksum") == md5:
                reg[chave] = md5
                continue
            if r and reg.get(chave) == md5:
                continue          # não mudou aqui; quem mudou foi o Drive (desce abaixo)
            meta = {"name": a, "appProperties": {"kanivete": "identidade", "cliente": cliente[:100]}}
            if not r:
                meta["parents"] = [_pasta_id(rel.rsplit("/", 1)[0] if "/" in rel else "")]
            novo = N._subir(p, token, meta, r["id"] if r else None)
            remoto[rel] = novo
            reg[chave] = md5
            subidos += 1
    # desce: o que está no Drive e falta (ou mudou só lá)
    for rel, r in remoto.items():
        p = os.path.join(raiz, *rel.split("/"))
        chave = f"{cliente}|{rel}"
        if os.path.isfile(p):
            md5 = N._md5(p)
            if md5 == r.get("md5Checksum") or md5 != reg.get(chave):
                continue          # igual, ou mudou aqui também (não sobrescreve)
        reg[chave] = N._baixar_para(r["id"], p, token, r.get("md5Checksum"))
        baixados += 1
    N._gravar("identidade_arquivos.json", reg)
    _anotar_ficha(cliente, raiz, pid)
    return {"cliente": cliente, "local": raiz, "subidos": subidos, "baixados": baixados, "paleta_nova": paleta_nova}


def clientes_conhecidos():
    vistos = {}
    for c in N.clientes() + list(N._ler("identidade.json", {}).keys()):
        if c and c != N.SEM_CLIENTE:
            vistos.setdefault(N._norm(c), c)
    if os.path.isdir(BASE_PC):         # no PC: todo cliente que já tem a pasta de identidade
        for nome in os.listdir(BASE_PC):
            if os.path.isdir(os.path.join(BASE_PC, nome, PASTA)):
                vistos.setdefault(N._norm(N._limpar_nome(nome)), N._limpar_nome(nome))
    for e in N._ler("indice.json", {}).values():
        c = e.get("cliente") or e.get("cliente_fixo")
        if c and c != N.SEM_CLIENTE:
            vistos.setdefault(N._norm(c), c)
    return list(vistos.values())


def sincronizar_todos():
    out = []
    for c in clientes_conhecidos():
        try:
            out.append(sincronizar(c))
        except Exception as e:      # um cliente com problema não trava os outros
            out.append({"cliente": c, "erro": str(e)})
    return out


if __name__ == "__main__":
    import sys
    a = sys.argv[1:] or ["todos"]
    if a[0] == "sinc" and len(a) > 1:
        res = sincronizar(a[1])
    elif a[0] == "pasta" and len(a) > 1:
        res = {"local": pasta_local(a[1])}
    elif a[0] == "paleta" and len(a) > 2:
        res = gravar_paleta(a[1], a[2].split(","))
    elif a[0] == "clientes":
        res = clientes_conhecidos()
    else:
        res = sincronizar_todos()
    print(json.dumps(res, ensure_ascii=False, indent=1))

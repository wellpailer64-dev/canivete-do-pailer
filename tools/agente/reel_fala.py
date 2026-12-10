"""Reel falado de cliente em um comando: roteiro JSON -> .vknv com cortes, zooms em camada de ajuste, cor, legenda, tarjas, trilha e finalização.
    py -3.13 tools/agente/reel_fala.py roteiro.json              gera o projeto (recusa sobrescrever: nunca apaga ajuste do Pailer)
    py -3.13 tools/agente/reel_fala.py roteiro.json --abrir 9333 abre no app, põe as transições e salva
Exemplo de roteiro: Instructions/agente/exemplos/reel_fala_gordinhos.json. Campos no guia-edicao.md, seção REEL FALADO.
Transcrição e batidas ficam em cache na pasta "trabalho". Depois: tools/agente/checar_cortes.py e exportar_conferencia.py.
"""
import json
import os
import re
import subprocess
import sys
import unicodedata

import cv2  # noqa: F401  (o YuNet precisa dele carregado)
import numpy as np
from PIL import ImageFont

sys.stdout.reconfigure(encoding="utf-8")
CAN = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, CAN)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from Functions.recorte_pro import _yunet  # noqa: E402
from polir_montagem import polir  # noqa: E402

W, H, FPS = 1080, 1920, 30
PADRAO = {"sc": 100, "x": W / 2, "y": H / 2, "rot": 0, "op": 100}
COR = {"temp": 2, "ct": 22, "hi": 10, "sh": -4, "wh": 7, "bl": -6, "sat": 106, "vib": 17, "clar": 20}   # grade que o Pailer acertou (2026-11-01); sem bloom
GANHO = {"voz": -6, "musica": -21, "musica_fim": -5, "whoosh": -15, "whoosh_fim": -10, "impacto": -13, "impacto_fim": -11, "pop": -13}
LEG = {"fonte": "SF Pro Display", "tam": 3.5, "cor": "#ffffff", "fundo": "sombra", "pos": "baixo", "maiusc": False, "negrito": True, "ita": False, "sOn": True,
       "sCor": "#000000", "sOp": 100, "sDist": 5, "sBlur": 6, "entrada": "nenhum", "px": 0, "py": 13, "cLarg": 0, "dOn": True, "dCor": "#e0162b", "dTxt": "#ffffff",
       "dOp": 100, "dRaio": 30, "dPad": 12, "caixaOp": 0}
CONEC = {"um", "uma", "a", "o", "as", "os", "de", "do", "da", "que", "e", "no", "na", "em", "com", "para", "pra", "se", "já"}
JUNTAS = [(("trinta", "e", "oito"), "38"), (("um", "ponto", "três"), "1.3"), (("um", "ponto", "oito"), "1.8"), (("dez", "por", "cento"), "10%"), (("cem", "por", "cento"), "100%"), (("noventa", "por", "cento"), "90%"), (("up", "grade"), "upgrade")]
# a fonte instalada só para o usuário fica fora de C:/Windows/Fonts; sem achar, a largura da tarja vira chute e o brasão cobre letra
FONTE_TARJA = next((f for f in (os.path.join(r, "FontsFree-Net-SFProDisplay-Black.ttf") for r in (r"C:/Windows/Fonts", os.path.expandvars(r"%USERPROFILE%/AppData/Local/Microsoft/Windows/Fonts"))) if os.path.exists(f)), "")
D_TARJA, D_FIM = 2.9, 3.4
# folga de palavra (regra geral, 2026-11-13): o corte abre FOLGA_INI antes da 1ª palavra e fecha FOLGA_FIM depois do fim
# transcrito da última, sem passar do início da seguinte. Ninguém come o começo nem a consoante final.
FOLGA_INI, FOLGA_FIM = 0.15, 0.12
SOM = os.path.join(CAN, "soundboard")

CFG = json.load(open(sys.argv[1], encoding="utf-8"))
PASTA = CFG["pasta_card"].rstrip("/\\")
BR = PASTA + "/01 - BRUTO/"
TRAB = CFG["trabalho"]
SAIDA = CFG["saida"]
FONTES = CFG["fontes"]


def _abs(p):
    return p if os.path.isabs(p) else BR + p


def _fonte(k):
    """Fonte do roteiro: "nome" (vídeo em 01 - BRUTO; sem extensão = .mp4) ou {"video": .., "lapela": .., "atraso": s}.
    Com lapela, a voz vem do gravador à parte (atraso = segundo da lapela no início do vídeo; sincronizar_lapela.py) e entra
    vinculada ao vídeo (lk), como o "Sincronizar com lapela" do editor, sem copiar vídeo. Sem "video" = narração (só a voz,
    tempo da lapela), coberta por imagens com "cobrir" na versão."""
    v = FONTES[k]
    return v if isinstance(v, dict) else {"video": v}


def ARQ(k):
    v = _fonte(k).get("video")
    return _abs(v if os.path.splitext(v)[1] else v + ".mp4") if v else None


def LAP(k):
    lp = _fonte(k).get("lapela")
    return _abs(lp) if lp else None


def ATRASO(k):
    return float(_fonte(k).get("atraso", 0.0)) if ARQ(k) else 0.0


def NOME(k):
    f = _fonte(k)
    return os.path.splitext(os.path.basename(f.get("video") or f.get("lapela")))[0] + ("_lapela" if f.get("video") and f.get("lapela") else "")


def AUD(k):
    """Arquivo com a voz da fonte (transcrição e energia): a lapela no trecho do vídeo, a lapela inteira (narração) ou o vídeo."""
    if not LAP(k):
        return ARQ(k)
    if not ARQ(k):
        return LAP(k)
    f = f"{TRAB}/aud/{NOME(k)}.wav"
    if not os.path.isfile(f):
        os.makedirs(TRAB + "/aud", exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{max(0.0, ATRASO(k)):.3f}", "-t", f"{_duracao(ARQ(k)):.3f}", "-i", LAP(k), "-vn", "-ac", "1", "-ar", "16000", f], check=True)
    return f
NOMES = {k.lower(): v for k, v in CFG.get("nomes", {}).items()}
# Caixa da legenda (2026-11-18, regra do Pailer): legenda é minúscula, mas nome de pessoa/lugar/marca leva a
# inicial maiúscula e sigla fica toda maiúscula (ABS, ESP). Nome próprio = palavra que a transcrição escreveu
# com maiúscula fora do começo de frase em qualquer ponto do vídeo; sigla = toda em maiúscula ou na lista.
SIGLAS = {x.lower() for x in CFG.get("siglas", [])} | {"abs", "esp", "ecu", "suv", "led", "cnh", "ipva", "gnv", "obd", "tpms", "adas", "ebd", "cvt", "dpf", "egr", "abs.", "ev", "pcd"}
_PROPRIOS = None
_ARQ_NOMES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "Instructions", "agente", "nomes_proprios.txt")
for _ln in (open(_ARQ_NOMES, encoding="utf-8") if os.path.isfile(_ARQ_NOMES) else []):
    _ln = _ln.strip()
    if _ln and not _ln.startswith("#") and " " not in _ln:
        NOMES.setdefault(_ln.lower(), _ln)
    elif _ln and not _ln.startswith("#"):
        NOMES.setdefault(_ln.lower(), _ln)
        JUNTAS.append((tuple(_ln.lower().split()), _ln))


def proprios():
    global _PROPRIOS
    if _PROPRIOS is None:
        _PROPRIOS = set()
        for ws_ in WS.values():
            for j in range(1, len(ws_)):
                w = re.sub(r"[^\w-]+", "", ws_[j][2])
                if len(w) > 1 and w[0].isupper() and not w.isupper() and ws_[j - 1][2][-1:] not in ".?!":
                    _PROPRIOS.add(w.lower())
    return _PROPRIOS


def caixa(x):
    lx = x.lower()
    if lx in NOMES:
        return NOMES[lx]
    if lx in SIGLAS or (len(x) >= 2 and x.isupper() and x.isalpha()) or (re.fullmatch(r"[a-zA-Z]+\d+[a-zA-Z0-9]*", x) and not x.isdigit()):
        return x.upper()
    if x[:1].isupper() and lx in proprios():
        return x[:1].upper() + x[1:]
    return lx


JUNTAS = [(tuple(a), b) for a, b in CFG.get("juntas", [])] + JUNTAS   # ex.: [["são", "paulo"], "São Paulo"]; o do roteiro vale primeiro
# Identidade do cliente copiada do projeto modelo dele (ex.: Helo Ribeiro): logo girando sobre pincel no canto, GC na
# primeira aparição e assinatura animada no fim, no lugar do logo/CTA/finalização padrão. Sem efeitos sonoros de troca
# de fonte nem impacto ("sons": false) e sem as transições de bloco ("transicoes_blocos": false), se a marca for sóbria.
ID = CFG.get("identidade") or {}
TR_GC, TR_PINCEL, TR_LOGO_ID = 4, 5, 8     # GC/assinatura acima da cor; pincel e logo em trilhas próprias
if ID.get("assinatura"):
    D_FIM = float(ID["assinatura"]["dur"])
os.makedirs(TRAB + "/tx", exist_ok=True)
GANHO.update(CFG.get("ganhos", {}))
COR.update(CFG.get("cor", {}))
LEG.update(CFG.get("legenda", {}))     # ex.: {"dCor": "<cor da marca>"} para o destaque da palavra falada
T_TAM = CFG.get("tarja_tam", 52)        # fonte das tarjas (falas em destaque); maior = mais impacto
PINCEL = CFG.get("tarja_pincel", True)  # destaque = azul desfocado vindo da borda de baixo + texto grande no meio; sem tarja, sem brasão (aprovado pelo Pailer 2026-11-12)
if PINCEL:    # referência do Pailer ("+90 alunos no exame"): texto GRANDE, na metade de baixo, por cima do azul; até 2 linhas
    T_TAM = CFG.get("destaque_tam", 108)
Y_TARJA = CFG.get("tarja_y", 1400 if PINCEL else 1240)   # centro do texto de destaque
# uma camada por função (nota do Pailer 2026-11-12: sombra na trilha do logo = gambiarra): 5 logo, 6 sombra azul, 7 textos, 8 brasão da tarja antiga
TR_LOGO, TR_SOMBRA, TR_TEXTO, TR_BRT = 5, 6, 7, 8
TR_DIV = 9      # cena da tela dividida, acima de tudo menos nada (a cor da fonte não passa nela)
DIVS = []
JAN_GM = None
MOGRTS = []    # MOGRTs a inserir no app depois de abrir o projeto (lista gravada ao lado do .vknv)
L_MAX = 940                                             # largura máxima da linha do destaque (px do quadro)


def quebra(txt, fonte):
    """Destaque largo demais vira 2 linhas equilibradas (como na referência), sem cortar palavra."""
    if not fonte or fonte.getlength(txt) <= L_MAX or " " not in txt:
        return txt
    ps = txt.split()
    i = min(range(1, len(ps)), key=lambda i: max(fonte.getlength(" ".join(ps[:i])), fonte.getlength(" ".join(ps[i:]))))
    return " ".join(ps[:i]) + "\n" + " ".join(ps[i:])


def _duracao(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout)


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn"))


def _palavras(k):
    f = f"{TRAB}/tx/{NOME(k)}.json"
    if not os.path.isfile(f):
        t = subprocess.run([sys.executable, "-m", "Functions.agente_midia", "transcrever", AUD(k)], cwd=CAN, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
        open(f, "w", encoding="utf-8").write(t[t.index("{"):])
    return [tuple(w[:3]) for w in json.load(open(f, encoding="utf-8"))["palavras"]]


def _energia(k):
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", AUD(k), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout, np.float32)
    return np.sqrt(np.convolve(x ** 2, np.ones(320) / 320, "same"))[::160]


FALADAS = sorted({t[0] for v in CFG["versoes"] for t in v["roteiro"]})
WS = {k: _palavras(k) for k in FALADAS}
EN = {k: _energia(k) for k in FALADAS}
LIM = {k: max(0.012, float(np.percentile(EN[k], 60)) * 0.25) for k in FALADAS}
# borda lida na onda (regra do Pailer, 2026-11-13): todo corte que pula abre e fecha num vale, nunca com onda encostada.
# Sem vale (vozes emendadas ou "s" colado na próxima palavra) o clipe de voz leva fade curto naquela ponta.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from onda_voz import FADE, Onda  # noqa: E402
OND = {k: Onda(AUD(k)) for k in FALADAS}
FADE_INI, FADE_FIM = set(), set()   # (fonte, segundo da fonte) das pontas sem vale
# Respiros dinâmicos (opt-in: "respiros": "dinamico" no roteiro ou KANI_RESPIROS=dinamico): a pausa que fica depende do tipo
# (frase > vírgula > meio) e do ritmo da fala, e a respiração colada na palavra sai (tools/agente/respiros.py).
RESP_DIN = (CFG.get("respiros") or os.environ.get("KANI_RESPIROS", "")) == "dinamico"
_RESP_CACHE = {}


def _resp_trechos(k):
    """trechos [(ini, fim)] da fonte a manter, do plano de respiros (uma vez por fonte)"""
    if k not in _RESP_CACHE:
        import respiros as _R
        _RESP_CACHE[k] = _R.plano(OND[k], list(WS[k]))[0]
    return _RESP_CACHE[k]


def _resp_corte(k, w_b, w_prox):
    """(fim do trecho, início do seguinte) do plano para o vão entre as palavras w_b e w_prox, ou None se o plano não corta ali"""
    tr = _resp_trechos(k)
    for j in range(len(tr) - 1):
        if w_b[0] <= tr[j][1] <= w_prox[0] + 0.1 and tr[j + 1][0] <= w_prox[1]:
            return tr[j][1], tr[j + 1][0]
    return None


def achar(k, frase, desde=0.0):
    alvo = [_norm(p) for p in frase.split()]
    ws = WS[k]
    for i in range(len(ws)):
        if ws[i][0] >= desde and all(i + j < len(ws) and _norm(ws[i + j][2]) == a for j, a in enumerate(alvo)):
            return i, i + len(alvo) - 1
    raise SystemExit(f"não achei '{frase}' em {k}: confira a transcrição em {TRAB}/tx")


def fim_voz(k, b, limite=None):
    """Fim do corte no vale da voz, não na próxima palavra: a transcrição estima o fim da palavra e comeu 'saturado' (2026-11-01).
    limite = início da palavra seguinte na fonte: o vale não passa dele. Sem isso o fim do bloco entrava na fala de depois
    ("vem pra Carlinhos, vem pra" cortado no meio, Depoimentos Nov 2026-11-12)."""
    e, j = EN[k], int(b * 100)
    if j >= len(e):
        return b
    ate = j + 30 if limite is None else max(j - 3, min(j + 30, int(limite * 100) + 2))
    trecho = e[max(0, j - 5):ate]
    if not len(trecho):
        return b
    corte = max(0, j - 5) + int(np.argmin(trecho))
    if e[corte] > LIM[k]:      # sem vale: a voz emenda na palavra seguinte; fica no menor ponto, avisando
        print(f"  aviso: {k} {b:.2f} sem silêncio no fim da palavra")
    return corte / 100 + 0.02


def silencio(k, t0, t1):
    """maior trecho sem voz (s) entre t0 e t1, medido na energia: a transcrição estica a palavra por cima da pausa"""
    run = best = 0
    for x in EN[k][max(0, int(t0 * 100)):int(t1 * 100)] > LIM[k]:
        run = 0 if x else run + 1
        best = max(best, run)
    return best / 100


def aparar(k, ini, fim, cabeca=True, cauda=True):
    """tira o ar parado da ponta do corte pela energia (nota do Pailer 2026-11-06: 0,7 s de espera no fim da frase)"""
    a, b = int(ini * 100), int(fim * 100)
    v = np.nonzero(EN[k][a:b] > LIM[k])[0]    # no nível da voz: o ruído da oficina passa de 0,6 do limite e segurava a ponta
    if not len(v):
        return ini, fim
    if cabeca:
        ini = max(ini, (a + v[0]) / 100 - FOLGA_INI)
    if cauda:
        fim = min(fim, (a + v[-1]) / 100 + 0.18)   # folga para a consoante final não ser comida
    return ini, fim


def pausa_na_palavra(k, w0, w1):
    """A transcrição estica a última palavra por cima de fala que ela não pegou ("hein?" de 8,70 a 9,50 s com um "aí"
    no fim, Depoimentos Nov 2026-11-12). Pausa de >= 0,20 s dentro da palavra, com voz forte depois = a palavra acabou ali.
    Devolve o instante de corte (início da pausa + folga) ou None."""
    e, lim = EN[k], LIM[k]
    a, b = int((w0 + 0.12) * 100), min(int(w1 * 100), len(e))
    run = 0
    for i in range(a, b):
        if e[i] < lim * 1.6:
            run += 1
            continue
        # >= 0,20 s: o fechamento de boca de consoante (p, t, k, "pr") dá 0,10-0,15 s de silêncio DENTRO da palavra e o
        # corte comia o resto ("Ca|pricho" virou "Ca", Trocador Capricho 2026-11-26)
        if run >= 20 and e[i:b].max() > lim * 4:
            return round((i - run) / 100 + FOLGA_FIM, 3)
        run = 0
    return None


def cortes(k, ini, fim):
    i0, _ = achar(k, ini)
    _, i1 = achar(k, fim, WS[k][i0][0])
    ws, ps, atual = WS[k], [], i0
    # fim ambíguo: a mesma expressão volta antes do fim da frase e o trecho parava na 1ª ("oficina mecânica" cortou
    # "quais desses perfis... da sua oficina mecânica?", OP Perfis de liderança 2026-11-30). Fim tem de fechar a frase.
    j = i1
    while j + 1 < len(ws) and ws[j][2][-1] not in ".?!":
        j += 1
        try:
            _, i2 = achar(k, fim, ws[j][0])
        except SystemExit:
            break
        if ws[i2 - 1][2][-1] not in ".?!" and i2 <= j + len(fim.split()) and ws[i2][2][-1] in ".?!" and i2 > i1:
            raise SystemExit(f"fim '{fim}' aparece de novo antes do fim da frase ({ws[i2][0]:.2f}s): o trecho cortaria a frase; use um fim único")
        break
    for i in range(i0 + 1, i1 + 1):
        gap, pont = ws[i][0] - ws[i - 1][1], ws[i - 1][2][-1] in ".,?!;:"
        if gap > (0.30 if pont else 0.45) or silencio(k, ws[i - 1][0], ws[i][1]) > (0.28 if pont else 0.38):
            ps.append((atual, i - 1, True)); atual = i
        elif ws[i - 1][1] - ws[atual][0] > (3.0 if pont else 4.6):
            ps.append((atual, i - 1, False)); atual = i    # troca de enquadramento: mesmo tempo da fonte, nada se perde
    ps.append((atual, i1, True))
    out, emenda, ini_plano = [], None, None
    for a, b, pula in ps:
        comeco = emenda if emenda is not None else max(0.0, ws[a][0] - FOLGA_INI)
        final = fim_voz(k, ws[b][1], ws[b + 1][0] if b + 1 < len(ws) else None) if pula else round((ws[b][1] + ws[b + 1][0]) / 2, 3)
        # só palavra esticada além do que as letras explicam ("hein?" 4 letras em 0,8 s); palavra longa falada devagar tem
        # pausa de consoante no meio e o corte comia o resto ("pro|blema" em 34 s, OP Capacidade de resolver 2026-11-30)
        letras = len(re.sub(r"\W", "", ws[b][2]))
        esticada = ws[b][1] - ws[b][0] > 0.14 * letras + 0.2
        pz = pausa_na_palavra(k, ws[b][0], ws[b][1]) if pula and esticada else None
        if pz is not None:
            final = min(final, pz)
        # teto: a próxima palavra não entra ("moto motor", 2026-11-02), mas nunca abaixo do fim da própria palavra
        lim = max(ws[b][1], ws[b + 1][0] - 0.08) if b + 1 < len(ws) else 1e9
        if pula and b < i1:
            final = min(final, round(lim, 3))
        # sem aparar a cabeça: a voz da energia acorda tarde nas consoantes e cortava o começo da palavra (regra de folga)
        comeco, final = aparar(k, comeco, final, cabeca=False, cauda=pula)
        if pula and pz is None:   # folga depois da última palavra: o vale pode cair dentro dela (consoante final comida)
            final = max(final, min(round(ws[b][1] + FOLGA_FIM, 3), round(lim, 3)))
        comeco = min(comeco, ws[a][1] - 0.05)
        if emenda is None:   # início que pula: abre num vale, antes da primeira onda (e depois do rabo da palavra anterior).
            # Depois da trava acima: a transcrição pôs o "E" de "E quanto" em cima do rabo de "Sensacional" e a trava
            # devolvia o início para dentro da voz (Casa Morumbi, 2026-11-13); a onda manda.
            if RESP_DIN and ini_plano is not None and ini_plano < ws[a][1] - 0.05:
                comeco, ok = ini_plano, True      # o plano de respiros já abre num vale, depois da respiração
            else:
                c_ = comeco
                comeco, ok = OND[k].ajustar_inicio(comeco, ws[a][0], ws[a - 1][1] if a > 0 else None)
                if comeco > ws[a][0] + 0.15:   # vale de consoante DENTRO da palavra não é início ("pro|blema", OP 2026-11-30)
                    comeco, ok = c_, False
            if not ok:
                FADE_INI.add((k, round(comeco, 3)))
        ini_plano = None
        if pula:             # fim que pula: fecha num vale, depois da última onda da palavra
            pl = _resp_corte(k, ws[b], ws[b + 1]) if RESP_DIN and b < i1 else None
            # respiro dentro de palavra = pausa de consoante, não respiração: "proble|ma" perdia 0,3 s (OP 2026-11-30, 34 s)
            if pl and (pl[0] < ws[b][1] - 0.1 or pl[1] > ws[b + 1][0] + 0.1):
                pl = None
            if pl and pl[0] > comeco + 0.1:
                final, ini_plano = min(pl[0], round(lim, 3)), pl[1]
                final = max(final, comeco + 0.1)
            else:
                f_ = final
                final, ok = OND[k].ajustar_fim(final, ws[b][1], ws[b + 1][0] if b + 1 < len(ws) else None)
                if final < ws[b][1] - 0.15:    # idem no fim: a palavra longa falada devagar perdia o "ma" de "proble|ma"
                    final, ok = f_, False
                if not ok:
                    FADE_FIM.add((k, round(final, 3)))
        if out and comeco < out[-1][4]:   # nunca repetir fonte: o trecho anterior já tocou até ali (eco de sílaba)
            comeco = out[-1][4]
        out.append((k, a, b, round(comeco, 3), round(final, 3)))
        emenda = None if pula else final
        orfs = voz_orfa(k, final, ws[b + 1][0]) if pula and b + 1 < len(ws) else []
        for n_, (r0, r1) in enumerate(orfs):   # resto da palavra depois da hesitação: corte próprio (sem legenda: a > b), o vazio sai
            o0, ok0 = OND[k].ajustar_inicio(max(final, r0 - FOLGA_INI), r0, final if n_ == 0 else orfs[n_ - 1][1])
            o1, ok1 = OND[k].ajustar_fim(r1 + FOLGA_FIM, r1, orfs[n_ + 1][0] if n_ + 1 < len(orfs) else ws[b + 1][0])
            o0 = max(o0, out[-1][4])
            if not ok0:
                FADE_INI.add((k, round(o0, 3)))
            if not ok1:
                FADE_FIM.add((k, round(o1, 3)))
            out.append((k, b + 1, b, round(o0, 3), round(o1, 3)))
    return out


def voz_orfa(k, t0, t1):
    """Voz que a transcrição não pegou entre o fim do corte e a próxima palavra: "JS1" com hesitação ("J" 0,5 s "S1")
    saiu como uma palavra só em 5,2-6,0 s; o corte fechou antes do "J" e o "S1" real (6,2-6,8 s) ficou no vão (Gordinhos,
    2026-11-18). Devolve os trechos [(ini, fim)] de voz, separados onde há >= 0,25 s de silêncio (a hesitação sai).
    Exige >= 0,25 s de silêncio até a próxima palavra (senão é o começo dela, adiantado) e >= 0,15 s de voz no total."""
    e, lim = EN[k], LIM[k]
    a, b = int(t0 * 100) + 1, min(int(t1 * 100), len(e))
    v = np.nonzero(e[a:b] > lim * 2)[0]
    if len(v) < 15 or t1 - (a + v[-1]) / 100 < 0.25:
        return []
    runs = [[v[0], v[0]]]
    for x in v[1:]:
        if x - runs[-1][1] > 25:
            runs.append([x, x])
        else:
            runs[-1][1] = x
    return [(round((a + r0) / 100, 3), round((a + r1) / 100 + 0.01, 3)) for r0, r1 in runs if r1 - r0 >= 6]


def rosto(k, t, cache={}):
    if not ARQ(k):
        return None
    if (k, t) not in cache:
        p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", ARQ(k), "-frames:v", "1", "-vf", "scale=540:960", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
        y = _yunet(); y.setInputSize((540, 960)); _, fs = y.detect(np.frombuffer(p, np.uint8).reshape(960, 540, 3).copy())
        f = max(fs, key=lambda v: v[2] * v[3] * v[14]) if fs is not None and len(fs) else None
        cache[(k, t)] = (float(f[0] + f[2] / 2) * 2, float(f[1] + f[3] / 2) * 2, float(f[2]) * 2) if f is not None and f[14] > 0.7 else None
    return cache[(k, t)]


def _ini(ws, i, t):
    """Regra do português: maiúscula só no começo da fala ou depois de . ? ! (continuação de fala fica minúscula)."""
    if i == 0 or ws[i - 1][2][-1:] in (".", "?", "!"):
        return t[:1].upper() + t[1:]
    return t


def legendas(k, a, b, ofs):
    ws, toks, i = WS[k], [], a
    limpa = lambda x: re.sub(r"[.,?!;:]+$", "", x)
    while i <= b:
        for seq_, novo in JUNTAS:
            n = len(seq_)
            if i + n - 1 <= b and all(limpa(ws[i + j][2]).lower() == seq_[j] for j in range(n)):
                toks.append((ws[i][0], ws[i + n - 1][1], _ini(ws, i, novo), ws[i + n - 1][2][-1] in ".?!,")); i += n
                break
        else:
            x = limpa(ws[i][2])
            toks.append((ws[i][0], ws[i][1], _ini(ws, i, caixa(x)), ws[i][2][-1] in ".?!,")); i += 1
    grupos, g, n = [], [], 0
    for t in toks:
        if g and (n + len(t[2]) > 22 or len(g) >= 5):
            grupos.append(g); g, n = [], 0
        g.append(t); n += len(t[2]) + 1
        if t[3] and n > 10:
            grupos.append(g); g, n = [], 0
    if g:
        grupos.append(g)
    for j in range(len(grupos) - 1):
        while len(grupos[j]) > 1 and grupos[j][-1][2].lower() in CONEC:
            grupos[j + 1].insert(0, grupos[j].pop())
    j = 1
    while j < len(grupos):
        if len(grupos[j]) == 1 and sum(len(x[2]) + 1 for x in grupos[j - 1]) + len(grupos[j][0][2]) <= 24:
            grupos[j - 1] += grupos.pop(j)
        else:
            j += 1
    out = []
    for g in grupos:
        pt = []
        for x in g:
            ps = x[2].split(" "); d = (x[1] - x[0]) / len(ps)
            pt += [[round(x[0] + q * d - ofs, 3), round(x[0] + (q + 1) * d - ofs, 3)] for q in range(len(ps))]
        out.append({"st": round(g[0][0] - ofs, 3), "en": round(g[-1][1] - ofs, 3), "texto": " ".join(x[2] for x in g), "pt": pt})
    return out


media = [{"id": i + 1, "kind": "timeline", "name": v["nome"], "pasta": None, "sequenceId": v["id"]} for i, v in enumerate(CFG["versoes"])]


def add(kind, name, **kw):
    media.append({"id": len(media) + 1, "kind": kind, "name": name, "pasta": None, **kw})
    return len(media)


MID = {k: add("video", os.path.basename(ARQ(k)), path=ARQ(k)) for k in FONTES if ARQ(k)}
MLAP = {}
for _k in FONTES:
    if LAP(_k) and LAP(_k) not in MLAP:
        MLAP[LAP(_k)] = add("video" if os.path.splitext(LAP(_k))[1].lower() in (".mp4", ".mov", ".m4v") else "audio", os.path.basename(LAP(_k)), path=LAP(_k))
M_BR = add("image", os.path.basename(CFG["brasao"]), path=CFG["brasao"])
M_LF = add("image", os.path.basename(CFG["logo_fim"]), path=CFG["logo_fim"]) if CFG.get("logo_fim") else M_BR   # logo inteiro na finalização
M_TX = add("texto", "Texto")
M_AJ = add("ajuste", "Camada de ajuste")
ASSETS = PASTA + "/02 - ASSETS/"
SONS = {}
for chave, rel in (("whoosh", "whoosh/whoosh_medio_02.ogg"), ("pop", "pop/pop_01.ogg"), ("impacto", "impacto/boom_01.ogg")):
    alvo = ASSETS + os.path.basename(rel)
    if not os.path.isfile(alvo):
        os.makedirs(ASSETS, exist_ok=True)
        with open(os.path.join(SOM, *rel.split("/")), "rb") as o, open(alvo, "wb") as d_:
            d_.write(o.read())
    SONS[chave] = (add("audio", os.path.basename(rel), path=alvo), round(_duracao(alvo), 3))
M_MU = add("audio", os.path.basename(CFG["musica"]), path=CFG["musica"])
DUR_MUS = _duracao(CFG["musica"])
f_bat = TRAB + f"/batidas_{_norm(os.path.basename(CFG['musica']))[:40]}.json"   # por música: trocar a trilha não reaproveita batidas da outra
if not os.path.isfile(f_bat):
    t = subprocess.run([sys.executable, "-m", "Functions.agente_midia", "batidas", CFG["musica"]], cwd=CAN, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
    json.dump(json.loads(t[t.index("{"):]), open(f_bat, "w"))
BAT = json.load(open(f_bat))
BPM, BATIDAS = BAT["bpm"], BAT["batidas"]
# Onde a música começa (nota do Pailer 2026-11-06): intro lenta, sem ritmo, não abre vídeo dinâmico. "musica_inicio": "auto"
# (padrão) acha a entrada do ritmo / o drop (musica_ponto.py); número = segundo fixo; 0 = do começo.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
_mi = CFG.get("musica_inicio", "auto")
if _mi == "auto":
    from musica_ponto import ponto as _ponto
    _pt = _ponto(CFG["musica"], BATIDAS, BPM, 60.0)
    MUS0 = min(BATIDAS, key=lambda b: abs(b - _pt["inicio"])) if _pt["inicio"] > 0 else 0.0
    print(f" musica: começa em {MUS0:.2f}s ({_pt['motivo']}; ritmo entra em {_pt['entrada_ritmo']}s, drop {_pt['drop']})")
else:
    MUS0 = float(_mi)
DURS = {MID[k]: _duracao(ARQ(k)) for k in MID}
DURS.update({m: _duracao(p) for p, m in MLAP.items()})


def _escala(k):
    """Escala que cobre o quadro 1080x1920. No editor, escala 100 = pixel nativo: vídeo 4K de celular ficava 2x ampliado,
    cortando as cabeças (Carlinhos 2026-11-12). "escala_base" no roteiro, se houver, manda como antes (100 x valor)."""
    if k in CFG.get("escala_base", {}):
        return round(100 * CFG["escala_base"][k], 2)
    if not ARQ(k):
        return 100
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:stream_tags=rotate",
                        "-of", "json", ARQ(k)], capture_output=True, text=True).stdout
    s = (json.loads(r or "{}").get("streams") or [{}])[0]
    w, h = s.get("width") or W, s.get("height") or H
    rot = int((s.get("tags") or {}).get("rotate", 0) or next((d["rotation"] for d in s.get("side_data_list") or [] if d.get("rotation")), 0) or 0)
    if rot % 180:
        w, h = h, w
    DIM[k] = (w, h)
    return round(100 * max(W / w, H / h), 2)


DIM = {}
ESC = {k: _escala(k) for k in FONTES}
FT = ImageFont.truetype(FONTE_TARJA, T_TAM) if os.path.exists(FONTE_TARJA) else None


KEY_DE = {m: k for k, m in MID.items()}


def cor_da_fonte(k, cache={}):
    """Correção de cor medida da fonte k (cor_auto.ajustar), em cache na pasta de trabalho."""
    if k not in cache:
        import hashlib
        from cor_auto import ajustar
        chave = hashlib.md5(json.dumps([ARQ(k), COR], sort_keys=True).encode()).hexdigest()[:10]
        f = f"{TRAB}/cor/{k}_{chave}.json"
        if not os.path.isfile(f):
            os.makedirs(TRAB + "/cor", exist_ok=True)
            v, antes, depois = ajustar(ARQ(k), COR)
            json.dump({"v": v, "antes": antes, "depois": depois}, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        d = json.load(open(f, encoding="utf-8"))
        a, b = d["antes"], d["depois"]
        print(f"  cor {k}: branco {a['branco']:.2f}→{b['branco']:.2f}, preto {a['preto']:.3f}→{b['preto']:.3f}, estourado {a['estourado']:.1%}→{b['estourado']:.1%}"
              + (f", pele {a['pele_matiz']:.0f}°→{b['pele_matiz']:.0f}°" if "pele_matiz" in b else ""))
        cache[k] = d["v"]
    return cache[k]


def sombra_borda():
    """PNG azul de largura total que nasce da borda de baixo do quadro e some para cima (sem retângulo). Devolve (caminho, w, h)."""
    from PIL import Image
    w, h = W, int(H * 0.55)
    base = np.clip((np.arange(h) / h - 0.12) / 0.88, 0, 1) ** 1.15 * 0.95   # some acima do meio, forte na borda; o texto fica na metade de baixo
    a = np.repeat(base[:, None], w, axis=1)
    c = CFG.get("cor_pincel", CFG.get("cor_tarja", "#00427d")).lstrip("#")
    img = np.zeros((h, w, 4), np.uint8)
    img[..., :3] = [int(c[i:i + 2], 16) for i in (0, 2, 4)]
    img[..., 3] = (a * 255).astype(np.uint8)
    os.makedirs(ASSETS, exist_ok=True)
    p = ASSETS + f"sombra_borda_{w}x{h}_{c}.png"
    Image.fromarray(img, "RGBA").save(p)
    return p, w, h


PY_SOBE = {"gc": 22, "destaque": 19, **CFG.get("leg_sobe", {})}   # "leg_sobe": {"destaque": 0} quando o destaque é MOGRT abaixo da legenda   # % da altura acima da posição normal (py 13): acima do GC / acima do texto do destaque


def _afastar_legenda(legs, janelas):
    """Legenda nunca some nem encavala: onde há GC ou destaque, ela SOBE (estilo próprio da legenda, a exportação respeita).
    Causa raiz de 28/11 (Reel 16): _sem_destaque apagava a fala durante o destaque e deixava buracos de ~3 s; GC não
    entrava na conta e a legenda passava por cima dele. janelas = [(início, fim, tipo)]."""
    for l_ in legs:
        sobe = max((PY_SOBE[t] for a, b, t in janelas if l_["en"] > a + 0.02 and l_["st"] < b - 0.02), default=0)
        if sobe:
            l_["estilo"] = {**l_.get("estilo", {}), "py": 13 + sobe}
    return legs


def _faixa_legenda(py):
    """Faixa vertical (px) que a legenda ocupa no quadro 1080x1920, medida no render do reel 10 OP (30/11): py 13 = centro em 1520."""
    c = H * (1 - py / 100) - 150
    return c - 45, c + 45


def _legenda_fora_das_caixas(legs, mogrts):
    """Detecção automática de encavalamento (Pailer 30/11): legenda que cruza, no tempo E no espaço, a caixa de um MOGRT
    ("caixa": [y0, y1]) desce para baixo dela (ou sobe, sem espaço). O que mudou sai no log; nada passa calado."""
    for l_ in legs:
        for m in mogrts:
            if not m.get("caixa") or l_["en"] <= m["st"] + 0.02 or l_["st"] >= m["st"] + m.get("dur", 4) - 0.02:
                continue
            py = l_.get("estilo", {}).get("py", LEG["py"])
            a, b = _faixa_legenda(py)
            y0, y1 = m["caixa"]
            if b > y0 - 15 and a < y1 + 15:
                # desce para baixo da caixa se couber (rosto fica em cima), senão sobe por cima dela
                c_ = y1 + 70 + 45 if y1 + 70 + 90 < H - 120 else y0 - 40 - 45  # folga medida no render (12 ainda encostava)
                novo = round(100 * (1 - (c_ + 150) / H), 1)
                l_["estilo"] = {**l_.get("estilo", {}), "py": novo}
                print(f"  legenda '{l_['texto'][:30]}' {l_['st']:.1f}s encavalava em {os.path.basename(m['path'])}: py {py} -> {novo}")
    return legs


def _sem_destaque(legs, janelas):
    """ANTIGO, não usar: apagava a legenda no destaque e deixava buraco na timeline (ver _afastar_legenda)."""
    out = []
    for l_ in legs:
        st, en = l_["st"], l_["en"]
        for a, b in janelas:
            if en <= a or st >= b:
                continue
            if st >= a and en <= b:
                st = en
            elif st < a:
                en = a
            else:
                st = b
        if en - st > 0.12:
            l_["st"], l_["en"] = st, en
            l_["pt"] = [[min(max(x, st), en), min(max(y, st), en)] for x, y in l_["pt"]]
            out.append(l_)
    return out


def nivel_voz(k, s0, s1):
    """Volume da fala no trecho (dB), só nos quadros com voz: a pausa não puxa a média para baixo."""
    e = EN[k][int(s0 * 100):int(s1 * 100)]
    v = e[e > LIM[k]]
    return float(20 * np.log10(np.sqrt(np.mean(v ** 2)) + 1e-9)) if len(v) >= 15 else None


def nivelar_voz(falas, mapa):
    """Iguala o volume entre os cortes (nota do Pailer 2026-11-12: a voz das alunas, longe do celular, ficava abaixo da
    do instrutor). Sobe os cortes baixos até o nível dos mais altos (percentil 75); quem sobe ganha o Hard Limiter nativo."""
    niveis = [nivel_voz(kk, s0, s1) for kk, _, _, s0, s1, _ in mapa]
    validos = [x for x in niveis if x is not None]
    if not CFG.get("nivelar_voz", True) or not validos:
        return
    # Consenso de volume (Pailer 30/11): a voz chega de cada gravação num nível (baixo, médio, alto). Alvo ABSOLUTO:
    # fala em VOZ_ALVO dB RMS (só quadros com voz; ~ -16 LUFS, padrão de Reels) e a música medida e posta MUS_ABAIXO dB
    # abaixo da voz enquanto ele fala (nunca disputa); sem fala (finalização), a música sobe para VOZ_ALVO - 6.
    alvo = CFG.get("voz_alvo_db", -20.0)
    rel = float(np.percentile(validos, 75))
    for n, (c, nv) in enumerate(zip(falas, niveis)):
        if nv is None:
            nv = rel
        ganho = max(-12.0, min(CFG.get("voz_ganho_max", 12.0), alvo - nv))
        c["g"] = round(ganho, 1)
        if c["g"] > 0:
            c["afx"] = [{"id": f"limvoz{n}", "t": "limiter", "on": True, "v": {"ceil": -1, "boost": 0, "look": 3, "rel": 80, "link": 1}}]
        print(f"  voz {c['st']:6.2f}s: {nv:6.1f} dB -> ganho {ganho:+.1f}")
    mus = nivel_musica(CFG["musica"], MUS0)
    if mus is not None:
        GANHO["musica"] = round(alvo - CFG.get("musica_abaixo_db", 20.0) - mus, 1)
        GANHO["musica_fim"] = round(alvo - 6 - mus, 1)
        print(f"  música {mus:.1f} dB RMS -> {GANHO['musica']:+.1f} na fala, {GANHO['musica_fim']:+.1f} no fim (voz {alvo} dB, música {CFG.get('musica_abaixo_db', 20.0)} dB abaixo)")


def nivel_musica(path, ini=0.0, dur=60.0):
    """Volume da música (dB RMS) no trecho que entra no vídeo, pelo volumedetect do ffmpeg."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-ss", str(ini), "-t", str(dur), "-i", path, "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    m = re.search(r"mean_volume:\s*(-?[\d.]+)", r)
    return float(m.group(1)) if m else None


def identidade(clips, fim_fala, quando, v):
    """Elementos fixos da marca, com os valores do projeto modelo do cliente (roteiro "identidade"):
    "logo": {path, sc, x, y, fx, tin, tout}, "pincel": {br, p, fx, tin, tout} (pincel desenhado atrás do logo),
    "gc": {path, dur, fx, em: [fonte, frase] | segundos, som: [arquivo, ganho]}, "assinatura": {path, s, dur, som: [arquivo, ganho]}."""
    def midia(kind, p, **kw):
        m = next((x["id"] for x in media if x.get("path") == p), None)
        return m or add(kind, os.path.basename(p), path=p, **kw)

    def som(p_g, tl):
        p, g = p_g
        clips.append({"tr": 2, "x": "a", "st": round(max(tl, 0), 3), "s": 0, "e": round(_duracao(p), 3), "m": midia("audio", p), "g": g})
    extra = lambda d: {k: d[k] for k in ("fx", "tin", "tout") if k in d}
    if ID.get("pincel"):
        pn = ID["pincel"]
        m = next((x["id"] for x in media if x["kind"] == "pincel"), None) or add("pincel", "Desenho")
        clips.append({"tr": TR_PINCEL, "st": 0, "s": 0, "e": fim_fala, "m": m, "br": pn["br"], "p": {**PADRAO, **pn.get("p", {})}, **extra(pn)})
    if ID.get("logo"):
        lg = ID["logo"]
        clips.append({"tr": TR_LOGO_ID, "st": 0, "s": 0, "e": fim_fala, "m": midia("image", lg["path"]),
                      "p": {**PADRAO, **{k: lg[k] for k in ("sc", "x", "y") if k in lg}}, **extra(lg)})
    for gc in ([ID["gc"]] if ID.get("gc") else []) + list(ID.get("gcs", [])):   # "gcs": vários GCs (um por pessoa), cada um com seu "em"
        em = v.get("gc_em", gc.get("em", 0)) if gc is ID.get("gc") else gc.get("em", 0)    # por versão: a primeira aparição de quem o GC apresenta
        t0 = quando(*em) if isinstance(em, list) else float(em)
        t0 = max(0.0, min(t0 if t0 is not None else 0.0, fim_fala - gc["dur"]))
        clips.append({"tr": TR_GC, "st": round(t0, 3), "s": 0, "e": gc["dur"], "m": midia("video", gc["path"]), **extra(gc)})
        if gc.get("som"):
            som(gc["som"], t0 - 0.15)
    if ID.get("assinatura"):
        a_ = ID["assinatura"]
        s_ = float(a_.get("s", 0))
        clips.append({"tr": TR_GC, "st": fim_fala, "s": s_, "e": round(s_ + D_FIM, 3), "m": midia("video", a_["path"]), **extra(a_)})
        if a_.get("som"):
            som(a_["som"], fim_fala - 0.3)


def _emendar(cs_):
    """Sub-corte curto vira pisca no quadro: a transcrição estica a última palavra e o corte da pausa deixa um resto
    ("Renato?" virou 0,06 s num reel de 17/11; "fazer" sozinho, 0,5 s). Cola no vizinho quando a fonte é contígua,
    sem perder áudio; solto, fica como está. Curto = menos de 0,5 s."""
    MIN = 0.5
    out = []
    for c in cs_:
        if out and c[4] - c[3] < MIN and abs(c[3] - out[-1][4]) < 0.02:
            kk, a, _, s0, _ = out[-1]
            out[-1] = (kk, a, c[2], s0, c[4])
        else:
            out.append(c)
    # o primeiro do trecho também não pode nascer curto: cola no seguinte
    if len(out) > 1 and out[0][4] - out[0][3] < MIN and abs(out[0][4] - out[1][3]) < 0.02:
        out[0] = (out[0][0], out[0][1], out[1][2], out[0][3], out[1][4])
        del out[1]
    return out


def versao(v):
    clips, legs, mapa, zooms, t, n = [], [], [], [], 0.0, 0
    ult = None   # (fonte, s0, s1) do corte anterior
    for item in v["roteiro"]:
        k, ini, fim_ = item[:3]
        aj = item[3] if len(item) > 3 else {}   # {"fim": s} no tempo da fonte: quando a escuta mostrou palavra a mais ou a menos na ponta
        cs_ = _emendar(cortes(k, ini, fim_))
        if aj.get("fim") is not None:
            kk_, a_, b_, s0_, _ = cs_[-1]
            # o fim pedido também cai num vale: 19,53 s escrito à mão cortava "esposa" no meio (Casa Morumbi, 2026-11-13)
            f_, ok = OND[kk_].ajustar_fim(float(aj["fim"]), WS[kk_][b_][1], WS[kk_][b_ + 1][0] if b_ + 1 < len(WS[kk_]) else None)
            if not ok:
                FADE_FIM.add((kk_, round(f_, 3)))
            cs_[-1] = (kk_, a_, b_, s0_, f_)
        for kk, a, b, s0, s1 in cs_:
            s0, s1 = round(s0, 3), round(s1, 3)
            # trechos vizinhos da mesma fonte: cada um abria a sua folga e os 0,15 s entre eles tocavam duas vezes
            # ("moto motor", Casa Morumbi 2026-11-13: 17 emendas). O corte segue de onde o anterior parou.
            # Também quando o seguinte começa ANTES do início do anterior ou cabe inteiro dentro dele (resto de palavra,
            # vale ajustado para trás): "em em parceria", REEL 9 Sônia 2026-11-25, 4 repetições numa pílula.
            if ult and ult[0] == kk and s0 < ult[2] - 0.005 and s1 > ult[1]:
                if s1 <= ult[2] + 0.1:
                    continue          # já tocou inteiro no corte anterior
                s0 = ult[2]
            ult = (kk, s0, s1)
            sc = ESC[kk]   # cobre o quadro em qualquer resolução; escala fixa, sem animação
            lk = f"lk_{v['id']}_{n}"
            if ARQ(kk):
                # "enquadro": {"esc": 1.13, "dy": -125}: zoom leve fixo que sobe a pessoa e tira o teto vazio (Pailer 30/11)
                _eq = CFG.get("enquadro", {})
                cv = {"tr": 0, "st": round(t, 3), "s": s0, "e": s1, "m": MID[kk], "g": GANHO["voz"],
                      "p": {**PADRAO, "sc": round(sc * _eq.get("esc", 1), 2), "y": H / 2 + _eq.get("dy", 0)}}
                if LAP(kk):    # imagem da câmera; o som é o da lapela, vinculado
                    cv.update({"x": "v", "lk": lk}); cv.pop("g")
                clips.append(cv)
            if LAP(kk):
                at = ATRASO(kk)
                clips.append({"tr": 0, "x": "a", "st": round(t, 3), "s": round(s0 + at, 3), "e": round(s1 + at, 3), "m": MLAP[LAP(kk)], "g": GANHO["voz"],
                              **({"lk": lk} if ARQ(kk) else {})})
            voz_c = clips[-1]    # o clipe que leva a voz (lapela ou o próprio vídeo)
            # toda emenda de fala leva fade curto nas duas pontas, com ou sem vale: corte seco na onda soa duro
            # (Pailer, REEL 9 Sônia 2026-11-25, "cortes secos, duros, percebe-se pelas waveforms")
            voz_c["atin"] = {"t": "cp", "d": FADE}
            voz_c["atout"] = {"t": "cp", "d": FADE}
            # a transcrição estica a palavra por cima da pausa que o corte tirou: a legenda fica dentro do clipe (não atravessa corte)
            for l_ in legendas(kk, a, b, s0 - t):
                fim_c = round(t + s1 - s0 - 0.02, 3)
                l_["st"], l_["en"] = max(l_["st"], round(t, 3)), min(l_["en"], fim_c)
                l_["pt"] = [[min(max(x, l_["st"]), l_["en"]), min(max(y, l_["st"]), l_["en"])] for x, y in l_["pt"]]
                if l_["en"] - l_["st"] > 0.12:
                    if not legs:    # a primeira legenda do vídeo nunca começa em minúscula
                        l_["texto"] = l_["texto"][:1].upper() + l_["texto"][1:]
                    legs.append(l_)
            mapa.append((kk, a, b, s0, s1, t))
            t += s1 - s0; n += 1
    nivelar_voz([c for c in clips if c["tr"] == 0 and c.get("x") != "v"], mapa)
    fim_fala = round(t, 3)
    fim = round(fim_fala + D_FIM, 3)

    def quando(k, frase):
        i, _ = achar(k, frase)
        for kk, a, b, s0, s1, st in mapa:
            if kk == k and a <= i <= b:
                return round(st + WS[k][i][0] - s0, 3)
        return None

    def fim_do_corte(tl):
        return next((st + s1 - s0 for _, _, _, s0, s1, st in mapa if st <= tl < st + s1 - s0), tl)

    def _foco_x(fonte, sc, fx):   # foco [fx, fy] 0..1 (Pailer 30/11: enquadrar no assunto, nunca só a orelha)
        lw = DIM[fonte][0] * sc / 100
        return round(W / 2 + max(-(lw - W) / 2, min((lw - W) / 2, (0.5 - fx) * lw)), 1)

    for k, frase, fonte, s, d, *foco in CFG.get("apoios", []):
        tl = quando(k, frase)
        if tl is None:
            continue
        tl = next((st for _, _, _, _, _, st in mapa if st < tl <= st + 0.2), tl)   # o corte abre 0,08 s antes da palavra: sem pisca de rosto antes do apoio
        fc = fim_do_corte(tl + d)
        d = min(fc - tl if fc - (tl + d) < 1.5 else d, 4.2)
        clips.append({"tr": 1, "x": "v", "st": tl, "s": s, "e": round(s + d, 3), "m": MID[fonte], "p": {**PADRAO, "sc": ESC[fonte], **({"x": _foco_x(fonte, ESC[fonte], foco[0][0]), "y": round(H / 2 + max(-(DIM[fonte][1] * ESC[fonte] / 100 - H) / 2, min((DIM[fonte][1] * ESC[fonte] / 100 - H) / 2, (0.5 - foco[0][1]) * DIM[fonte][1] * ESC[fonte] / 100)), 1)} if foco else {})}})
    # Tela dividida (Pailer 30/11): "divididas": [[fonte_fala, frase, fonte_imagem, segundo, dur]]. A cena ocupa a metade de
    # cima (trilha TR_DIV, acima da cor) e uma cópia da fala desce para a metade de baixo (trilha 1), com o rosto à vista.
    global DIVS
    DIVS = []
    ini_apoios = [c["st"] for c in clips if c.get("tr") == 1 and c.get("x") == "v" and not c.get("div")]
    for k, frase, fonte, s, d, *foco in CFG.get("divididas", []):
        tl = quando(k, frase)
        if tl is None:
            continue
        tl = next((st for _, _, _, _, _, st in mapa if st < tl <= st + 0.2), tl)
        d = min(d, fim_fala - tl)
        # acaba 0,2 s antes do apoio seguinte: a cópia da fala na trilha 1 invadia o insert por 4 quadros (OP11 30/11)
        d = min([d] + [x - tl - 0.2 for x in ini_apoios if tl < x < tl + d + 0.2])
        w_, h_ = DIM[fonte]
        sc_ = round(100 * max(W / w_, (H / 2) / h_), 2)
        cr = max(0.0, (1 - (H / 2) / (h_ * sc_ / 100)) / 2 * 100)
        fy = foco[0][1] if foco else 0.5     # recorte vertical deslocado para o assunto; corte total 2*cr fica igual
        ct = max(0.0, min(2 * cr, 2 * cr * fy / 0.5 / 2 if cr else 0)) if foco else cr
        cb = 2 * cr - ct
        dy = (cb - ct) / 100 * h_ * sc_ / 100 / 2      # centro do que sobra volta para H/4
        clips.append({"tr": TR_DIV, "x": "v", "st": round(tl, 3), "s": s, "e": round(s + d, 3), "m": MID[fonte],
                      "p": {**PADRAO, "sc": sc_, "y": round(H / 4 + dy, 1), **({"x": _foco_x(fonte, sc_, foco[0][0])} if foco else {})},
                      **({"fx": [{"id": f"fxdiv{len(DIVS)}", "t": "crop", "on": True, "v": {"l": 0, "t": round(ct, 2), "r": 0, "b": round(cb, 2)}}]} if cr > 0.5 else {})})
        a_ = tl
        for kk, a, b, s0, s1, st in mapa:     # cópia da fala, corte a corte, na metade de baixo
            x0, x1 = max(st, a_), min(st + s1 - s0, a_ + d)
            if x1 - x0 > 0.02 and ARQ(kk):
                clips.append({"tr": 1, "x": "v", "st": round(x0, 3), "s": round(s0 + x0 - st, 3), "e": round(s0 + x1 - st, 3), "m": MID[kk],
                              "p": {**PADRAO, "sc": ESC[kk], "y": H / 2 + CFG.get("dividida_dy", 380)}, "div": 1})
        DIVS.append((tl, tl + d))
    # Narração (fonte sem vídeo): "cobrir": [[fonte_fala, frase, fonte_imagem, segundo_da_imagem], ...] na versão. Cada imagem
    # entra na sua frase e vai até a próxima; a primeira de cada trecho de narração começa junto com ele (nada de preto).
    trechos_nar = []
    for kk, a, b, s0, s1, st in mapa:
        if ARQ(kk):
            continue
        if trechos_nar and trechos_nar[-1][0] == kk and abs(trechos_nar[-1][2] - st) < 0.01:
            trechos_nar[-1][2] = st + s1 - s0
        else:
            trechos_nar.append([kk, st, st + s1 - s0])
    cob = sorted((quando(k, frase), fonte, s) for k, frase, fonte, s in v.get("cobrir", []) if quando(k, frase) is not None)
    for _, x0, x1 in trechos_nar:
        aqui = [c for c in cob if x0 - 0.5 <= c[0] < x1]
        if not aqui:
            print(f"  aviso: narração {x0:.1f}-{x1:.1f}s sem imagem em 'cobrir'")
            continue
        for i, (tl, fonte, s) in enumerate(aqui):
            ini = x0 if i == 0 else tl
            fim_c = aqui[i + 1][0] if i + 1 < len(aqui) else x1
            d = fim_c - ini
            dm = DURS[MID[fonte]]
            if s + d > dm - 0.05:
                s = max(0.0, dm - 0.05 - d)
                if s + d > dm:
                    print(f"  aviso: imagem {fonte} curta ({dm:.1f}s) para cobrir {d:.1f}s em {ini:.1f}s")
            clips.append({"tr": 1, "x": "v", "st": round(ini, 3), "s": round(s, 3), "e": round(s + min(d, dm - s), 3), "m": MID[fonte], "p": {**PADRAO, "sc": ESC[fonte], **({"x": _foco_x(fonte, ESC[fonte], foco[0][0]), "y": round(H / 2 + max(-(DIM[fonte][1] * ESC[fonte] / 100 - H) / 2, min((DIM[fonte][1] * ESC[fonte] / 100 - H) / 2, (0.5 - foco[0][1]) * DIM[fonte][1] * ESC[fonte] / 100)), 1)} if foco else {})}})
    fonte_f, s_f = CFG["finalizacao"]
    # "finalizacao_extra": [[fonte, segundo], ...]: o fundo da assinatura troca de b-roll em partes iguais (2026-11-25, Pílulas Sônia)
    pecas_f = [(fonte_f, s_f)] + [tuple(x) for x in CFG.get("finalizacao_extra", [])]
    dp_f = D_FIM / len(pecas_f)
    for i_f, (ff, sf_) in enumerate(pecas_f):
        clips.append({"tr": 0, "x": "v", "st": round(fim_fala + i_f * dp_f, 3), "s": sf_, "e": round(sf_ + dp_f + (0.0 if i_f == len(pecas_f) - 1 else 0.0), 3), "m": MID[ff], "p": {**PADRAO, "sc": round(ESC[ff] * 1.08, 2)},
                      "fx": [{"id": "fxfim", "t": "blur", "on": True, "v": {"amt": CFG.get("finalizacao_blur", 34)}}],
                      **({"k": {"fx.fxfim.amt": [{"t": 0, "v": 0, "i": "ease"}, {"t": 0.5, "v": CFG.get("finalizacao_blur", 34)}]}} if i_f == 0 else {})})
    if ID:
        identidade(clips, fim_fala, quando, v)
    else:
        clips.append({"tr": TR_LOGO, "st": 0, "s": 0, "e": fim_fala, "m": M_BR, "p": {**PADRAO, "sc": CFG.get("brasao_sc", 12.5), "x": CFG.get("brasao_x", 930), "y": 175},   # brasao_x 150 = esquerda, quando o rosto fica à direita (Pailer 10/12)
                      "k": {"sc": [{"t": 0, "v": 0, "i": "ease"}, {"t": 0.35, "v": round(CFG.get("brasao_sc", 12.5) * 1.14, 1), "i": "ease"}, {"t": 0.5, "v": CFG.get("brasao_sc", 12.5)}]}})
    sf = CFG.get("logo_fim_sc", 44)
    if not ID.get("assinatura"):
        clips.append({"tr": TR_LOGO, "st": fim_fala, "s": 0, "e": D_FIM, "m": M_LF, "p": {**PADRAO, "sc": sf, "x": 540, "y": CFG.get("logo_fim_y", 900)},
                  "k": {"sc": [{"t": 0, "v": round(sf * 0.27, 1), "i": "ease"}, {"t": 0.32, "v": round(sf * 1.07, 1), "i": "ease"}, {"t": 0.5, "v": sf, "i": "lin"}, {"t": D_FIM, "v": round(sf * 1.045, 1)}],
                        "op": [{"t": 0, "v": 0, "i": "lin"}, {"t": 0.12, "v": 100}]}})
    if CFG.get("cta") and not ID.get("assinatura"):    # chamada para ação na finalização, na etiqueta da cor da tarja, entrando logo depois do logo
        d_c = D_FIM - 0.35
        tx = {"t": CFG["cta"], "fonte": LEG["fonte"], "fam": LEG["fonte"], "peso": 900, "tam": CFG.get("cta_tam", 64), "neg": True, "ita": False, "alin": "center", "esp": 0, "ent": 92,
              "cor": "#ffffff", "cOn": False, "cCor": "#000000", "cLarg": 6, "fOn": True, "fCor": CFG["cor_tarja"], "fOp": 100, "fPad": 28, "fRaio": 44,
              "sOn": True, "sCor": "#000000", "sOp": 55, "sDist": 5, "sBlur": 12, "sAng": 90}
        clips.append({"tr": TR_TEXTO, "st": round(fim_fala + 0.35, 3), "s": 0, "e": round(d_c, 3), "m": M_TX, "nome": CFG["cta"], "tx": tx, "p": {**PADRAO, "y": CFG.get("cta_y", 1180)}, "txa": {"in": {"p": "revelar", "d": 0.5, "un": "n", "sob": 0.45}, "out": {"p": "fade", "d": 0.3, "un": "n", "sob": 0.8}}})
    # trilha; se for curta, volta 8 compassos numa batida, sob a fala
    bat = lambda x: min(BATIDAS, key=lambda b: abs(b - x))
    if MUS0 + fim > DUR_MUS - 1.5:
        c1 = bat(MUS0 + fim_fala * 0.55); volta = max(MUS0, bat(c1 - 8 * 4 * 60 / BPM))
        partes = [(0.0, MUS0, c1), (c1 - MUS0, volta, volta + fim_fala - (c1 - MUS0))]
    else:
        partes = [(0.0, MUS0, MUS0 + fim_fala)]
    for st_, s_, e_ in partes:
        clips.append({"tr": 1, "x": "a", "st": round(st_, 3), "s": round(s_, 3), "e": round(e_, 3), "m": M_MU, "g": GANHO["musica"]})
    clips.append({"tr": 1, "x": "a", "st": fim_fala, "s": round(partes[-1][2], 3), "e": round(partes[-1][2] + D_FIM, 3), "m": M_MU, "g": GANHO["musica_fim"], "atin": {"t": "cp", "d": 0.8}, "atout": {"t": "cp", "d": 1.4}})
    clips[-2]["atout"] = {"t": "cp", "d": 0.8}   # REGRA: constant power na troca de volume da música
    def sem_sobrepor():    # apoio que sobra por cima do seguinte (frase curta no meio) acaba onde o outro começa: uma imagem por vez
        vs = sorted((c for c in clips if c["tr"] == 1 and c.get("x") == "v" and not c.get("div")), key=lambda c: c["st"])
        for x, y in zip(vs, vs[1:]):
            if x["st"] + x["e"] - x["s"] > y["st"] + 0.001:
                x["e"] = round(x["s"] + y["st"] - x["st"], 3)
    sem_sobrepor()
    print(" polir:", polir(clips, media, DURS))
    # o polir antecipa cortes (J-cut) e esticava a cópia da fala da tela dividida para fora da cena de cima: metade de
    # baixo sem imagem em cima (OP11 30/11, 18,3-19,1 s e 9,9-10,1 s). A cópia fica presa à janela da cena.
    jan_div = [(c["st"], c["st"] + c["e"] - c["s"]) for c in clips if c.get("tr") == TR_DIV and c.get("x") == "v"]
    for c in [c for c in clips if c.get("div")]:
        a0, a1 = c["st"], c["st"] + c["e"] - c["s"]
        j = max(jan_div, key=lambda w: min(a1, w[1]) - max(a0, w[0]), default=None)
        n0, n1 = (max(a0, j[0]), min(a1, j[1])) if j else (a0, a0)
        if n1 - n0 < 0.02:
            clips.remove(c)
            continue
        c["s"] = round(c["s"] + n0 - a0, 3); c["st"] = round(n0, 3); c["e"] = round(c["s"] + n1 - n0, 3)
    # polir estica o apoio para trás e ele chegava a começar em -0,14 s (17/11): nada antes do 0 no projeto
    for c in clips:
        if c.get("st", 0) < -1e-6:
            c["e"] = round(c["e"] + c["st"], 3)
            c["st"] = 0.0
    clips[:] = [c for c in clips if c.get("e", 0) - c.get("s", 0) > 0.05 or c["tr"] not in (0, 1)]
    sem_sobrepor()
    apoios = sorted((c["st"], c["st"] + c["e"] - c["s"]) for c in clips if c["tr"] == 1 and c.get("x") == "v" and not c.get("div"))
    for n_t, c in enumerate(sorted((c for c in clips if c["tr"] == 1 and c.get("x") == "v" and not c.get("div")), key=lambda c: c["st"])):   # REGRA: ON↔B-roll com transição nativa
        t_ = ("pushzoom", "slide", "pull", "dissolve")[n_t % 4]
        c.setdefault("tin", {"t": t_, "d": 0.3, "speed": "fast", **({"dir": "l"} if t_ == "slide" else {})})
        c.setdefault("tout", {"t": "dissolve", "d": 0.25, "speed": "fast"})

    def zoom(a, b, val, nome):
        clips.append({"tr": 2, "st": round(a, 3), "s": 0, "e": round(b - a, 3), "m": M_AJ, "cor": "pink", "nome": nome, "az": {"est": "manual"},
                      "fx": [{"id": f"fxz{len(clips)}", "t": "zoom", "on": True, "v": val}]})

    # Zoom de ênfase (nota do Pailer 2026-11-06): nada de um zoom por corte pulando de 108 para 128. Só nos momentos que o
    # roteiro marca pelo que está sendo dito ("zooms": [fonte, 1ª palavras, últimas palavras, "suave"|"empurra", zoom %]);
    # entra com curva, sustenta e volta suave; não atravessa apoio nem troca de fonte. Fora deles o quadro fica em 100%.
    def tl_palavra(k, i, fim=False):
        for kk, a, b, s0, s1, st in mapa:
            if kk == k and a <= i <= b:
                return st + min(max((WS[k][i][1] if fim else WS[k][i][0]), s0), s1) - s0
        return None
    blocos_fonte = []
    for kk, a, b, s0, s1, st in mapa:
        if blocos_fonte and blocos_fonte[-1][0] == kk and abs(blocos_fonte[-1][2] - st) < 0.01:
            blocos_fonte[-1][2] = st + s1 - s0
        else:
            blocos_fonte.append([kk, st, st + s1 - s0])
    usados = list(DIVS)    # zoom de ênfase não passa por tela dividida
    for k, ini_, fim__, estilo, zz in CFG.get("zooms", []):
        i0, _ = achar(k, ini_)
        _, i1 = achar(k, fim__, WS[k][i0][0])
        a, b = tl_palavra(k, i0), tl_palavra(k, i1, True)
        if a is None or b is None:
            continue
        a, b = a - (0.2 if estilo == "empurra" else 0.35), b + 0.4
        bl = next((x for x in blocos_fonte if x[1] - 0.01 <= (a + b) / 2 <= x[2] + 0.01), None)
        if bl:
            a, b = max(a, bl[1]), min(b, bl[2])
        for x, y in apoios:
            if y > a and x < b:
                if x - a >= b - y:
                    b = x
                else:
                    a = y
        a = max([a, 0.0] + [u[1] for u in usados if u[0] < b and u[1] > a])   # um zoom de cada vez
        if b - a < 1.0:
            print(f"  aviso: zoom '{ini_}' sem espaço livre, ficou de fora")
            continue
        D = b - a
        mapa_m = next((m for m in mapa if m[5] <= (a + b) / 2 < m[5] + m[4] - m[3]), None)
        f = rosto(mapa_m[0], mapa_m[3] + (a + b) / 2 - mapa_m[5]) if mapa_m else None
        z = min(float(zz) + 4, 120)
        if f and f[2] > 200:
            z = 100 + (z - 100) * 0.5
        cx, cy = (round(f[0] / 10.8, 1), round(f[1] / 19.2, 1)) if f else (50, 45)
        if estilo == "empurra":    # frase longa: empurrão lento que acompanha a fala
            vz = {"z": z, "ent": round(min(D * 0.5, 1.6), 2), "sai": round(min(1.2, D * 0.3), 2), "suav": 60, "der": 0}   # sem tranco (Pailer 26/11)
        else:                      # suave: chega na palavra, respira e volta
            vz = {"z": z, "ent": round(min(1.4, D * 0.5), 2), "sai": round(min(1.0, D * 0.35), 2), "suav": 60, "der": 0}
        zoom(a, b, {**vz, "mola": 1, "cx": cx, "cy": cy, "mb": 1, "obt": 100}, "Zoom")
        usados.append((a, b))
    for x, y in apoios:
        zoom(x, y, {"z": 108, "ent": 0, "sai": 0, "suav": 80, "mola": 0, "der": 3, "cx": 50, "cy": 50, "mb": 0, "obt": 100}, "Zoom apoio")
    # Cor (pedido do Pailer 2026-11-06): cada fonte é medida (cor_auto: branco estourado, preto esmagado, cor puxada, pele
    # vermelha) e ganha a sua correção, partindo da grade do cliente. Uma camada de ajuste por trecho em que a mesma fonte
    # está à vista (apoio por cima da fala). "cor_auto": false no roteiro volta à grade única.
    if CFG.get("cor_auto", True):
        vis = [c for c in clips if c["tr"] in (0, 1) and (c["tr"] == 0 or c.get("x") == "v") and c["m"] in KEY_DE]
        marcas = sorted({round(c["st"], 3) for c in vis} | {round(c["st"] + c["e"] - c["s"], 3) for c in vis} | {0.0, fim})
        trechos = []
        for x, y in zip(marcas, marcas[1:]):
            if y - x < 1e-3:
                continue
            em = [c for c in vis if c["st"] - 1e-3 <= (x + y) / 2 < c["st"] + c["e"] - c["s"]]
            top = max(em, key=lambda c: c["tr"])["m"] if em else None
            if trechos and trechos[-1][0] == top:
                trechos[-1][2] = y
            else:
                trechos.append([top, x, y])
        for m_, x, y in trechos:
            k_ = KEY_DE.get(m_)
            clips.append({"tr": 3, "st": round(x, 3), "s": 0, "e": round(y - x, 3), "m": M_AJ, "cor": "orange", "nome": f"Cor {k_ or ''}".strip(),
                          "fx": [{"id": f"fxcor{len(clips)}", "t": "lc", "on": True, "v": dict(cor_da_fonte(k_)) if k_ else dict(COR)}]})
    else:
        clips.append({"tr": 3, "st": 0, "s": 0, "e": fim, "m": M_AJ, "cor": "orange", "nome": "Cor", "fx": [{"id": "fxcor", "t": "lc", "on": True, "v": dict(COR)}]})
    if CFG.get("aberracao"):    # aberração cromática só nas bordas (efeito "ca", centro limpo), na mesma camada da cor
        for c in [c for c in clips if c["tr"] == 3 and c["m"] == M_AJ]:
            c["fx"].append({"id": f"fxca{clips.index(c)}", "t": "ca", "on": True, "v": {"r": 0, "g": 0, "b": 2, "raio": 0, "foco": 35, "suave": 50, **CFG["aberracao"]}})
    # GC em MOGRT (entra depois, no app, por mogrt_inserir.py): destaque não encavala e a legenda sobe na janela dele.
    # "gc_mogrt": {"path", "em": [fonte, frase], "dur", "atraso"}
    global JAN_GM
    JAN_GM, gm = None, CFG.get("gc_mogrt")
    gm_em = v.get("gc_em", gm["em"]) if gm else None    # por versão (várias timelines no mesmo projeto)
    if gm and quando(*gm_em) is not None:
        t_gm = round(quando(*gm_em) + gm.get("atraso", 0), 3)
        JAN_GM = (t_gm, t_gm + gm.get("dur", 4.5), "gc")
        MOGRTS.append({"path": gm["path"], "st": t_gm, "dur": gm.get("dur", 4.5), "campos": gm.get("campos", {}), "caixa": gm.get("caixa"), "seq": v["id"]})
        clips.append({"tr": 2, "x": "a", "st": max(0.0, round(t_gm - 0.1, 3)), "s": 0, "e": SONS["whoosh"][1], "m": SONS["whoosh"][0], "g": GANHO["whoosh"]})
    tarjas = [(txt, quando(k, fr), bool(pop)) for txt, k, fr, pop in CFG.get("tarjas", [])]
    # destaque nunca encavala com GC (Reel 16, 28/11): o que cairia sobre um GC entra logo depois dele
    _gcs = [(c["st"], c["st"] + c["e"] - c["s"]) for c in clips if c["tr"] == TR_GC and c.get("x") != "a" and c["st"] < fim_fala - 0.05] + ([JAN_GM[:2]] if JAN_GM else [])
    def _apos_gc(tt):
        for a, b in sorted(_gcs):
            if tt is not None and a - D_TARJA < tt < b:
                tt = round(b + 0.1, 3)
        return tt
    tarjas = [(txt, _apos_gc(tt), pop) for txt, tt, pop in tarjas]
    tarjas = [(txt, tt if tt is None or tt < fim_fala - 1 else None, pop) for txt, tt, pop in tarjas]
    janelas = []   # (início, fim) de cada destaque: a legenda sobe nesse trecho
    for txt, tt, pop in [x for x in tarjas if x[1] is not None]:
        prox = [x[1] for x in tarjas if x[1] is not None and x[1] > tt]
        DT = round(min(D_TARJA, (min(prox) if prox else 1e9) - tt - 0.05, fim_fala - tt), 3)   # tarja curta antes da seguinte: mesma trilha, sem sobrepor
        janelas.append((tt, tt + DT))
        if PINCEL:
            txt = quebra(txt, FT)
        larg = max(FT.getlength(l) for l in txt.split("\n")) if FT else len(txt) * 28
        tx = {"t": txt, "fonte": LEG["fonte"], "fam": LEG["fonte"], "peso": 900, "tam": T_TAM, "neg": True, "ita": False, "alin": "center", "esp": 0, "ent": 92, "cor": "#ffffff",
              "cOn": False, "cCor": "#000000", "cLarg": 6, "fOn": not PINCEL, "fCor": CFG["cor_tarja"], "fOp": 100, "fPad": 26, "fRaio": 44, "sOn": True, "sCor": "#000000", "sOp": 55, "sDist": 5, "sBlur": 12, "sAng": 90}
        clips.append({"tr": TR_TEXTO, "st": tt, "s": 0, "e": DT, "m": M_TX, "nome": txt.replace("\n", " "), "tx": tx, "p": {**PADRAO, "x": W / 2 if PINCEL else 578, "y": Y_TARJA}, "txa": {"in": {"p": "revelar", "d": 0.5, "un": "n", "sob": 0.45}, "out": {"p": "fade", "d": 0.3, "un": "n", "sob": 0.8}}})   # animação nativa de texto (regra 26/11)
        if PINCEL:    # azul desfocado vindo da borda de baixo, na própria trilha, abaixo da do texto; sem brasão
            p_pn, w_pn, h_pn = sombra_borda()
            m_pn = add("image", os.path.basename(p_pn), path=p_pn)
            clips.append({"tr": TR_SOMBRA, "st": tt, "s": 0, "e": DT, "m": m_pn, "p": {**PADRAO, "x": W / 2, "y": H - h_pn / 2},
                          "k": {"op": [{"t": 0, "v": 0, "i": "lin"}, {"t": 0.15, "v": 100, "i": "lin"}, {"t": DT - 0.2, "v": 100, "i": "lin"}, {"t": DT, "v": 0}]}})
        else:
            r_ = T_TAM / 52
            clips.append({"tr": TR_BRT, "st": tt, "s": 0, "e": DT, "m": M_BR, "p": {**PADRAO, "sc": round(8.6 * r_, 2), "x": round(578 - larg / 2 - 96 * r_, 1), "y": Y_TARJA},
                          "k": {"sc": [{"t": 0, "v": 0, "i": "ease"}, {"t": 0.22, "v": round(10 * r_, 2), "i": "ease"}, {"t": 0.36, "v": round(8.6 * r_, 2), "i": "lin"}, {"t": DT - 0.14, "v": round(8.6 * r_, 2), "i": "ease"}, {"t": DT, "v": 0}]}})
        if pop:
            clips.append({"tr": 2, "x": "a", "st": tt, "s": 0, "e": SONS["pop"][1], "m": SONS["pop"][0], "g": GANHO["pop"]})
    blocos = [m[5] for j, m in enumerate(mapa) if j and mapa[j - 1][0] != m[0]]

    def som(chave, tl, g):
        clips.append({"tr": 2, "x": "a", "st": round(max(tl, 0), 3), "s": 0, "e": SONS[chave][1], "m": SONS[chave][0], "g": g})
    meio = SONS["whoosh"][1] / 2
    if CFG.get("sons", True):
        for b_ in blocos:
            som("whoosh", b_ - meio, GANHO["whoosh"])
        som("whoosh", fim_fala - meio, GANHO["whoosh_fim"])
        som("impacto", fim_fala + 0.05, GANHO["impacto_fim"])
    chave_ = None
    if CFG.get("sons", True) and v.get("momento_chave", CFG.get("momento_chave")):    # por versão, se ela tiver o seu; frase que a versão não usa: sem impacto
        chave_ = quando(*v.get("momento_chave", CFG.get("momento_chave")))
        if chave_ is not None:
            som("impacto", chave_, GANHO["impacto"])
    # só no destaque grande (PINCEL): o azul cobre a faixa da legenda. Na tarja em pílula (y 1240) ela fica livre
    # embaixo e as duas convivem, como nos reels aprovados do Gordinhos (04 e 05, 12/11; o corte deixava um flash de 0,5 s)
    jan_gc = [(c["st"], c["st"] + c["e"] - c["s"], "gc") for c in clips
              if c["tr"] == TR_GC and c.get("x") != "a" and c["st"] < fim_fala - 0.05]
    # GC em MOGRT (entra depois, no app, por mogrt_inserir.py): a legenda já sobe na janela dele. "gc_mogrt": {"path", "em": [fonte, frase], "dur"}
    if JAN_GM:
        jan_gc.append(JAN_GM)
    if CFG.get("destaque_mogrt"):    # tarjas viram o MOGRT de destaque, no lugar do texto + sombra
        for a_, b_ in janelas:
            tx_ = next(c for c in clips if c["tr"] == TR_TEXTO and abs(c["st"] - a_) < 1e-3)
            MOGRTS.append({"path": CFG["destaque_mogrt"], "st": round(a_, 3), "dur": round(b_ - a_, 3), "campos": {"Texto": tx_["nome"]}, "caixa": CFG.get("destaque_caixa"), "seq": v["id"]})
            if not any(c.get("x") == "a" and c["tr"] == 2 and abs(c["st"] - a_) < 0.05 for c in clips):
                clips.append({"tr": 2, "x": "a", "st": round(a_, 3), "s": 0, "e": SONS["pop"][1], "m": SONS["pop"][0], "g": GANHO["pop"]})
        clips[:] = [c for c in clips if not (c["tr"] in (TR_TEXTO, TR_SOMBRA) and c.get("x") != "a" and any(abs(c["st"] - a_) < 1e-3 for a_, _ in janelas))]
    legs = _legenda_fora_das_caixas(legs, MOGRTS)
    for l_ in legs:   # tela dividida: legenda na linha do meio, longe do rosto (Pailer 30/11); py 42.2 = centro em y 960
        if any(min(l_["en"], b) - max(l_["st"], a) > 0.5 * (l_["en"] - l_["st"]) for a, b in DIVS):   # só a que fica a maior parte dentro (cobria rosto antes da cena, OP11)
            l_["estilo"] = {**l_.get("estilo", {}), "py": 42.2}
    legs = _afastar_legenda(legs, jan_gc + ([(a, b, "destaque") for a, b in janelas] if PINCEL else []))
    trans = CFG.get("apoio_transicoes")    # ex.: ["push", "chicote", "pop"]: 1 em cada 3 apoios entra com transição rápida
    if trans:
        for j, c in enumerate(sorted((c for c in clips if c["tr"] == 1 and c.get("x") == "v" and not c.get("div")), key=lambda c: c["st"])):
            if j % 3 == 2:
                c["tin"] = {"t": trans[(j // 3) % len(trans)], "d": 0.45, "speed": "fast", "dir": "r"}
    n_v = max(c["tr"] for c in clips if c.get("x") != "a") + 1
    seq = {"id": v["id"], "name": v["nome"], "clips": clips, "trilhas": {"v": [{} for _ in range(n_v)], "a": [{}, {}, {}]}, "texto": {"palavras": []}, "legendas": legs,
           "inPt": None, "outPt": None, "markers": [], "guias": [], "playhead": 0, "view": {"pps": 12, "x": 0}, "w": W, "h": H, "legEstilo": LEG}
    print(f"{v['nome']}: fala {fim_fala:.1f} s, total {fim:.1f} s, {sum(1 for c in clips if c['tr'] == 0)} cortes, {len(legs)} legendas")
    # sobreposições nativas (veOvtAdd) na entrada de cada b-roll e a cada troca do fundo da finalização
    tipos = CFG.get("ovt_tipos", [])
    ent = sorted([c["st"] for c in clips if c["tr"] == 1 and c.get("x") == "v"] + [round(fim_fala + i * dp_f, 3) for i in range(1, len(pecas_f))])
    ovt = [[tipos[j % len(tipos)], t] for j, t in enumerate(ent)] if tipos else []
    return seq, {"blocos": blocos, "fim_fala": fim_fala, "chave": chave_, "trans": CFG.get("transicoes_blocos", not ID), "ovt": ovt}


PORTAS_APP = [9222] + list(range(9333, 9341))
_JS_SOLTAR = r"""async p => {
  const norm = x => String(x || '').replaceAll('\\', '/').toLowerCase(), alvo = norm(p);
  const abas = typeof VEAP !== 'undefined' ? VEAP.abas : [];
  const a = abas.find(a => norm(a.path) === alvo), ativo = norm(VE.projectPath) === alvo;
  if (!a && !ativo) return 'livre';
  if ((a && a.dirty) || (ativo && VE.dirty)) return 'sujo';
  if (ativo && VE.exportRunning) return 'exportando';
  if (a) await veApFechar(a.id); else veCloseProject();
  return 'fechado'; }"""


def soltar_do_app(caminho):
    """2026-11-28 (Reel 16): regerei o .vknv com ele aberto no app; o app salvou a cópia velha da memória por cima
    e os b-rolls sumiram sem aviso. Antes de gravar: em cada Kanivete aberto, aba limpa com este arquivo é fechada;
    aba suja ou exportando = recusa (nunca sobrescrever o que o app vai regravar). Devolve as portas onde fechou."""
    import urllib.request
    from playwright.sync_api import sync_playwright
    fechou = []
    with sync_playwright() as pw:
        for porta in PORTAS_APP:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{porta}/json/version", timeout=1).read()
            except Exception:
                continue
            nav = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{porta}", timeout=8000)
            try:
                for pg in [p for c in nav.contexts for p in c.pages if "index.html" in p.url]:
                    if pg.evaluate("typeof VE") == "undefined":
                        continue
                    r = pg.evaluate(_JS_SOLTAR, caminho)
                    if r in ("sujo", "exportando"):
                        raise SystemExit(f"{caminho} está aberto no app {porta} ({r}): salve/feche a aba antes de regerar; não gravei nada")
                    if r == "fechado":
                        fechou.append(porta)
            finally:
                nav.close()
    return fechou


def abrir(porta, plano):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        nav = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{porta}")
        # o app pode ter duas páginas index.html; só a do editor tem VE (2026-11-06: abriu na outra e não fez nada)
        pg = [p for c in nav.contexts for p in c.pages if "index.html" in p.url and p.evaluate("typeof VE") != "undefined"][0]
        pg.set_default_timeout(0)
        if pg.evaluate("VE.dirty"):
            raise SystemExit("o app tem alterações sem salvar: não troquei de projeto")
        # mesmo arquivo já aberto (limpo): fecha e relê do disco; senão o app mostraria (e salvaria) a versão velha
        if pg.evaluate(_JS_SOLTAR, SAIDA) in ("sujo", "exportando"):
            raise SystemExit("a aba deste projeto tem alterações sem salvar: não reabri")
        pg.evaluate("p => abrirProjetoExterno(p)", SAIDA)
        pg.wait_for_function("p => VE.ready && (VE.projectPath || '').replace(/[\\\\/]/g, '/') === p.replace(/[\\\\/]/g, '/') && VE.clips.length > 5", arg=SAIDA)
        pg.wait_for_timeout(2500)
        print(pg.evaluate("""async pl => { const log = [], ids = VE.sequences.map(s => s.id), ativa = VE.activeSequence;
          for (const sid of ids) { const q = VE.sequences.find(s => s.id === sid), pp = pl[sid]; if (!pp) continue; veSeqAplicar(q);
            await veAgente('Transições: ' + q.name, () => {
              for (const c of VE.clips) for (const f of (c.fx || [])) { const d = {}; ((VE_FX[f.t] || {}).params || []).forEach(p => d[p.k] = p.def); f.v = { ...d, ...f.v }; }
              for (const [tp, t] of (pp.ovt || [])) veOvtAdd(tp, t, { d: 0.5 });
              if (pp.trans === false) return;
              for (const t of pp.blocos) veOvtAdd('zoomin', t, { d: 0.5, tr: 4 });
              if (pp.chave != null) veOvtAdd('flash', pp.chave, { d: 0.35, tr: 4 });
              veOvtAdd('zoomin', pp.fim_fala, { d: 0.5, tr: 4 }); });
            veSeqSalvarAtiva(); log.push([q.name, VE.clips.length]); }
          veSeqAplicar(VE.sequences.find(s => s.id === ativa)); veRelayout(); veRefresh(); await veSaveProject(false); return { log, dirty: VE.dirty }; }""", plano))
        nav.close()


if __name__ == "__main__":
    if os.path.exists(SAIDA) and "--abrir" not in sys.argv:
        raise SystemExit(f"já existe {SAIDA}: pode ter ajuste manual; use um nome novo ou edite em cima dele")
    plano_f = TRAB + "/plano_reel.json"
    if not os.path.exists(SAIDA):
        if "--sem-checar-app" not in sys.argv and (f := soltar_do_app(SAIDA)):
            print(f"  fechei a aba deste projeto no app {f} antes de gravar (evita o app regravar a versão velha)")
        seqs, plano = zip(*[versao(v) for v in CFG["versoes"]])
        plano = {s["id"]: p for s, p in zip(seqs, plano)}
        s0 = seqs[0]
        base = ARQ(CFG["video_base"])   # a taxa da timeline vem desta mídia: escolher uma com fps_timeline 30
        os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
        json.dump({"app": "KANIVETE", "video": base, "media": media, "bins": [], "m0": {"pasta": None}, "sequences": list(seqs), "activeSequence": s0["id"], "clips": s0["clips"],
                   "trilhas": s0["trilhas"], "texto": s0["texto"], "legendas": s0["legendas"], "legEstilo": LEG, "inPt": None, "outPt": None, "markers": [], "playhead": 0, "view": s0["view"],
                   "fps": FPS, "w": W, "h": H, "formato": "vknv", "versao": 1}, open(SAIDA, "w", encoding="utf-8"), ensure_ascii=False)
        json.dump(plano, open(plano_f, "w", encoding="utf-8"), ensure_ascii=False)
        print(SAIDA)
        if MOGRTS:    # inserir no app: py -3.13 tools/agente/mogrt_inserir.py <este .mogrts.json> --porta P
            json.dump(MOGRTS, open(os.path.splitext(SAIDA)[0] + ".mogrts.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            print(" MOGRTs a inserir:", [(os.path.basename(m["path"]), m["st"]) for m in MOGRTS])
    if "--abrir" in sys.argv:
        abrir(int(sys.argv[sys.argv.index("--abrir") + 1]), json.load(open(plano_f, encoding="utf-8")))

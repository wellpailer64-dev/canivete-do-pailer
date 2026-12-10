"""Conferência obrigatória do Método de Edição: aplica ao .vknv as regras que dá para medir.
    py -3.13 tools/agente/conferir_edicao.py projeto.vknv [--timeline "Nome"] [--render arquivo.mp4] [--sem-ouvir]
REPROVADO = corrigir antes de mostrar (inclui onda encostada na borda de corte de fala: checar_cortes.py). OUVIR = conferir com olho e ouvido.
Sai com código 1 se houver REPROVADO. Regras: Instructions/agente/metodo-edicao-video.md
"""
import argparse
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFont

sys.stdout.reconfigure(encoding="utf-8")
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
sys.path.insert(0, os.path.dirname(os.path.dirname(AQUI)))
from polir_montagem import conferir  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("projeto")
ap.add_argument("--timeline", default="")
ap.add_argument("--render", default="")
ap.add_argument("--sem-ouvir", action="store_true")
ap.add_argument("--forcar", action="store_true", help="reconferir mesmo sem o projeto ter mudado desde o último REPROVADO")
a = ap.parse_args()

# Um render ausente ou vazio nunca pode passar pela conferência do projeto.
if a.render and (not os.path.isfile(a.render) or os.path.getsize(a.render) == 0):
    print(f"REPROVADO: render ausente ou vazio: {a.render}; exporte e aguarde o término antes de conferir")
    sys.exit(1)

# Guarda anti-repetição (lição do harness, 2026-11-27): reconferir um projeto que não mudou desde o último REPROVADO só gasta chamada.
_ULTIMA = "D:/Kanivete/Cache/vigia_falhas/conferir_ultima.json"
_chave = os.path.abspath(a.projeto).lower() + "|" + a.timeline + "|" + str(a.sem_ouvir)
if a.render:
    _chave += "|" + os.path.abspath(a.render).lower() + "|" + str(os.stat(a.render).st_mtime_ns) + "|" + str(os.path.getsize(a.render))
try:
    _mem = json.load(open(_ULTIMA, encoding="utf-8"))
except Exception:
    _mem = {}
_mtime = os.path.getmtime(a.projeto)
if not a.forcar and _mem.get(_chave, {}).get("mtime") == _mtime and _mem[_chave].get("reprovados"):
    print(f"PARADO: o projeto não mudou desde a última conferência, que reprovou {_mem[_chave]['reprovados']} regra(s): "
          f"{', '.join(_mem[_chave]['regras'])}. Corrija e SALVE o projeto, depois confira de novo (ou use --forcar).")
    sys.exit(1)
d = json.load(open(a.projeto, encoding="utf-8"))
M = {m["id"]: m for m in d["media"] if m}
seqs = [s for s in d["sequences"] if not s.get("comp") and M.get(next((m["id"] for m in d["media"] if m and m.get("sequenceId") == s["id"]), None), {}).get("kind") == "timeline"]
if not seqs:   # timeline montada por script, sem o item de mídia dela: antes saía "sem reprovação" sem conferir nada
    seqs = [s for s in d["sequences"] if not s.get("comp")]
if a.timeline:
    seqs = [s for s in seqs if s["name"] == a.timeline]
ruins = 0


# regra -> conserto exato (ferramenta/API), impresso uma vez por regra reprovada
CONSERTOS = (
    ("legenda começa em minúscula", "tools/agente/polir_legendas.py projeto --aplicar (projeto fora do reel_fala); tools/agente/legenda_caixa.py (ou reel_fala.py já aplica) e regravar a legenda"),
    ("legenda", "estilo da legenda: sem caixa, sem maiúsculas, sombra opacidade 100 (metodo-edicao-video.md, seção Legenda)"),
    ("voz repetida", "tools/agente/fechar_emenda.py projeto TEMPO --aplicar"),
    ("mídia offline", "tools/agente/trocar_midia.py projeto \"nome antigo\" novo.mp4 --aplicar"),
    ("início de corte", "tools/agente/checar_cortes.py projeto --timeline NOME (ver a borda) e recuar/avançar o corte; fade cp 0,04 s"),
    ("fim de corte", "tools/agente/checar_cortes.py projeto --timeline NOME (ver a borda) e recuar/avançar o corte; fade cp 0,04 s"),
    ("voz desigual", "tools/agente/polir_legendas.py projeto --aplicar (projeto fora do reel_fala); igualar o ganho dos cortes (reel_fala.py nivela sozinho)"),
    ("legenda com buraco", "tools/agente/polir_legendas.py projeto --aplicar (projeto fora do reel_fala); nunca apagar legenda sob destaque/GC: subir com estilo.py (reel_fala._afastar_legenda; app sobe sozinho)"),
    ("legenda encavala no GC", "tools/agente/polir_legendas.py projeto --aplicar (projeto fora do reel_fala); subir a legenda no trecho do GC: estilo {py: 35} (reel_fala.PY_SOBE)"),
    ("buraco preto", "fechar o espaço (ripple) ou cobrir com B-roll; conferir por (tr,x)"),
    ("zoom no clipe", "tirar o movimento do clipe e usar camada de ajuste com zoom"),
    ("trilha dividida", "unir os clipes na mesma trilha sem sobreposição (par v/a pelo lk)"),
    ("volume", "normalizar para -14 a -16 LUFS (melhorar_audio / ganho da trilha)"),
    ("pico", "limitar o pico a -1 dB (limiter na trilha mestra)"),
    ("taxa", "câmera constante fica fora da inteira; só mudar com decisão do método"),
    ("texto passa da margem", "diminuir o texto ou quebrar a linha"),
    ("legenda encosta na borda", "quebrar a linha da legenda (safe zone)"),
    ("brasão cobre tarja", "mover o brasão para o x sugerido"),
    ("nada conferido", "passar --timeline com o nome certo ou montar a timeline no projeto"),
)
_regras = []


def relato(grau, regra, texto):
    global ruins
    ruins += grau == "REPROVADO"
    print(f"  {grau:10} {regra}: {texto}")
    if grau == "REPROVADO" and regra not in _regras:
        _regras.append(regra)
        c = max(((k, c) for k, c in CONSERTOS if regra.startswith(k)), key=lambda kc: len(kc[0]), default=(None, None))[1] or ("pessoas_repetidas.py: trocar um dos clipes" if "pessoa" in regra else "")
        if c:
            print(f"             conserto: {c}")


SONS = {}


def nivel(p, t0, t1):
    if p not in SONS:
        SONS[p] = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout, dtype=np.float32)
    x = SONS[p][int(t0 * 16000):int(t1 * 16000)]
    return float(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)) if len(x) else -99.0


def largura(txt, tam, peso=700):
    nome = f"FontsFree-Net-SFProDisplay-{'Black' if peso == 900 else 'Bold'}.ttf"
    for r in (r"C:/Windows/Fonts", os.path.expandvars(r"%USERPROFILE%/AppData/Local/Microsoft/Windows/Fonts")):
        if os.path.exists(os.path.join(r, nome)):
            return ImageFont.truetype(os.path.join(r, nome), round(tam)).getlength(txt)
    return len(txt) * tam * 0.5


def _fps_cameras():
    """Taxas reais dos vídeos de câmera do projeto (até 6 arquivos). Sequência na mesma taxa da câmera
    (ex.: 23,976 do CULTSP 09) não reprova: o Pailer acerta a taxa pela câmera (10/12/2026)."""
    out = set()
    for m in [m for m in d["media"] if m and m.get("kind") == "video" and m.get("path") and os.path.exists(m["path"])][:6]:
        r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", m["path"]],
                           capture_output=True, text=True).stdout.strip()
        try:
            n, q = r.split("/"); out.add(round(float(n) / float(q), 3))
        except (ValueError, ZeroDivisionError):
            pass
    return out


if d.get("fps") and min(abs(float(d["fps"]) - x) for x in (24, 25, 30, 50, 60)) > 0.001 and round(float(d["fps"]), 3) in _fps_cameras():
    relato("ok", "taxa", f"{float(d['fps']):.3f} = taxa da câmera")
elif not d.get("fps") or min(abs(float(d["fps"]) - x) for x in (24, 25, 30, 50, 60)) > 0.001:
    relato("OUVIR" if d.get("fps") and abs(float(d["fps"]) - 29.97) < 0.01 else "REPROVADO", "taxa", f"{d.get('fps')}: só câmera constante fica fora da inteira")
for q in seqs:
    print("##", q["name"])
    cs = q["clips"]
    kind = lambda c: M.get(c.get("m"), {}).get("kind")
    # cena 3D (c3d) é motion desenhado: mexer Posição/Escala nela é animação, não zoom em filmagem
    video = [c for c in cs if kind(c) == "video" and c.get("x") != "a" and not M.get(c.get("m"), {}).get("comp") and not M.get(c.get("m"), {}).get("c3d")]
    com_zoom = [c for c in video if any(p in (c.get("k") or {}) for p in ("sc", "x", "y", "sx", "sy"))]
    if com_zoom:
        relato("REPROVADO", "zoom no clipe", f"{len(com_zoom)} clipes com movimento no próprio vídeo, a começar em {com_zoom[0]['st']:.2f} s; usar camada de ajuste")
    fx_zoom = [c for c in cs if kind(c) == "ajuste" and any(f["t"] == "zoom" for f in c.get("fx", []))]
    print(f"  {'ok':10} camadas de zoom: {len(fx_zoom)}")
    glow = [c for c in cs if any(f["t"] == "mo_glow" and f.get("on") for f in c.get("fx", []) or [])]
    if glow:
        relato("OUVIR", "bloom", "ligado: só com pedido; conferir a pele")
    r = conferir(cs, list(M.values()))
    if r["pretos"]:
        relato("REPROVADO", "buraco preto", str(r["pretos"][:5]))
    if r["piscas"]:
        relato("OUVIR", "pisca de rosto", f"{r['piscas'][:5]} (tempo, duração): olhar")
    e = {**(d.get("legEstilo") or {}), **(q.get("legEstilo") or {})}
    legs = q.get("legendas") or []
    if legs:
        if e.get("fundo") == "caixa" or not e:
            relato("REPROVADO", "legenda", "com caixa ou sem estilo definido")
        if e.get("maiusc") or any(l["texto"].isupper() and len(l["texto"].split()) >= 2 and sum(ch.isalpha() for ch in l["texto"]) > 3 for l in legs):
            relato("REPROVADO", "legenda", "em maiúsculas")
        if e and not (e.get("sOn") and int(e.get("sOp", 0)) == 100):
            relato("REPROVADO", "legenda", "sombra precisa de opacidade 100")
        ls = sorted(legs, key=lambda l: l["st"])
        minusc = [l for i, l in enumerate(ls) if l["texto"][:1].islower() and (i == 0 or ls[i - 1]["texto"].rstrip()[-1:] in ".?!")]
        if minusc:
            relato("REPROVADO", "legenda começa em minúscula (início do vídeo ou depois de . ? !)", "; ".join(f"{l['st']:.1f} '{l['texto']}'" for l in minusc[:5]))
        bases = sorted(c["st"] for c in cs if c["tr"] == 0 and c.get("x") != "v")
        cruz = [l for l in legs for t in bases if l["st"] + 0.05 < t < l["en"] - 0.05]
        # troca de enquadramento no mesmo trecho da fonte não é troca de cena; só avisa
        if cruz:
            relato("OUVIR", "legenda atravessa corte", f"{len(cruz)}, a primeira em {cruz[0]['st']:.2f} s: '{cruz[0]['texto']}'")
        # 28/11 Reel 16: legenda sumia sob destaque/GC (buraco de ~3 s na fala) ou passava por cima do GC
        fim_fala = min([c["st"] for c in cs if "FINAL" in str(M.get(c.get("m"), {}).get("name", "")).upper()] or [1e9])
        buracos = [(round(a["en"], 2), round(b["st"], 2)) for a, b in zip(ls, ls[1:]) if b["st"] - a["en"] > 1.0 and b["st"] < fim_fala]
        if buracos:
            relato("REPROVADO", "legenda com buraco", f"{len(buracos)}: {buracos[:5]} (fala sem legenda > 1 s)")
        # horizontal: legenda embaixo do GC é o certo (Pailer 29/11); GC renderizado só conta no vertical
        vert_ = float(q.get("h") or d.get("h") or 1920) > float(q.get("w") or d.get("w") or 1080)
        gcs = [(c["st"], c["st"] + (c["e"] - c["s"]) / (c.get("v") or 1)) for c in cs if c.get("x") != "a" and c["st"] < fim_fala
               and ((vert_ and os.path.basename(str(M.get(c.get("m"), {}).get("name", ""))).upper().startswith("GC ")) or (c.get("tx") and str(c["tx"].get("t", "")).strip()))]
        encav = [l for l in legs if not (l.get("estilo") or {}).get("py") and any(l["st"] < b - 0.05 and l["en"] > a + 0.05 for a, b in gcs)]
        if encav:
            relato("REPROVADO", "legenda encavala no GC", f"{len(encav)}, a primeira em {encav[0]['st']:.2f} s: '{encav[0]['texto']}'")
        print(f"  {'ok':10} legendas: {len(legs)}")
    falta = [c for c in cs if M.get(c.get("m"), {}).get("path") and not os.path.isfile(M[c["m"]]["path"]) and not M[c["m"]].get("comp")]
    if falta:
        relato("REPROVADO", "mídia offline", M[falta[0]["m"]]["path"])
    # emenda em que a fonte volta no tempo repete voz ("moto motor", 2026-11-02). Conta só o trecho da fonte que se repete:
    # a lapela única de uma visita inteira vem em outra ordem no reel (frase de 3 min depois primeiro) sem repetir nada.
    base = sorted([c for c in cs if c["tr"] == 0 and c.get("x") != "v" and kind(c) == "video"], key=lambda c: c["st"])
    for x, y in zip(base, base[1:]):
        vez = min(x["e"], y["e"]) - max(x["s"], y["s"])
        if x["m"] == y["m"] and vez > 0.01:
            n = nivel(M[x["m"]]["path"], y["s"], x["e"])
            if n > -20:
                relato("REPROVADO" if vez >= 0.12 else "OUVIR", "voz repetida", f"{y['st']:.2f} s volta {vez:.2f} s com voz ({n:.0f} dB): tools/agente/fechar_emenda.py")
    # uma camada por função: dois elementos na mesma trilha ao mesmo tempo (sombra do destaque na trilha do logo,
    # Depoimentos Nov 2026-11-12: "gambiarra, não é edição bem feita")
    vis = [c for c in cs if c.get("x") != "a" and kind(c) not in ("audio", None)]
    for tr_ in sorted({c["tr"] for c in vis}):
        lst = sorted([c for c in vis if c["tr"] == tr_], key=lambda c: c["st"])
        for x, y in zip(lst, lst[1:]):
            if y["st"] < x["st"] + (x["e"] - x["s"]) / (x.get("v") or 1) - 0.01:   # velocidade conta (veLen)
                relato("REPROVADO", "trilha dividida", f"V{tr_ + 1}: '{x.get('nome') or os.path.basename(M[x['m']].get('path') or M[x['m']].get('name', ''))}' e "
                       f"'{y.get('nome') or os.path.basename(M[y['m']].get('path') or M[y['m']].get('name', ''))}' juntos em {y['st']:.2f} s; cada elemento na sua trilha")
                break
    # voz de quem está longe do celular fica baixa (alunas x instrutor, 2026-11-12): nível da fala por corte, com o ganho
    nv = []
    for c in base:
        p_ = M[c["m"]].get("path")
        if p_ and os.path.isfile(p_) and c["e"] - c["s"] > 0.8:
            nivel(p_, 0, 0)
            x_ = SONS[p_][int(c["s"] * 16000):int(c["e"] * 16000)]
            r_ = np.sqrt((x_[:len(x_) // 320 * 320].reshape(-1, 320) ** 2).mean(1))
            r_ = r_[r_ >= np.median(r_)]   # só a metade com voz
            nv.append((float(20 * np.log10(np.sqrt((r_ ** 2).mean()) + 1e-9)) + float(c.get("g", 0)), c["st"]))
    if len(nv) >= 3:
        ord_ = sorted(nv)
        lo, hi = ord_[len(ord_) // 10], ord_[-1 - len(ord_) // 10]
        txt_ = f"fala de {lo[0]:.1f} a {hi[0]:.1f} dB entre cortes (mais baixa em {lo[1]:.1f} s)"
        if hi[0] - lo[0] > 6:
            relato("REPROVADO", "voz desigual", txt_ + "; igualar o ganho dos cortes (reel_fala nivela sozinho)")
        else:
            print(f"  {'ok':10} voz: {txt_}")
    # legenda larga encosta na borda; brasão não cobre o texto da tarja
    # tam <= 10 é % da altura (vertical 1920); maior já é px. Limite = 81% da largura da sequência (880 de 1080)
    lado_ = float(q.get("w") or d.get("w") or 1080)
    tam = float(e.get("tam") or 3.5)
    tam = tam * float(q.get("h") or d.get("h") or 1920) / 100 if tam <= 10 else tam
    # legenda quebrada em linhas (\n) mede a linha mais larga, não o texto inteiro
    largas = [l for l in legs if max(largura(t, tam) for t in l["texto"].split("\n")) > lado_ * 880 / 1080]
    if largas:
        relato("REPROVADO", "legenda encosta na borda", "; ".join(f"{l['st']:.1f} '{l['texto']}'" for l in largas[:5]))
    for t_ in [c for c in cs if c.get("tx", {}).get("fOn")]:
        ini = t_["p"]["x"] - largura(t_["tx"]["t"], t_["tx"]["tam"], 900) / 2
        for b_ in [c for c in cs if kind(c) == "image" and c["tr"] != t_["tr"] and c["st"] < t_["st"] + 1 and c["st"] + c["e"] - c["s"] > t_["st"] and abs(c["p"]["y"] - t_["p"]["y"]) < 60]:
            with Image.open(M[b_["m"]]["path"]) as im:
                meio = im.width * b_["p"]["sc"] / 100 * 0.37
            if b_["p"]["x"] + meio > ini:
                relato("REPROVADO", "brasão cobre tarja", f"{t_['st']:.1f} '{t_['tx']['t']}': brasão em x {b_['p']['x']:.0f}, usar {ini - meio - 10:.0f}")
    # texto na tela (título, chamada) que passa da margem de 5% é cortado no celular, sem aviso do app
    lado = float(q.get("w") or d.get("w") or 1080)
    # com camada mãe (câmera de mundo, letreiro) a Posição é no espaço da mãe e o texto atravessa a borda de propósito
    for t_ in [c for c in cs if c.get("tx", {}).get("t") and not c.get("pai")]:
        esc = float(t_.get("p", {}).get("sc", 100)) / 100
        estreita = 0.72 if re.search(r"condensed|narrow|cond\b", str(t_["tx"].get("fam") or t_["tx"].get("fonte") or ""), re.I) else 1
        peso = int(t_["tx"].get("peso") or (900 if t_["tx"].get("neg") else 700))
        larg = max(largura(lin, float(t_["tx"].get("tam") or 60), 900 if peso >= 800 else 700) for lin in t_["tx"]["t"].split("\n")) * esc * estreita
        x = float(t_.get("p", {}).get("x", lado / 2))
        if x - larg / 2 < lado * 0.05 or x + larg / 2 > lado * 0.95:
            relato("REPROVADO", "texto passa da margem", f"{t_['st']:.1f} '{t_['tx']['t'][:30]}': {larg:.0f} px de {lado:.0f}; diminua ou quebre a linha")
    if not a.sem_ouvir:
        o = subprocess.run([sys.executable, os.path.join(AQUI, "checar_cortes.py"), a.projeto, "--timeline", q["name"]], capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
        # onda encostada na borda = palavra comida no início ou no fim (regra do Pailer, 2026-11-13): reprova, não é "ouvir"
        for lin in [x for x in o.splitlines() if " voz na borda " in x and "voz na borda nan" not in x]:
            relato("REPROVADO", "início de corte" if " início " in lin else "fim de corte", lin.strip())
# contagem (textos só com número): mesma pessoa em dois números reprova — ouvir não mostra quem é (Carlinhos 6/7, 2026-11-19)
for q in seqs:
    if sum(1 for c in (q.get("clips") or []) if str(c.get("tx", {}).get("t", "")).strip().isdigit()) >= 3:
        from pessoas_repetidas import conferir as _repetidas
        r_ = _repetidas(a.projeto, q["name"])
        for x in r_["repetidas"]:
            relato("REPROVADO", x["tipo"], f"números {', '.join(x['itens'])} ({', '.join(x['arquivos'])}): tools/agente/pessoas_repetidas.py")
        for x in r_["olhar"]:
            relato("OLHAR", x["tipo"], f"números {', '.join(x['itens'])}")
        if r_.get("folha"):
            relato("OLHAR", "folha de rostos", r_["folha"])
if a.render:
    print("## render", os.path.basename(a.render))
    medicao = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", a.render, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    som = medicao.stderr
    if medicao.returncode != 0:
        relato("REPROVADO", "render ilegível", "FFmpeg não conseguiu ler o arquivo; confira o log da exportação")
    i = re.findall(r"^\s+I:\s+(-?[\d.]+) LUFS", som, re.M)
    p = re.findall(r"^\s+Peak:\s+(-?[\d.]+) dBFS", som, re.M)
    if i and not -16.5 <= float(i[-1]) <= -13.5:
        relato("REPROVADO", "volume", f"{i[-1]} LUFS; alvo -14 a -16")
    if p and float(p[-1]) > -1:
        relato("REPROVADO", "pico", f"{p[-1]} dB; máximo -1")
    print(f"  {'medido':10} {i[-1] if i else '?'} LUFS, pico {p[-1] if p else '?'} dB")
if not seqs:
    relato("REPROVADO", "nada conferido", "nenhuma timeline achada" + (f" com o nome '{a.timeline}'" if a.timeline else ""))
print("RESULTADO:", f"REPROVADO ({ruins})" if ruins else "sem reprovação; ouça o que veio marcado")
try:
    os.makedirs(os.path.dirname(_ULTIMA), exist_ok=True)
    _mem[_chave] = {"mtime": _mtime, "reprovados": ruins, "regras": _regras}
    json.dump(_mem, open(_ULTIMA, "w", encoding="utf-8"), ensure_ascii=False)
except Exception:
    pass
sys.exit(1 if ruins else 0)

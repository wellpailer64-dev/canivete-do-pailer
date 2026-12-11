"""Conserta no .vknv o que o reel_fala já faz sozinho, para projeto montado por script próprio (podcast, entrevista).
Causa raiz 29/11 (Podcast EP1): builder próprio pulava legenda_caixa, _afastar_legenda e nivelar_voz.
    py -3.13 tools/agente/polir_legendas.py projeto.vknv [--aplicar] [--buraco 1.5] [--sem-voz]
Faz: 1) maiúscula no início do vídeo e depois de . ? !  2) fecha buraco de legenda <= --buraco s esticando a anterior
3) legenda sobre GC (mídia "GC ...", só vertical; horizontal fica embaixo) ou texto na tela sobe (estilo.py, igual ao app)  4) iguala a voz entre cortes
(ganho g por corte até o percentil 75, máx +9 dB; quem sobe ganha limiter). Sem --aplicar só mostra.
"""
import argparse, json, os, re, shutil, subprocess, sys
import numpy as np

sys.stdout.reconfigure(encoding="utf-8")
PY_SOBE = 32   # = VE_LEG_PY_SOBE do editor.js
SONS = {}


def som(p):
    if p not in SONS:
        SONS[p] = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                                               capture_output=True).stdout, dtype=np.float32)
    return SONS[p]


def nivel_fala(p, s, e):
    x = som(p)[int(s * 16000):int(e * 16000)]
    if len(x) < 6400:
        return None
    r = np.sqrt((x[:len(x) // 320 * 320].reshape(-1, 320) ** 2).mean(1))
    r = r[r >= np.median(r)]
    return float(20 * np.log10(np.sqrt((r ** 2).mean()) + 1e-9))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("projeto"); a.add_argument("--aplicar", action="store_true")
    a.add_argument("--buraco", type=float, default=1.5); a.add_argument("--sem-voz", action="store_true")
    o = a.parse_args()
    d = json.load(open(o.projeto, encoding="utf-8"))
    M = {m["id"]: m for m in d.get("media", [])} if isinstance(d.get("media"), list) else d.get("media", {})
    # o app e o conferir_edicao leem a sequência ativa; o topo do arquivo é espelho dela
    q = next((x for x in d.get("sequences", []) if x.get("id") == d.get("activeSequence")), d)
    cs, ls = q.get("clips", []), sorted(q.get("legendas", []), key=lambda l: l["st"])
    nome = lambda c: os.path.basename(str(M.get(c.get("m"), {}).get("name", "")))
    fim = lambda c: c["st"] + (c["e"] - c["s"]) / (c.get("v") or 1)
    n = {"maiúscula": 0, "buraco": 0, "sobe": 0, "voz": 0}
    for i, l in enumerate(ls):
        t = l["texto"]
        if t[:1].islower() and (i == 0 or ls[i - 1]["texto"].rstrip()[-1:] in ".?!"):
            l["texto"] = t[0].upper() + t[1:]; n["maiúscula"] += 1; print(f"  maiúscula {l['st']:.1f}: {l['texto']}")
    for x, y in zip(ls, ls[1:]):
        if 1.0 < y["st"] - x["en"] <= o.buraco:
            print(f"  buraco {x['en']:.2f}-{y['st']:.2f}: estica '{x['texto']}'"); x["en"] = round(y["st"] - 0.02, 3); n["buraco"] += 1
    # horizontal: legenda fica embaixo do GC (Pailer 29/11); só vertical sobe sobre GC
    vertical = float(q.get("h") or d.get("h") or 1920) > float(q.get("w") or d.get("w") or 1080)
    jan = [(c["st"], fim(c)) for c in cs if c.get("x") != "a" and not c.get("off")
           and ((vertical and nome(c).upper().startswith("GC ")) or (c.get("tx") and str(c["tx"].get("t", "")).strip()))]
    for l in ls:
        if (l.get("estilo") or {}).get("py") is None and any(l["st"] < b - 0.05 and l["en"] > a_ + 0.05 for a_, b in jan):
            l["estilo"] = {**(l.get("estilo") or {}), "py": PY_SOBE}; n["sobe"] += 1
    if not o.sem_voz:
        base = [c for c in cs if c["tr"] == 0 and c.get("x") != "v" and M.get(c.get("m"), {}).get("path")
                and os.path.isfile(M[c["m"]]["path"]) and not re.search(r"^GC |intro|outro|final|vinheta|abertura", (c.get("nome") or "") + " " + nome(c), re.I)]
        nv = [(c, nivel_fala(M[c["m"]]["path"], c["s"], c["e"])) for c in base]
        val = [v for _, v in nv if v is not None]
        if len(val) >= 3:
            alvo = float(np.percentile(val, 75))
            for k, (c, v) in enumerate(nv):
                if v is None:
                    continue
                g0 = float(c.get("g", 0)); g = round(g0 + max(-3.0, min(9.0, alvo - (v + g0))), 1)
                if abs(g - g0) >= 0.5:
                    c["g"] = g; n["voz"] += 1
                    if g > 0 and not any(f.get("t") == "limiter" for f in c.get("afx", [])):
                        c["afx"] = c.get("afx", []) + [{"id": f"limvoz{k}", "t": "limiter", "on": True, "v": {"ceil": -1, "boost": 0, "look": 3, "rel": 80, "link": 1}}]
    q["legendas"] = ls
    if q is not d:
        d["clips"], d["legendas"] = q["clips"], ls
    print("mudanças:", n)
    if o.aplicar and any(n.values()):
        bk = o.projeto[:-5] + ".antes_polir.vknv"
        if not os.path.exists(bk):
            shutil.copy2(o.projeto, bk)
        json.dump(d, open(o.projeto, "w", encoding="utf-8"), ensure_ascii=False)
        print("salvo; cópia anterior:", bk)


if __name__ == "__main__":
    main()

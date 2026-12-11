"""Estica (ou encurta) o FIM de um corte de fala e empurra tudo que vem depois (ripple): legendas, inserts, GC, música.
    py -3.13 tools/agente/esticar_corte.py projeto.vknv TEMPO_FIM_NA_TIMELINE DELTA [--aplicar]
TEMPO = onde o corte termina hoje na timeline (o checar_cortes imprime); DELTA em s (ex.: 0.52 = "sugerido - fim").
Clipes que atravessam o ponto (música, logo, camada de ajuste longa) só alongam. Cópia .antes_esticar.vknv.
Origem: Reel 16 (29/11), "UF|PE" comido; antes era script avulso."""
import argparse, json, shutil, sys
sys.stdout.reconfigure(encoding="utf-8")
a = argparse.ArgumentParser(); a.add_argument("projeto"); a.add_argument("tempo", type=float); a.add_argument("delta", type=float)
a.add_argument("--aplicar", action="store_true"); o = a.parse_args()
d = json.load(open(o.projeto, encoding="utf-8")); q = next((x for x in d.get("sequences", []) if x.get("id") == d.get("activeSequence")), d)
fim = lambda c: c["st"] + (c["e"] - c["s"]) / (c.get("v") or 1)
T, D = o.tempo, o.delta
alvo = [c for c in q["clips"] if c["tr"] == 0 and abs(fim(c) - T) < 0.05]
if not alvo: sys.exit(f"nenhum corte da trilha 0 termina em {T:.2f}s")
lk = {c.get("lk") for c in alvo if c.get("lk")}
par = [c for c in q["clips"] if c in alvo or (c.get("lk") in lk and abs(fim(c) - T) < 0.05)]
n = 0
for x in q["clips"]:
    v = x.get("v") or 1
    if x in par: x["e"] = round(x["e"] + D * v, 3)
    elif x["st"] >= T - 0.03: x["st"] = round(x["st"] + D, 3)
    elif fim(x) > T + 0.05: x["e"] = round(x["e"] + D * v, 3)
    else: continue
    n += 1
for l in q.get("legendas", []):
    if l["st"] >= T - 0.03: l["st"] = round(l["st"] + D, 3); l["en"] = round(l["en"] + D, 3)
    elif l["en"] >= T - 0.05: l["en"] = round(l["en"] + D, 3)
if q is not d: d["clips"], d["legendas"] = q["clips"], q.get("legendas", [])
print(f"corte(s) {len(par)} | itens mexidos {n} | delta {D:+.2f}s")
if o.aplicar:
    shutil.copy2(o.projeto, o.projeto[:-5] + ".antes_esticar.vknv")
    json.dump(d, open(o.projeto, "w", encoding="utf-8"), ensure_ascii=False); print("salvo")

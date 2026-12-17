"""Exportar pranchetas: camada solta (fora de prancheta) entra no PNG, como na tela; outra prancheta não.

    py -3.13 testes/teste_prancheta_export.py

Caso real (Confra, 17/12): a logo desfocada ficava solta embaixo da prancheta e sumia do PNG exportado.
Usa um documento de mentira só na memória (não mexe nos abertos). Sai com 1 se reprovar.
"""
import os
import sys
import time

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
from porta_agente import porta as _porta_agente  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

JS = """() => {
    const doc = { id: 990001, seq: 0, w: 300, h: 100, camadas: [] };
    const pixel = (cor, w, h, x) => { const c = ieCanvas(w, h), g = ieCtx(c); g.fillStyle = cor; g.fillRect(0, 0, w, h);
        return ieNovaCamada(doc, { c, x, y: 0 }); };
    const solta = pixel('#ff0000', 300, 100, 0);              // fundo solto, embaixo de tudo
    const A = ieNovaCamada(doc, { tipo: 'grupo', nome: 'A', filhos: [] });
    A.prancheta = { x: 0, y: 0, w: 100, h: 100, fundo: null };
    const B = ieNovaCamada(doc, { tipo: 'grupo', nome: 'B', filhos: [pixel('#0000ff', 300, 100, 0)] });
    B.prancheta = { x: 0, y: 0, w: 100, h: 100, fundo: null };  // sobreposta à A: não pode vazar
    doc.camadas.push(solta, A, B);
    const c = ieComporPrancheta(doc, A), px = ieCtx(c).getImageData(50, 50, 1, 1).data;
    return { w: c.width, h: c.height, px: Array.from(px) };
}"""

erros = []
with sync_playwright() as p:
    b = None
    for _ in range(30):
        try:
            b = p.chromium.connect_over_cdp(f"http://127.0.0.1:{_porta_agente(9333)}")
            break
        except Exception:
            time.sleep(1)
    pg = b.contexts[0].pages[0]
    pg.wait_for_function("typeof ieComporPrancheta === 'function'", timeout=20000)
    r = pg.evaluate(JS)
    print(r)
    if (r["w"], r["h"]) != (100, 100):
        erros.append("tamanho da prancheta")
    if r["px"][:3] != [255, 0, 0] or r["px"][3] != 255:
        erros.append("camada solta não entrou (ou outra prancheta vazou)")
for e in erros:
    print("  FALHOU", e)
print("REPROVADO" if erros else "APROVADO")
sys.exit(1 if erros else 0)

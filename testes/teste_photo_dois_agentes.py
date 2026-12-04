import sys, json
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
    pg = [pg for c in b.contexts for pg in c.pages if "index" in pg.url or pg.url.startswith("http")][0]
    pg.evaluate("switchTool('editor-imagem')"); pg.wait_for_timeout(1500)
    r = pg.evaluate("""async () => {
      const A = KNV.como('A'), B = KNV.como('B'), out = {};
      // intercalado: A e B criam e mexem ao mesmo tempo
      await Promise.all([A.novo('Flyer A', 400, 400), B.novo('Flyer B', 600, 300)]);
      await Promise.all([A.nova('camadaA1'), B.nova('camadaB1'), A.nova('camadaA2'), B.nova('camadaB2')]);
      const ca = await A.camadas(), cb = await B.camadas();
      out.A = ca.map(x=>x.nome); out.B = cb.map(x=>x.nome);
      out.docA = (await A.doc()).nome; out.docB = (await B.doc()).nome;
      IE.docs.find(d=>d.nome==='Flyer A').sujo = true;           // A tem alteração não salva
      await A.novo('Flyer A v2', 400, 400);                      // versão nova de A: v1 sai (arquivada), B intacta
      await new Promise(r=>setTimeout(r,2500));
      out.abas = KNV.abas().map(a=>a.nome+'|'+a.dono);
      out.camB_depois = (await B.camadas()).map(x=>x.nome);
      return out; }""")
    print(json.dumps(r, ensure_ascii=False, indent=1))

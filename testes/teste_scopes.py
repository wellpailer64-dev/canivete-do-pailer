"""Escopos do Vídeo: todos os modos desenham sem erro, estouro/preto contados, CIE e vetorscópio no lugar certo."""
import sys, unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
RAIZ = Path(__file__).resolve().parents[1]

JS = r'''()=>{
  const W=120,H=60,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,30,60);g.fillStyle='#000';g.fillRect(30,0,30,60);
  g.fillStyle='#f00';g.fillRect(60,0,30,60);g.fillStyle='#808080';g.fillRect(90,0,30,60);
  const img=g.getImageData(0,0,W,H),cv=document.createElement('canvas');cv.width=400;cv.height=300;const q=cv.getContext('2d');
  const ok={};for(const m of Object.keys(VE_SC_MODOS)){VE_SC_MODOS[m](q,img,400,300,1);ok[m]=true;}
  VESC.zoom=true;veScVetor(q,img,400,300,1);
  return {ok,clip:veScClip(img),red:veScXy(1,0,0),branco:veScXy(1,1,1)};}'''

class ScopesTest(unittest.TestCase):
    def test_modos(self):
        with sync_playwright() as pw:
            b = pw.chromium.launch(headless=True); p = b.new_page()
            p.set_content('<canvas id="ve-sc-cv"></canvas>')
            p.evaluate("window.$ve=id=>document.getElementById(id);window.veLsGet=()=>null;window.veLsSet=()=>{};window.veRaf=()=>0;window.VE={}")
            p.add_script_tag(path=str(RAIZ/'frontend/js/editor-scopes.js'))
            r = p.evaluate(JS); b.close()
        self.assertEqual(set(r['ok']), {'onda', 'parade', 'vetor', 'histo', 'cie', 'quad'})
        self.assertAlmostEqual(r['clip']['hi'], 50, delta=1)   # branco + vermelho puro
        self.assertAlmostEqual(r['clip']['lo'], 25, delta=1)
        self.assertAlmostEqual(r['red'][0], 0.64, delta=0.01); self.assertAlmostEqual(r['red'][1], 0.33, delta=0.01)
        self.assertAlmostEqual(r['branco'][0], 0.3127, delta=0.002)

if __name__ == '__main__':
    unittest.main()

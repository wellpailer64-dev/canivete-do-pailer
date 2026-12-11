"""Luz e Cor: Textura e Realces/Sombras locais — prévia WebGL × filtro real do ffmpeg, e comportamento (sem halo)."""
import base64, io, os, subprocess, sys, unittest
from pathlib import Path
RAIZ = Path(__file__).resolve().parents[1]
PASTA = Path('D:/Kanivete/Testes/lc_local'); PASTA.mkdir(parents=True, exist_ok=True)
for nome in ('TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA'):
    p = PASTA / nome.lower(); p.mkdir(exist_ok=True); os.environ[nome] = str(p)
sys.path.insert(0, str(RAIZ))
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', 'D:/Kanivete/Testes/playwright')
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np

W, H = 320, 192
JS_IMG = '''(ajustes)=>{
  const v=Object.assign(veLcDefaults(),ajustes),cv=document.createElement('canvas');cv.width=%d;cv.height=%d;
  const ctx=cv.getContext('2d'),im=ctx.createImageData(cv.width,cv.height);
  let s=12345;const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff;};
  for(let y=0;y<%d;y++)for(let x=0;x<%d;x++){const k=(y*%d+x)*4;
    // metade esquerda: céu claro com textura fina; direita: sombra com textura; faixa vertical de borda dura no meio
    const claro=x<%d;const base=claro?(215+25*Math.sin(y/40)):(40+10*Math.sin(y/30));
    const t=(rnd()-.5)*(claro?18:14);const g=Math.max(0,Math.min(255,base+t));
    im.data.set([g,g*0.95,g*0.9,255],k);}
  ctx.putImageData(im,0,0);
  const env={w:%d,h:%d,mw:%d,mh:%d,q:1};if(ajustes._T!=null){env.c={s:0,st:0};env.T=ajustes._T;}
  window.veSrcAt=(c,T)=>T;window.veTlAt=(c,t)=>t;window.veMediaSize=()=>({w:env.mw,h:env.mh});
  const out=veLcDraw({cv},v,env);
  if(!VELC.gl)throw Error('WebGL não inicializou');
  return {fonte:cv.toDataURL().split(',')[1],previa:out.cv.toDataURL().split(',')[1],fx:(()=>{const o=VE_FX.lc.exportar(v);const an=veLcMascaraAnim(env.c||{s:0,st:0},v);if(o.mask&&an)o.mask=an;return o;})()};
}''' % (W, H, H, W, W, W // 2, W, H, W, H)

# Nós em série: a saída de um Luz e Cor entra no próximo (como os nós seriais do DaVinci)
JS_NOS = JS_IMG.replace("(ajustes)=>{\n  const v=Object.assign(veLcDefaults(),ajustes),", "(lista)=>{\n  const ajustes={},v=null,").replace(
  "const out=veLcDraw({cv},v,env);", "let out={cv};for(const aj of lista)out=veLcDraw(out,Object.assign(veLcDefaults(),aj),env);").replace(
  "fx:(()=>{const o=VE_FX.lc.exportar(v);const an=veLcMascaraAnim(env.c||{s:0,st:0},v);if(o.mask&&an)o.mask=an;return o;})()",
  "fx:lista.map(aj=>VE_FX.lc.exportar(Object.assign(veLcDefaults(),aj)))")


class LocalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start(); cls.addClassCleanup(cls.pw.stop)
        cls.browser = cls.pw.chromium.launch(headless=True); cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.p = self.browser.new_page(); self.addCleanup(self.p.close)
        self.p.set_content('<div id="ve-lc-body"></div>')
        self.p.add_script_tag(path=str(RAIZ/'frontend/js/editor-fx.js'))
        self.p.add_script_tag(path=str(RAIZ/'frontend/js/editor-lc.js'))
        self.p.evaluate("window.$ve=id=>document.getElementById(id)")

    def rodar(self, n, ajustes):
        from Functions import video_cutter as vc
        from Functions.convertermp3 import ffmpeg_path
        r = self.p.evaluate(JS_IMG, ajustes)
        o, pv, sd = PASTA/f'fonte{n}.png', PASTA/f'previa{n}.png', PASTA/f'render{n}.png'
        o.write_bytes(base64.b64decode(r['fonte'])); pv.write_bytes(base64.b64decode(r['previa']))
        filtro = ','.join(vc._filtros_fx([{'t': 'lc', 'v': r['fx']}], W, H))
        T = ajustes.get('_T')
        if T is None:
            cmd = ['-i', str(o), '-vf', filtro, '-frames:v', '1']
        else:   # vídeo de 1 s a 10 q/s com a mesma imagem; o quadro do instante T
            cmd = ['-loop', '1', '-framerate', '10', '-t', '1', '-i', str(o), '-vf', filtro + f',select=eq(n\,{round(T * 10)})', '-frames:v', '1']
        proc = subprocess.run([ffmpeg_path(), '-v', 'error', '-y'] + cmd + [str(sd)], capture_output=True)
        self.assertEqual(proc.returncode, 0, proc.stderr.decode(errors='replace')[-800:])
        L = lambda q: np.asarray(Image.open(q).convert('RGB'), dtype=np.float32)
        return L(o), L(pv), L(sd)

    def confere(self, n, aj, tol_medio=1.2):
        f, a, b = self.rodar(n, aj)
        e = np.abs(a - b)
        print(f'caso {n} {list(aj)}: erro prévia×ffmpeg médio={e.mean():.3f} máx={e.max():.0f}')
        self.assertLess(float(e.mean()), tol_medio)
        return f, a

    def test_textura_realca_so_detalhe_fino(self):
        f, a = self.confere(0, {'tex': 60})
        # energia de alta frequência sobe; a média da região não muda
        hf = lambda im: np.abs(im[:, :, 1] - (im[:, :, 1] + np.roll(im[:, :, 1], 1, 0) + np.roll(im[:, :, 1], -1, 0)) / 3).mean()
        self.assertGreater(hf(a), hf(f) * 1.3)
        self.assertLess(abs(a[:, :100].mean() - f[:, :100].mean()), 2.0)
        f2, a2 = self.confere(1, {'tex': -80})
        self.assertLess(hf(a2), hf(f2) * 0.8)

    def test_recuperar_realces_desce_o_claro_sem_halo_na_sombra(self):
        f, a = self.confere(2, {'hrec': 80})
        self.assertLess(a[20:170, 20:140].mean(), f[20:170, 20:140].mean() - 20)      # céu claro desce
        # sombra ao lado da borda dura: o lado escuro longe da borda e perto dela mudam igual (sem halo)
        longe = a[20:170, 260:300].mean() - f[20:170, 260:300].mean()
        perto = a[20:170, 164:176].mean() - f[20:170, 164:176].mean()
        print('sombra: longe', round(float(longe), 2), 'perto da borda', round(float(perto), 2))
        self.assertLess(abs(perto - longe), 4.0)
        # lado claro: halo = a faixa colada na borda descer MENOS que o céu longe dela
        d_long = a[20:170, 20:60].mean() - f[20:170, 20:60].mean()
        d_borda = a[20:170, 150:158].mean() - f[20:170, 150:158].mean()
        print('céu: longe', round(float(d_long), 1), 'colado na borda', round(float(d_borda), 1))
        self.assertLess(d_borda - d_long, 10.0)
        # detalhe fino do céu preservado (alta frequência não some)
        hf = lambda im: np.abs(im[20:170, 20:140, 1] - (np.roll(im[:, :, 1], 1, 1) + np.roll(im[:, :, 1], -1, 1))[20:170, 20:140] / 2).mean()
        self.assertGreater(hf(a), hf(f) * 0.9)

    def test_abrir_sombras_sobe_o_escuro(self):
        f, a = self.confere(3, {'sabr': 80})
        self.assertGreater(a[20:170, 200:300].mean(), f[20:170, 200:300].mean() + 15)
        self.assertLess(abs(a[20:170, 20:140].mean() - f[20:170, 20:140].mean()), 6)   # claro quase intacto

    def test_combinado(self):
        self.confere(4, {'tex': 30, 'clar': 20, 'hrec': 40, 'sabr': 30, 'ct': 10})

    def test_neutro_nao_muda(self):
        r = self.p.evaluate(JS_IMG, {})
        self.assertEqual(r['previa'], r['fonte'])
        self.assertEqual([k for k in r['fx'] if k in ('tex', 'hrec', 'sabr') and r['fx'][k]], [])

    def cube(self, n=17):
        # look sintético: troca R e B, escurece o verde (assimétrico: erro de ordem R/G/B aparece)
        linhas = [f'TITLE "teste"', f'LUT_3D_SIZE {n}']
        for b in range(n):
            for g in range(n):
                for r in range(n):
                    linhas.append(f'{b/(n-1):.6f} {0.6*g/(n-1):.6f} {r/(n-1):.6f}')
        return chr(10).join(linhas)

    def test_lut_cube_importada_bate_com_ffmpeg_e_intensidade(self):
        cl = self.p.evaluate('t=>veLcCubeParse(t,"look.cube")', self.cube())
        self.assertEqual((cl['n'], cl['nome']), (17, 'look'))
        f, a = self.confere(6, {'cl': cl, 'lutm': 100})
        # R e B trocados, G a 60%
        self.assertLess(abs(a[:, :, 1].mean() - 0.6 * f[:, :, 1].mean()), 3)
        self.assertLess(abs(a[:, :, 0].mean() - f[:, :, 2].mean()), 3)
        f, m = self.confere(7, {'cl': cl, 'lutm': 50})
        self.assertLess(abs(m[:, :, 1].mean() - 0.8 * f[:, :, 1].mean()), 3)
        with self.assertRaises(Exception):
            self.p.evaluate('()=>veLcCubeParse("LUT_3D_SIZE 2\n0 0 0","x")')

    def test_gerenciamento_de_cor_log_para_rec709(self):
        # cartão cinza 18% em cada log vira cinza de Rec.709 Gamma 2.4 (0,18^(1/2,4) = 0,489), neutro
        cinza = {1: 420 / 1023, 2: 0.423, 3: 0.34342, 4: 0.391007, 5: 0.4882, 7: 363 / 1023}
        for cin, x in cinza.items():
            q = self.p.evaluate('([c,x])=>veLcCst(Object.assign(veLcDefaults(),{cin:c}))(x,x,x)', [cin, x])
            self.assertLess(max(abs(y - 0.489) for y in q), 0.02, (cin, q))
        # branco da câmera não estoura no DaVinci; sem mapeamento corta em 1
        alto = self.p.evaluate('()=>[2,0].map(t=>veLcCst(Object.assign(veLcDefaults(),{cin:1,ctm:t}))(0.85,0.85,0.85)[0])')
        self.assertLess(alto[0], 0.999); self.assertEqual(alto[1], 1)
        # prévia × exportação (LUT 3D) com S-Log3 e com V-Log + exposição
        self.confere(33, {'cin': 1})
        self.confere(34, {'cin': 2, 'cexp': 1, 'ctm': 1, 'cout': 1})

    def test_rodas_hdr_por_zona(self):
        f = '([a,x])=>veLcHdr(Object.assign(veLcDefaults(),a))(x,x,x)'
        # Sombra +1 EV: escuro sobe ~2x em linear, branco quase intacto
        esc = self.p.evaluate(f, [{'hzse': 1}, 0.1]); cla = self.p.evaluate(f, [{'hzse': 1}, 0.95])
        self.assertGreater(esc[0], 0.13); self.assertLess(abs(cla[0] - 0.95), 0.01)
        # Realce -1 EV: claro desce, escuro intacto
        cla = self.p.evaluate(f, [{'hzhe': -1}, 0.95]); esc = self.p.evaluate(f, [{'hzhe': -1}, 0.15])
        self.assertLess(cla[0], 0.85); self.assertLess(abs(esc[0] - 0.15), 0.005)
        # Luz quente: claro fica R > B; cinza continua neutro com zonas zeradas
        q = self.p.evaluate(f, [{'hzlt': 80}, 0.8]); self.assertGreater(q[0] - q[2], 0.03)
        self.assertIsNone(self.p.evaluate('()=>veLcHdr(veLcDefaults())'))
        self.confere(35, {'hzse': 0.8, 'hzht': -60, 'hzhe': -0.5, 'hzds': 40})

    def test_curva_sat_luz_escurece_cor_forte(self):
        f, a = self.rodar(8, {'hc': {'sl': [[0, 0.5], [0.5, 0.5], [1, 0.1]]}})[:2] if False else (None, None)
        r = self.p.evaluate('''()=>{const v=Object.assign(veLcDefaults(),{hc:{sl:[[0,0.5],[0.5,0.5],[1,0.1]]}});
          const L=veLcBuildLut(v,65),i=(r,g,b)=>((b*65+g)*65+r)*3;
          const sat=L[i(60,10,10)],cin=L[i(32,32,32)];return {sat:[L[i(60,10,10)],L[i(60,10,10)+1]],cin};}''')
        self.assertLess(r['sat'][0], 60/64 * 0.95)       # vermelho saturado escurece
        self.assertAlmostEqual(r['cin'], 32/64, delta=0.01)   # cinza intacto

    def test_mascara_circulo_e_retangulo_bate_com_ffmpeg(self):
        for n, aj in ((20, {'exp': 1, 'mk': 1, 'mkx': 30, 'mky': 50, 'mkw': 40, 'mkh': 60, 'mkf': 30}),
                      (21, {'exp': -1, 'sat': 0, 'mk': 2, 'mkx': 60, 'mky': 40, 'mkw': 50, 'mkh': 50, 'mkf': 10, 'mki': 1}),
                      (22, {'tex': 40, 'vig': 40, 'mk': 1, 'mkf': 100})):
            f, a = self.confere(n, aj)
        # caso 20: fora da forma (canto direito) intacto; centro da forma corrigido
        f, a, _ = self.rodar(20, {'exp': 1, 'mk': 1, 'mkx': 30, 'mky': 50, 'mkw': 40, 'mkh': 60, 'mkf': 30})
        self.assertLess(float(np.abs(a[:, int(W * .8):] - f[:, int(W * .8):]).mean()), 0.6)
        self.assertGreater(float((a[H // 2, int(W * .3)] - f[H // 2, int(W * .3)]).mean()), 5)
        # invertido (21): dentro intacto
        f, a, _ = self.rodar(21, {'exp': -1, 'sat': 0, 'mk': 2, 'mkx': 60, 'mky': 40, 'mkw': 50, 'mkh': 50, 'mkf': 10, 'mki': 1})
        self.assertLess(float(np.abs(a[int(H * .35):int(H * .45), int(W * .55):int(W * .65)] - f[int(H * .35):int(H * .45), int(W * .55):int(W * .65)]).mean()), 0.6)

    def test_janela_girada_e_rastreada_bate_com_ffmpeg(self):
        self.confere(23, {'exp': 1, 'mk': 2, 'mkx': 50, 'mky': 50, 'mkw': 40, 'mkh': 20, 'mkf': 5, 'mkr': 30})
        # rastro: o ponto anda 100 px para a direita, cresce 30% e gira 40° em 1 s (11 quadros rastreados)
        pts = [[i / 10, 100 + 10 * i, 96, 1 + 0.03 * i, 4 * i, 1] for i in range(11)]
        base = {'exp': 1.5, 'mk': 2, 'mkx': 100 / W * 100, 'mky': 50, 'mkw': 20, 'mkh': 20, 'mkf': 5,
                'mkt': {'ref': [100, 96, 1, 0], 'pts': pts}}
        for n, T in ((24, 0.0), (25, 0.5), (26, 0.9)):
            f, a = self.confere(n, dict(base, _T=T), tol_medio=1.5)
            # o centro da janela foi junto com o ponto (corrigido lá) e o lugar de partida ficou intacto depois
            cx = int(100 + 100 * T)
            self.assertGreater(float((a[H // 2, cx] - f[H // 2, cx]).mean()), 5, f'T={T}')
        self.assertLess(float(np.abs(a[H // 2 - 5:H // 2 + 5, 95:105] - f[H // 2 - 5:H // 2 + 5, 95:105]).mean()), 0.6)
        # eixo Zoom desligado: tamanho fica o da janela
        f, a = self.confere(27, dict(base, _T=0.9, mkt=dict(base['mkt'], e={'z': 0, 'r': 0})), tol_medio=1.5)


    def test_dois_nos_em_serie_batem_com_ffmpeg(self):
        from Functions import video_cutter as vc
        from Functions.convertermp3 import ffmpeg_path
        assert "let out={cv};" in JS_NOS
        casos = {28: [{'exp': 0.6}, {'con': 30, 'sat': 60}],
                 29: [{'tmp': 30}, {'mk': 1, 'mkx': 30, 'mky': 50, 'mkw': 30, 'mkh': 40, 'mkf': 20, 'exp': -1}]}
        for n, lista in casos.items():
            r = self.p.evaluate(JS_NOS, lista)
            o, pv, sd = PASTA/f'fonte{n}.png', PASTA/f'previa{n}.png', PASTA/f'render{n}.png'
            o.write_bytes(base64.b64decode(r['fonte'])); pv.write_bytes(base64.b64decode(r['previa']))
            filtro = ','.join(vc._filtros_fx([{'t': 'lc', 'v': x} for x in r['fx']], W, H))
            proc = subprocess.run([ffmpeg_path(), '-v', 'error', '-y', '-i', str(o), '-vf', filtro, '-frames:v', '1', str(sd)], capture_output=True)
            self.assertEqual(proc.returncode, 0, proc.stderr.decode(errors='replace')[-800:])
            L = lambda q: np.asarray(Image.open(q).convert('RGB'), dtype=np.float32)
            f, a, b = L(o), L(pv), L(sd)
            e = np.abs(a - b)
            print(f'caso {n} nós={len(lista)}: erro prévia×ffmpeg médio={e.mean():.3f} máx={e.max():.0f}')
            self.assertLess(float(e.mean()), 1.5)
            self.assertGreater(float(np.abs(a - f).mean()), 3)   # os nós mudaram a imagem


    def test_antes_depois_divisao_e_original(self):
        L = lambda s: np.asarray(Image.open(io.BytesIO(base64.b64decode(s))).convert('RGB'), dtype=np.float32)
        lista = [{'exp': 0.8}, {'sat': 30, 'tmp': 40}]
        r0 = self.p.evaluate(JS_NOS, lista); f, depois = L(r0['fonte']), L(r0['previa'])
        self.p.evaluate('()=>{VELC.cmp=1;VELC.cmpX=0.5}')
        dv = L(self.p.evaluate(JS_NOS, lista)['previa'])
        m = W // 2
        self.assertLess(float(np.abs(dv[:, :m - 2] - f[:, :m - 2]).mean()), 0.6)            # esquerda = original
        self.assertLess(float(np.abs(dv[:, m + 3:] - depois[:, m + 3:]).mean()), 0.6)       # direita = corrigida
        self.assertGreater(float(np.abs(depois[:, :m - 2] - f[:, :m - 2]).mean()), 3)
        self.p.evaluate('()=>{VELC.cmp=2}')
        org = L(self.p.evaluate(JS_NOS, lista)['previa'])
        self.assertLess(float(np.abs(org - f).mean()), 0.6)                                    # Original: sem correção
        self.p.evaluate('()=>{VELC.cmp=0}')

    def test_copiar_colar_grade_e_do_anterior(self):
        r = self.p.evaluate('''()=>{let n=0;window.veFxNewId=()=>'n'+(++n);window.vePushHistory=()=>{};window.veRefresh=()=>{};
          window.veIsAudio=()=>false;window.veLocked=()=>false;window.veToast=()=>{};
          const lc=(id,v)=>({id,t:'lc',on:true,v:Object.assign(veLcDefaults(),v)});
          const A={st:0,tr:0,fx:[lc('a1',{exp:1}),{id:'b',t:'blur',v:{}},lc('a2',{sat:50})]};
          const B={st:5,tr:0,fx:[{id:'z',t:'blur',v:{}},lc('x',{con:20})]}, C={st:9,tr:0,fx:[]};
          window.VE={clips:[A,B,C],sel:0};window.veSelLista=()=>[VE.clips[VE.sel]];
          veLcCopiarGrade();VE.sel=1;veLcColarGrade();
          const pb=B.fx.map(f=>f.t+':'+(f.v.exp||0)+':'+(f.v.sat));
          VE.sel=2;veLcDoAnterior();
          return {pb,ids:B.fx.map(f=>f.id),c:C.fx.map(f=>f.t+':'+f.v.exp),aIntacto:A.fx[0].v.exp,mesmoObj:B.fx[1]===A.fx[0]};}''')
        self.assertEqual(r['pb'], ['blur:0:undefined', 'lc:1:100', 'lc:0:50'])   # troca só os nós e mantém o blur
        self.assertNotIn('a1', r['ids']); self.assertFalse(r['mesmoObj'])        # cópias com ids novos
        self.assertEqual(r['c'], ['lc:1', 'lc:0'])                              # do anterior (B) na mesma faixa
        self.assertEqual(r['aIntacto'], 1)

    def test_qualificador_limita_o_no_bate_com_ffmpeg(self):
        base = {'qn': 1, 'qh': 25, 'qw': 60, 'qf': 30, 'qs0': 0, 'qs1': 100, 'ql0': 55, 'ql1': 100, 'exp': -1.2, 'temp': 40}
        f, a = self.confere(30, base)
        d = np.abs(a - f).mean(axis=2)
        self.assertGreater(float(d[:, :W // 2 - 8].mean()), 15)    # lado claro: qualificado, mudou
        self.assertLess(float(d[:, W // 2 + 8:].mean()), 1)         # lado escuro: fora da matte, intacto
        f, a = self.confere(31, {**base, 'qni': 1, 'qcb': 30, 'qcw': 20, 'qb': 40})
        d = np.abs(a - f).mean(axis=2)
        self.assertLess(float(d[:, :W // 2 - 30].mean()), 2)        # invertido: o claro fica
        self.assertGreater(float(d[:, W // 2 + 30:].mean()), 8)
        self.confere(32, {**base, 'qb': 25, 'mk': 1, 'mkx': 30, 'mky': 50, 'mkw': 40, 'mkh': 60, 'mkf': 30})

if __name__ == '__main__':
    unittest.main(verbosity=2)

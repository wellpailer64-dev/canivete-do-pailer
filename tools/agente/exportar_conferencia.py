"""Exporta uma timeline aberta para conferir e mede o resultado: taxa, LUFS, pico e quadros pretos.
    py -3.13 tools/agente/exportar_conferencia.py "Reels A" D:/Kanivete/Testes/x/render --nome teste_A [--porta 9333]
Não espera presa ao comando: dispara, acompanha e, se passar de --espera, diz que continua rodando (rodar de novo com --ver).
Comando longo: usar tarefas_soltas.py. Com muitas camadas de zoom com desfoque de movimento, 2:30 levou ~18 min.
"""
import sys as _sys_pa, os as _os_pa; _sys_pa.path.append(_os_pa.path.join(_os_pa.path.dirname(_os_pa.path.abspath(__file__)), '..')); from porta_agente import porta as _porta_agente  # porta viva (agente.json)
import argparse
import os
import re
import subprocess
import time

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("timeline")
ap.add_argument("pasta")
ap.add_argument("--nome", default="conferencia")
ap.add_argument("--porta", type=int, default=_porta_agente(9333))
ap.add_argument("--espera", type=int, default=1800)
ap.add_argument("--ver", action="store_true", help="não exporta: só acompanha a exportação em andamento")
ap.add_argument("--aceitar-cpu", action="store_true", help="não cancela se cair no processador (padrão: cancela e mostra o motivo)")
ap.add_argument("--sem-normalizar", action="store_true", help="só mede o volume (padrão: fora de -14/-16 LUFS normaliza o áudio)")
a = ap.parse_args()

DISPARA = """async ([nomeTl, pasta, nome]) => {
  const q = VE.sequences.find(s => s.name === nomeTl); if (!q) throw new Error('timeline não achada');
  if (VE.activeSequence !== q.id) veSeqAplicar(q);
  window.__ecFim = null;
  if (!window.__ecHook2) { const o = window.veOnExport; window.__ecHook2 = 1;
    window.veOnExport = ev => { let e = ev; if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) {} } if (e && e.done) window.__ecFim = e;
      const t = JSON.stringify(e || ''); if (!window.__ecCpu && t.indexOf('Processador ·') >= 0) window.__ecCpu = t; if (o) o(ev); }; }
  window.__ecCpu = null;
  if (typeof veCompProntas === 'function') await veCompProntas(() => {});
  if (typeof veOvtProntas === 'function') await veOvtProntas(null, null, true);
  // igual ao export do app: texto/forma/motion/3D dentro de Comp que "só organiza" também vira PNG (veTxPrecisaEm)
  VE._txPng = veTxPrecisaEm(VE.clips) ? await veMoNoTamanho('original', () => veTxPngs(null, VE.clips, false)) : new Map();
  const p = veExportPlan(true), lim = veMasterLim();
  window.pywebview.api.video_cutter_export(VE.path, p.base, 'mp4', 'medium', 'original', true, pasta, false, p.camadas, p.audio, p.dur,
    lim ? [...p.mix, { master: lim }] : p.mix, veTxExport(p.faixa), [VE.seqW, VE.seqH], { nome, blocos: false });
}"""

os.makedirs(a.pasta, exist_ok=True)   # sem a pasta o ffmpeg só diz "Error opening output", que parece codec
with sync_playwright() as pw:
    nav = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{a.porta}")
    pg = [p for c in nav.contexts for p in c.pages if "index.html" in p.url and p.evaluate("typeof VE") != "undefined"][0]   # duas index.html: só a do editor tem VE
    pg.set_default_timeout(0)
    if not a.ver:
        pg.evaluate(DISPARA, [a.timeline, a.pasta, a.nome])
    t0 = time.time()
    fim = None
    while time.time() - t0 < a.espera and not fim:
        pg.wait_for_timeout(5000)
        fim = pg.evaluate("window.__ecFim")
        cpu = None if a.aceitar_cpu else pg.evaluate("window.__ecCpu")
        if cpu and not fim:   # regra do Pailer: caiu no processador = parar, achar a causa, corrigir e exportar pela placa
            pg.evaluate("window.pywebview.api.video_cutter_cancel_export()")
            nav.close()
            raise SystemExit("ABORTADO: caiu no processador -> " + cpu[:300] + "\nmotivo completo: placa_motivo_ultimo.txt na pasta de dados do app")
    nav.close()
if not fim:
    raise SystemExit(f"continua exportando depois de {a.espera} s; acompanhe com --ver")
if not fim.get("success"):
    raise SystemExit(f"exportação falhou: {fim.get('error')}")
arq = fim["output_path"]
print(arq, "| pela placa" if fim.get("placa") else "| pela CPU")
sonda = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=r_frame_rate,width,height:format=duration", "-of", "csv=p=0", arq], capture_output=True, text=True).stdout
print("vídeo:", " ".join(sonda.split()))
from normalizar_volume import normalizar  # noqa: E402  (mesma pasta; EP1 29/11 saiu -20,7 LUFS)
normalizar(arq, so_medir=a.sem_normalizar)
pretos = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", arq, "-vf", "blackdetect=d=0.04:pix_th=0.04", "-an", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
print("quadros pretos:", pretos.count("black_start"))
if os.name == "nt":   # regra do Pailer: ao fim de toda exportação, mostrar a pasta; se já está aberta, só traz para a frente
    _sys_pa.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    from Functions.explorer_unico import abrir as _abrir_unico
    _abrir_unico(arq)

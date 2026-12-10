"""dumper_compressao.py — "Comprimir ao baixar" do GDRIVE DUMPER.

Enquanto o download corre, vigia a pasta de destino: cada vídeo que terminou de baixar (sem .partial e com
tamanho parado) é comprimido em H.265 na GPU (mesma receita usada nos brutos da Cult SP: hevc_nvenc p5 cq 26,
áudio copiado) e substitui o original no mesmo lugar. Ao fim devolve o relatório de espaço economizado.
"""
import os
import threading
import time

QUALIDADE = 26
SUFIXO_TMP = ".__kcomp.mp4"
IGNORAR = {".r3d", ".braw"}   # RAW de câmera: não mexe


def _fmt(mb):
    return f"{mb / 1024:.2f} GB" if mb >= 1024 else f"{mb:.0f} MB"


class CompressorDumper:
    def __init__(self, destino, log=None, stop_event=None):
        self.destino = destino
        self.log = log or (lambda m: None)
        self.stop = stop_event or threading.Event()
        self.vistos = {}        # caminho -> (tamanho, mtime) da última varredura
        self.feitos = set()
        self.orig_mb = self.final_mb = 0.0
        self.ok = self.mantidos = self.erros = 0
        self._fim_download = threading.Event()
        self._th = None

    # ── varredura ──
    def _candidatos(self, exigir_estavel=True):
        from Functions.compressor_video import EXTENSOES_VIDEO
        prontos = []
        for raiz, _, nomes in os.walk(self.destino):
            for n in nomes:
                c = os.path.join(raiz, n)
                ext = os.path.splitext(n)[1].lower()
                if (c in self.feitos or n.endswith(SUFIXO_TMP) or ".partial" in n.lower()
                        or ext not in EXTENSOES_VIDEO or ext in IGNORAR):
                    continue
                try:
                    st = os.stat(c)
                except OSError:
                    continue
                assin = (st.st_size, st.st_mtime)
                anterior = self.vistos.get(c)
                self.vistos[c] = assin
                if not exigir_estavel or (anterior == assin and time.time() - st.st_mtime > 3):
                    prontos.append(c)
        return sorted(prontos)

    def _comprimir(self, entrada):
        from Functions.compressor_video import comprimir_video
        self.feitos.add(entrada)
        base = os.path.splitext(entrada)[0]
        tmp = base + SUFIXO_TMP
        nome = os.path.basename(entrada)
        self.log(f"🗜️ Comprimindo {nome}…")
        try:
            r, orig, final = comprimir_video(entrada, tmp, qualidade_crf=QUALIDADE, usar_gpu=True,
                                             stop_event=self.stop)
        except Exception as e:
            r, orig, final = False, 0, 0
            self.log(f"⚠️ {nome}: {e}")
        if r is None:                       # já estava otimizado
            self.mantidos += 1
            self.orig_mb += orig
            self.final_mb += orig
            self.log(f"✔️ {nome} já estava leve — mantido.")
            return
        if not r or not os.path.exists(tmp):
            if os.path.exists(tmp):
                try: os.remove(tmp)
                except OSError: pass
            if not self.stop.is_set():
                self.erros += 1
                self.log(f"⚠️ {nome}: não deu para comprimir — original mantido.")
            return
        alvo = base + ".mp4"
        try:
            os.remove(entrada)
            if os.path.exists(alvo):        # ex.: video.mov e video.mp4 na mesma pasta
                alvo = base + "_comprimido.mp4"
            os.replace(tmp, alvo)
        except OSError as e:
            self.erros += 1
            self.log(f"⚠️ {nome}: não consegui substituir ({e}).")
            return
        self.feitos.add(alvo)
        self.ok += 1
        self.orig_mb += orig
        self.final_mb += final
        self.log(f"✅ {nome}: {_fmt(orig)} → {_fmt(final)}")

    # ── laço ──
    def _rodar(self):
        while not self.stop.is_set():
            fim = self._fim_download.is_set()
            lote = self._candidatos(exigir_estavel=not fim)
            for c in lote:
                if self.stop.is_set():
                    break
                self._comprimir(c)
            if fim and not lote:
                break
            if not lote:
                time.sleep(3)

    def iniciar(self):
        self._th = threading.Thread(target=self._rodar, daemon=True)
        self._th.start()

    def terminar(self):
        """Download acabou: comprime o que falta e espera."""
        self._fim_download.set()
        if self._th:
            self._th.join()

    def relatorio(self):
        econ = max(0.0, self.orig_mb - self.final_mb)
        pct = econ * 100 / self.orig_mb if self.orig_mb else 0
        partes = [f"🗜️ Compressão: {self.ok} vídeo(s) comprimido(s)"]
        if self.mantidos:
            partes.append(f"{self.mantidos} já leve(s)")
        if self.erros:
            partes.append(f"{self.erros} com erro (originais mantidos)")
        txt = ", ".join(partes) + "."
        if self.orig_mb:
            txt += f" Economia: {_fmt(econ)} ({pct:.0f}%), de {_fmt(self.orig_mb)} para {_fmt(self.final_mb)}."
        return txt

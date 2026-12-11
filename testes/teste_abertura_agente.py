"""Regressões de projeto errado e render inexistente; tudo isolado no D."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

RAIZ = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("abrir_teste", RAIZ / "tools/agente/abrir_teste.py")
abrir = importlib.util.module_from_spec(spec)
spec.loader.exec_module(abrir)


class AberturaAgente(unittest.TestCase):
    def test_arquivo_ausente_nao_consulta_nem_abre_app(self):
        with patch.object(abrir, "no_ar") as rede, patch.object(abrir.subprocess, "Popen") as app:
            with patch.object(sys, "argv", ["abrir_teste.py", "D:/Kanivete/Testes/inexistente274.vknv"]):
                self.assertEqual(abrir.main(), 2)
            rede.assert_not_called()
            app.assert_not_called()

    def test_mesmo_nome_em_outra_pasta_nao_confirma(self):
        with self.assertRaisesRegex(ValueError, "não carregou"):
            abrir.confirmar({"ready": True, "path": "D:/outro/teaser.vknv", "clipes": 32}, "D:/cliente/teaser.vknv", 32)

    def test_barras_e_caixa_nao_criam_falsa_divergencia(self):
        abrir.confirmar({"ready": True, "path": r"D:\Cliente\Teaser.vknv", "clipes": 32}, "d:/cliente/teaser.vknv", 32)

    def test_timeline_antiga_nao_confirma(self):
        with self.assertRaisesRegex(ValueError, "diverge"):
            abrir.confirmar({"ready": True, "path": "D:/teaser.vknv", "clipes": 30}, "D:/teaser.vknv", 32)

    def test_lobby_nao_confirma(self):
        with self.assertRaises(ValueError):
            abrir.confirmar({"ready": False, "path": "D:/teaser.vknv", "clipes": 32}, "D:/teaser.vknv", 32)

    def test_leitura_usa_timeline_ativa(self):
        with tempfile.TemporaryDirectory(dir="D:/Kanivete/Testes") as pasta:
            p = Path(pasta) / "teaser.vknv"
            p.write_text(json.dumps({"activeSequence": "s2", "clips": [1], "sequences": [{"id": "s2", "clips": [1, 2]}]}), encoding="utf-8")
            self.assertEqual(abrir.ler_projeto(p)[1], 2)

    def test_render_ausente_e_vazio_reprovam_antes_de_conferir(self):
        with tempfile.TemporaryDirectory(dir="D:/Kanivete/Testes") as pasta:
            render = Path(pasta) / "render.mp4"
            for vazio in (False, True):
                if vazio:
                    render.touch()
                r = subprocess.run([sys.executable, str(RAIZ / "tools/agente/conferir_edicao.py"),
                                    str(Path(pasta) / "projeto.vknv"), "--render", str(render)],
                                   capture_output=True, text=True, encoding="utf-8", timeout=15,
                                   env={**os.environ, "PYTHONUTF8": "1"})
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn("REPROVADO: render ausente ou vazio", r.stdout)
                self.assertNotIn("RESULTADO: sem reprovação", r.stdout)

    def test_render_corrompido_nao_passa_com_timeline_sem_reprovacoes(self):
        with tempfile.TemporaryDirectory(dir="D:/Kanivete/Testes") as pasta:
            render = Path(pasta) / "corrompido.mp4"
            render.write_bytes(b"isto nao e um video")
            projeto = Path(pasta) / "projeto.vknv"
            projeto.write_text(json.dumps({"fps": 30, "media": [], "sequences": [
                {"id": "s1", "name": "Timeline", "clips": []}]}), encoding="utf-8")
            r = subprocess.run([sys.executable, str(RAIZ / "tools/agente/conferir_edicao.py"),
                                str(projeto), "--render", str(render), "--sem-ouvir"],
                               capture_output=True, text=True, encoding="utf-8", timeout=15,
                               env={**os.environ, "PYTHONUTF8": "1"})
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("render ilegível", r.stdout)
            self.assertNotIn("RESULTADO: sem reprovação", r.stdout)


if __name__ == "__main__":
    unittest.main()

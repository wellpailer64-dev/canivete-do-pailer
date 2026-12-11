"""ChatGPT antes do FLUX: contrato da CLI e fallback, sem rede nem projetos abertos."""
import base64
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PIL import Image
from Functions import gerador_imagem as gerador


class PrioridadeGenerativo(unittest.TestCase):
    def test_cli_e_validacao(self):
        with tempfile.TemporaryDirectory(dir="D:/Kanivete/Testes") as pasta:
            imagem = os.path.join(pasta, "referencia.png")
            Image.new("RGB", (200, 300), "blue").save(imagem)
            with open(imagem, "rb") as f:
                png = base64.b64encode(f.read()).decode()
            spec = dict(motor="chatgpt", prompt="Complete o fundo", largura=200, altura=300,
                        init=png, mascara=png)
            proporcao = [200, 300]
            texto = [False]
            def cli(cmd, **kwargs):
                if "chatgpt" in cmd:
                    self.assertEqual(cmd[cmd.index("--onde") + 1], "kanicode")
                    anexos = cmd[cmd.index("--nome") + 1].split(";")
                    self.assertEqual(len(anexos), 2)
                    self.assertTrue(all(os.path.isfile(p) for p in anexos))
                    saida = os.path.join(pasta, "gerada.png")
                    Image.new("RGB", tuple(proporcao), "blue").save(saida)
                    return subprocess.CompletedProcess(cmd, 0, "texto" if texto[0] else "imagem: " + saida, "")
                self.assertIn("concluir", cmd)
                return subprocess.CompletedProcess(cmd, 0, "", "")
            with patch.object(gerador, "_cache_dir", return_value=pasta), \
                    patch.object(gerador.subprocess, "run", side_effect=cli), \
                    patch.object(gerador, "_gerar", side_effect=AssertionError("Chamou IA local")):
                r = gerador.gerar(spec)
                self.assertTrue(r["success"], r)
                self.assertEqual(r["motor"], "chatgpt")
                proporcao[:] = [300, 200]
                self.assertFalse(gerador.gerar(spec)["success"])
                texto[0] = True
                self.assertFalse(gerador.gerar(spec)["success"])

    def test_ordem_fallback_e_cancelamento(self):
        caminho = Path(__file__).resolve().parents[1] / "frontend/js/imagem-atalhos.js"
        fonte = caminho.read_text(encoding="utf-8")
        inicio = fonte.index("async function ieGerarArea(")
        fim = fonte.index("async function ieGerarArea1(", inicio)
        js = "const assert = require('node:assert/strict'); const IE={}; function ieToast(){}; const ieT=x=>x;\n"
        js += fonte[inicio:fim]
        js += """
        let chamadas=[],respostas=[],pronto=0;
        async function ieGeradorPronto(){pronto++;return true;}
        async function ieGerarArea1(...args){chamadas.push(args[10]||'klein');
            const r=respostas.shift();IE._genErro=r?.erro||'';return r?.ok?{ok:true}:null;}
        async function rodar(lista){chamadas=[];pronto=0;respostas=lista;return await ieGerarArea({}, {}, {}, 'teste');}
        (async()=>{
            assert.ok(await rodar([{ok:true}]));assert.deepEqual(chamadas,['chatgpt']);assert.equal(pronto,0);
            assert.ok(await rodar([{erro:'sem imagem'},{ok:true}]));assert.deepEqual(chamadas,['chatgpt','klein']);
            assert.ok(await rodar([{erro:'sem login'},{erro:'memory'},{ok:true}]));
            assert.deepEqual(chamadas,['chatgpt','klein','klein']);
            assert.equal(await rodar([{erro:'cancelado'}]),null);assert.deepEqual(chamadas,['chatgpt']);
            assert.equal(await rodar([{erro:'sem imagem'},{erro:'falha real'}]),null);
            assert.deepEqual(chamadas,['chatgpt','klein']);
        })().catch(e=>{console.error(e);process.exitCode=1;});
        """
        r = subprocess.run(["node", "-e", js], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)


if __name__ == "__main__":
    unittest.main()

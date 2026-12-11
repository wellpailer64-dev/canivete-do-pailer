"""Trecho pesado (várias camadas 4K) com a placa já meio ocupada: o bloco mínimo usa margem x1,8 em vez de
recusar a placa e cair inteiro no processador (CULTSP Campinas, 2026-12-09)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from Functions import export_placa as ep

GB = 1024 ** 3
ep.memoria_placa = lambda: 8 * GB
ep.memoria_em_uso = lambda: 4.6 * GB
# cada bloco pesa 1,2 GB estimado: x2,6 = 3,1 (não cabe nos 2,76 livres); x1,8 = 2,2 (cabe)
ep.memoria_estimada = lambda seg, lay, path: 1.2 * GB if lay else 0
lay = [{"tipo": "video", "st": 0.0, "dur": 3.0, "path": "x", "kf": {}}]
ep._no_bloco = lambda c, a: c
r = ep._blocos(lay, 3.0, 30.0, "x")
assert r, "bloco mínimo deveria ir para a placa com margem x1,8"
ep.memoria_estimada = lambda seg, lay, path: 2.0 * GB if lay else 0
assert ep._blocos(lay, 3.0, 30.0, "x") is None, "acima da margem x1,8 continua recusando"
print("OK teste_placa_blocos_margem")

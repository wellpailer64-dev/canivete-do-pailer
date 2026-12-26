"""Empacota cada app da suíte (frontend/apps/<id>) em app-<id>.zip + apps.json (sha256, tamanho, versão).
Uso (CI e local): py -3.13 tools/empacotar_apps.py [saida]   (padrão: dist_apps)"""
import hashlib
import json
import os
import sys
import zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main(saida):
    os.makedirs(saida, exist_ok=True)
    fonte = os.path.join(RAIZ, "frontend", "apps")
    cat = {"apps": {}}
    for aid in sorted(os.listdir(fonte)):
        pasta = os.path.join(fonte, aid)
        with open(os.path.join(pasta, "app.json"), encoding="utf-8") as f:
            m = json.load(f)
        nome = f"app-{aid}.zip"
        caminho = os.path.join(saida, nome)
        with zipfile.ZipFile(caminho, "w", zipfile.ZIP_DEFLATED) as z:
            for base, _, arqs in os.walk(pasta):
                for a in sorted(arqs):
                    p = os.path.join(base, a)
                    z.write(p, os.path.relpath(p, pasta).replace("\\", "/"))
        dados = open(caminho, "rb").read()
        cat["apps"][aid] = {"arquivo": nome, "versao": m.get("versao", ""), "tamanho": len(dados),
                            "sha256": hashlib.sha256(dados).hexdigest()}
        print(nome, len(dados))
    with open(os.path.join(saida, "apps.json"), "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, "dist_apps"))

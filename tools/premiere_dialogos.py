"""Caixas de diálogo do Premiere (erro, aviso, confirmação): ler e clicar via UI Automation do Windows.
    py -3.13 tools/premiere_dialogos.py listar            -> JSON: [{titulo, textos, botoes}]
    py -3.13 tools/premiere_dialogos.py clicar "Yes" [--titulo "Scratch"]
    py -3.13 tools/premiere_dialogos.py aguardar [--segundos 30]   -> espera surgir uma caixa e lista
Não mexe nos painéis: só em janelas-filhas do tipo diálogo (com texto e botão, fora dos painéis do Premiere).
"""
import argparse, json, sys, time
import psutil
from pywinauto import Desktop

PAINEL = {"Close", "Panel options menu", "Toggle Viewer Lock", "UI_PictureButton", "Fechar", "Minimizar", "Restaurar", "Maximizar"}


def _premiere():
    for w in Desktop(backend="uia").windows():
        try:
            if "premiere" in psutil.Process(w.element_info.process_id).name().lower():
                yield w
        except Exception:
            pass


def _caixas():
    out = []
    for top in _premiere():
        grupos = {}
        for d in top.descendants():
            if d.element_info.control_type not in ("Button", "Text"):
                continue
            try:
                pai = d.parent(); avo = pai.parent()
            except Exception:
                continue
            if avo is not None and avo.window_text() == "UI_MessageBox":
                grupos.setdefault(pai.element_info.runtime_id, (pai, []))[1].append(d)
        for w, filhos in grupos.values():
            btn = [c for c in filhos if c.element_info.control_type == "Button" and c.window_text() and c.window_text() not in PAINEL]
            txt = [c.window_text() for c in filhos if c.element_info.control_type == "Text" and c.window_text()]
            if btn and txt:
                out.append({"titulo": txt[0], "textos": txt[1:], "botoes": [b.window_text() for b in btn], "_w": w, "_b": btn})
    return out


def _publico(cs):
    return [{k: v for k, v in c.items() if not k.startswith("_")} for c in cs]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["listar", "clicar", "aguardar"])
    ap.add_argument("botao", nargs="?")
    ap.add_argument("--titulo", default="")
    ap.add_argument("--segundos", type=float, default=30)
    a = ap.parse_args()
    if a.cmd == "listar":
        print(json.dumps(_publico(_caixas()), ensure_ascii=False, indent=1)); return 0
    if a.cmd == "aguardar":
        fim = time.time() + a.segundos
        while time.time() < fim:
            cs = _caixas()
            if cs:
                print(json.dumps(_publico(cs), ensure_ascii=False, indent=1)); return 0
            time.sleep(0.5)
        print("[]"); return 124
    cs = [c for c in _caixas() if a.titulo.lower() in (c["titulo"] + " " + " ".join(c["textos"])).lower()]
    for c in cs:
        for b in c["_b"]:
            if b.window_text().lower() == (a.botao or "").lower():
                try:
                    b.invoke()
                except Exception:
                    b.click_input()
                print(json.dumps({"ok": True, "caixa": c["titulo"], "botao": b.window_text()}, ensure_ascii=False)); return 0
    print(json.dumps({"ok": False, "erro": "botão não achado", "caixas": _publico(cs)}, ensure_ascii=False)); return 1


if __name__ == "__main__":
    sys.exit(main())

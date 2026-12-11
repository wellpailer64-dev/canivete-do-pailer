"""Abre uma pasta no Explorer SEM duplicar: se já há janela (ou aba) mostrando a pasta, traz ela para a frente."""
import os
import subprocess

_PS = ("$s=New-Object -ComObject Shell.Application;"
       "foreach($w in $s.Windows()){try{$p=$w.Document.Folder.Self.Path;if($p){'P|'+$p+'|'+$w.HWND}}catch{}}")


def _norm(p):
    return os.path.normcase(os.path.normpath(os.path.abspath(p))).rstrip("\\")


def trazer_se_aberta(pasta):
    """True se alguma janela do Explorer já mostra a pasta (e a traz para a frente)."""
    if os.name != "nt":
        return False
    try:
        alvo = _norm(pasta)
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", _PS],
                           capture_output=True, text=True, timeout=8, creationflags=0x08000000)
        for linha in (r.stdout or "").splitlines():
            partes = linha.strip().split("|")
            if len(partes) == 3 and _norm(partes[1]) == alvo:
                try:
                    import ctypes
                    u = ctypes.WinDLL("user32", use_last_error=True)
                    h = int(partes[2])
                    if u.IsIconic(h):
                        u.ShowWindow(h, 9)
                    u.keybd_event(0x12, 0, 0, 0)
                    u.keybd_event(0x12, 0, 2, 0)
                    u.SetForegroundWindow(h)
                except Exception:
                    pass
                return True
    except Exception:
        pass
    return False


def abrir(caminho, selecionar=True):
    """Abre a pasta do caminho (ou do arquivo, selecionando-o) só se ainda não estiver aberta."""
    if not caminho or not os.path.exists(caminho):
        return False
    pasta = caminho if os.path.isdir(caminho) else os.path.dirname(os.path.abspath(caminho))
    if trazer_se_aberta(pasta):
        return True
    if os.path.isfile(caminho) and selecionar:
        subprocess.Popen(["explorer", "/select,", os.path.normpath(caminho)])
    else:
        os.startfile(pasta)
    return True

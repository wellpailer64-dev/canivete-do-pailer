"""Confere o volume (LUFS) de um vídeo pronto e, fora do alvo, normaliza só o áudio (2 passadas, vídeo copiado).
    py -3.13 tools/agente/normalizar_volume.py video.mp4 [--alvo -15] [--faixa 14 16] [--pico -1.5] [--so-medir]
Substitui o arquivo no lugar (temporário + troca). Origem: EP1 podcast 29/11 saiu -20,7 LUFS e foi corrigido à mão.
Retorno: 0 dentro/corrigido, 1 erro. Chamado no fim do exportar_conferencia.py."""
import argparse, json, os, re, subprocess, sys
sys.stdout.reconfigure(encoding="utf-8")


def medir(arq):
    s = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", arq, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    i = re.findall(r"^\s+I:\s+(-?[\d.]+) LUFS", s, re.M); p = re.findall(r"^\s+Peak:\s+(-?[\d.]+) dBFS", s, re.M)
    return (float(i[-1]) if i else None), (float(p[-1]) if p else None)


def normalizar(arq, alvo=-15.0, faixa=(14, 16), pico=-1.5, so_medir=False):
    i, p = medir(arq)
    if i is None:
        print("volume: sem áudio"); return 0
    print(f"volume: {i:.1f} LUFS, pico {p:.1f} dBFS (alvo -{faixa[0]} a -{faixa[1]})")
    if -faixa[1] <= i <= -faixa[0] and p <= -0.9 or so_medir:
        return 0
    f = f"loudnorm=I={alvo}:TP={pico}:LRA=11"
    s = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", arq, "-vn", "-af", f + ":print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    m = json.loads(s[s.rindex("{"):s.rindex("}") + 1])
    f2 = (f + f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
          f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    tmp = os.path.splitext(arq)[0] + ".normvol" + os.path.splitext(arq)[1]
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", arq, "-map", "0", "-c", "copy", "-c:a", "aac", "-b:a", "256k",
                        "-ar", "48000", "-af", f2, "-movflags", "+faststart", tmp])
    if r.returncode or not os.path.exists(tmp):
        print("volume: falhou ao normalizar"); return 1
    i2, p2 = medir(tmp)
    os.replace(tmp, arq)
    print(f"volume corrigido: {i2:.1f} LUFS, pico {p2:.1f} dBFS"); return 0


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("video"); a.add_argument("--alvo", type=float, default=-15.0)
    a.add_argument("--faixa", type=float, nargs=2, default=[14, 16]); a.add_argument("--pico", type=float, default=-1.5)
    a.add_argument("--so-medir", action="store_true"); o = a.parse_args()
    sys.exit(normalizar(o.video, o.alvo, tuple(o.faixa), o.pico, o.so_medir))

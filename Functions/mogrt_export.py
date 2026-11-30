"""Exportar MOGRT (Motion Graphics Template) a partir de camadas do Vídeo Kanivete.

O JS (frontend/js/editor-mogrt-export.js) monta um `spec` (camadas já em pixels/segundos da Comp, quadros-chave
já amostrados) e chama `exportar(spec, saida)`. Aqui:
  1. py-aep cria um .aep (shape/imagem/texto, quadros-chave, Gráficos essenciais);
  2. empacota project.aegraphic (zip: .aep + (Footage)/...) e definition.json (campos do Gráficos essenciais);
  3. grava o .mogrt (zip). Abre no Premiere Pro e no After Effects (authorApp = aefx, como o do After).

Spec:
  nome, w, h, fps, dur, thumb (PNG em base64, opcional)
  camadas (de baixo para cima): { uid, nome, tipo: 'cor'|'imagem'|'texto', ini, fim, off,
      p: { x, y, sx, sy (escala em %), rot, op (0-100), ax, ay (âncora, só texto/imagem) },
      k: { x:[{t,v,i,b}], y, esc:[{t,v:[X,Y]}], rot, op },       (t em segundos da Comp)
      cor '#rrggbb' (cor), arquivo (imagem), w,h (imagem),
      texto: { t, fonte (nome PostScript ou família), tam, alin, cor, esp, ent } }
  campos: [ { uid, prop: 'texto'|'cor'|'x'|'y'|'escala'|'rot'|'op'|'midia', nome } ]
  Extras por camada (opcionais; feitos para funcionar no Premiere/After):
      p.ax/p.ay também em forma/imagem (âncora livre); forma.pos [x,y] (posição do retângulo/elipse no grupo)
      texto.caps (tudo maiúsculo, continua ao editar no Premiere)
      sliders: [{nome, v, k:[{t,v,i}]}]      Slider Control animado (as expressões leem effect(nome)('Slider'))
      expr: {x, y, pos, esc, rot, op, tam, pos_forma}   expressões do After (tam/pos_forma = do retângulo/elipse)
      pai: uid da camada mãe (posição da filha no espaço da mãe)
      matte: {uid, tipo: 'alfa'|'alfa_inv'|'luma'|'luma_inv'} (fosco de trilha; a camada fosco some sozinha)
"""
from __future__ import annotations

import base64
import copy
import json
import os
import re
import tempfile
import shutil
import uuid
import zipfile

_AQUI = os.path.dirname(os.path.abspath(__file__))
_MODELO = os.path.join(_AQUI, "mogrt_modelo.json")
_TICKS = 254016000000          # ticks por segundo do Premiere

# tipo do controlador no .aep (py_aep) → (type em clientControls, capPropType em capsuleparams)
_TIPO_DEF = {1: (1, 2), 2: (2, 1), 4: (4, 3), 6: (6, 0), 14: (14, 11)}


def _hex(cor: str, padrao=(1.0, 1.0, 1.0)):
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", (cor or "").strip())
    if not m:
        return list(padrao)
    h = m.group(1)
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def _loc(s: str) -> dict:
    return {"strDB": [{"localeString": "en_US", "str": s}]}


# ── fontes: nome do editor (família/peso) → nome PostScript (o After/Premiere procura por ele) ──
_FONTES = None
_ARQ_FONTE: dict = {}   # nome PostScript → arquivo da fonte (vai junto do .mogrt)


def _indice_fontes():
    global _FONTES
    if _FONTES is not None:
        return _FONTES
    _FONTES = {}
    try:
        from fontTools.ttLib import TTFont, TTCollection
    except Exception:
        return _FONTES
    arquivos = []
    for pasta in (os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts"),
                  os.path.join(os.environ.get("USERPROFILE", ""), "AppData", "Local", "Microsoft", "Windows", "Fonts")):
        if os.path.isdir(pasta):
            arquivos += [os.path.join(pasta, n) for n in os.listdir(pasta)]
    try:        # pelo registro: acha as fontes do usuário mesmo com LOCALAPPDATA trocado (app de teste)
        import winreg
        for raiz in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            with winreg.OpenKey(raiz, r"Software\Microsoft\Windows NT\CurrentVersion\Fonts") as k:
                for i in range(winreg.QueryInfoKey(k)[1]):
                    v = winreg.EnumValue(k, i)[1]
                    if isinstance(v, str) and os.path.isabs(v):
                        arquivos.append(v)
    except OSError:
        pass
    for caminho in dict.fromkeys(arquivos):
        nome = os.path.basename(caminho)
        if True:
            if not nome.lower().endswith((".ttf", ".otf", ".ttc")):
                continue
            try:
                fontes = TTCollection(caminho).fonts if nome.lower().endswith(".ttc") else [TTFont(caminho, lazy=True)]
                for f in fontes:
                    n = f["name"]
                    ps = n.getDebugName(6)
                    fam = n.getDebugName(16) or n.getDebugName(1)
                    sub = n.getDebugName(17) or n.getDebugName(2)
                    comp = n.getDebugName(4)
                    for chave in (ps, comp, f"{fam} {sub}", fam if (sub or "").lower() in ("regular", "") else None):
                        if chave:
                            _FONTES.setdefault(re.sub(r"[\s_-]+", "", chave).lower(), ps)
                    if ps:
                        _ARQ_FONTE.setdefault(ps, caminho)
            except Exception:
                continue
    return _FONTES


_PESOS = {100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold",
          800: "ExtraBold", 900: "Black"}


def nome_postscript(fonte: str, peso=None, italico=False) -> str:
    """'Montserrat' + peso 800 → 'Montserrat-ExtraBold'. Sem achar, devolve o nome recebido."""
    if not fonte:
        return "ArialMT"
    idx = _indice_fontes()
    cand = []
    try:
        nome_peso = _PESOS.get(int(round(float(peso) / 100.0)) * 100) if peso else None
    except (TypeError, ValueError):
        nome_peso = str(peso) if peso else None
    if nome_peso:
        if italico:
            cand.append(f"{fonte} {nome_peso} Italic")
        cand.append(f"{fonte} {nome_peso}")
    cand.append(fonte)
    for c in cand:
        ps = idx.get(re.sub(r"[\s_-]+", "", c).lower())
        if ps:
            return ps
    return fonte.replace(" ", "-")


# ── tradução de interpolação do editor → AE ──
def _aplicar_chaves(prop, chaves, escala=1.0, multi=False, dims=3, pad=100.0):
    """Quadros-chave {t, v, i, b} (v número, ou lista se multi) na propriedade `prop` (py_aep)."""
    from py_aep import KeyframeEase, KeyframeInterpolationType as KIT
    if not chaves:
        return
    for q in chaves:
        v = q["v"]
        if multi:
            v = [float(x) for x in v] + [pad] * (dims - len(v))
        else:
            v = float(v) * escala
        prop.set_value_at_time(float(q["t"]), v)
    ks = prop.keyframes
    for j, q in enumerate(chaves):
        a = ks[j]
        prox = chaves[j + 1] if j + 1 < len(chaves) else None
        ant = chaves[j - 1] if j > 0 else None
        # saída do quadro j: vale o tipo do quadro j; entrada: o tipo do quadro anterior
        tipo_s = q.get("i", "lin") if prox else "lin"
        tipo_e = ant.get("i", "lin") if ant else "lin"
        n = dims if multi else 1

        def deltas(v1, v0):
            """variação por dimensão (uma só se não for multi)"""
            if multi:
                return [(float(x) - float(y)) for x, y in zip(list(v1) + [pad] * dims, list(v0) + [pad] * dims)][:dims]
            return [(float(v1) - float(v0)) * escala]

        def ease(frac_vel, infl, dv, dt):
            # velocidade de cada dimensão = (inclinação da Bézier) × variação da dimensão ÷ duração
            return [KeyframeEase(float(frac_vel) * d / dt if dt > 0 else 0.0, max(0.1, min(100.0, float(infl)))) for d in dv]

        if tipo_s == "hold":
            a.out_interpolation_type = KIT.HOLD
        elif tipo_s == "bez" and q.get("b") and prox:
            x1, y1 = q["b"][0], q["b"][1]
            dt = float(prox["t"]) - float(q["t"])
            a.out_interpolation_type = KIT.BEZIER
            a.out_temporal_ease = ease(y1 / x1 if x1 > 1e-4 else 0.0, x1 * 100, deltas(prox["v"], q["v"]), dt)
        else:
            a.out_interpolation_type = KIT.LINEAR
        if tipo_e == "hold":
            a.in_interpolation_type = KIT.HOLD
        elif tipo_e == "bez" and ant.get("b"):
            x2, y2 = ant["b"][2], ant["b"][3]
            dt = float(q["t"]) - float(ant["t"])
            a.in_interpolation_type = KIT.BEZIER
            a.in_temporal_ease = ease((1 - y2) / (1 - x2) if (1 - x2) > 1e-4 else 0.0, (1 - x2) * 100, deltas(q["v"], ant["v"]), dt)
        else:
            a.in_interpolation_type = KIT.LINEAR


def _dist(a, b):
    return max(abs(float(x) - float(y)) for x, y in zip(a, b))


def _descobrir_controles(campos, camadas_ae):
    return {(c["uid"], c["prop"]): c for c in campos or []}


def exportar(spec: dict, saida: str) -> dict:
    import py_aep
    from py_aep import ImportOptions, ParagraphJustification as PJ

    avisos: list[str] = []
    W, H = int(spec["w"]), int(spec["h"])
    fps = float(spec.get("fps") or 30)
    dur = float(spec["dur"])
    nome = (spec.get("nome") or "MOGRT").strip()
    # Versão mais antiga possível: o arquivo carimbado na versão N só abre no After/Premiere N em diante
    # (o padrão do py_aep é 26 = só Premiere 2026). 22 = Premiere 2022; fosco de trilha exige 23.
    usa_matte = any(c.get("matte") for c in spec.get("camadas", []))
    versao = str(spec.get("versao_ae") or ("23.0x1" if usa_matte else "22.0x1"))
    app = py_aep.new(versao)
    proj = app.project
    comp = proj.root_folder.add_comp(nome, W, H, 1.0, dur, fps)
    campos = {(c["uid"], c["prop"]): c for c in spec.get("campos", [])}
    controles: list[tuple] = []     # (controller, tipo_valor, valor, extra)
    arquivos: dict[str, str] = {}   # caminho original → nome dentro de (Footage)
    fontes_usadas: list[str] = []
    ext_usadas: set[str] = set()
    footage_cache: dict[str, object] = {}
    # o .aep precisa apontar para (Footage)/ ao lado dele (é o que o Premiere procura dentro do .mogrt),
    # então a imagem é copiada para lá ANTES de importar; senão vira "mídia offline" em outro PC
    tmp = tempfile.mkdtemp(prefix="kv_mogrt_")
    pasta_ae = os.path.join(tmp, "ae")
    pasta_ft = os.path.join(pasta_ae, "(Footage)")
    os.makedirs(pasta_ft, exist_ok=True)

    def expor(prop, c, chave, valor_def, tipo_esperado=None):
        """Expõe `prop` no Gráficos essenciais se o campo foi pedido; devolve o controlador (ou None)."""
        cam = campos.get((c["uid"], chave))
        if not cam:
            return None
        n0 = len(comp.motion_graphics_controllers)
        ok = prop.add_to_motion_graphics_template_as(comp, cam.get("nome") or chave)
        if not ok or len(comp.motion_graphics_controllers) == n0:
            avisos.append(f"{c.get('nome')}: campo '{chave}' não pôde ser exposto")
            return None
        ctl = comp.motion_graphics_controllers[-1]
        controles.append((ctl, valor_def, cam))
        return ctl

    def efeito_slider(lay, nome_fx, valor):
        fx = lay.property("ADBE Effect Parade").add_property("ADBE Slider Control")
        fx.name = nome_fx
        sl = fx.property("ADBE Slider Control-0001")
        sl.value = float(valor)
        sl._kv_fx_nome = nome_fx
        return sl

    por_uid: dict[str, object] = {}
    geos: dict[str, object] = {}
    for c in spec["camadas"]:
        tipo = c["tipo"]
        p = c.get("p", {})
        k = c.get("k", {})
        W_, H_ = W, H
        if tipo == "cor":
            lay = comp.add_shape()
            g = lay.property("ADBE Root Vectors Group").add_property("ADBE Vector Group")
            cont = g.property("ADBE Vectors Group")
            ret = cont.add_property("ADBE Vector Shape - Rect")
            ret.property("ADBE Vector Rect Size").value = [float(c.get("w") or W_), float(c.get("h") or H_)]
            fill = cont.add_property("ADBE Vector Graphic - Fill")
            cor_prop = fill.property("ADBE Vector Fill Color")
            cor_prop.value = _hex(c.get("cor")) + [1.0]
            expor(cor_prop, c, "cor", _hex(c.get("cor")) + [1.0])
            if p.get("ax") or p.get("ay"):
                lay.transform.anchor_point.value = [float(p.get("ax", 0)), float(p.get("ay", 0)), 0.0]
        elif tipo == "forma":
            f = c["forma"]
            lay = comp.add_shape()
            g = lay.property("ADBE Root Vectors Group").add_property("ADBE Vector Group")
            cont = g.property("ADBE Vectors Group")
            elipse = f.get("t") == "elipse"
            geo = cont.add_property("ADBE Vector Shape - Ellipse" if elipse else "ADBE Vector Shape - Rect")
            tam = geo.property("ADBE Vector Ellipse Size" if elipse else "ADBE Vector Rect Size")
            tam.value = [max(1.0, float(f.get("w") or 1)), max(1.0, float(f.get("h") or 1))]
            if not elipse and f.get("raio"):
                geo.property("ADBE Vector Rect Roundness").value = float(f["raio"])
            if f.get("pos"):
                geo.property("ADBE Vector Ellipse Position" if elipse else "ADBE Vector Rect Position").value = [float(v) for v in f["pos"]][:2]
            geos[c["uid"]] = (geo, elipse)
            if f.get("contorno"):
                st = cont.add_property("ADBE Vector Graphic - Stroke")
                st.property("ADBE Vector Stroke Color").value = _hex(f.get("cCor"), (0, 0, 0)) + [1.0]
                st.property("ADBE Vector Stroke Width").value = float(f.get("cLarg") or 1)
            if f.get("preencher", True):
                fill = cont.add_property("ADBE Vector Graphic - Fill")
                cor_prop = fill.property("ADBE Vector Fill Color")
                cor_prop.value = _hex(f.get("cor")) + [1.0]
                expor(cor_prop, c, "cor", _hex(f.get("cor")) + [1.0])
            if k.get("tam"):
                _aplicar_chaves(tam, k["tam"], multi=True, dims=2, pad=1.0)
        elif tipo == "imagem":
            arq = c["arquivo"]
            if arq not in footage_cache:
                if not os.path.isfile(arq):
                    avisos.append(f"{c.get('nome')}: imagem não encontrada")
                    continue
                base = os.path.basename(arq)
                n = 1
                while os.path.exists(os.path.join(pasta_ft, base)):
                    raiz, ext = os.path.splitext(os.path.basename(arq)); n += 1; base = f"{raiz}_{n}{ext}"
                local = os.path.join(pasta_ft, base)
                shutil.copy2(arq, local)
                footage_cache[arq] = proj.import_file(ImportOptions(local))
                arquivos[arq] = base
                ext_usadas.add(os.path.splitext(base)[1].lower())
            lay = comp.add(footage_cache[arq], dur)
            w, h = float(c.get("w") or 0), float(c.get("h") or 0)
            if w and h:
                lay.transform.anchor_point.value = [w / 2, h / 2, 0.0]
            if (c["uid"], "midia") in campos:
                cam = campos[(c["uid"], "midia")]
                n0 = len(comp.motion_graphics_controllers)
                try:
                    lay.add_to_motion_graphics_template_as(comp, cam.get("nome") or "Mídia")
                    if len(comp.motion_graphics_controllers) > n0:
                        controles.append((comp.motion_graphics_controllers[-1], None, cam))
                except Exception as e:      # noqa: BLE001
                    avisos.append(f"{c.get('nome')}: substituir mídia não pôde ser exposto ({e})")
        elif tipo == "texto":
            t = c["texto"]
            lay = comp.add_text(t.get("t", ""))
            td = lay.property("ADBE Text Properties").property("ADBE Text Document")
            d = td.value
            ps = nome_postscript(t.get("fonte"), t.get("peso"), bool(t.get("ita")))
            d.font = ps
            fontes_usadas.append(ps)
            d.font_size = float(t.get("tam") or 50)
            d.fill_color = _hex(t.get("cor"))
            d.justification = {"left": PJ.LEFT_JUSTIFY, "right": PJ.RIGHT_JUSTIFY}.get(t.get("alin"), PJ.CENTER_JUSTIFY)
            ct = t.get("contorno")
            if ct and ct.get("larg"):
                d.apply_stroke = True
                d.stroke_color = _hex(ct.get("cor"), (0, 0, 0))
                d.stroke_width = float(ct["larg"])
            if t.get("ent") and "\n" in (t.get("t") or ""):
                try:
                    d.auto_leading = False
                    d.leading = float(t.get("tam") or 50) * float(t["ent"]) / 100
                except Exception:      # noqa: BLE001
                    avisos.append(f"{c.get('nome')}: entrelinha não aplicada")
            if t.get("esp"):
                d.tracking = int(round(float(t["esp"])))
            td.value = d
            if t.get("caps"):
                try:
                    from py_aep import FontCapsOption
                    d = td.value
                    d.font_caps_option = FontCapsOption.FONT_ALL_CAPS
                    td.value = d
                except Exception as e:      # noqa: BLE001
                    avisos.append(f"{c.get('nome')}: tudo maiúsculo não aplicado ({e})")
            lay.transform.anchor_point.value = [float(p.get("ax", 0)), float(p.get("ay", 0)), 0.0]
            expor(td, c, "texto", None)
        else:
            avisos.append(f"{c.get('nome')}: tipo '{tipo}' ainda não vai para o MOGRT")
            continue

        lay.name = c.get("nome") or lay.name
        por_uid[c["uid"]] = lay
        if tipo in ("forma", "imagem") and "ax" in p:
            lay.transform.anchor_point.value = [float(p.get("ax", 0)), float(p.get("ay", 0)), 0.0]
        tr = lay.transform
        # posição separada: X e Y independentes (campos X/Y viram sliders)
        ex0 = c.get("expr") or {}
        if ex0.get("pos"):
            # posição inteira por expressão ([x, y]): o Premiere ignora expressão em X/Y separados
            tr.position.value = [float(p.get("x", W / 2)), float(p.get("y", H / 2)), 0.0]
            tr.position.expression = ex0["pos"]
            px = py_ = None
        else:
            tr.position.dimensions_separated = True
            px, py_ = tr.property("ADBE Position_0"), tr.property("ADBE Position_1")
            px.value = float(p.get("x", W / 2)) if not k.get("x") else px.value
            py_.value = float(p.get("y", H / 2)) if not k.get("y") else py_.value
        tr.scale.value = [float(p.get("sx", 100)), float(p.get("sy", 100)), 100.0] if not k.get("esc") else tr.scale.value
        if not k.get("rot"):
            tr.rotation.value = float(p.get("rot", 0))
        if not k.get("op"):
            tr.opacity.value = float(p.get("op", 100))
        if px is not None:
            _aplicar_chaves(px, k.get("x"))
            _aplicar_chaves(py_, k.get("y"))
        _aplicar_chaves(tr.scale, k.get("esc"), multi=True)
        _aplicar_chaves(tr.rotation, k.get("rot"))
        _aplicar_chaves(tr.opacity, k.get("op"))
        for sd in c.get("sliders") or []:
            sl = efeito_slider(lay, sd["nome"], sd.get("v", 0))
            _aplicar_chaves(sl, sd.get("k"))
        ex = c.get("expr") or {}
        for chave, prop in (("x", px), ("y", py_), ("esc", tr.scale), ("rot", tr.rotation), ("op", tr.opacity)):
            if ex.get(chave) and prop is not None:
                prop.expression = ex[chave]
        if c["uid"] in geos and (ex.get("tam") or ex.get("pos_forma")):
            geo, eli = geos[c["uid"]]
            if ex.get("tam"):
                geo.property("ADBE Vector Ellipse Size" if eli else "ADBE Vector Rect Size").expression = ex["tam"]
            if ex.get("pos_forma"):
                geo.property("ADBE Vector Ellipse Position" if eli else "ADBE Vector Rect Position").expression = ex["pos_forma"]
        lay.in_point = float(c.get("ini", 0))
        lay.out_point = float(c.get("fim", dur))
        if c.get("off"):
            lay.enabled = False

        # campos numéricos: direto se parado; se animado, um Slider Control (deslocamento/multiplicador) + expressão
        for chave, prop, base, rotulo in (("x", px, p.get("x", W / 2), "x"), ("y", py_, p.get("y", H / 2), "y"),
                                          ("rot", tr.rotation, p.get("rot", 0), "rot"), ("op", tr.opacity, p.get("op", 100), "op")):
            if (c["uid"], chave) not in campos:
                continue
            if not k.get(chave):
                expor(prop, c, chave, float(base))
            else:
                sl = efeito_slider(lay, f"{campos[(c['uid'], chave)].get('nome') or chave}", 100 if chave == "op" else 0)
                nm = sl._kv_fx_nome.replace("'", "\\'")
                prop.expression = (f"value * effect('{nm}')('Slider') / 100" if chave == "op"
                                   else f"value + effect('{nm}')('Slider')")
                expor(sl, c, chave, 100.0 if chave == "op" else 0.0)
        if (c["uid"], "escala") in campos:
            sl = efeito_slider(lay, campos[(c["uid"], "escala")].get("nome") or "Escala", 100)
            nm = sl._kv_fx_nome.replace("'", "\\'")
            tr.scale.expression = f"s = effect('{nm}')('Slider') / 100; [value[0] * s, value[1] * s, value[2]]"
            expor(sl, c, "escala", 100.0)

    # mãe e fosco depois de todas existirem
    from py_aep import TrackMatteType as TMT
    tipos_matte = {"alfa": TMT.ALPHA, "alfa_inv": TMT.ALPHA_INVERTED, "luma": TMT.LUMA, "luma_inv": TMT.LUMA_INVERTED}
    for c in spec["camadas"]:
        lay = por_uid.get(c["uid"])
        if lay is None:
            continue
        if c.get("pai") and por_uid.get(c["pai"]) is not None:
            lay.parent = por_uid[c["pai"]]
        mt = c.get("matte")
        if mt and por_uid.get(mt.get("uid")) is not None:
            lay.set_track_matte(por_uid[mt["uid"]], tipos_matte.get(mt.get("tipo", "alfa"), TMT.ALPHA))

    # ── salvar o .aep e empacotar ──
    aep = os.path.join(pasta_ae, f"{re.sub(r'[^A-Za-z0-9_-]+', '_', nome)}.aep")
    proj.save(aep)
    aeg = os.path.join(tmp, "project.aegraphic")
    with zipfile.ZipFile(aeg, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(aep, os.path.basename(aep))
        for orig, base in arquivos.items():
            z.write(os.path.join(pasta_ft, base), f"(Footage)/{base}")

    d = json.load(open(_MODELO, encoding="utf8"))
    s = d["sourceInfoLocalized"]["en_US"]
    cid = str(uuid.uuid4())
    d["capsuleID"] = cid
    d["capsuleName"] = nome
    d["capsuleNameLocalized"] = _loc(nome)
    d["usedFileTypes"] = sorted(ext_usadas)
    d["usedFontsLocalized"] = {"en_US": sorted(set(fontes_usadas))}
    cc, cp = [], []
    for ctl, val, cam in controles:
        tdef, tcap = _TIPO_DEF.get(ctl.controller_type, (None, None))
        if tdef is None:
            avisos.append(f"campo '{cam.get('nome')}' (tipo {ctl.controller_type}) ignorado")
            continue
        nome_campo = cam.get("nome") or ctl.name
        item = {"canAnimate": True, "id": ctl.uuid, "type": tdef, "uiName": _loc(nome_campo),
                "uiSuffix": _loc(""), "uiToolTip": _loc("")}
        pc = {"capPropAnimatable": False, "capPropMatchName": ctl.uuid, "capPropType": tcap, "capPropUIName": nome_campo}
        if tdef == 6:
            txt = cam.get("valor")
            lay_t = next(c for c in spec["camadas"] if c["uid"] == cam["uid"])["texto"]
            txt = lay_t.get("t", "") if txt is None else txt
            ps = nome_postscript(lay_t.get("fonte"), lay_t.get("peso"))
            tam = float(lay_t.get("tam") or 50)
            item["alternateRectInfo"] = {"compId": -1, "isEnabled": False, "layerId": -1}
            item["fonteditinfo"] = {"capPropFontEdit": True, "capPropFontFauxStyleEdit": True, "capPropFontSizeEdit": True,
                                    "fontEditValue": ps, "fontFSAllCapsValue": False, "fontFSBoldValue": False,
                                    "fontFSItalicValue": False, "fontFSSmallCapsValue": False, "fontSizeEditValue": tam}
            item["value"] = _loc(txt)
            pc.update({"capPropDefault": txt, "capPropFontEdit": True, "capPropFontFauxStyleEdit": True,
                       "capPropFontSizeEdit": True, "capPropTextRunCount": 1, "fontEditValue": [ps],
                       "fontFSAllCapsValue": [False], "fontFSBoldValue": [False], "fontFSItalicValue": [False],
                       "fontFSSmallCapsValue": [False], "fontSizeEditValue": [tam], "fontTextRunLength": [len(txt)],
                       "textEditValue": txt})
        elif tdef == 4:
            item["value"] = [float(x) for x in val]
            pc["capPropDefault"] = [float(x) for x in val]
        elif tdef == 2:
            item.update({"min": -32768, "max": 32768, "value": float(val)})
            pc.update({"capPropDecimals": 0, "capPropDefault": float(val), "capPropMax": 32768, "capPropMin": -32768})
        elif tdef == 1:
            item["value"] = bool(val)
            pc["capPropDefault"] = bool(val)
        elif tdef == 14:
            avisos.append(f"campo '{nome_campo}': substituir mídia exposto, mas o thumbnail não vai junto")
            item.update({"cacheID": "00000000-0000-0000-0000-000000000000", "endtime": 0, "starttime": 0,
                         "height": 0, "width": 0, "isExpanded": True, "scale": 1, "timescale": 30000, "thumbnail": ""})
            pc.update({"capPropDefault": "00000000-0000-0000-0000-000000000000", "capPropExpanded": True,
                       "mediareplacementversion": 1, "starttime": 0, "endtime": 0, "height": 0, "width": 0,
                       "scale": 1, "timescale": 30000, "thumbnail": ""})
        cc.append(item)
        cp.append(pc)
    d["clientControls"] = cc
    s["capsuleparams"] = {"capParams": cp}
    tpf = _TICKS / fps
    s["name"] = nome
    s["id"] = f"{comp.id:08x}-0000-0000-0000-000000000000"
    s["initialcontentstate"] = str(uuid.uuid4())
    s["framerate"] = {"ticksperframe": int(round(tpf))}
    s["framesize"] = {"size": {"x": W, "y": H}, "topleft": {"x": 0, "y": 0}}
    s["duration"] = {"scale": 100, "value": int(round(dur * 100))}
    s["workoutpoint"] = {"scale": 100, "value": int(round(dur * 100))}
    s["usedFileTypes"] = sorted(ext_usadas)
    s["usedFontsLocalized"] = {"en_US": sorted(set(fontes_usadas))}
    s["contentcredentialsinfo"] = '{"ccdataarray":[]}'

    thumb = spec.get("thumb")
    os.makedirs(os.path.dirname(os.path.abspath(saida)) or ".", exist_ok=True)
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("definition.json", json.dumps(d, ensure_ascii=False, separators=(",", ":")))
        z.write(aeg, "project.aegraphic")
        if thumb:
            z.writestr("thumb.png", base64.b64decode(thumb.split(",")[-1]))
    # O .mogrt não carrega fontes: copia os arquivos para "<nome> - FONTES" ao lado (instalar no PC de quem abre)
    fontes_copiadas = []
    if fontes_usadas and spec.get("copiar_fontes", True):
        _indice_fontes()
        pasta_f = os.path.splitext(os.path.abspath(saida))[0] + " - FONTES"
        for ps in sorted(set(fontes_usadas)):
            arq = _ARQ_FONTE.get(ps)
            if arq and os.path.isfile(arq):
                os.makedirs(pasta_f, exist_ok=True)
                shutil.copy2(arq, os.path.join(pasta_f, os.path.basename(arq)))
                fontes_copiadas.append(os.path.basename(arq))
            else:
                avisos.append(f"fonte {ps}: arquivo não achado para ir junto")
    return {"success": True, "path": saida, "campos": len(cc), "avisos": avisos, "versao_ae": versao,
            "fontes": fontes_copiadas,
            "controles": [c["uiName"]["strDB"][0]["str"] for c in cc]}

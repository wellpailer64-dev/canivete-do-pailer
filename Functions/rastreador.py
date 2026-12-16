"""rastreador.py — Rastrear movimento do Vídeo Kanivete (o Tracker do After Effects).

Uma caixa no vídeo (centro, largura, altura em px da mídia) é seguida quadro a quadro, para frente ou para trás:
1. pontos dentro da caixa seguidos com LK (ida e volta, só os que voltam ao lugar); posição pela mediana do
   deslocamento ("pos") ou semelhança por RANSAC ("rot": posição + giro, "esc": posição + giro + escala);
2. com poucos pontos (parede lisa, desfoque de movimento), procura o MODELO (a caixa do 1º quadro, girada/escalada
   como está agora) na área de busca, com ajuste subpixel;
3. contra a deriva: a cada quadro o modelo é conferido perto do ponto achado e, se bater bem (correlação alta), puxa
   a posição para ele.
Saída: um item por quadro [t (fonte), x, y, escala, giro (graus), confiança 0..1]. Leve: só cinza, ≤ 1920 px de
largura, sem IA.
"""
import math

import os
import numpy as np
import cv2

LARG_MAX = 1920
LK = dict(winSize=(21, 21), maxLevel=4, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))


def _ff():
    from Functions.video_cutter import ffmpeg_path
    return ffmpeg_path()


def _flags():
    from Functions.video_cutter import _creationflags
    return _creationflags()


def _ler(path, a, n, taxa, larg, alt):
    """n quadros em cinza a partir do instante a (na taxa cravada)"""
    import subprocess
    from Functions.video_cutter import _tempo_ffmpeg
    cmd = [_ff(), "-v", "error", "-nostdin", "-ss", _tempo_ffmpeg(max(0.0, a)), "-i", path, "-an", "-frames:v", str(n),
           "-vf", f"fps={taxa:.6f},scale={larg}:{alt}:flags=bicubic,format=gray", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=_flags())
    tam = larg * alt
    try:
        while True:
            buf = p.stdout.read(tam)
            if len(buf) < tam:
                break
            yield np.frombuffer(buf, np.uint8).reshape(alt, larg)
    finally:
        p.stdout.close()
        p.kill()
        p.wait()


def _quadros(path, t0, t1, taxa, larg, alt, bloco=48):
    """(t, quadro) de t0 até t1 (inclusive), para frente ou para trás (para trás: lê blocos e devolve ao contrário)"""
    dt = 1.0 / taxa
    n = int(round(abs(t1 - t0) * taxa)) + 1
    if t1 >= t0:
        for k, g in enumerate(_ler(path, t0, n, taxa, larg, alt)):
            yield t0 + k * dt, g
        return
    feitos = 0
    while feitos < n:
        m = min(bloco, n - feitos)
        ini = t0 - (feitos + m - 1) * dt   # o bloco termina no quadro t0 - feitos·dt
        fr = list(_ler(path, ini, m, taxa, larg, alt))
        for j in range(len(fr) - 1, -1, -1):
            yield ini + j * dt, fr[j]
        feitos += m
        if len(fr) < m:
            break


def _modelo(ref, ref_c, w, h, s, a):
    """recorte do quadro de referência em volta de ref_c, girado/escalado para parecer com o objeto agora"""
    M = cv2.getRotationMatrix2D((float(ref_c[0]), float(ref_c[1])), -math.degrees(a), s)
    M[:, 2] += np.array([w * s / 2, h * s / 2]) - ref_c   # centro do objeto vai para o meio do recorte
    ww, hh = max(8, int(round(w * s))), max(8, int(round(h * s)))
    return cv2.warpAffine(ref, M, (ww, hh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def _casar(g, tpl, c, raio):
    """procura tpl em g perto de c (± raio px) → (centro subpixel, correlação)"""
    th, tw = tpl.shape
    x0, y0 = int(round(c[0] - tw / 2 - raio)), int(round(c[1] - th / 2 - raio))
    x1, y1 = x0 + tw + 2 * raio, y0 + th + 2 * raio
    H, W = g.shape
    if x0 < 0 or y0 < 0 or x1 > W or y1 > H:
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
        if xb - xa < tw + 2 or yb - ya < th + 2:
            return None, 0.0
        x0, y0, x1, y1 = xa, ya, xb, yb
    r = cv2.matchTemplate(g[y0:y1, x0:x1], tpl, cv2.TM_CCOEFF_NORMED)
    _, mx, _, (px, py) = cv2.minMaxLoc(r)

    def sub(v, i, n, eixo):
        if 0 < i < n - 1:
            a_, b_, c_ = (r[py, i - 1], r[py, i], r[py, i + 1]) if eixo == 0 else (r[i - 1, px], r[i, px], r[i + 1, px])
            d = a_ - 2 * b_ + c_
            if abs(d) > 1e-9:
                return v + 0.5 * (a_ - c_) / d
        return v
    sx = sub(px, px, r.shape[1], 0)
    sy = sub(py, py, r.shape[0], 1)
    return np.array([x0 + sx + tw / 2, y0 + sy + th / 2]), float(mx)


def rastrear(path, t0, t1, caixa, modo="pos", taxa=None, on_quadro=None, stop=None, busca=None):
    """caixa = [cx, cy, w, h] em px da mídia no instante t0. modo: pos | rot | esc. busca = raio da área de busca em px
    da mídia (padrão: maior lado da caixa). on_quadro(item) a cada quadro (para o monitor mostrar ao vivo).
    Devolve a lista de itens [t, x, y, escala, giro°, conf]."""
    from Functions.video_cutter import probe
    info = probe(path)
    W, H = max(2, info["width"] or 1920), max(2, info["height"] or 1080)
    taxa = float(taxa or info.get("fps_timeline") or 30.0)
    larg = min(LARG_MAX, W)
    alt = int(round(H * larg / W / 2)) * 2
    k = larg / W   # mídia → análise
    c = np.array([caixa[0] * k, caixa[1] * k], float)
    w, h = max(8.0, caixa[2] * k), max(8.0, caixa[3] * k)
    raio = int(max(16, (busca * k) if busca else max(w, h)))
    s, a = 1.0, 0.0
    v = np.zeros(2)   # velocidade (px/quadro) para prever onde procurar
    ref = ref_c = rp = None
    s_ref, a_ref, falhas = 1.0, 0.0, 0   # escala/giro do quadro de referência; quadros seguidos sem casar com ele
    ant = None
    out = []

    def pontos_ref(img, cc):
        x0, y0 = int(max(0, cc[0] - w * s / 2)), int(max(0, cc[1] - h * s / 2))
        x1, y1 = int(min(larg, cc[0] + w * s / 2)), int(min(alt, cc[1] + h * s / 2))
        if x1 - x0 < 6 or y1 - y0 < 6:
            return None
        p = cv2.goodFeaturesToTrack(img[y0:y1, x0:x1], 150, 0.01, 3)
        return None if p is None or len(p) < 6 else (p.reshape(-1, 2) + (x0, y0)).astype(np.float32)
    for t, g in _quadros(path, t0, t1, taxa, larg, alt):
        if stop is not None and stop.is_set():
            raise InterruptedError("Cancelado.")
        conf = 1.0
        if ant is None:
            ref, ref_c = g.copy(), c.copy()
            rp = pontos_ref(ref, ref_c)
        else:
            novo = None
            # 1) pontos dentro da caixa (girada/escalada como está agora → usamos o retângulo envolvente)
            ww, hh = w * s, h * s
            x0, y0 = int(max(0, c[0] - ww / 2)), int(max(0, c[1] - hh / 2))
            x1, y1 = int(min(larg, c[0] + ww / 2)), int(min(alt, c[1] + hh / 2))
            pts = None
            if x1 - x0 > 6 and y1 - y0 > 6:
                pts = cv2.goodFeaturesToTrack(ant[y0:y1, x0:x1], 120, 0.01, 3)
            if pts is not None and len(pts) >= 6:
                p0 = (pts.reshape(-1, 2) + (x0, y0)).astype(np.float32)
                p1, st, _ = cv2.calcOpticalFlowPyrLK(ant, g, p0.reshape(-1, 1, 2), (p0 + v).reshape(-1, 1, 2).astype(np.float32),
                                                     flags=cv2.OPTFLOW_USE_INITIAL_FLOW, **LK)
                pv, st2, _ = cv2.calcOpticalFlowPyrLK(g, ant, p1, None, **LK)
                p1 = p1.reshape(-1, 2)
                bom = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm(pv.reshape(-1, 2) - p0, axis=1) < 0.5)
                if bom.sum() >= 5:
                    A, B = p0[bom], p1[bom]
                    if modo == "pos":
                        d = B - A
                        med = np.median(d, 0)
                        inl = np.linalg.norm(d - med, axis=1) < 1.5
                        if inl.sum() >= 4:
                            novo = c + d[inl].mean(0)
                            conf = float(inl.mean())
                    else:
                        M, inl = cv2.estimateAffinePartial2D(A, B, method=cv2.RANSAC, ransacReprojThreshold=1.0)
                        if M is not None and inl.sum() >= 4:
                            novo = M[:, :2] @ c + M[:, 2]
                            da = math.atan2(M[1, 0], M[0, 0])
                            ds = math.hypot(M[0, 0], M[1, 0])
                            a += da
                            if modo == "esc":
                                s *= ds
                            conf = float(inl.mean())
            # 1b) ancorado: os pontos do quadro de REFERÊNCIA direto no atual (sem somar erro quadro a quadro), partindo
            # da estimativa de agora; se casar, manda. Muitos quadros sem casar (o objeto mudou de cara) = nova referência.
            ancorou = False
            if rp is not None:
                est = novo if novo is not None else c + v
                ds_, da_ = s / s_ref, a - a_ref
                R_ = ds_ * np.array([[math.cos(da_), -math.sin(da_)], [math.sin(da_), math.cos(da_)]])
                guess = ((rp - ref_c) @ R_.T + est).astype(np.float32)
                q1, st, _ = cv2.calcOpticalFlowPyrLK(ref, g, rp.reshape(-1, 1, 2), guess.reshape(-1, 1, 2),
                                                     flags=cv2.OPTFLOW_USE_INITIAL_FLOW, winSize=(21, 21), maxLevel=2,
                                                     criteria=LK["criteria"])
                qv, st2, _ = cv2.calcOpticalFlowPyrLK(g, ref, q1, None, winSize=(21, 21), maxLevel=2, criteria=LK["criteria"])
                q1 = q1.reshape(-1, 2)
                bom = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm(qv.reshape(-1, 2) - rp, axis=1) < 0.5) \
                    & (np.linalg.norm(q1 - guess, axis=1) < max(4.0, 0.15 * max(w, h) * s))
                if bom.sum() >= max(6, 0.35 * len(rp)):
                    A, B = rp[bom], q1[bom]
                    if modo == "pos":
                        d = B - A
                        med = np.median(d, 0)
                        inl = np.linalg.norm(d - med, axis=1) < 1.0
                        if inl.sum() >= 5:
                            novo, ancorou = ref_c + d[inl].mean(0), True
                            conf = float(bom.mean())
                    else:
                        M, inl = cv2.estimateAffinePartial2D(A, B, method=cv2.RANSAC, ransacReprojThreshold=0.8)
                        if M is not None and inl.sum() >= 5:
                            novo, ancorou = M[:, :2] @ ref_c + M[:, 2], True
                            a = a_ref + math.atan2(M[1, 0], M[0, 0])
                            if modo == "esc":
                                s = s_ref * math.hypot(M[0, 0], M[1, 0])
                            conf = float(inl.mean())
                falhas = 0 if ancorou else falhas + 1
                if falhas >= 3 and novo is not None and conf > 0.4:   # nova referência no quadro de agora
                    nrp = pontos_ref(g, novo)
                    if nrp is not None:
                        ref, ref_c, rp, s_ref, a_ref, falhas = g.copy(), novo.copy(), nrp, s, a, 0
            # 2) sem pontos bons: procura o modelo
            tpl = _modelo(ref, ref_c, w * s_ref, h * s_ref, s / s_ref, a - a_ref)
            if novo is None:
                achou, cc = _casar(g, tpl, c + v, raio)
                if achou is not None and cc > 0.5:
                    novo, conf = achou, cc * 0.8
                else:
                    novo, conf = c + v, 0.0   # perdeu: segue a última velocidade
            elif not ancorou:
                # 3) contra a deriva: o modelo perto do ponto achado
                achou, cc = _casar(g, tpl, novo, 4)
                if achou is not None and cc > 0.92 and np.linalg.norm(achou - novo) < 3:
                    novo = novo + (achou - novo) * 0.5
            v = 0.7 * v + 0.3 * (novo - c) if conf > 0 else v
            c = novo
        item = [round(t, 6), round(float(c[0] / k), 3), round(float(c[1] / k), 3), round(s, 5), round(math.degrees(a), 4), round(conf, 3)]
        out.append(item)
        if on_quadro:
            on_quadro(item)
        ant = g
    return out


# ─────────────────────────── planar (4 cantos, o "Planar Tracker" / Mocha) ───────────────────────────
PLANAR_FOLGA = 0.25   # a área rastreada passa um pouco da superfície (moldura do aparelho, borda da placa): tela com
                      # vídeo/reflexo muda de cara, a moldura não
PLANAR_MIN = 0.22     # fração mínima de pontos que casam para o quadro contar como ancorado
PLANAR_ANEL_MIOLO = 0.9   # "tela com reflexo": ignora o miolo (90% da superfície) e segue só moldura/dedos


def _pts_quad(img, quad, n=500, folga=None, anel=0):
    """Cantos bons (Shi-Tomasi) dentro do quadrilátero (ordem 1,2,4,3 na volta) alargado pela folga, ou None."""
    folga = PLANAR_FOLGA if folga is None else folga
    c = quad.mean(axis=0)
    quad = c + (quad - c) * (1 + folga)
    m = np.zeros(img.shape, np.uint8)
    cv2.fillConvexPoly(m, np.round(quad[[0, 1, 3, 2]]).astype(np.int32), 255)
    if anel:
        dentro = c + (quad - c) * (anel / (1 + folga))
        cv2.fillConvexPoly(m, np.round(dentro[[0, 1, 3, 2]]).astype(np.int32), 0)
    p = cv2.goodFeaturesToTrack(img, n, 0.004, 4, mask=m, blockSize=5)
    return None if p is None or len(p) < 12 else p.reshape(-1, 2).astype(np.float32)


def _lk_ida_volta(a, b, p, guess=None, nivel=3):
    """LK de a para b com volta (b→a): devolve (p em b, máscara dos que voltaram ao lugar)."""
    kw = dict(winSize=(21, 21), maxLevel=nivel, criteria=LK["criteria"])
    if guess is not None:
        q, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p.reshape(-1, 1, 2), guess.reshape(-1, 1, 2).astype(np.float32),
                                            flags=cv2.OPTFLOW_USE_INITIAL_FLOW, **kw)
    else:
        q, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p.reshape(-1, 1, 2), None, **kw)
    v, st2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **kw)
    q = q.reshape(-1, 2)
    bom = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm(v.reshape(-1, 2) - p, axis=1) < 0.4)
    return q, bom


def _homog(A, B, lim):
    if len(A) < 8:
        return None, 0
    H, inl = cv2.findHomography(A, B, cv2.RANSAC, lim, maxIters=4000, confidence=0.999)
    if H is None:
        return None, 0
    inl = inl.ravel().astype(bool)
    if inl.sum() >= 8:   # refina só com os bons (mínimos quadrados)
        H2, _ = cv2.findHomography(A[inl], B[inl], 0)
        if H2 is not None:
            H = H2
    return H, int(inl.sum())


def _convexo(k):
    p = [k[0], k[1], k[3], k[2]]
    s = [np.cross(p[(i + 1) % 4] - p[i], p[(i + 2) % 4] - p[(i + 1) % 4]) for i in range(4)]
    return all(x > 1 for x in s) or all(x < -1 for x in s)


def _reta_ransac(pts, lim=0.6, it=200):
    r = np.random.default_rng(0)
    best = None
    for _ in range(it):
        a, b = pts[r.choice(len(pts), 2, replace=False)]
        d = b - a
        nn = np.hypot(d[0], d[1])
        if nn < 1:
            continue
        n = np.array([-d[1], d[0]]) / nn
        inl = np.abs((pts - a) @ n) < lim
        if best is None or inl.sum() > best.sum():
            best = inl
    if best is None or best.sum() < 0.6 * len(pts):
        return None
    q = pts[best]
    c = q.mean(0)
    _, _, vt = np.linalg.svd(q - c)
    return c, vt[0]


def _ajustar_bordas(g, Q, busca=6.0, sinais=None):
    """Encaixa os 4 lados do quadrilátero (ordem sup.esq, sup.dir, inf.esq, inf.dir) na borda nítida mais próxima
    (subpixel, reta RANSAC por lado: dedos e reflexos ficam de fora). Lado sem borda confiável fica como estava."""
    P = np.float64(Q)[[0, 1, 3, 2]]
    c = P.mean(0)
    gf = cv2.GaussianBlur(g.astype(np.float32), (0, 0), 0.8)
    ss = np.arange(-busca - 2, busca + 2.01, 0.25)
    ts = np.linspace(0.12, 0.88, 60)
    retas = []
    for i in range(4):
        a, b = P[i], P[(i + 1) % 4]
        L = np.hypot(*(b - a))
        if L < 20:
            return Q
        d = (b - a) / L
        n = np.array([-d[1], d[0]])
        if (c - a) @ n > 0:
            n = -n
        A = a[None, None] + ts[:, None, None] * (b - a) + ss[None, :, None] * n
        v = cv2.remap(gf, A[..., 0].astype(np.float32), A[..., 1].astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        gr = np.gradient(v, axis=1)
        if sinais is not None and len(sinais) == 4:
            sinal = sinais[i]   # sentido da borda (escuro→claro ou o contrário) aprendido no 1º quadro
        else:
            sinal = 1.0 if np.abs(gr.clip(0)).sum() >= np.abs(gr.clip(None, 0)).sum() else -1.0
            if sinais is not None:
                sinais.append(sinal)
        gr = gr * sinal
        pts = []
        for j in range(len(ts)):
            gg = gr[j]
            m0 = 8
            cand = [m for m in range(m0, len(ss) - m0) if gg[m] > 6 and gg[m] >= gg[m - 1] and gg[m] >= gg[m + 1]
                    and gg[m] > 0.5 * gg[m0:-m0].max()]
            if not cand:
                continue
            m = max(cand, key=lambda m: gg[m] - 2.0 * abs(ss[m]))   # borda forte, perto da prevista
            y0, y1, y2 = gg[m - 1], gg[m], gg[m + 1]
            off = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 - 1e-9)
            pts.append(A[j, m] + float(np.clip(off, -1, 1)) * 0.25 * n)
        r = _reta_ransac(np.array(pts)) if len(pts) >= 15 else None
        retas.append(r if r is not None else ((a + b) / 2, d))

    def cruza(l1, l2):
        M = np.array([l1[1], -l2[1]]).T
        if abs(np.linalg.det(M)) < 1e-6:
            return None
        s_ = np.linalg.solve(M, l2[0] - l1[0])
        return l1[0] + s_[0] * l1[1]
    N = [cruza(retas[3], retas[0]), cruza(retas[0], retas[1]), cruza(retas[1], retas[2]), cruza(retas[2], retas[3])]
    if any(x is None for x in N):
        return Q
    N = np.array(N)
    if np.linalg.norm(N - P, axis=1).max() > busca * 1.5:
        return Q
    return np.float32(N[[0, 1, 3, 2]])


def rastrear_planar(path, t0, t1, cantos, taxa=None, on_quadro=None, stop=None, reflexo=False, bordas=False):
    """Segue uma superfície plana (tela, placa, quadro, parede) pelos 4 cantos [[x, y] sup. esq., sup. dir., inf. esq.,
    inf. dir.] em px da mídia no instante t0. A cada quadro: LK quadro a quadro dá a estimativa; os pontos do quadro de
    REFERÊNCIA casados direto no atual (homografia RANSAC + mínimos quadrados) dão a posição sem deriva; quando a
    superfície muda muito de cara (poucos pontos casam), o quadro atual vira a referência nova. Os cantos podem sair
    da imagem (a homografia continua valendo). reflexo=True: segue só a moldura em volta (tela com vídeo/reflexo). bordas=True: no fim de cada quadro encaixa os lados na borda nítida (subpixel) e corrige a pose. Item por quadro: [t, x1, y1, x2, y2, x3, y3, x4, y4, conf]."""
    from Functions.video_cutter import probe
    info = probe(path)
    W, H = max(2, info["width"] or 1920), max(2, info["height"] or 1080)
    taxa = float(taxa or info.get("fps_timeline") or 30.0)
    larg = min(LARG_MAX, W)
    alt = int(round(H * larg / W / 2)) * 2
    k = larg / W
    Q0 = np.float32(cantos).reshape(4, 2) * k
    if not _convexo(Q0):
        raise ValueError("Os 4 cantos precisam formar um quadrilátero (sem cruzar).")
    an = PLANAR_ANEL_MIOLO if reflexo else 0
    Hc = np.eye(3)          # início → agora
    Hinc = np.eye(3)        # último passo (para prever quando perde)
    ref = rp = None
    Href = np.eye(3)        # início → referência
    ant = pa = None
    falhas = 0
    out = []
    sinais = []
    for t, g in _quadros(path, t0, t1, taxa, larg, alt):
        if stop is not None and stop.is_set():
            raise InterruptedError("Cancelado.")
        conf = 1.0
        if ref is None:
            ref, rp, Href = g.copy(), _pts_quad(g, Q0, anel=an), np.eye(3)
            if rp is None:
                raise ValueError("Pouco detalhe dentro dos 4 cantos para rastrear (aumente a área ou escolha outro quadro).")
            pa = rp.copy()
            if bordas:
                _ajustar_bordas(g, Q0, sinais=sinais)
        else:
            # 1) estimativa: quadro anterior → atual
            est = Hinc @ Hc
            if pa is not None and len(pa) >= 8:
                q, bom = _lk_ida_volta(ant, g, pa, cv2.perspectiveTransform(pa.reshape(-1, 1, 2), Hinc).reshape(-1, 2))
                Hp, n = _homog(pa[bom], q[bom], 1.5)
                if Hp is not None and n >= 8:
                    est = Hp @ Hc
            # 2) ancorado na referência: o quadro de referência deformado para a pose estimada fica quase igual ao atual;
            # LK só acerta o resíduo (pequeno) → homografia do resíduo. Sem somar erro quadro a quadro e aguenta giro,
            # aproximação e perspectiva grandes. Duas voltas para o subpixel.
            novo, n, ok_ = est, 0, False
            for _ in range(2):
                Hrc = novo @ np.linalg.inv(Href)   # referência → agora
                Qe = cv2.perspectiveTransform(Q0.reshape(-1, 1, 2), novo).reshape(4, 2)
                # só a região da superfície (+ folga), em coordenadas do recorte
                x0, y0 = int(max(0, Qe[:, 0].min() - 24)), int(max(0, Qe[:, 1].min() - 24))
                x1, y1 = int(min(larg, Qe[:, 0].max() + 24)), int(min(alt, Qe[:, 1].max() + 24))
                fx = (Qe[:, 0].max() - Qe[:, 0].min()) * PLANAR_FOLGA / 2 + 4
                fy = (Qe[:, 1].max() - Qe[:, 1].min()) * PLANAR_FOLGA / 2 + 4
                x0, y0 = int(max(0, x0 - fx)), int(max(0, y0 - fy))
                x1, y1 = int(min(larg, x1 + fx)), int(min(alt, y1 + fy))
                if x1 - x0 < 24 or y1 - y0 < 24:
                    break
                T = np.array([[1, 0, -x0], [0, 1, -y0], [0, 0, 1]], float)
                wr = cv2.warpPerspective(ref, T @ Hrc, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
                gr = np.ascontiguousarray(g[y0:y1, x0:x1])
                pw = _pts_quad(wr, Qe - (x0, y0), 400, anel=an)
                if pw is None:
                    break
                pw = pw[(pw[:, 0] > 3) & (pw[:, 1] > 3) & (pw[:, 0] < x1 - x0 - 4) & (pw[:, 1] < y1 - y0 - 4)]
                q, bom = _lk_ida_volta(wr, gr, pw, None, nivel=2)
                bom &= np.linalg.norm(q - pw, axis=1) < 8
                Hr, n = _homog(pw[bom], q[bom], 0.8)
                if Hr is None or n < max(12, PLANAR_MIN * len(pw)):
                    ok_ = False
                    break
                Hr = np.linalg.inv(T) @ Hr @ T
                novo, ok_ = Hr @ novo, True
                conf = min(1.0, n / max(1, 0.7 * len(pw)))
            if ok_:
                falhas = 0
            else:
                novo = est
                falhas += 1
                conf = 0.25 if not np.allclose(est, Hinc @ Hc) else 0.0
            Qn = cv2.perspectiveTransform(Q0.reshape(-1, 1, 2), novo).reshape(4, 2)
            if not _convexo(Qn):   # estimativa absurda: segue o passo anterior
                novo, conf = Hinc @ Hc, 0.0
                Qn = cv2.perspectiveTransform(Q0.reshape(-1, 1, 2), novo).reshape(4, 2)
            if bordas and conf > 0:
                Qb = _ajustar_bordas(g, Qn, sinais=sinais)
                if Qb is not Qn:
                    novo = cv2.getPerspectiveTransform(np.float32(Q0), np.float32(Qb)).astype(float)
            Hinc = novo @ np.linalg.inv(Hc)
            Hc = novo / novo[2, 2]
            # 3) referência nova: superfície mudou de cara (poucos casam) ou mudou muito de tamanho/forma
            if falhas >= 2 and conf > 0:
                nr = _pts_quad(g, Qn, anel=an)
                if nr is not None:
                    ref, rp, Href, falhas = g.copy(), nr, Hc.copy(), 0
            # pontos para o próximo passo: os da referência levados para agora (bem espalhados)
            pa = cv2.perspectiveTransform(rp.reshape(-1, 1, 2), Hc @ np.linalg.inv(Href)).reshape(-1, 2).astype(np.float32)
            dentro = (pa[:, 0] > 2) & (pa[:, 1] > 2) & (pa[:, 0] < larg - 3) & (pa[:, 1] < alt - 3)
            pa = pa[dentro]
        Q = cv2.perspectiveTransform(Q0.reshape(-1, 1, 2), Hc).reshape(4, 2) / k
        item = [round(t, 6)] + [round(float(v), 3) for v in Q.ravel()] + [round(conf, 3)]
        out.append(item)
        if on_quadro:
            on_quadro(item)
        ant = g
    return out

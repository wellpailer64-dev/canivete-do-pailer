// =========================================================
// Pocket Editor — Luz e Cor (painel de correção de cor, no estilo do Lumetri do Premiere)
// É o efeito 'lc' do clipe (c.fx): parâmetros numéricos + curvas (v.cv = {m, r, g, b}: pontos [x, y] de 0 a 1).
// Toda a parte de cor vira uma LUT 3D (VE_LC_N³) calculada aqui: a prévia aplica a LUT por WebGL e a exportação
// recebe a MESMA LUT (lut3d do ffmpeg, interpolação trilinear) — a conta existe num lugar só.
// Nitidez (unsharp 5×5 na luma) e vinheta (vignette do ffmpeg) rodam depois da LUT, com a mesma fórmula do ffmpeg.
// Clareza (Clarity do Camera Raw): contraste local nos meios-tons, Y += k·(Y − desfoque gaussiano de Y)·4Y(1−Y), também
// depois da LUT — prévia em WebGL (desfoque em 2 passadas) e exportação com gblur + lut2 no ffmpeg (video_cutter).
// =========================================================

const VE_LC_N = 33;          // LUT normal
const VE_LC_N_HC = 65;       // com curvas de matiz (mudam a cor em faixas estreitas: 33 pontos fariam degraus)
const VE_LC_CURVAS = ['m', 'r', 'g', 'b'];
const VE_LC_ID = [[0, 0], [1, 1]];
// Curvas de Matiz/Saturação do Lumetri: [chave, nome curto, eixo x, título]. y = 0,5 é neutro.
const VE_LC_HC = [
    ['hs', 'Matiz × Sat', 'h', 'Matiz × Saturação: mais ou menos cor em cada matiz'],
    ['hh', 'Matiz × Matiz', 'h', 'Matiz × Matiz: troca uma cor por outra'],
    ['hl', 'Matiz × Luz', 'h', 'Matiz × Luminância: clareia ou escurece cada matiz'],
    ['ls', 'Luz × Sat', 'l', 'Luminância × Saturação: cor nas sombras / nos realces'],
    ['sl', 'Sat × Luz', 's', 'Saturação × Luminância: clareia ou escurece conforme a cor é forte ou fraca (cores saturadas mais escuras dão corpo)'],
    ['ss', 'Sat × Sat', 's', 'Saturação × Saturação: mexe só no que já tem pouca ou muita cor'],
];
const VE_LC_TEX_SIGMA = 0.0035;   // raio da Textura: detalhe fino (fração do lado menor da mídia)
const VE_LC_LOC_SIGMA = 0.03;     // raio da máscara de Realces/Sombras locais: largo, para a correção não desenhar halo
const VE_LC_CLAR_SIGMA = 0.015;   // raio do desfoque da Clareza: fração do lado menor da mídia

// Seções do painel (a ordem dos parâmetros aqui é só de interface; a ordem da conta está em veLcBuildLut)
const VE_LC_SECOES = [
    { id: 'cst', nome: 'Gerenciamento de cor (log → Rec.709)', cst: true, grupos: [{ nome: null, ks: ['cexp'] }] },
    { id: 'basic', nome: 'Correção básica', grupos: [
        { nome: 'Balanço de branco', ks: ['temp', 'tint'] },
        { nome: 'Tom', ks: ['exp', 'bri', 'ct', 'piv', 'hi', 'hrec', 'sh', 'sabr', 'wh', 'bl'] },
        { nome: 'Presença', ks: ['clar', 'tex', 'vib', 'sat'] },
    ] },
    { id: 'creative', nome: 'Criativo', grupos: [{ nome: null, ks: ['fade', 'sharp', 'hue'] }] },
    { id: 'curves', nome: 'Curvas', curvas: true },
    { id: 'wheels', nome: 'Rodas de cor', rodas: true },
    { id: 'hdr', nome: 'Rodas HDR (zonas)', grupos: [
        ...[['d', 'Escuro'], ['s', 'Sombra'], ['l', 'Luz'], ['h', 'Realce']].map(([z, n]) => ({ nome: n, ks: ['e', 't', 'g', 's'].map(c => 'hz' + z + c) })),
        { nome: null, ks: ['hzf'] },
    ] },
    { id: 'secondary', nome: 'Qualificador HSL', grupos: [
        { nome: 'Selecionar faixa', ks: ['qh', 'qw', 'qf', 'qs0', 'qs1', 'ql0', 'ql1'] },
        { nome: 'Corrigir só a faixa', ks: ['qe', 'qs', 'qr'] },
        { nome: 'Acabamento da matte (qualificador do nó)', ks: ['qcb', 'qcw', 'qb'] },
    ] },
    { id: 'look', nome: 'Look (LUT .cube)', lut: true, grupos: [{ nome: null, ks: ['lutm'] }] },
    { id: 'vignette', nome: 'Vinheta', grupos: [{ nome: null, ks: ['vig'] }] },
    { id: 'mask', nome: 'Máscara (Power Window)', mascara: true, grupos: [{ nome: null, ks: ['mkx', 'mky', 'mkw', 'mkh', 'mkr', 'mkf'] }] },
];
// Máscara da correção: {f: 1 círculo | 2 retângulo, cx, cy (centro, fração do quadro, origem em cima), hx, hy (meia
// largura/altura, fração), fe (suavidade 0..1), inv}. m = 1 − smoothstep(1 − fe, 1, d), d = distância normalizada
// (círculo: hypot; retângulo: maior eixo); saída = original + (corrigido − original)·m. Exportação faz a mesma conta.
function veLcMascara(v) {
    const f = Math.round(v.mk || 0);
    if (f !== 1 && f !== 2) return null;
    const n = (k, d) => (Number.isFinite(v[k]) ? v[k] : d);
    return { f, cx: n('mkx', 50) / 100, cy: n('mky', 50) / 100, hx: Math.max(0.005, n('mkw', 50) / 200),
             hy: Math.max(0.005, n('mkh', 50) / 200), fe: Math.min(1, Math.max(0, n('mkf', 30) / 100)), inv: v.mki ? 1 : 0,
             r: n('mkr', 0) * Math.PI / 180 };
}

// ── Rastreamento da janela (Tracker do DaVinci: Pan, Tilt, Zoom, Rotate) ──
// v.mkt = {ref: [x, y, escala, giro°] do ponto quando o rastreio começou, pts: [[t fonte, x, y (px da mídia), escala,
// giro°, confiança]], e: {p, t, z, r} (0 = eixo desligado)}. A janela segue o ponto: posição, escala e giro desde a
// referência; o deslocamento janela↔ponto gira e escala junto. Fora do trecho rastreado segura a ponta (como o DaVinci).
const VELCT = { job: null, n: 0 };
function veLcTrkEixos(v) { const e = (v && v.mkt && v.mkt.e) || {}; return { p: e.p !== 0, t: e.t !== 0, z: e.z !== 0, r: e.r !== 0 }; }
const veLcTemTrk = v => !!(v && v.mkt && v.mkt.ref && v.mkt.pts && v.mkt.pts.length);
function veLcTrkPonto(pts, t) {
    if (t <= pts[0][0]) return pts[0];
    const L = pts[pts.length - 1];
    if (t >= L[0]) return L;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi], u = (t - a[0]) / ((b[0] - a[0]) || 1);
    return [t, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u, a[4] + (b[4] - a[4]) * u];
}
function veLcMascaraEm(v, ts, mw, mh) {
    const M = veLcMascara(v);
    if (!M || !veLcTemTrk(v) || ts == null || !Number.isFinite(ts)) return M;
    const R = v.mkt.ref, P = veLcTrkPonto(v.mkt.pts, ts), e = veLcTrkEixos(v);
    const s = e.z ? P[3] / (R[2] || 1) : 1, da = e.r ? (P[4] - R[3]) * Math.PI / 180 : 0;
    const co = Math.cos(da), si = Math.sin(da), ox = M.cx * mw - R[0], oy = M.cy * mh - R[1];
    const px = e.p ? P[1] : R[0], py = e.t ? P[2] : R[1];
    return { ...M, cx: (px + s * (co * ox - si * oy)) / mw, cy: (py + s * (si * ox + co * oy)) / mh, hx: M.hx * s, hy: M.hy * s, r: M.r + da };
}
// exportação: a janela em cada quadro rastreado, no tempo da camada [[T, cx, cy, hx, hy, r]]
function veLcMascaraAnim(c, v) {
    if (!c || !veLcTemTrk(v) || typeof veMediaSize !== 'function') return null;
    const sz = veMediaSize(c), M = veLcMascara(v);
    if (!M) return null;
    const f6 = x => +x.toFixed(6);
    const anim = v.mkt.pts.map(p => { const m = veLcMascaraEm(v, p[0], sz.w, sz.h);
        return [+(veTlAt(c, p[0]) - c.st).toFixed(5), f6(m.cx), f6(m.cy), f6(m.hx), f6(m.hy), f6(m.r)]; });
    return { ...M, anim };
}
function veLcTrkGuardar(c, fid, fn) { c.fx = c.fx.map(x => (x.id === fid ? { ...x, v: { ...x.v, mkt: fn(x.v.mkt || {}) } } : x)); }
function veLcTrkInfo(txt) {
    const el = $ve('ve-lc-mkinfo');
    if (!el) return;
    const f = veLcFx(veLcClip()), v = f ? veFxValues(f) : null;
    el.textContent = txt || (veLcTemTrk(v) ? `${v.mkt.pts.length} ${veT('quadros rastreados')}` : veT('Sem rastreamento: posicione a janela e rastreie.'));
}
function veLcRastrear(dir, um) {
    const c = veLcClip(), f = veLcFx(c);
    if (!c || VELCT.job) return;
    if (veIsImage(c) || veIsAdj(c)) { veToast(veT('O rastreamento precisa de um clipe de vídeo')); return; }
    const v = f ? veFxValues(f) : null, M = v && veLcMascara(v);
    if (!M) { veToast(veT('Escolha Círculo ou Retângulo antes de rastrear')); return; }
    if (!veInClip(c)) { veToast(veT('Leve a agulha para dentro do clipe')); return; }
    const m = veMediaOf(c), path = (m && m.path) || (m && m.id === 0 ? VE.path : '');
    if (!path || veMediaOffline(m)) { veToast(veT('A mídia deste clipe está offline')); return; }
    if (VE.playing) veStop();
    const sz = veMediaSize(c), fr = 1 / (VE.fps || 30), t0 = veSrcAt(c, VE.playhead);
    const t1 = um ? t0 + dir * fr : dir > 0 ? c.e - fr / 2 : c.s;
    if ((dir > 0 && t1 <= t0 + 1e-4) || (dir < 0 && t1 >= t0 - 1e-4)) { veToast(veT('Chegou na ponta do clipe')); return; }
    // partida: o ponto rastreado neste quadro (continua de onde parou) ou o centro da janela
    const tem = veLcTemTrk(v), P = tem ? veLcTrkPonto(v.mkt.pts, t0) : null;
    const cx = P ? P[1] : M.cx * sz.w, cy = P ? P[2] : M.cy * sz.h, s0 = P ? P[3] : 1, a0 = P ? P[4] : 0;
    const sc = P ? s0 / (v.mkt.ref[2] || 1) : 1;
    const caixa = [cx, cy, Math.max(16, 2 * M.hx * sz.w * sc), Math.max(16, 2 * M.hy * sz.h * sc)];
    vePushHistory();
    veLcTrkGuardar(c, f.id, old => {
        const base = veLcTemTrk({ mkt: old }) ? old : { ref: [+cx.toFixed(2), +cy.toFixed(2), 1, 0], pts: [], e: old.e || {} };
        return { ...base, pts: base.pts.filter(q => (dir > 0 ? q[0] <= t0 + fr / 2 : q[0] >= t0 - fr / 2)) };
    });
    const e = veLcTrkEixos(v), modo = e.z ? 'esc' : e.r ? 'rot' : 'pos';
    const job = 'lcmk' + (++VELCT.n);
    VELCT.job = { id: job, c, fid: f.id, s0, a0, n: 0, seek: 0 };
    veLcTrkInfo(veT('rastreando…'));
    window.pywebview.api.ve_rastrear(path, t0, t1, caixa, modo, VE.fps || 30, job);
}
function veLcOnRastro(ev) {
    const j = VELCT.job;
    if (!j || ev.job !== j.id) return;
    if (ev.stage === 'q') {
        const meio = 0.5 / (VE.fps || 30);
        veLcTrkGuardar(j.c, j.fid, old => {
            const pts = (old.pts || []).slice();
            ev.itens.forEach(([t, x, y, s, a, cf]) => {
                const q = [t, +x.toFixed(2), +y.toFixed(2), +(s * j.s0).toFixed(5), +(a + j.a0).toFixed(4), +(+cf).toFixed(2)];
                const k = pts.findIndex(o => Math.abs(o[0] - t) < meio);
                if (k >= 0) pts[k] = q; else pts.push(q);
                j.n++;
            });
            pts.sort((a, b) => a[0] - b[0]);
            return { ...old, pts };
        });
        const ult = ev.itens[ev.itens.length - 1];
        if (ult && performance.now() - j.seek > 120) { j.seek = performance.now(); veSeek(veTlAt(j.c, ult[0])); }
        veLcTrkInfo(`${veT('rastreando…')} ${j.n}`);
        return;
    }
    VELCT.job = null;
    if (ev.stage === 'error') veToast(`${veT('Não foi possível rastrear')}: ${ev.error}`);
    else veToast(`${veT('Máscara rastreada')}: ${j.n} ${veT('quadros')}`);
    VELC.key = '';
    veLcRender();
    veRefresh();
}

const VELC = {
    open: new Set(['basic', 'creative', 'curves', 'wheels', 'vignette']),
    ch: 'm',            // curva RGB em edição
    ct: 'rgb',          // aba das curvas: 'rgb' ou uma curva de matiz (VE_LC_HC)
    key: '', built: false,
    node: 0,            // nó em edição (índice entre os Luz e Cor do clipe, em série como no DaVinci)
    grade: null,        // grade copiada (todos os nós Luz e Cor de um clipe), como Copiar grade do DaVinci
    cmp: 0, cmpX: 0.5,  // antes/depois só na prévia: 0 desligado, 1 divisão (esquerda = antes), 2 tudo antes (Shift+D)
    qluts: new Map(),   // matte do qualificador: LUT cinza por faixa
    destacar: false,    // Destacar (DaVinci Highlight): fora da matte fica cinza na prévia
    luts: new Map(),    // cache: JSON dos valores → {f32, u16}
    gl: null,
    drag: null,
};

// ── cor ──
const veLcDec = x => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
const veLcEnc = x => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
const veLcSmooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const veLcLuma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ── rodas de cor (primárias do DaVinci Resolve: Lift / Gamma / Gain / Offset) ──
// Ponto da roda = direção de cor no plano Cb/Cr (BT.709): x → Cb (azul/amarelo), y → Cr (vermelho/ciano) —
// a mesma orientação do vetorscópio. A cor vira um deslocamento RGB que não mexe na luma (Y = 0).
// [chave da cor em v.cw, nome, chave da luz, onde age]. As 3 primeiras são as Sombras/Meios-tons/Realces de antes.
const VE_LC_RODAS = [['s', 'Lift', 'ls', 'sombras'], ['m', 'Gamma', 'lm', 'meios-tons'], ['h', 'Gain', 'lh', 'realces'],
                     ['o', 'Offset', 'lo', 'a imagem toda']];
// Ângulo (no plano Cb/Cr) do vermelho puro: o 0 do eixo de matiz das curvas (vermelho → amarelo → verde...)
const VE_LC_HUE0 = Math.atan2((1 - 0.2126) / 1.5748, -0.2126 / 1.8556);
function veLcRodaRGB(p) {
    if (!p || (Math.abs(p[0]) < 1e-4 && Math.abs(p[1]) < 1e-4)) return null;
    const cb = p[0], cr = p[1];
    return [1.5748 * cr, -0.1873 * cb - 0.4681 * cr, 1.8556 * cb];
}
function veLcRodasNeutras(v) {
    const cw = v.cw || {};
    return VE_LC_RODAS.every(([w, , k]) => !veLcRodaRGB(cw[w]) && !(v[k] || 0));
}

// Curva monótona (Fritsch–Carlson) amostrada em tabela; pontos [x, y] de 0 a 1
function veLcCurveTable(pts) {
    const T = new Float32Array(1025);
    const p = (pts && pts.length >= 2 ? pts : VE_LC_ID).slice().sort((a, b) => a[0] - b[0]);
    const n = p.length, xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    const d = [], m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
    if (n === 2) { m[0] = m[1] = d[0]; }
    else {
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
        for (let i = 0; i < n - 1; i++) {
            if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
            const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
            if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
        }
    }
    let k = 0;
    for (let j = 0; j <= 1024; j++) {
        const x = j / 1024;
        let y;
        if (x <= xs[0]) y = ys[0];
        else if (x >= xs[n - 1]) y = ys[n - 1];
        else {
            while (k < n - 2 && x > xs[k + 1]) k++;
            const h = Math.max(1e-6, xs[k + 1] - xs[k]), t = (x - xs[k]) / h, t2 = t * t, t3 = t2 * t;
            y = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * m[k + 1];
        }
        T[j] = Math.min(1, Math.max(0, y));
    }
    return T;
}
function veLcCurveAt(T, x) {
    const f = Math.min(1, Math.max(0, x)) * 1024, i = Math.min(1023, Math.floor(f));
    return T[i] + (T[i + 1] - T[i]) * (f - i);
}
function veLcCurveId(pts) {
    return !pts || pts.every(q => Math.abs(q[0] - q[1]) < 1e-4);
}

// Curvas de matiz: Hermite monótona pelos pontos (y de 0 a 1, 0,5 = neutro), em tabela de 1025. No eixo de matiz a curva é
// periódica (passa do magenta de volta ao vermelho); nos de luz/saturação, fora dos pontos fica reta (a do ponto da ponta).
// Sem pontos = reta no meio (neutra).
function veLcHcTable(pts, periodica) {
    const T = new Float32Array(1025);
    const p = (pts || []).slice().sort((a, b) => a[0] - b[0]);
    if (!p.length) { T.fill(0.5); return T; }
    if (p.length === 1) { T.fill(p[0][1]); return T; }
    const P = periodica ? [[p[p.length - 2][0] - 1, p[p.length - 2][1]], [p[p.length - 1][0] - 1, p[p.length - 1][1]], ...p,
                           [p[0][0] + 1, p[0][1]], [p[1][0] + 1, p[1][1]]]
                        : [[p[0][0] - 1, p[0][1]], [-1e-3, p[0][1]], ...p, [1 + 1e-3, p[p.length - 1][1]], [p[p.length - 1][0] + 1, p[p.length - 1][1]]];
    let k = 1;
    for (let j = 0; j <= 1024; j++) {
        const x = j / 1024;
        if (!periodica && x <= p[0][0]) { T[j] = p[0][1]; continue; }
        if (!periodica && x >= p[p.length - 1][0]) { T[j] = p[p.length - 1][1]; continue; }
        while (k < P.length - 3 && x > P[k + 1][0]) k++;
        const p0 = P[k - 1], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2];
        const h = Math.max(1e-6, p2[0] - p1[0]), t = Math.min(1, Math.max(0, (x - p1[0]) / h));
        // tangentes monótonas (Fritsch–Butland): zero num pico/vale ou ao lado de um trecho reto — entre dois pontos
        // neutros a curva fica neutra (Catmull-Rom "embalava" e mexia em todos os outros matizes)
        const inc = (a, b) => (b[1] - a[1]) / Math.max(1e-6, b[0] - a[0]);
        const tg = (dL, dR) => (dL * dR <= 0 ? 0 : 2 / (1 / dL + 1 / dR));
        const d0 = inc(p0, p1), d1 = inc(p1, p2), d2 = inc(p2, p3);
        const m1 = tg(d0, d1) * h, m2 = tg(d1, d2) * h;
        const t2 = t * t, t3 = t2 * t;
        const y = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
        T[j] = Math.min(1, Math.max(0, y));
    }
    return T;
}
const veLcHcId = pts => !pts || !pts.length || pts.every(q => Math.abs(q[1] - 0.5) < 1e-4);
const veLcHcAtivo = v => VE_LC_HC.some(([k]) => !veLcHcId(v.hc && v.hc[k]));

// Valores efetivos das rodas por canal (a mesma conta da LUT e dos números do painel, como no Resolve):
// lift (soma, mais no escuro), gain (multiplica, mais no claro), gamma (expoente) e offset (soma em tudo)
function veLcRodaParams(v) {
    const cw = v.cw || {}, o = w => veLcRodaRGB(cw[w]);
    const oS = o('s'), oM = o('m'), oH = o('h'), oO = o('o');
    return {
        lift: [0, 1, 2].map(i => (v.ls || 0) / 100 * 0.25 + (oS ? oS[i] * 0.14 : 0)),
        gain: [0, 1, 2].map(i => 1 + (v.lh || 0) / 100 * 0.5 + (oH ? oH[i] * 0.2 : 0)),
        gama: [0, 1, 2].map(i => Math.pow(2, -((v.lm || 0) / 100 * 0.7 + (oM ? oM[i] * 0.35 : 0)))),
        off: [0, 1, 2].map(i => (v.lo || 0) / 100 * 0.2 + (oO ? oO[i] * 0.1 : 0)),
    };
}

// Conta da cor: valores → LUT 3D (Float32Array N³×3, r varia mais rápido, depois g, depois b —
// igual ao .cube e à textura 3D). Roda a cada movimento de slider: só variáveis soltas, sem arrays por voxel.
// Balanço de branco, exposição e contraste agem em cada canal sozinho: saem de uma tabela por canal (N valores).
function veLcSecAtivo(v) {
    return !!(v.qe || v.qr || (v.qs ?? 100) !== 100);
}
function veLcSecParams(v) {
    if (!veLcSecAtivo(v)) return null;
    const ordena = (a, b) => [Math.min(a, b) / 100, Math.max(a, b) / 100];
    const ang = (v.qr || 0) * Math.PI / 180;
    return { h: (v.qh ?? 0) % 360, w: v.qw ?? 30, f: (v.qf ?? 50) / 100,
        s: ordena(v.qs0 ?? 10, v.qs1 ?? 100), l: ordena(v.ql0 ?? 0, v.ql1 ?? 100),
        ex: Math.pow(2, v.qe || 0), sat: (v.qs ?? 100) / 100, cos: Math.cos(ang), sin: Math.sin(ang) };
}
function veLcSecPeso(r, g, b, q) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const s = d < 1e-8 ? 0 : d / Math.max(1e-8, 1 - Math.abs(2 * l - 1));
    let hue = 0;
    if (d > 1e-8) {
        hue = 60 * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
        hue = (hue + 360) % 360;
    } else if (q.w < 180) return 0;   // cinza não tem uma matiz definida
    const dist = Math.abs((hue - q.h + 540) % 360 - 180);
    const h = q.w >= 180 ? 1 : q.f > 0 ? 1 - veLcSmooth(q.w * (1 - q.f), q.w, dist) : +(dist <= q.w);
    const faixa = (x, limites) => {
        const [a, b] = limites, e = (b - a) * q.f / 2;
        if (x < a || x > b) return 0;
        if (e < 1e-8) return 1;
        return (a <= 0 ? 1 : veLcSmooth(a, a + e, x)) * (b >= 1 ? 1 : 1 - veLcSmooth(b - e, b, x));
    };
    return h * faixa(s, q.s) * faixa(l, q.l);
}
function veLcSecCor(r, g, b, q) {
    const peso = veLcSecPeso(r, g, b, q);
    if (peso <= 0) return [r, g, b];
    let R = r, G = g, B = b;
    if (q.ex !== 1) {
        R = veLcEnc(veLcDec(R) * q.ex); G = veLcEnc(veLcDec(G) * q.ex); B = veLcEnc(veLcDec(B) * q.ex);
    }
    const Y = veLcLuma(R, G, B), cb = (B - Y) / 1.8556, cr = (R - Y) / 1.5748;
    const Cb = (cb * q.cos - cr * q.sin) * q.sat, Cr = (cb * q.sin + cr * q.cos) * q.sat;
    R = Y + 1.5748 * Cr; B = Y + 1.8556 * Cb; G = (Y - 0.2126 * R - 0.0722 * B) / 0.7152;
    const mistura = (a, z) => Math.max(0, Math.min(1, a + (z - a) * peso));
    return [mistura(r, R), mistura(g, G), mistura(b, B)];
}
// ── Qualificador do nó (DaVinci): a faixa HSL vira uma matte (0..1) tirada da ENTRADA do nó, com acabamento
// (limpar preto/branco = níveis, desfoque gaussiano, inverter) e limita a correção inteira do nó, junto com a janela.
// A matte sai de uma LUT 3D cinza (mesma conta de veLcSecPeso) para a prévia e a exportação lerem igual.
function veLcQual(v) {
    if (!v || !v.qn) return null;
    const ordena = (a, b) => [Math.min(a, b) / 100, Math.max(a, b) / 100];
    const lo = (v.qcb || 0) / 200, hi = 1 - (v.qcw || 0) / 200;
    return { h: (v.qh ?? 0) % 360, w: v.qw ?? 30, f: (v.qf ?? 50) / 100, s: ordena(v.qs0 ?? 10, v.qs1 ?? 100),
        l: ordena(v.ql0 ?? 0, v.ql1 ?? 100), lo, hi: Math.max(lo + 0.01, hi), blur: (v.qb || 0) / 100 * 0.02, inv: v.qni ? 1 : 0 };
}
function veLcQualLut(q) {
    const key = JSON.stringify([q.h, q.w, q.f, q.s, q.l]);
    let L = VELC.qluts.get(key);
    if (L) return L;
    const n = VE_LC_N_HC, f32 = new Float32Array(n * n * n * 3);
    let i = 0;
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
        const k = veLcSecPeso(r / (n - 1), g / (n - 1), b / (n - 1), q);
        f32[i++] = k; f32[i++] = k; f32[i++] = k;
    }
    L = { key, n, f32 };
    VELC.qluts.set(key, L);
    if (VELC.qluts.size > 8) VELC.qluts.delete(VELC.qluts.keys().next().value);
    return L;
}
// Conta-gotas do qualificador: o próximo clique no monitor amostra 5×5 na ENTRADA do nó (este nó e os seguintes
// desligados) e define a faixa (matiz, saturação e luz) em volta; "+" amplia a faixa atual para incluir a amostra.
function veLcHsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const s = d < 1e-8 ? 0 : d / Math.max(1e-8, 1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d > 1e-8) h = (60 * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 360) % 360;
    return [h, s * 100, l * 100];
}
function veLcGotas(mais) {
    const c = veLcClip(), f = veLcFx(c);
    if (!c) return;
    VELC.gotas = { sel: VE.sel, mais, no: f ? f.id : null };
    $ve('ve-screen').classList.add('ve-gotas');
    veToast(mais ? 'Clique em outra parte da cor para somar à seleção (Esc cancela)' : 'Clique no monitor na cor que quer isolar (Esc cancela)');
}
function veLcGotasFim() { VELC.gotas = null; $ve('ve-screen')?.classList.remove('ve-gotas'); }
function veLcGotasInit() {
    const scr = $ve('ve-screen');
    if (!scr) return;
    scr.addEventListener('pointerdown', e => {
        const g = VELC.gotas;
        if (!g) return;
        e.stopImmediatePropagation(); e.preventDefault();
        veLcGotasFim();
        const c = veLcClip();
        if (e.button !== 0 || VE.sel !== g.sel || !c) return;
        const cv = $ve('ve-canvas'), r = cv.getBoundingClientRect();
        const x = Math.round((e.clientX - r.left) / r.width * cv.width), y = Math.round((e.clientY - r.top) / r.height * cv.height);
        if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return;
        // entrada do nó: desliga este nó e os que vêm depois, amostra, devolve
        const nos = veLcNos(c), i0 = Math.max(0, nos.findIndex(n => n.id === g.no)), antes = c.fx;
        const desl = new Set(nos.slice(g.no ? i0 : 0).map(n => n.id));
        c.fx = c.fx.map(x2 => (desl.has(x2.id) ? { ...x2, on: false } : x2));
        const destacar = VELC.destacar; VELC.destacar = false;
        if (typeof veCacheInvalidate === 'function') veCacheInvalidate();
        veDrawMonitor();
        const px = cv.getContext('2d').getImageData(Math.max(0, x - 2), Math.max(0, y - 2), 5, 5).data;
        c.fx = antes; VELC.destacar = destacar;
        if (typeof veCacheInvalidate === 'function') veCacheInvalidate();
        const hs = [], ss = [], ls = [];
        let sr = 0, sg = 0, sb = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) {
            const [h, s2, l] = veLcHsl(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255);
            hs.push(h); ss.push(s2); ls.push(l); sr += px[i]; sg += px[i + 1]; sb += px[i + 2]; n++;
        }
        const hc = veLcHsl(sr / n / 255, sg / n / 255, sb / n / 255)[0];
        const dh = Math.max(...hs.map(h => Math.abs((h - hc + 540) % 360 - 180)));
        const lim = x2 => Math.max(0, Math.min(100, Math.round(x2)));
        vePushHistory();
        veLcChange(fx => {
            const v = fx.v;
            let q = { qh: Math.round(hc), qw: Math.max(12, Math.round(dh + 10)), qs0: lim(Math.min(...ss) - 12), qs1: lim(Math.max(...ss) + 12),
                ql0: lim(Math.min(...ls) - 15), ql1: lim(Math.max(...ls) + 15) };
            if (g.mais && v.qn) {
                // amplia: matiz cobre os dois centros, faixas viram a união
                const h0 = v.qh ?? 0, d = ((q.qh - h0 + 540) % 360) - 180;
                const a = Math.min(-(v.qw ?? 30), d - q.qw), b = Math.max(v.qw ?? 30, d + q.qw);
                q = { qh: Math.round((h0 + (a + b) / 2 + 360) % 360), qw: Math.min(180, Math.round((b - a) / 2)),
                    qs0: Math.min(v.qs0 ?? 10, q.qs0), qs1: Math.max(v.qs1 ?? 100, q.qs1), ql0: Math.min(v.ql0 ?? 0, q.ql0), ql1: Math.max(v.ql1 ?? 100, q.ql1) };
            }
            Object.assign(v, q, { qn: 1, qf: v.qf ?? 50 });
        });
        veRefresh();
    }, true);
    scr.ownerDocument.addEventListener('keydown', e => { if (e.key === 'Escape' && VELC.gotas) veLcGotasFim(); }, true);
}
function veLcDestacarEste(env) {
    if (!VELC.destacar || !env.f) return false;
    const f = veLcFx(veLcClip());
    return !!f && f.id === env.f.id;
}
function veLcQualExport(v) {
    const q = veLcQual(v);
    if (!q) return null;
    const L = veLcQualLut(q);
    if (!L.b64) {
        const u = new Uint16Array(L.f32.length);
        for (let i = 0; i < u.length; i++) u[i] = Math.round(L.f32[i] * 65535);
        let s = '';
        const by = new Uint8Array(u.buffer);
        for (let i = 0; i < by.length; i += 0x8000) s += String.fromCharCode.apply(null, by.subarray(i, i + 0x8000));
        L.b64 = btoa(s);
    }
    return { n: L.n, lut: L.b64, lo: q.lo, hi: q.hi, blur: q.blur, inv: q.inv };
}
// ── Look: LUT 3D .cube importada (guardada em v.cl = {nome, n, h, d: Uint16 em base64, r mais rápido}) ──
function veLcCubeParse(txt, nome) {
    let n = 0, dmin = [0, 0, 0], dmax = [1, 1, 1];
    const vals = [];
    for (let linha of String(txt).split(/\r?\n/)) {
        linha = linha.replace(/#.*/, '').trim();
        if (!linha) continue;
        const p = linha.split(/\s+/), k = p[0].toUpperCase();
        if (k === 'LUT_3D_SIZE') n = parseInt(p[1], 10);
        else if (k === 'LUT_1D_SIZE') throw new Error('LUT 1D não é suportada: use uma LUT 3D (.cube)');
        else if (k === 'DOMAIN_MIN') dmin = p.slice(1, 4).map(Number);
        else if (k === 'DOMAIN_MAX') dmax = p.slice(1, 4).map(Number);
        else if (/^[-+\d.]/.test(linha) && p.length >= 3) vals.push(+p[0], +p[1], +p[2]);
    }
    if (!(n >= 2 && n <= 65)) throw new Error('LUT_3D_SIZE inválido (aceito de 2 a 65)');
    if (vals.length !== n * n * n * 3 || vals.some(x => !isFinite(x))) throw new Error('arquivo .cube incompleto');
    const u = new Uint16Array(vals.length);
    for (let i = 0; i < u.length; i++) { const c = i % 3; u[i] = Math.round(Math.min(1, Math.max(0, (vals[i] - dmin[c]) / ((dmax[c] - dmin[c]) || 1))) * 65535); }
    let h = 2166136261;
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
    const bytes = new Uint8Array(u.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { nome: String(nome || 'LUT').replace(/\.cube$/i, ''), n, h: h.toString(16), d: btoa(s) };
}
function veLcCubeDec(cl) {
    if (!cl || !cl.d) return null;
    VELC.cubes = VELC.cubes || new Map();
    let L = VELC.cubes.get(cl.h);
    if (!L) {
        const bin = atob(cl.d), b = new Uint8Array(bin.length);
        for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i);
        const u = new Uint16Array(b.buffer), f = new Float32Array(u.length);
        for (let i = 0; i < u.length; i++) f[i] = u[i] / 65535;
        L = { n: cl.n, f };
        VELC.cubes.set(cl.h, L);
        if (VELC.cubes.size > 6) VELC.cubes.delete(VELC.cubes.keys().next().value);
    }
    return L;
}
function veLcCubeAmostra(L, r, g, b) {
    const n = L.n, f = L.f, m = n - 1, x = r * m, y = g * m, z = b * m;
    const x0 = Math.min(m - 1, Math.floor(x)), y0 = Math.min(m - 1, Math.floor(y)), z0 = Math.min(m - 1, Math.floor(z));
    const fx = x - x0, fy = y - y0, fz = z - z0, q = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
        const at = (i, j, k) => f[(((z0 + k) * n + y0 + j) * n + x0 + i) * 3 + c];
        const c00 = at(0, 0, 0) * (1 - fx) + at(1, 0, 0) * fx, c10 = at(0, 1, 0) * (1 - fx) + at(1, 1, 0) * fx;
        const c01 = at(0, 0, 1) * (1 - fx) + at(1, 0, 1) * fx, c11 = at(0, 1, 1) * (1 - fx) + at(1, 1, 1) * fx;
        q[c] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
    }
    return q;
}

// ── Gerenciamento de cor (Color Space Transform do DaVinci): log da câmera → linear de cena → gamut Rec.709 →
// mapeamento de tom → gama de saída. Roda no começo da LUT 3D (prévia e exportação usam a mesma conta).
// Curvas e primárias das especificações oficiais (Sony, Panasonic, Canon, ARRI, Apple, Fujifilm, Nikon).
const VE_LC_CST = [
    null,
    { nome: 'Sony S-Log3', gam: [0.766, 0.275, 0.225, 0.800, 0.089, -0.087], lin: x => x >= 171.2102946929 / 1023
        ? Math.pow(10, (x * 1023 - 420) / 261.5) * 0.19 - 0.01 : (x * 1023 - 95) * 0.01125 / (171.2102946929 - 95) },
    { nome: 'Panasonic V-Log', gam: [0.730, 0.280, 0.165, 0.840, 0.100, -0.030], lin: x => x < 0.181
        ? (x - 0.125) / 5.6 : Math.pow(10, (x - 0.598206) / 0.241514) - 0.00873 },
    { nome: 'Canon C-Log3', gam: [0.740, 0.270, 0.170, 1.140, 0.080, -0.100], lin: x => 0.9 * (x < 0.097465473
        ? -(Math.pow(10, (0.12783901 - x) / 0.36726845) - 1) / 14.98325 : x <= 0.15277891 ? (x - 0.12512219) / 1.9754798
        : (Math.pow(10, (x - 0.12240537) / 0.36726845) - 1) / 14.98325) },
    { nome: 'ARRI LogC3', gam: [0.6840, 0.3130, 0.2210, 0.8480, 0.0861, -0.1020], lin: x => x > 0.149658
        ? (Math.pow(10, (x - 0.385537) / 0.247190) - 0.052272) / 5.555556 : (x - 0.092809) / 5.367655 },
    { nome: 'Apple Log', gam: [0.708, 0.292, 0.170, 0.797, 0.131, 0.046], lin: x => x >= 0.01801385
        ? Math.pow(2, (x - 0.69336945) / 0.08550479) - 0.00964052 : x >= 0 ? Math.sqrt(x / 47.28711236) - 0.05641088 : -0.05641088 },
    { nome: 'Fujifilm F-Log2', gam: [0.708, 0.292, 0.170, 0.797, 0.131, 0.046], lin: x => x >= 0.100686685370811
        ? (Math.pow(10, (x - 0.384316) / 0.245281) - 0.064829) / 5.555556 : (x - 0.092864) / 8.799461 },
    { nome: 'Nikon N-Log', gam: [0.708, 0.292, 0.170, 0.797, 0.131, 0.046], lin: x => { const y = x * 1023;
        return y < 452 ? Math.pow(y / 650, 3) - 0.0075 : Math.exp((y - 619) / 150); } },
];
const VE_LC_CST_SAIDA = ['Gamma 2.4', 'sRGB', 'Rec.709 (OETF)'];
const VE_LC_CST_TOM = ['Nenhum', 'Simples', 'DaVinci'];
function veLcRgbXyz(pr) {
    const [xr, yr, xg, yg, xb, yb] = pr, W = [0.3127 / 0.3290, 1, (1 - 0.3127 - 0.3290) / 0.3290];
    const P = [[xr / yr, xg / yg, xb / yb], [1, 1, 1], [(1 - xr - yr) / yr, (1 - xg - yg) / yg, (1 - xb - yb) / yb]];
    const I = veLcInv3(P), S = [0, 1, 2].map(i => I[i][0] * W[0] + I[i][1] * W[1] + I[i][2] * W[2]);
    return P.map(l => l.map((x, j) => x * S[j]));
}
function veLcInv3(m) {
    const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    return [[A / D, (c * h - b * i) / D, (b * f - c * e) / D], [B / D, (a * i - c * g) / D, (c * d - a * f) / D], [C / D, (b * g - a * h) / D, (a * e - b * d) / D]];
}
function veLcMul3(a, b) { return a.map(l => [0, 1, 2].map(j => l[0] * b[0][j] + l[1] * b[1][j] + l[2] * b[2][j])); }
function veLcCst(v) {
    const e = VE_LC_CST[Math.round(v.cin || 0)];
    if (!e) return null;
    const M = veLcMul3(veLcInv3(veLcRgbXyz([0.64, 0.33, 0.30, 0.60, 0.15, 0.06])), veLcRgbXyz(e.gam));
    const ex = Math.pow(2, v.cexp || 0), tom = Math.round(v.ctm ?? 2), sai = Math.round(v.cout || 0);
    // ombro: linear até k, depois encosta em 1 (derivada contínua)
    const omb = (x, k) => x <= k ? x : k + (1 - k) * ((x - k) / (1 - k)) / (1 + (x - k) / (1 - k));
    const enc = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return sai === 1 ? (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)
        : sai === 2 ? (x < 0.018 ? 4.5 * x : 1.099 * Math.pow(x, 0.45) - 0.099) : Math.pow(x, 1 / 2.4); };
    return (r, g, b) => {
        r = e.lin(r) * ex; g = e.lin(g) * ex; b = e.lin(b) * ex;
        let R = M[0][0] * r + M[0][1] * g + M[0][2] * b, G = M[1][0] * r + M[1][1] * g + M[1][2] * b, B = M[2][0] * r + M[2][1] * g + M[2][2] * b;
        // fora do gamut Rec.709 (negativo): puxa para o cinza da mesma luz em vez de cortar o canal
        const Y = Math.max(0, 0.2126 * R + 0.7152 * G + 0.0722 * B), mn = Math.min(R, G, B);
        if (mn < 0) { const t = Y / Math.max(1e-6, Y - mn); R = Y + (R - Y) * t; G = Y + (G - Y) * t; B = Y + (B - Y) * t; }
        if (tom === 1) { R = omb(R, 0.8); G = omb(G, 0.8); B = omb(B, 0.8); }
        else if (tom === 2) {
            // DaVinci: ombro pelo maior canal (mantém o matiz) com joelho baixo, e realce estourado dessatura aos poucos
            const mx = Math.max(R, G, B);
            if (mx > 0.5) { const k = omb(mx, 0.5) / mx, d = Math.min(1, Math.max(0, (mx - 1) / 6)), L = (0.2126 * R + 0.7152 * G + 0.0722 * B) * k;
                R = R * k; G = G * k; B = B * k; R += (L - R) * d * 0.6; G += (L - G) * d * 0.6; B += (L - B) * d * 0.6; }
        }
        return [enc(R), enc(G), enc(B)];
    };
}

// Rodas HDR: zonas centradas em EV (0 = cinza 18%); Escuro/Sombra pesam tudo abaixo do centro, Luz/Realce tudo acima
const VE_LC_HDR_ZONAS = [['d', -3.5, -1], ['s', -1.2, -1], ['l', 0.8, 1], ['h', 2, 1]];
function veLcHdr(v) {
    const zs = VE_LC_HDR_ZONAS.map(([z, c, lado]) => {
        const e = v['hz' + z + 'e'] || 0, t = (v['hz' + z + 't'] || 0) / 100, g = (v['hz' + z + 'g'] || 0) / 100, s = (v['hz' + z + 's'] ?? 100) / 100;
        if (!e && !t && !g && s === 1) return null;
        // ganho em EV por canal (temperatura/tint como no balanço de branco, metade da força)
        return { c, lado, s, lg: [e + 0.5 * (0.35 * t + 0.1 * g), e - 0.5 * 0.22 * g, e + 0.5 * (-0.35 * t + 0.1 * g)] };
    }).filter(Boolean);
    if (!zs.length) return null;
    const f = 0.4 + 2.6 * ((v.hzf ?? 50) / 100);   // meia largura da transição, em EV
    return (r, g, b) => {
        let R = veLcDec(Math.max(0, r)), G = veLcDec(Math.max(0, g)), B = veLcDec(Math.max(0, b));
        const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, ev = Math.log2(Math.max(Y, 1e-5) / 0.18);
        const lg = [0, 0, 0];
        let k = 1;
        zs.forEach(z => {
            const w = z.lado < 0 ? 1 - veLcSmooth(z.c - f, z.c + f, ev) : veLcSmooth(z.c - f, z.c + f, ev);
            if (w <= 0) return;
            lg[0] += w * z.lg[0]; lg[1] += w * z.lg[1]; lg[2] += w * z.lg[2];
            k *= 1 + w * (z.s - 1);
        });
        R *= Math.pow(2, lg[0]); G *= Math.pow(2, lg[1]); B *= Math.pow(2, lg[2]);
        if (k !== 1) { const L = 0.2126 * R + 0.7152 * G + 0.0722 * B; R = L + (R - L) * k; G = L + (G - L) * k; B = L + (B - L) * k; }
        const cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
        return [cl(veLcEnc(cl(R))), cl(veLcEnc(cl(G))), cl(veLcEnc(cl(B)))];
    };
}

function veLcBuildLut(v, N) {
    const secundaria = veLcSecParams(v);
    const lutL = veLcCubeDec(v.cl), lutK = Math.min(1, Math.max(0, (v.lutm ?? 100) / 100));
    const kT = v.temp / 100, kG = v.tint / 100, ex = Math.pow(2, v.exp);
    const gain = [Math.pow(2, 0.35 * kT + 0.1 * kG) * ex, Math.pow(2, -0.22 * kG) * ex, Math.pow(2, -0.35 * kT + 0.1 * kG) * ex];
    const wbOn = kT || kG || v.exp;
    const kBr = (v.bri || 0) / 100, gBr = Math.pow(2, -kBr * 0.8);   // brilho: gama nos meios-tons (pontas fixas)
    const kC = v.ct / 100, kH = v.hi / 100, kS = v.sh / 100, kW = v.wh / 100, kB = v.bl / 100;
    const sat = v.sat / 100, kF = v.fade / 100, kV = v.vib / 100;
    const cv = v.cv || {}, tab = {};
    VE_LC_CURVAS.forEach(ch => { if (!veLcCurveId(cv[ch])) tab[ch] = veLcCurveTable(cv[ch]); });
    const tM = tab.m, tR = tab.r, tG = tab.g, tB = tab.b;
    const cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
    // rodas: lift (soma, mais no escuro), gain (multiplica, mais no claro), gamma (curva o meio), offset (soma), por canal
    const rodas = !veLcRodasNeutras(v);
    const { lift, gain: gainR, gama, off } = veLcRodaParams(v);
    const roda = (x, i) => { x = cl(x + lift[i] * (1 - x)); x = cl(x * gainR[i]); return cl(Math.pow(x, gama[i]) + off[i]); };
    // 1) balanço de branco e exposição (em luz linear); 2) contraste: curva em S em volta do pivô
    // (pivô 0,5 = a curva de antes: 2x² / 1 − 2(1−x)²)
    const pv = Math.min(0.95, Math.max(0.05, (v.piv ?? 50) / 100));
    const sCurva = x => x < pv ? pv * (x / pv) * (x / pv) : 1 - (1 - pv) * ((1 - x) / (1 - pv)) * ((1 - x) / (1 - pv));
    const canal = [0, 1, 2].map(i => {
        const t = new Float64Array(N);
        for (let j = 0; j < N; j++) {
            let x = j / (N - 1);
            if (wbOn) x = veLcEnc(veLcDec(x) * gain[i]);
            if (kBr && x > 0 && x < 1) x = Math.pow(x, gBr);
            if (kC && x >= 0 && x <= 1) x += kC * (sCurva(x) - x);
            t[j] = x;
        }
        return t;
    });
    // rotação de matiz (gira a cor no plano Cb/Cr: a luma não muda) e curvas de matiz/saturação
    const rot = (v.hue || 0) * Math.PI / 180, cR0 = Math.cos(rot), sR0 = Math.sin(rot);
    const hc = v.hc || {}, H = {};
    VE_LC_HC.forEach(([k, , eixo]) => { if (!veLcHcId(hc[k])) H[k] = veLcHcTable(hc[k], eixo === 'h'); });
    const hcOn = Object.keys(H).length > 0, giro = Math.abs(rot) > 1e-6, DPI = Math.PI * 2;
    const [cR, cG, cB] = canal;
    const vW = x => x + kW * 0.25 * Math.pow(cl(x), 2.5);
    const vB = x => { const y = 1 - cl(x); return x + kB * 0.2 * y * y * y; };
    const cst = veLcCst(v);
    const hdr = veLcHdr(v);
    const tabAt = (t, x) => { x = cl(x) * (N - 1); const i = Math.min(N - 2, Math.floor(x)), f = x - i; return t[i] + (t[i + 1] - t[i]) * f; };
    const out = new Float32Array(N * N * N * 3);
    let o = 0;
    for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++) {
        let r, g, b, L;
        if (cst) {
            [r, g, b] = cst(ri / (N - 1), gi / (N - 1), bi / (N - 1));
            r = tabAt(cR, r); g = tabAt(cG, g); b = tabAt(cB, b);
        } else { r = cR[ri]; g = cG[gi]; b = cB[bi]; }
        // 3) realces (escala a luz das partes claras) e sombras (soma nas partes escuras, sem mexer no preto puro)
        if (kH || kS) {
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            if (kH && L > 1e-4) {
                let k = (L + kH * 0.3 * veLcSmooth(0.3, 1, L) * Math.max(1, L)) / L;
                if (k < 0) k = 0;
                r *= k; g *= k; b *= k;
            }
            if (kS) {
                const d = kS * 0.25 * (1 - veLcSmooth(0, 0.7, L)) * Math.min(1, Math.max(0, L) / 0.08);
                r += d; g += d; b += d;
            }
        }
        // 4) brancos e pretos: puxam as pontas
        if (kW) { r = vW(r); g = vW(g); b = vW(b); }
        if (kB) { r = vB(r); g = vB(g); b = vB(b); }
        // 5) saturação
        if (sat !== 1) {
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat;
        }
        // 6) criativo: filme desbotado (levanta o preto, tira um pouco de cor) e vibração (satura o que tem pouca cor)
        // filme desbotado e vibração negativa medidos contra o Lumetri (render do Premiere × fonte, "Respeite o seu
        // voto": desbotado 86 + vibração −100): o preto sobe, o branco desce, os meios escurecem; vibração −100 deixa
        // ~1/3 da cor (mais nas cores fortes), em vez de apagar o que tem pouca cor
        if (kF) {   // curva medida com desbotado 86 (VE_LC_FADE), proporcional ao valor
            const t = kF / 0.858, X = VE_LC_FADE[0], Yf = VE_LC_FADE[1];
            const cv = x => { x = cl(x); let i = 1; while (i < X.length - 1 && x > X[i]) i++; const y = Yf[i - 1] + (Yf[i] - Yf[i - 1]) * (x - X[i - 1]) / Math.max(1e-6, X[i] - X[i - 1]); return x + t * (y - x); };
            r = cv(r); g = cv(g); b = cv(b);
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const f = 1 - 0.2 * kF;
            r = L + (r - L) * f; g = L + (g - L) * f; b = L + (b - L) * f;
        }
        if (kV) {
            const R = cl(r), G = cl(g), B = cl(b);
            const s = Math.max(R, G, B) - Math.min(R, G, B);
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const f = kV > 0 ? 1 + kV * (1 - s) : Math.max(0, 1 + kV * (0.55 - 0.1 * s));
            r = L + (r - L) * f; g = L + (g - L) * f; b = L + (b - L) * f;
        }
        r = cl(r); g = cl(g); b = cl(b);
        // 7) curvas: RGB (todas) e depois cada canal
        if (tM) { r = veLcCurveAt(tM, r); g = veLcCurveAt(tM, g); b = veLcCurveAt(tM, b); }
        if (tR) r = veLcCurveAt(tR, r);
        if (tG) g = veLcCurveAt(tG, g);
        if (tB) b = veLcCurveAt(tB, b);
        // 7b) rotação de matiz e curvas de Matiz/Saturação (como no Lumetri, depois das curvas RGB): no plano Y/Cb/Cr
        if (giro || hcOn) {
            let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Cb = (b - Y) / 1.8556, Cr = (r - Y) / 1.5748;
            if (giro) { const a = Cb * cR0 - Cr * sR0; Cr = Cb * sR0 + Cr * cR0; Cb = a; }
            if (hcOn) {
                const C = Math.hypot(Cb, Cr);
                // cinza não tem matiz: as curvas por matiz entram aos poucos conforme a cor aparece
                const wC = veLcSmooth(0, 0.06, C);
                let h = (Math.atan2(Cr, Cb) - VE_LC_HUE0) / DPI;
                h -= Math.floor(h);
                let k = 1, gira = 0;
                if (H.hs) k *= 1 + (veLcCurveAt(H.hs, h) * 2 - 1) * wC;              // 0 → sem cor, 1 → dobro
                if (H.ls) k *= veLcCurveAt(H.ls, cl(Y)) * 2;
                if (H.ss) k *= veLcCurveAt(H.ss, Math.min(1, C * 2)) * 2;
                if (H.sl) Y = Math.max(0, Y * (1 + (veLcCurveAt(H.sl, Math.min(1, C * 2)) - 0.5) * 1.2));   // Sat × Luz: sobe/desce a luma pela saturação
                if (H.hh) gira = (veLcCurveAt(H.hh, h) - 0.5) * DPI * wC;            // ±180°
                if (H.hl) Y = Math.max(0, Y * (1 + (veLcCurveAt(H.hl, h) - 0.5) * 1.6 * wC));
                if (gira) { const cg = Math.cos(gira), sg = Math.sin(gira), a = Cb * cg - Cr * sg; Cr = Cb * sg + Cr * cg; Cb = a; }
                Cb *= k; Cr *= k;
            }
            r = Y + 1.5748 * Cr; b = Y + 1.8556 * Cb; g = (Y - 0.2126 * r - 0.0722 * b) / 0.7152;
            r = cl(r); g = cl(g); b = cl(b);
        }
        // 8) rodas de cor (depois das curvas, como no Lumetri)
        if (rodas) { r = roda(r, 0); g = roda(g, 1); b = roda(b, 2); }
        // 8b) rodas HDR: em luz linear, peso de cada zona pelo EV do pixel em relação ao cinza 18%
        if (hdr) [r, g, b] = hdr(r, g, b);
        // 9) HSL secundário: a seleção e a correção usam a cor já ajustada acima.
        if (secundaria) [r, g, b] = veLcSecCor(r, g, b, secundaria);
        // 10) look: LUT .cube importada, depois de tudo, misturada pela intensidade
        if (lutL) { const q = veLcCubeAmostra(lutL, cl(r), cl(g), cl(b)); r += (q[0] - r) * lutK; g += (q[1] - g) * lutK; b += (q[2] - b) * lutK; }
        out[o++] = r; out[o++] = g; out[o++] = b;
    }
    return out;
}

// Parte de cor dos valores (o que entra na LUT)
// Filme desbotado do Lumetri com valor 86, medido por quantis (fonte × render do Premiere): preto sobe, meios descem,
// branco para em ~0,83. Outros valores: a mesma curva, proporcional.
const VE_LC_FADE = [[0, 0.03, 0.111, 0.199, 0.287, 0.379, 0.459, 0.541, 0.635, 0.954, 1],
    [0.102, 0.108, 0.137, 0.157, 0.197, 0.254, 0.329, 0.419, 0.597, 0.826, 0.826]];
const VE_LC_FORA_LUT = new Set(['sharp', 'vig', 'clar', 'tex', 'hrec', 'sabr', 'mk', 'mkx', 'mky', 'mkw', 'mkh', 'mkf', 'mki', 'mkr', 'qn', 'qni', 'qcb', 'qcw', 'qb']);   // rodam depois da LUT, na imagem
function veLcColorKey(v) {
    const o = {};
    const secundaria = veLcSecAtivo(v);
    VE_FX.lc.params.forEach(p => { if (!VE_LC_FORA_LUT.has(p.k) && (secundaria || !p.k.startsWith('q'))) o[p.k] = v[p.k] ?? p.def; });
    o.cv = {};
    VE_LC_CURVAS.forEach(ch => { if (!veLcCurveId(v.cv && v.cv[ch])) o.cv[ch] = v.cv[ch]; });
    o.cw = {};
    VE_LC_RODAS.forEach(([w]) => { if (veLcRodaRGB(v.cw && v.cw[w])) o.cw[w] = v.cw[w]; });
    o.hc = {};
    VE_LC_HC.forEach(([k]) => { if (!veLcHcId(v.hc && v.hc[k])) o.hc[k] = v.hc[k]; });
    o.cl = v.cl && v.cl.d ? v.cl.h : '';
    return JSON.stringify(o);
}
function veLcColorNeutral(v) {
    return VE_FX.lc.params.every(p => VE_LC_FORA_LUT.has(p.k) || (!veLcSecAtivo(v) && p.k.startsWith('q')) || (v[p.k] ?? p.def) === p.def)
        && VE_LC_CURVAS.every(ch => veLcCurveId(v.cv && v.cv[ch])) && veLcRodasNeutras(v) && !veLcHcAtivo(v) && !(v.cl && v.cl.d);
}

// LUT 3D com cache (arrastar um slider volta a valores já vistos)
function veLcLut(v) {
    const key = veLcColorKey(v);
    let L = VELC.luts.get(key);
    if (L) return L;
    const n = veLcHcAtivo(v) || veLcSecAtivo(v) || (v.cl && v.cl.d) || v.cin ? VE_LC_N_HC : VE_LC_N;
    L = { key, n, f32: veLcBuildLut(v, n), b64: null };
    VELC.luts.set(key, L);
    if (VELC.luts.size > 24) VELC.luts.delete(VELC.luts.keys().next().value);
    return L;
}

// Para a exportação: LUT em Uint16 (0..65535), little-endian, base64
function veLcLutB64(v) {
    const L = veLcLut(v);
    if (!L.b64) {
        const u = new Uint16Array(L.f32.length);
        for (let i = 0; i < u.length; i++) u[i] = Math.round(L.f32[i] * 65535);
        const bytes = new Uint8Array(u.buffer);
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        L.b64 = btoa(s);
    }
    return L.b64;
}

// ── prévia por WebGL2, em passadas (texturas intermediárias em meio-float quando a placa deixa):
// 1) LUT (trilinear) → 2) Clareza: luma desfocada (gaussiano em 2 passadas, numa resolução menor) e
// Y += k·(Y − desfoque)·4Y(1−Y) → 3) nitidez (unsharp 5×5 binomial na luma, como o ffmpeg) → vinheta ──
const VE_LC_VS = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const VE_LC_FS_LUT = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D img; uniform sampler3D lut; uniform float useLut, N;
void main() {
    vec4 s = texture(img, vec2(uv.x, 1.0 - uv.y));
    vec3 c = useLut > 0.5 ? texture(lut, s.rgb * ((N - 1.0) / N) + 0.5 / N).rgb : s.rgb;
    o = vec4(c, s.a);
}`;
// desfoque gaussiano de uma direção; luma = 1 lê a luma da imagem, senão o canal R (2ª passada)
const VE_LC_FS_BLUR = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 dir; uniform float sig, luma; uniform int K;
void main() {
    float acc = 0.0, ws = 0.0;
    for (int i = -64; i <= 64; i++) {
        if (i < -K || i > K) continue;
        float w = exp(-0.5 * float(i * i) / (sig * sig));
        vec4 q = texture(src, uv + dir * float(i));
        acc += w * (luma > 0.5 ? dot(q.rgb, vec3(0.2126, 0.7152, 0.0722)) : q.r);
        ws += w;
    }
    o = vec4(acc / ws, 0.0, 0.0, 1.0);
}`;
const VE_LC_FS_CLAR = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, blur; uniform float k;
void main() {
    vec4 s = texture(src, uv);
    float Y = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)), t = clamp(Y, 0.0, 1.0);
    o = vec4(clamp(s.rgb + k * (Y - texture(blur, uv).r) * 4.0 * t * (1.0 - t), 0.0, 1.0), s.a);
}`;
// Estágio local (a luma desfocada decide): modo 0 = Clareza, 1 = Textura, 2 = Realces/Sombras locais.
// Realces/Sombras: o deslocamento depende só da luma DESFOCADA (máscara suave) e é somado igual na região inteira,
// então o contraste interno e as bordas ficam como estavam (sem halo).
// m = smooth(0,35..0,95; luma desfocada) → desce até 0,35·k ; sombras: sobe k·0,30·(1 − Y) onde a região é escura.
const VE_LC_FS_LOC = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, blur; uniform float k, kh, ks; uniform int mode;
void main() {
    vec4 s = texture(src, uv);
    float Y = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)), t = clamp(Y, 0.0, 1.0), b = texture(blur, uv).r, d = 0.0;
    if (mode == 0) d = k * (Y - b) * 4.0 * t * (1.0 - t);
    else if (mode == 1) d = k * (Y - b);
    else {
        // máscara que não se afasta mais de 0,06 do próprio pixel: na borda dura o desfoque vaza o outro lado e
        // faria halo; assim só o que é região (variação lenta) conta, e a textura (< 0,06) passa intacta
        b = clamp(b, Y - 0.06, Y + 0.06);
        d = -kh * 0.35 * smoothstep(0.35, 0.95, b) + ks * 0.30 * (1.0 - smoothstep(0.05, 0.5, b)) * (1.0 - t);
    }
    o = vec4(clamp(s.rgb + d, 0.0, 1.0), s.a);
}`;
// matte do qualificador: entrada do nó → LUT cinza → níveis (limpar preto/branco), no canal R
const VE_LC_FS_KEY = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D img; uniform highp sampler3D lut; uniform float N, lo, hi;
void main() {
    vec3 s = texture(img, vec2(uv.x, 1.0 - uv.y)).rgb;
    float k = texture(lut, s * ((N - 1.0) / N) + 0.5 / N).r;
    o = vec4(clamp((k - lo) / (hi - lo), 0.0, 1.0), 0.0, 0.0, 1.0);
}`;
const VE_LC_FS_FIM = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, orig, key; uniform float sharp, ang, mk, mf, mi, mr, qk, qi, dest;
uniform vec2 px, msz, mc, mh;
void main() {
    vec4 s = texture(src, uv);
    vec3 c = s.rgb;
    if (sharp > 0.0) {
        float w[5] = float[5](1.0, 4.0, 6.0, 4.0, 1.0), bl = 0.0;
        for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++)
            bl += w[i] * w[j] * dot(texture(src, uv + vec2(float(i - 2), float(j - 2)) * px).rgb, vec3(0.299, 0.587, 0.114));
        c += sharp * (dot(c, vec3(0.299, 0.587, 0.114)) - bl / 256.0);
    }
    if (ang > 0.0) {
        vec2 d = (vec2(uv.x, 1.0 - uv.y) - 0.5) * msz;
        float k = cos(ang * length(d) / length(msz * 0.5));
        c *= k * k * k * k;
    }
    c = clamp(c, 0.0, 1.0);
    if (mk > 0.5) {
        // giro da janela em px (quadro não quadrado): d = R(−mr)·(p − c)
        vec2 p = vec2(uv.x, 1.0 - uv.y), d0 = (p - mc) * msz;
        float cr = cos(mr), sr = sin(mr);
        vec2 q = vec2(cr * d0.x + sr * d0.y, cr * d0.y - sr * d0.x) / (mh * msz);
        float d = mk < 1.5 ? length(q) : max(abs(q.x), abs(q.y));
        float m = 1.0 - smoothstep(1.0 - mf, 1.0001, d);
        if (mi > 0.5) m = 1.0 - m;
        if (qk < 0.5) c = mix(texture(orig, p).rgb, c, m);
        else c = mix(texture(orig, p).rgb, c, m * (qi > 0.5 ? 1.0 - texture(key, uv).r : texture(key, uv).r));
    } else if (qk > 0.5) {
        float k = texture(key, uv).r;
        if (qi > 0.5) k = 1.0 - k;
        c = mix(texture(orig, vec2(uv.x, 1.0 - uv.y)).rgb, c, k);
    }
    if (dest > 0.5) {
        // Destacar: só o que a correção alcança fica com cor; o resto vira cinza médio
        float k = 1.0;
        if (qk > 0.5) { k = texture(key, uv).r; if (qi > 0.5) k = 1.0 - k; }
        if (mk > 0.5) {
            vec2 p = vec2(uv.x, 1.0 - uv.y), d0 = (p - mc) * msz;
            float cr = cos(mr), sr = sin(mr);
            vec2 q = vec2(cr * d0.x + sr * d0.y, cr * d0.y - sr * d0.x) / (mh * msz);
            float d = mk < 1.5 ? length(q) : max(abs(q.x), abs(q.y));
            float m = 1.0 - smoothstep(1.0 - mf, 1.0001, d);
            k *= mi > 0.5 ? 1.0 - m : m;
        }
        c = mix(vec3(0.5), c, k);
    }
    o = vec4(c, s.a);
}`;

function veLcHalf(f32) {
    // float32 → float16 (para a textura 3D filtrável)
    const out = new Uint16Array(f32.length), fb = new Float32Array(1), ib = new Uint32Array(fb.buffer);
    for (let i = 0; i < f32.length; i++) {
        fb[0] = f32[i];
        const x = ib[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
        if (e <= 0) {
            const valor = (m | 0x800000) / Math.pow(2, 14 - e), inteiro = Math.floor(valor), resto = valor - inteiro;
            out[i] = s | (inteiro + (resto > 0.5 || (resto === 0.5 && (inteiro & 1)) ? 1 : 0));
        } else if (e >= 31) out[i] = s | 0x7c00 | (((x >>> 23) & 0xff) === 255 && m ? 0x200 : 0);
        // Soma propaga o transporte da mantissa para o expoente; OR corrompia valores perto de 0,5 e 1.
        else out[i] = s | ((e << 10) + ((m + 0xfff + ((m >>> 13) & 1)) >> 13));
    }
    return out;
}

function veLcGL() {
    // WebGL perdido (GPU reiniciada): recria em vez de ficar sem Luz e Cor até reabrir o app
    if (VELC.gl && VELC.gl.gl.isContextLost()) VELC.gl = null;
    // falhou ao criar (GPU reiniciando, limite de contextos): tenta de novo a cada 3 s, não desiste para sempre
    if (VELC.gl === false && Date.now() - (VELC.glFalhou || 0) > 3000) VELC.gl = null;
    if (VELC.gl !== null) return VELC.gl || false;
    try {
        const cv = document.createElement('canvas');
        const gl = cv.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
        if (!gl) throw new Error('sem WebGL2');
        const meio = !!gl.getExtension('EXT_color_buffer_float');   // texturas intermediárias em meio-float
        const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const vs = sh(gl.VERTEX_SHADER, VE_LC_VS);
        const prog = (fs, nomes) => {
            const pr = gl.createProgram();
            gl.attachShader(pr, vs);
            gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
            gl.bindAttribLocation(pr, 0, 'p');
            gl.linkProgram(pr);
            if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
            const u = {};
            nomes.forEach(n => { u[n] = gl.getUniformLocation(pr, n); });
            return { pr, u };
        };
        const P = {
            lut: prog(VE_LC_FS_LUT, ['img', 'lut', 'useLut', 'N']),
            blur: prog(VE_LC_FS_BLUR, ['src', 'dir', 'sig', 'luma', 'K']),
            clar: prog(VE_LC_FS_CLAR, ['src', 'blur', 'k']),
            loc: prog(VE_LC_FS_LOC, ['src', 'blur', 'k', 'kh', 'ks', 'mode']),
            key: prog(VE_LC_FS_KEY, ['img', 'lut', 'N', 'lo', 'hi']),
            fim: prog(VE_LC_FS_FIM, ['src', 'orig', 'key', 'qk', 'qi', 'dest', 'sharp', 'ang', 'px', 'msz', 'mk', 'mf', 'mi', 'mc', 'mh', 'mr']),
        };
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const tex = (target, linear) => {
            const t = gl.createTexture();
            gl.bindTexture(target, t);
            [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(w => gl.texParameteri(target, w, gl.CLAMP_TO_EDGE));
            gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
            gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
            return t;
        };
        const img = tex(gl.TEXTURE_2D, false), lut = tex(gl.TEXTURE_3D, true), qlut = tex(gl.TEXTURE_3D, true);
        // alvos intermediários: a imagem com a LUT (A), com a clareza (B) e o desfoque em 2 passadas (H, V)
        const alvo = linear => ({ t: tex(gl.TEXTURE_2D, linear), fb: gl.createFramebuffer(), w: 0, h: 0 });
        const T = { A: alvo(false), B: alvo(false), C: alvo(false), H: alvo(true), V: alvo(true), K: alvo(true) };
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);   // linhas da LUT (33 × 6 bytes) não são múltiplas de 4
        const linear = gl.createSampler();
        gl.samplerParameteri(linear, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.samplerParameteri(linear, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.samplerParameteri(linear, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.samplerParameteri(linear, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        VELC.gl = { cv, gl, P, img, lut, qlut, qlutKey: null, T, meio, linear, lutKey: null };
        // recriado depois de falhar: quadros guardados sem o Luz e Cor não valem mais
        if (VELC.glFalhou || VELC.glJaCriado) {
            if (typeof VEFX === 'object' && VEFX.quadros) VEFX.quadros.clear();
            if (typeof veCacheClear === 'function') setTimeout(() => veCacheClear(false), 0);
        }
        VELC.glJaCriado = true; VELC.glFalhou = 0;
        if (typeof veGpuObservar === 'function') veGpuObservar(cv, gl, () => { VELC.gl = null; });
    } catch (e) {
        console.warn('[Luz e Cor] WebGL2 indisponível:', e);
        VELC.gl = false;
        VELC.glFalhou = Date.now();
    }
    return VELC.gl;
}

// Garante o tamanho de um alvo intermediário e o deixa como destino do desenho
function veLcAlvo(G, A, w, h) {
    const gl = G.gl;
    if (A.w !== w || A.h !== h) {
        // numa unidade só para isso: na 0 está a entrada da passada (trocá-la fazia a passada ler a própria saída)
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, A.t);
        if (G.meio) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, A.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A.t, 0);
        A.w = w; A.h = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.fb);
    gl.viewport(0, 0, w, h);
}
function veLcUsar(G, unidade, t) {
    const gl = G.gl;
    gl.activeTexture(gl.TEXTURE0 + unidade);
    gl.bindTexture(gl.TEXTURE_2D, t);
}

// draw do efeito (ver VE_FX.lc em editor-fx.js)
function veLcDraw(a, v, env) {
    if (VELC.cmp === 2) return a;
    const G = veLcGL();
    if (!G) return a;
    const { cv, gl, P, T } = G, { w, h } = env;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const cor = !veLcColorNeutral(v);
    let n = VE_LC_N;
    if (cor) {
        const L = veLcLut(v);
        n = L.n;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, G.lut);
        if (G.lutKey !== L.key) {
            if (!L.f16) L.f16 = veLcHalf(L.f32);
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, n, n, n, 0, gl.RGB, gl.HALF_FLOAT, L.f16);
            G.lutKey = L.key;
        }
    }
    // 1) LUT → A
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, G.img);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a.cv);
    veLcAlvo(G, T.A, w, h);
    gl.useProgram(P.lut.pr);
    gl.uniform1i(P.lut.u.img, 0);
    gl.uniform1i(P.lut.u.lut, 1);
    gl.uniform1f(P.lut.u.useLut, cor ? 1 : 0);
    gl.uniform1f(P.lut.u.N, n);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    let fonte = T.A;
    // 2) estágios locais, em ordem: Realces/Sombras → Clareza → Textura. Cada um desfoca a luma do que recebeu
    // (sigma em pixels da prévia: o da mídia × escala) numa grade reduzida e corrige em volta dela (a exportação faz igual)
    const estagios = [];
    if (veLcRecAmt(v) || veLcSabrAmt(v)) estagios.push({ mode: 2, sig: VE_LC_LOC_SIGMA, kh: veLcRecAmt(v), ks: veLcSabrAmt(v) });
    if (veLcClarAmt(v)) estagios.push({ mode: 0, sig: VE_LC_CLAR_SIGMA, k: veLcClarAmt(v) });
    if (veLcTexAmt(v)) estagios.push({ mode: 1, sig: VE_LC_TEX_SIGMA, k: veLcTexAmt(v) });
    for (const e of estagios) {
        const sig = Math.max(0.5, e.sig * Math.min(env.mw, env.mh) * env.q);
        // grade reduzida só para raios grandes (passo de até sigma/6: a imagem não serrilha o desfoque)
        const ds = Math.max(1, Math.floor(sig / 6)), sw = Math.max(1, Math.ceil(w / ds)), shh = Math.max(1, Math.ceil(h / ds));
        const sigT = sig / ds, K = Math.min(64, Math.ceil(sigT * 3));
        gl.useProgram(P.blur.pr);
        gl.uniform1i(P.blur.u.src, 0);
        gl.uniform1f(P.blur.u.sig, sigT);
        gl.uniform1i(P.blur.u.K, K);
        veLcAlvo(G, T.H, sw, shh);           // horizontal: lê a imagem inteira em passos de ds pixels
        veLcUsar(G, 0, fonte.t);
        gl.bindSampler(0, G.linear);         // lê a imagem com filtro linear (A é NEAREST para a nitidez)
        gl.uniform2f(P.blur.u.dir, ds / w, 0);
        gl.uniform1f(P.blur.u.luma, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindSampler(0, null);
        veLcAlvo(G, T.V, sw, shh);           // vertical, na grade reduzida
        veLcUsar(G, 0, T.H.t);
        gl.uniform2f(P.blur.u.dir, 0, 1 / shh);
        gl.uniform1f(P.blur.u.luma, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const dest = fonte === T.B ? T.C : T.B;
        veLcAlvo(G, dest, w, h);
        gl.useProgram(P.loc.pr);
        veLcUsar(G, 0, fonte.t);
        veLcUsar(G, 2, T.V.t);
        gl.uniform1i(P.loc.u.src, 0);
        gl.uniform1i(P.loc.u.blur, 2);
        gl.uniform1f(P.loc.u.k, e.k || 0);
        gl.uniform1f(P.loc.u.kh, e.kh || 0);
        gl.uniform1f(P.loc.u.ks, e.ks || 0);
        gl.uniform1i(P.loc.u.mode, e.mode);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        fonte = dest;
    }
    // 2b) matte do qualificador (da entrada do nó), com desfoque em 2 passadas
    const Q = veLcQual(v);
    let qtex = null;
    if (Q) {
        const QL = veLcQualLut(Q);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_3D, G.qlut);
        if (G.qlutKey !== QL.key) {
            if (!QL.f16) QL.f16 = veLcHalf(QL.f32);
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, QL.n, QL.n, QL.n, 0, gl.RGB, gl.HALF_FLOAT, QL.f16);
            G.qlutKey = QL.key;
        }
        veLcAlvo(G, T.K, w, h);
        gl.useProgram(P.key.pr);
        veLcUsar(G, 0, G.img);
        gl.uniform1i(P.key.u.img, 0);
        gl.uniform1i(P.key.u.lut, 4);
        gl.uniform1f(P.key.u.N, QL.n);
        gl.uniform1f(P.key.u.lo, Q.lo);
        gl.uniform1f(P.key.u.hi, Q.hi);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        qtex = T.K.t;
        const sig = Q.blur * Math.min(env.mw, env.mh) * env.q;
        if (sig >= 0.3) {
            const K = Math.min(64, Math.ceil(sig * 3));
            gl.useProgram(P.blur.pr);
            gl.uniform1i(P.blur.u.src, 0);
            gl.uniform1f(P.blur.u.sig, sig);
            gl.uniform1i(P.blur.u.K, K);
            gl.uniform1f(P.blur.u.luma, 0);
            veLcAlvo(G, T.H, w, h);
            veLcUsar(G, 0, T.K.t);
            gl.uniform2f(P.blur.u.dir, 1 / w, 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            veLcAlvo(G, T.V, w, h);
            veLcUsar(G, 0, T.H.t);
            gl.uniform2f(P.blur.u.dir, 0, 1 / h);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            qtex = T.V.t;
        }
    }
    // 3) nitidez e vinheta → tela
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.fim.pr);
    veLcUsar(G, 0, fonte.t);
    gl.uniform1i(P.fim.u.src, 0);
    gl.uniform1f(P.fim.u.sharp, veLcSharpAmt(v));
    gl.uniform1f(P.fim.u.ang, veLcVigAngle(v));
    // vizinhos da nitidez em pixels da MÍDIA (a prévia pode estar reduzida)
    gl.uniform2f(P.fim.u.px, 1 / env.q / w, 1 / env.q / h);
    gl.uniform2f(P.fim.u.msz, env.mw, env.mh);
    const M = env.c && typeof veSrcAt === 'function' ? veLcMascaraEm(v, veSrcAt(env.c, env.T), env.mw, env.mh) : veLcMascara(v);
    veLcUsar(G, 3, G.img);
    gl.uniform1i(P.fim.u.orig, 3);
    gl.uniform1f(P.fim.u.mk, M ? M.f : 0);
    gl.uniform1f(P.fim.u.qk, qtex ? 1 : 0);
    gl.uniform1f(P.fim.u.qi, Q ? Q.inv : 0);
    gl.uniform1f(P.fim.u.dest, veLcDestacarEste(env) ? 1 : 0);
    if (qtex) { veLcUsar(G, 5, qtex); gl.uniform1i(P.fim.u.key, 5); }
    if (M) {
        gl.uniform1f(P.fim.u.mf, M.fe);
        gl.uniform1f(P.fim.u.mi, M.inv);
        gl.uniform2f(P.fim.u.mc, M.cx, M.cy);
        gl.uniform2f(P.fim.u.mh, M.hx, M.hy);
        gl.uniform1f(P.fim.u.mr, M.r || 0);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const b = veFxOther(a, w, h);
    b.ctx.clearRect(0, 0, w, h);
    b.ctx.drawImage(cv, 0, 0);
    if (VELC.cmp === 1) veLcDividir(b, a, w, h);
    return b;
}
// Antes/depois em divisão: a esquerda da linha volta à entrada do nó (em série, a do 1º nó = original)
function veLcDividir(b, a, w, h) {
    const x = Math.round(Math.max(0, Math.min(1, VELC.cmpX)) * w);
    if (x > 0) b.ctx.drawImage(a.cv, 0, 0, x, h, 0, 0, x, h);
    b.ctx.fillStyle = 'rgba(255,255,255,0.85)';
    b.ctx.fillRect(Math.max(0, x - 1), 0, Math.max(1, Math.round(w / 960)), h);
}
// ── copiar grade / antes e depois ──
function veLcCopiarGrade() {
    const nos = veLcNos(veLcClip());
    if (!nos.length) { veToast && veToast('Sem Luz e Cor neste clipe para copiar'); return; }
    VELC.grade = JSON.parse(JSON.stringify(nos));
    veLcNosRender(veLcClip());
    if (typeof veToast === 'function') veToast(`Grade copiada (${nos.length} nó${nos.length > 1 ? 's' : ''})`);
}
// Troca todos os nós Luz e Cor do clipe pela grade (cópias com ids novos), no lugar do 1º nó; os outros efeitos ficam
function veLcAplicarGrade(c, grade) {
    const fx = c.fx || [], i0 = fx.findIndex(f => f.t === 'lc');
    const novos = grade.map(f => ({ ...JSON.parse(JSON.stringify(f)), id: veFxNewId() }));
    const resto = fx.filter(f => f.t !== 'lc'), pos = i0 < 0 ? resto.length : fx.slice(0, i0).filter(f => f.t !== 'lc').length;
    resto.splice(pos, 0, ...novos);
    c.fx = resto;
}
function veLcColarGrade(grade) {
    grade = grade || VELC.grade;
    const alvos = veLcAlvos();
    if (!grade || !grade.length || !alvos.length) return 0;
    vePushHistory();
    alvos.forEach(c => veLcAplicarGrade(c, grade));
    VELC.node = 0; VELC.key = '';
    veRefresh();
    return alvos.length;
}
// "=" do DaVinci: grade do clipe anterior na mesma faixa
function veLcDoAnterior() {
    const c = veLcClip();
    if (!c) return 0;
    const ant = VE.clips.filter(o => o !== c && o.tr === c.tr && o.st < c.st && veLcNos(o).length).sort((x, y) => y.st - x.st)[0];
    if (!ant) { if (typeof veToast === 'function') veToast('Nenhum clipe anterior com Luz e Cor nesta faixa'); return 0; }
    return veLcColarGrade(JSON.parse(JSON.stringify(veLcNos(ant))));
}
function veLcComparar(modo) {
    VELC.cmp = VELC.cmp === modo ? 0 : modo;
    $ve('ve-screen')?.classList.toggle('ve-lc-wipe', VELC.cmp === 1);
    veLcNosRender(veLcClip());
    veDraw();
}
const veLcSharpAmt = v => v.sharp / 100 * 1.0;             // luma_amount do unsharp (100 = Nitidez 100 do Lumetri; era 2,5: escurecia as bordas)
const veLcVigAngle = v => v.vig / 100 * Math.PI / 2;       // angle do vignette
const veLcClarAmt = v => (v.clar || 0) / 100 * 1.2;        // k da Clareza (negativo suaviza)
const veLcTexAmt = v => (v.tex || 0) / 100 * 1.2;          // k da Textura: Y += k·(Y − desfoque fino)
const veLcRecAmt = v => (v.hrec || 0) / 100;               // 0..1: quanto os realces claros da região descem
const veLcSabrAmt = v => (v.sabr || 0) / 100;              // 0..1: quanto as sombras da região sobem

// ── painel ──
function veLcClip() {
    const c = VE.clips[VE.sel];
    return c && !(VE.info && VE.info.audio_only) && !veIsAudio(c) ? c : null;
}
// Nós: cada Luz e Cor do clipe é um nó, aplicado em série na ordem da lista (a saída de um entra no próximo),
// cada um com a sua correção, máscara e rastreamento. VELC.node escolhe o nó que o painel edita.
function veLcNos(c) { return c && c.fx ? c.fx.filter(f => f.t === 'lc') : []; }
function veLcFx(c) { const n = veLcNos(c); return n.length ? n[Math.min(VELC.node, n.length - 1)] : null; }
function veLcNoNome(f, i) { return String(i + 1).padStart(2, '0') + (f.v && f.v.nome ? ' ' + f.v.nome : ''); }
// Novo nó em série logo depois do nó atual (Alt+S no DaVinci)
function veLcNoNovo() {
    const c = veLcClip();
    if (!c) return;
    vePushHistory();
    const nos = veLcNos(c), atual = veLcFx(c);
    const v = {}; VE_FX.lc.params.forEach(p => { v[p.k] = p.def; });
    const f = { id: veFxNewId(), t: 'lc', on: true, v };
    const fx = [...(c.fx || [])], i = atual ? fx.indexOf(atual) + 1 : fx.length;
    fx.splice(i, 0, f);
    c.fx = fx;
    VELC.node = atual ? nos.indexOf(atual) + 1 : 0;
    veRefresh();
}
function veLcNoApagar() {
    const c = veLcClip(), f = veLcFx(c);
    if (!f) return;
    vePushHistory();
    c.fx = c.fx.filter(x => x !== f);
    VELC.node = Math.max(0, VELC.node - 1);
    veRefresh();
}
function veLcNosRender(c) {
    const box = $ve('ve-lc-nos');
    if (!box) return;
    const nos = veLcNos(c), atual = veLcFx(c);
    box.innerHTML = nos.map((f, i) => `<button class="ve-lc-no${f === atual ? ' active' : ''}${f.on === false ? ' off' : ''}${veLcColorNeutral(veFxValues(f)) && !veLcMascara(veFxValues(f)) ? '' : ' mod'}" data-la="nosel" data-i="${i}" title="Nó ${i + 1}${f.on === false ? ' (desligado)' : ''} · clique edita · duplo clique liga/desliga (Ctrl+D)">${veLcNoNome(f, i)}</button>`).join('<i class="ve-lc-no-seta">→</i>')
        + `<button class="ve-lc-no ve-lc-no-add" data-la="noadd" title="Novo nó em série depois do atual (Alt+S): corrige em cima do resultado do anterior, com máscara própria">+</button>`
        + `<span class="ve-lc-nos-dir">`
        + `<button class="ve-lc-ico${VELC.cmp === 1 ? ' active' : ''}" data-la="cmpw" title="Antes/depois dividido: esquerda sem a correção (Alt+W); Alt+arrastar no monitor move a linha">◧</button>`
        + `<button class="ve-lc-ico${VELC.cmp === 2 ? ' active' : ''}" data-la="cmpb" title="Desliga toda a correção na prévia para ver o original (Shift+D)">◐</button>`
        + `<details class="ve-lc-mais"><summary class="ve-lc-ico" title="Mais: copiar, colar, do anterior, apagar nó">⋯</summary><div class="ve-lc-mais-menu">`
        + `<button data-la="gcopy" title="Copiar a grade: todos os nós deste clipe">Copiar grade</button>`
        + `<button data-la="gpaste"${VELC.grade ? '' : ' disabled'} title="Colar a grade nos clipes selecionados (troca os nós Luz e Cor deles)">Colar grade${VELC.grade ? ' (' + VELC.grade.length + ')' : ''}</button>`
        + `<button data-la="gprev" title="Grade do clipe anterior na mesma faixa (= no DaVinci)">Do clipe anterior</button>`
        + (nos.length > 1 ? `<button data-la="nodel" title="Apaga o nó atual">Apagar nó ${nos.indexOf(atual) + 1}</button>` : '')
        + `</div></details></span>`;
}

// Clipes que o painel edita: o selecionado e, com vários selecionados, todos os que aceitam cor (como aplicar um
// efeito). Cada mudança vale para cada um: o que foi mexido fica igual em todos, o resto de cada clipe continua dele.
function veLcAlvos() {
    const c = veLcClip();
    if (!c) return [];
    return [c, ...veSelLista().filter(x => x !== c && !veIsAudio(x) && !veLocked(x))];
}

// Garante o efeito Luz e Cor no clipe (entra no fim da lista, como no Premiere)
function veLcEnsureEm(c) {
    let f = veLcFx(c);
    if (!f) {
        const v = {};
        VE_FX.lc.params.forEach(p => { v[p.k] = p.def; });
        f = { id: veFxNewId(), t: 'lc', on: true, v };
        c.fx = [...(c.fx || []), f];
    }
    return f;
}
function veLcEnsure() {
    const c = veLcClip();
    return c ? veLcEnsureEm(c).id : null;
}

// Aplica fn (recebe uma cópia do efeito e a devolve) no Luz e Cor de cada clipe alvo (cria onde faltar)
function veLcEditarTodos(fn, criar = true) {
    veLcAlvos().forEach(c => {
        const f = criar ? veLcEnsureEm(c) : veLcFx(c);
        if (f) c.fx = c.fx.map(x => (x.id === f.id ? fn({ ...x, v: { ...x.v } }) : x));
    });
}

function veLcParam(k) { return VE_FX.lc.params.find(p => p.k === k); }

function veLcBuild() {
    const box = $ve('ve-lc-body');
    if (!box) return;
    const row = p => `
        <div class="ve-prop ve-lc-row" data-lk="${p.k}">
            <label title="Duplo clique restaura">${p.nome}</label>
            <input type="range" class="ve-lc-range ve-lc-${p.k}" min="${p.min}" max="${p.max}" step="${p.step}" data-lk="${p.k}" title="Duplo clique restaura">
            <span class="ve-prop-num"><input type="number" min="${p.min}" max="${p.max}" step="${p.step}" data-lk="${p.k}"><i>${p.un}</i></span>
        </div>`;
    box.innerHTML = VE_LC_SECOES.map(s => `
        <div class="ve-lc-sec${VELC.open.has(s.id) ? '' : ' collapsed'}" data-sec="${s.id}">
            <div class="ve-lc-sec-head" data-la="sec"><span class="ve-lc-caret">▾</span><b>${s.nome}</b><button data-la="resetsec" title="Restaurar esta seção">↺</button></div>
            <div class="ve-lc-sec-body">${s.mascara ? `<div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="mkforma" data-mk="0">Sem máscara</button><button class="ve-lc-ctab" data-la="mkforma" data-mk="1">Círculo</button><button class="ve-lc-ctab" data-la="mkforma" data-mk="2">Retângulo</button><button class="ve-lc-ctab" data-la="mkinv" title="Corrige fora da forma em vez de dentro">Inverter</button></div><div class="ve-lc-hint">A correção inteira do Luz e Cor vale só dentro da forma (ou fora, invertida).</div><div class="ve-lc-hint"><b>Rastreamento</b>: a janela segue o que está dentro dela.</div><div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="mkrast" data-d="-1" title="Rastrear para trás">◀◀</button><button class="ve-lc-ctab" data-la="mkrast" data-d="-1" data-um="1" title="Rastrear um quadro para trás">◀|</button><button class="ve-lc-ctab" data-la="mkparar" title="Parar">■</button><button class="ve-lc-ctab" data-la="mkrast" data-d="1" data-um="1" title="Rastrear um quadro para frente">|▶</button><button class="ve-lc-ctab" data-la="mkrast" data-d="1" title="Rastrear para frente">▶▶</button><button class="ve-lc-ctab" data-la="mklimpar" title="Apaga o rastreamento (a janela volta a ficar parada)">Limpar</button></div><div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="mkeixo" data-e="p" title="Segue o movimento horizontal">Pan</button><button class="ve-lc-ctab" data-la="mkeixo" data-e="t" title="Segue o movimento vertical">Tilt</button><button class="ve-lc-ctab" data-la="mkeixo" data-e="z" title="Cresce e diminui com o objeto">Zoom</button><button class="ve-lc-ctab" data-la="mkeixo" data-e="r" title="Gira com o objeto">Rotação</button></div><div class="ve-lc-hint" id="ve-lc-mkinfo"></div>` : ''}${s.cst ? `<div class="ve-lc-hint">Como o Color Space Transform do DaVinci: diga em que log a câmera gravou e a imagem lavada vira Rec.709 antes de toda a correção.</div><div class="ve-lc-grp">Entrada (câmera)</div><div class="ve-lc-ctabs">${VE_LC_CST.map((e, i) => `<button class="ve-lc-ctab" data-la="cstset" data-k="cin" data-n="${i}">${e ? e.nome : 'Rec.709 (sem conversão)'}</button>`).join('')}</div><div class="ve-lc-grp">Mapeamento de tom</div><div class="ve-lc-ctabs">${VE_LC_CST_TOM.map((t, i) => `<button class="ve-lc-ctab" data-la="cstset" data-k="ctm" data-n="${i}" title="${['Corta o que passa do branco', 'Ombro por canal', 'Ombro suave que mantém o matiz e dessatura o estourado'][i]}">${t}</button>`).join('')}</div><div class="ve-lc-grp">Saída</div><div class="ve-lc-ctabs">${VE_LC_CST_SAIDA.map((t, i) => `<button class="ve-lc-ctab" data-la="cstset" data-k="cout" data-n="${i}">Rec.709 ${t}</button>`).join('')}</div>` : ''}${s.lut ? `<div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="lutload" title="Importa um arquivo .cube 3D (look de cinema, LUT de câmera...) aplicado depois de toda a correção">Carregar LUT…</button><button class="ve-lc-ctab" data-la="lutclear">Remover</button></div><div class="ve-lc-hint" id="ve-lc-lutname">Nenhuma LUT carregada.</div>` : ''}${s.id === 'secondary' ? `<div class="ve-lc-hint">Selecione a faixa, depois ajuste abaixo. Afeta todas as áreas com essas cores, sem reconhecer objetos.</div><div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="secfaixa" data-qh="0">Vermelhos</button><button class="ve-lc-ctab" data-la="secfaixa" data-qh="120">Verdes</button><button class="ve-lc-ctab" data-la="secfaixa" data-qh="240">Azuis</button><button class="ve-lc-ctab" data-la="secfaixa" data-qh="25" data-pele="1" title="Faixa de tons de pele">Pele</button></div><div class="ve-lc-ctabs"><button class="ve-lc-ctab" data-la="qgotas" title="Conta-gotas (Qualifier picker): clique no monitor na cor que quer isolar">⌖ Pegar cor</button><button class="ve-lc-ctab" data-la="qgotas" data-mais="1" title="Somar à seleção: clique em outra parte da cor no monitor">⌖ +</button><button class="ve-lc-ctab" data-la="qtog" data-k="qn" title="Como no DaVinci: a seleção vira uma matte e TODA a correção deste nó (rodas, curvas, básica...) vale só nela">Limitar o nó</button><button class="ve-lc-ctab" data-la="qtog" data-k="qni" title="Corrige fora da seleção">Inverter</button><button class="ve-lc-ctab" data-la="qdest" title="Destacar (Highlight): mostra em cor só o que a correção alcança, o resto em cinza. Só na prévia">Destacar</button></div>` : ''}${s.curvas ? `
                <div class="ve-lc-ctabs">
                    <button class="ve-lc-ctab" data-la="ctab" data-ct="rgb" title="Curvas RGB: luz de todas as cores ou de cada canal">RGB</button>
                    ${VE_LC_HC.map(([k, nome, , tit]) => `<button class="ve-lc-ctab" data-la="ctab" data-ct="${k}" title="${tit}">${nome}</button>`).join('')}
                </div>
                <div class="ve-lc-chs">${VE_LC_CURVAS.map(ch => `<button class="ve-lc-ch ch-${ch}" data-la="ch" data-ch="${ch}" title="${ch === 'm' ? 'Curva RGB (todas as cores)' : 'Curva só do ' + { r: 'vermelho', g: 'verde', b: 'azul' }[ch]}">${ch === 'm' ? 'RGB' : ch.toUpperCase()}</button>`).join('')}</div>
                <canvas class="ve-lc-curve" id="ve-lc-curve"></canvas>
                <div class="ve-lc-hint" id="ve-lc-curve-hint"></div>`
                : s.rodas ? `<div class="ve-lc-rodas">${VE_LC_RODAS.map(([w, nome, k, onde]) => `
                    <div class="ve-lc-roda" data-w="${w}">
                        <div class="ve-lc-roda-top"><b title="Age em ${onde}">${nome}</b><button data-la="rodareset" data-w="${w}" title="Zerar ${nome}">↺</button></div>
                        <canvas class="ve-lc-roda-cv" data-w="${w}" title="${nome} (${onde}): arraste dentro da roda · Shift: ajuste fino · duplo clique zera"></canvas>
                        <div class="ve-lc-roda-num" data-wn="${w}"></div>
                        <input type="range" class="ve-lc-range ve-lc-roda-luz" min="-100" max="100" step="1" data-lk="${k}" title="Luz de ${nome} (${onde}) · duplo clique zera">
                    </div>`).join('')}</div>
                <div class="ve-lc-hint">Lift: sombras · Gamma: meios-tons · Gain: realces · Offset: tudo. A barra embaixo de cada roda é a luz.</div>`
                : s.grupos.map(g => (g.nome ? `<div class="ve-lc-grp">${g.nome}</div>` : '') + g.ks.map(k => row(veLcParam(k))).join('')).join('')}
            </div>
        </div>`).join('');
    VELC.built = true;
    VELC.key = '';
}

function veLcRender() {
    const pane = $ve('ve-lc');
    if (!pane) return;
    if (!VELC.built) veLcBuild();
    const c = veLcClip(), f = veLcFx(c);
    $ve('ve-lc-empty').hidden = !!c;
    pane.hidden = !c;
    if (!c) { VELC.key = ''; return; }
    const v = f ? veFxValues(f) : veLcDefaults();
    veLcNosRender(c);
    const key = VE.sel + '|' + VELC.node + '|' + veLcNos(c).length + '|' + veLcAlvos().length + '|' + (f ? f.id + (f.on !== false) : '') + '|' + JSON.stringify(v) + VELC.ch + VELC.ct;
    if (key === VELC.key) return;
    VELC.key = key;
    const nAlvos = veLcAlvos().length;
    $ve('ve-lc-title').innerHTML = `${veNomeClipe(c)} ${VE.sel + 1}<span>${nAlvos > 1 ? `${veT('e mais')} ${nAlvos - 1} · ${veT('as mudanças valem para os')} ${nAlvos} ${veT('selecionados')}`
        : f ? (f.on === false ? 'desligado' : 'Luz e Cor aplicado') : 'sem ajustes'}</span>`;
    const on = $ve('ve-lc-on');
    on.classList.toggle('off', !!f && f.on === false);
    on.disabled = !f;
    pane.classList.toggle('off', !!f && f.on === false);
    pane.querySelectorAll('input[data-lk]').forEach(inp => {
        const p = veLcParam(inp.dataset.lk), val = v[p.k] ?? p.def;
        if (inp.ownerDocument.activeElement !== inp) inp.value = veFxFmt(p, val);
        const row = inp.closest('.ve-lc-row');
        if (row) row.classList.toggle('mod', val !== p.def);
    });
    pane.querySelectorAll('[data-sec]').forEach(s => {
        const sec = VE_LC_SECOES.find(x => x.id === s.dataset.sec);
        s.classList.toggle('mod', !veLcSecNeutral(sec, v));
    });
    const rgb = VELC.ct === 'rgb';
    pane.querySelectorAll('.ve-lc-ctab').forEach(b => {
        const k = b.dataset.ct;
        b.classList.toggle('active', k === VELC.ct);
        b.classList.toggle('mod', k === 'rgb' ? VE_LC_CURVAS.some(ch => !veLcCurveId(v.cv && v.cv[ch])) : !veLcHcId(v.hc && v.hc[k]));
    });
    const chs = pane.querySelector('.ve-lc-chs');
    if (chs) chs.hidden = !rgb;
    pane.querySelectorAll('.ve-lc-ch').forEach(b => {
        b.classList.toggle('active', b.dataset.ch === VELC.ch);
        b.classList.toggle('mod', !veLcCurveId(v.cv && v.cv[b.dataset.ch]));
    });
    const dica = $ve('ve-lc-curve-hint');
    if (dica) dica.textContent = rgb ? 'Clique para criar um ponto e arraste · duplo clique (ou Ctrl+clique) no ponto remove'
        : 'Clique na linha para criar um ponto (o primeiro vem com dois vizinhos que seguram o resto) e arraste para cima ou para baixo · duplo clique remove';
    pane.querySelectorAll('[data-la="mkforma"]').forEach(b => b.classList.toggle('active', Number(b.dataset.mk) === Math.round(v.mk || 0)));
    pane.querySelectorAll('[data-la="cstset"]').forEach(b => b.classList.toggle('active', Math.round(v[b.dataset.k] ?? veLcParam(b.dataset.k).def) === Number(b.dataset.n)));
    pane.querySelectorAll('[data-la="qtog"]').forEach(b => b.classList.toggle('active', !!v[b.dataset.k]));
    pane.querySelectorAll('[data-la="qdest"]').forEach(b => b.classList.toggle('active', VELC.destacar));
    pane.querySelectorAll('[data-la="mkinv"]').forEach(b => b.classList.toggle('active', !!v.mki));
    const eix = veLcTrkEixos(v);
    pane.querySelectorAll('[data-la="mkeixo"]').forEach(b => b.classList.toggle('active', !!eix[b.dataset.e]));
    if (!VELCT.job) veLcTrkInfo();
    const ln = $ve('ve-lc-lutname');
    if (ln) ln.textContent = v.cl && v.cl.d ? `LUT: ${v.cl.nome} (${v.cl.n}³)` : 'Nenhuma LUT carregada.';
    veLcDrawCurve(v);
    veLcDrawRodas(v);
}

function veLcDefaults() {
    const v = { cv: {} };
    VE_FX.lc.params.forEach(p => { v[p.k] = p.def; });
    return v;
}
function veLcSecNeutral(sec, v) {
    if (sec.curvas) return VE_LC_CURVAS.every(ch => veLcCurveId(v.cv && v.cv[ch])) && !veLcHcAtivo(v);
    if (sec.rodas) return veLcRodasNeutras(v);
    if (sec.cst) return !v.cin && (v.ctm ?? 2) === 2 && !v.cout && !v.cexp;
    if (sec.lut) return !(v.cl && v.cl.d) && (v.lutm ?? 100) === 100;
    if (sec.mascara) return !veLcMascara(v);
    if (sec.id === 'secondary' && (v.qn || v.qni)) return false;
    return sec.grupos.every(g => g.ks.every(k => (v[k] ?? veLcParam(k).def) === veLcParam(k).def));
}

// Muda o efeito do clipe selecionado (cria se preciso); fn recebe o efeito já copiado
function veLcChange(fn) {
    if (!veLcClip()) return;
    veLcEditarTodos(x => { fn(x); return x; });   // todos os clipes selecionados (veLcAlvos)
    veRenderFxControls();
    veLcRender();
    veDrawMonitorSoon();
}

function veLcSet(k, val) {
    const p = veLcParam(k);
    if (!p || !isFinite(val)) return;
    val = Math.min(Math.max(val, p.min), p.max);
    veLcChange(f => { f.v[k] = val; });
}

// ── curvas (RGB e de Matiz/Saturação: o mesmo canvas, conforme a aba) ──
const veLcHcEixo = k => (VE_LC_HC.find(x => x[0] === k) || [])[2];
function veLcCurvePts(v, ch) {
    if (VE_LC_HC.some(x => x[0] === ch)) return ((v.hc && v.hc[ch]) || []).map(q => q.slice()).sort((a, b) => a[0] - b[0]);
    const pts = v.cv && v.cv[ch];
    return (pts && pts.length >= 2 ? pts : VE_LC_ID).map(q => q.slice()).sort((a, b) => a[0] - b[0]);
}
const veLcCurvaAtual = () => (VELC.ct === 'rgb' ? VELC.ch : VELC.ct);

// Cor do matiz h (0..1, a partir do vermelho) para desenhar o eixo: a mesma direção usada na conta (VE_LC_HUE0)
function veLcCorMatiz(h, Y = 0.55, C = 0.26) {
    const a = VE_LC_HUE0 + h * Math.PI * 2, Cb = Math.cos(a) * C, Cr = Math.sin(a) * C;
    const r = Y + 1.5748 * Cr, b = Y + 1.8556 * Cb, g = (Y - 0.2126 * r - 0.0722 * b) / 0.7152;
    const m = Math.max(r, g, b, 1e-6), lo = Math.min(r, g, b);
    // estica para a cor ficar viva no desenho (só o eixo; a conta não passa por aqui)
    const k = x => Math.round(Math.max(0, Math.min(1, (x - lo) / Math.max(1e-6, m - lo) * 0.85 + 0.12)) * 255);
    return `rgb(${k(r)},${k(g)},${k(b)})`;
}

function veLcDrawCurve(v) {
    const cv = $ve('ve-lc-curve');
    if (!cv || !cv.offsetParent) return;
    const dpr = cv.ownerDocument.defaultView.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    const P = VE_LC_PAD, w = W - 2 * P, h = H - 2 * P;
    x.fillStyle = '#0c0c0e';
    x.fillRect(P, P, w, h);
    const ch = veLcCurvaAtual(), eixo = veLcHcEixo(ch);
    if (eixo) {
        // fundo: o eixo de baixo em cor (matiz, luz ou saturação), forte numa faixa e fraco na área toda
        const gr = x.createLinearGradient(P, 0, P + w, 0);
        for (let i = 0; i <= 24; i++) {
            const t = i / 24;
            gr.addColorStop(t, eixo === 'h' ? veLcCorMatiz(t) : eixo === 'l' ? `rgb(${Math.round(t * 255)},${Math.round(t * 255)},${Math.round(t * 255)})`
                : veLcCorMatiz(0, 0.5, 0.26 * t));
        }
        x.globalAlpha = 0.16;
        x.fillStyle = gr;
        x.fillRect(P, P, w, h);
        x.globalAlpha = 1;
        x.fillRect(P, P + h - 8, w, 8);
        if (ch === 'hh') {   // Matiz × Matiz: o eixo vertical é a cor de destino
            const gv = x.createLinearGradient(0, P + h, 0, P);
            for (let i = 0; i <= 24; i++) gv.addColorStop(i / 24, veLcCorMatiz(i / 24 - 0.5 + 1));
            x.fillStyle = gv;
            x.fillRect(P, P, 6, h - 8);
        }
    }
    x.strokeStyle = 'rgba(255,255,255,0.07)';
    x.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
        x.beginPath(); x.moveTo(P + w * i / 4 + 0.5, P); x.lineTo(P + w * i / 4 + 0.5, P + h); x.stroke();
        x.beginPath(); x.moveTo(P, P + h * i / 4 + 0.5); x.lineTo(P + w, P + h * i / 4 + 0.5); x.stroke();
    }
    x.strokeStyle = 'rgba(255,255,255,0.14)';
    x.beginPath();
    if (eixo) { x.moveTo(P, P + h / 2); x.lineTo(P + w, P + h / 2); } else { x.moveTo(P, P + h); x.lineTo(P + w, P); }
    x.stroke();
    const cor = { m: '#e5e5e5', r: '#ef4444', g: '#22c55e', b: '#3b82f6' };
    const traca = (k, alpha, lw) => {
        const T = veLcHcEixo(k) ? veLcHcTable(veLcCurvePts(v, k), veLcHcEixo(k) === 'h') : veLcCurveTable(veLcCurvePts(v, k));
        x.globalAlpha = alpha;
        x.strokeStyle = cor[k] || '#f5f5f5';
        x.lineWidth = lw;
        x.beginPath();
        for (let i = 0; i <= w; i++) {
            const y = P + h - veLcCurveAt(T, i / w) * h;
            i ? x.lineTo(P + i, y) : x.moveTo(P, y);
        }
        x.stroke();
        x.globalAlpha = 1;
    };
    if (!eixo) VE_LC_CURVAS.forEach(k => { if (k !== VELC.ch && !veLcCurveId(v.cv && v.cv[k])) traca(k, 0.35, 1); });
    traca(ch, 1, 1.6);
    veLcCurvePts(v, ch).forEach((q, i) => {
        x.beginPath();
        x.arc(P + q[0] * w, P + h - q[1] * h, 4, 0, Math.PI * 2);
        x.fillStyle = VELC.drag && VELC.drag.i === i ? (cor[ch] || '#fff') : '#0c0c0e';
        x.fill();
        x.strokeStyle = cor[ch] || '#fff';
        x.lineWidth = 1.5;
        x.stroke();
    });
}
const VE_LC_PAD = 6;

function veLcCurvePos(cv, e) {
    const r = cv.getBoundingClientRect(), P = VE_LC_PAD;
    return [Math.min(1, Math.max(0, (e.clientX - r.left - P) / (r.width - 2 * P))),
            Math.min(1, Math.max(0, 1 - (e.clientY - r.top - P) / (r.height - 2 * P)))];
}
function veLcCurveHit(cv, pts, e) {
    const r = cv.getBoundingClientRect(), P = VE_LC_PAD, w = r.width - 2 * P, h = r.height - 2 * P;
    let best = -1, bd = 9;
    pts.forEach((q, i) => {
        const d = Math.hypot(r.left + P + q[0] * w - e.clientX, r.top + P + h - q[1] * h - e.clientY);
        if (d < bd) { bd = d; best = i; }
    });
    return best;
}

function veLcSetCurve(ch, pts) {
    veLcChange(f => {
        if (veLcHcEixo(ch)) {
            const hc = { ...(f.v.hc || {}) };
            if (veLcHcId(pts)) delete hc[ch]; else hc[ch] = pts.map(q => [+q[0].toFixed(4), +q[1].toFixed(4)]);
            f.v.hc = hc;
            return;
        }
        const cv = { ...(f.v.cv || {}) };
        if (veLcCurveId(pts)) delete cv[ch]; else cv[ch] = pts.map(q => [+q[0].toFixed(4), +q[1].toFixed(4)]);
        f.v.cv = cv;
    });
}

function veLcCurveInit(cv) {
    const valores = () => { const f = veLcFx(veLcClip()); return f ? veFxValues(f) : veLcDefaults(); };
    const pontos = () => veLcCurvePts(valores(), veLcCurvaAtual());
    // remover: Ctrl+clique ou duplo clique no ponto (RGB: as pontas voltam para a diagonal)
    const remover = e => {
        const ch = veLcCurvaAtual(), pts = pontos(), i = veLcCurveHit(cv, pts, e);
        if (i < 0) return false;
        vePushHistory();
        if (veLcHcEixo(ch)) pts.splice(i, 1);
        else if (i === 0) pts[0] = [0, 0]; else if (i === pts.length - 1) pts[i] = [1, 1]; else pts.splice(i, 1);
        veLcSetCurve(ch, pts);
        veRenderClips();
        veDraw();
        return true;
    };
    cv.addEventListener('dblclick', remover);
    cv.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !veLcClip()) return;
        if (e.ctrlKey) { remover(e); return; }
        const ch = veLcCurvaAtual(), eixo = veLcHcEixo(ch), pts = pontos();
        let i = veLcCurveHit(cv, pts, e), hist = false;
        if (i < 0) {
            if (pts.length >= 16) { veToast('Máximo de 16 pontos por curva'); return; }
            const q = veLcCurvePos(cv, e);
            if (eixo) {
                // o ponto nasce em cima da linha; o primeiro vem com dois vizinhos neutros que seguram o resto
                q[1] = veLcCurveAt(veLcHcTable(pts, eixo === 'h'), q[0]);
                if (!pts.length) {
                    const d = 0.1, viz = eixo === 'h' ? [(q[0] - d + 1) % 1, (q[0] + d) % 1] : [q[0] - d, q[0] + d].filter(x => x > 0 && x < 1);
                    viz.forEach(x => pts.push([x, 0.5]));
                }
            }
            pts.push(q);
            pts.sort((a, b) => a[0] - b[0]);
            i = pts.indexOf(q);
            vePushHistory();
            hist = true;
            veLcSetCurve(ch, pts);
        }
        VELC.drag = { i, pts, hist, ch };
        cv.setPointerCapture(e.pointerId);
        VELC.key = '';
        veLcRender();
    });
    cv.addEventListener('pointermove', e => {
        const d = VELC.drag;
        if (!d) return;
        if (!d.hist) { vePushHistory(); d.hist = true; }   // o desfazer só entra quando o ponto anda
        const q = veLcCurvePos(cv, e), n = d.pts.length, eixo = veLcHcEixo(d.ch);
        const lo = d.i ? d.pts[d.i - 1][0] + 0.01 : 0, hi = d.i < n - 1 ? d.pts[d.i + 1][0] - 0.01 : 1;
        let y = q[1];
        if (eixo && Math.abs(y - 0.5) < 0.015) y = 0.5;   // encaixa no neutro
        d.pts[d.i] = [Math.min(hi, Math.max(lo, q[0])), y];
        veLcSetCurve(d.ch, d.pts);
    });
    const fim = () => {
        if (!VELC.drag) return;
        VELC.drag = null;
        VELC.key = '';
        veLcRender();
        veRenderClips();
        veDraw();
    };
    cv.addEventListener('pointerup', fim);
    cv.addEventListener('pointercancel', fim);
}

// ── rodas (estilo DaVinci): anel de matiz, miolo escuro com um toque da cor, ponto com rastro e valores R/G/B ──
const VELCR = { disco: new Map(), drag: null };
// disco da roda (cache por tamanho): anel de matiz na borda, miolo escuro levemente colorido na direção de cada cor
function veLcRodaDisco(px) {
    let im = VELCR.disco.get(px);
    if (im) return im;
    im = document.createElement('canvas');
    im.width = im.height = px;
    const g = im.getContext('2d'), d = g.createImageData(px, px), R = px / 2, anel = Math.max(4, px * 0.06);
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
        const u = (x + 0.5 - R) / R, w = (R - y - 0.5) / R, r = Math.hypot(u, w), i = (y * px + x) * 4;
        if (r > 1) continue;
        const dir = r > 1e-6 ? [u / r, w / r] : [0, 0];
        const noAnel = r > 1 - anel / R;
        // cor da direção (a mesma conta das rodas), viva no anel e bem fraca no miolo
        const o = veLcRodaRGB([dir[0] * 0.5, dir[1] * 0.5]) || [0, 0, 0];
        const base = noAnel ? 0.5 : 0.11, forca = noAnel ? 1.25 : 0.22 * Math.min(1, r * 1.3);
        d.data[i] = Math.max(0, Math.min(255, (base + o[0] * forca) * 255));
        d.data[i + 1] = Math.max(0, Math.min(255, (base + o[1] * forca) * 255));
        d.data[i + 2] = Math.max(0, Math.min(255, (base + o[2] * forca) * 255));
        d.data[i + 3] = r > 0.985 ? Math.round((1 - r) / 0.015 * 255) : 255;
    }
    g.putImageData(d, 0, 0);
    VELCR.disco.set(px, im);
    return im;
}

function veLcDrawRodas(v) {
    const pane = $ve('ve-lc');
    if (!pane) return;
    pane.querySelectorAll('.ve-lc-roda-cv').forEach(cv => veLcDrawRoda(cv, v));
    // valores efetivos por canal, como embaixo das rodas do Resolve (neutro: Lift 0, Gamma 0, Gain 1, Offset 0)
    const P = veLcRodaParams(v);
    const num = {
        s: P.lift, m: P.gama.map(x => -Math.log2(x)), h: P.gain, o: P.off,
    };
    pane.querySelectorAll('[data-wn]').forEach(el => {
        const vs = num[el.dataset.wn] || [0, 0, 0];
        el.innerHTML = vs.map((x, i) => `<span class="c${i}">${x.toFixed(2)}</span>`).join('');
        el.closest('.ve-lc-roda').classList.toggle('mod', !!veLcRodaRGB(v.cw && v.cw[el.dataset.wn])
            || !!(v[VE_LC_RODAS.find(r => r[0] === el.dataset.wn)[2]] || 0));
    });
}
function veLcDrawRoda(cv, v) {
    if (!cv.offsetParent) return;
    const dpr = cv.ownerDocument.defaultView.devicePixelRatio || 1, S = cv.clientWidth;
    if (!S) return;
    const px = Math.round(S * dpr);
    if (cv.width !== px || cv.height !== px) { cv.width = cv.height = px; }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px);
    const R = px / 2, ri = R - 2 * dpr;
    g.drawImage(veLcRodaDisco(Math.round(ri * 2)), R - ri, R - ri);
    // cruz e anéis de referência (como as marcas do Resolve)
    const miolo = ri * (1 - Math.max(4, ri * 2 * 0.06) / ri);
    g.strokeStyle = 'rgba(255,255,255,0.09)';
    g.lineWidth = dpr;
    g.beginPath(); g.moveTo(R - miolo, R); g.lineTo(R + miolo, R); g.moveTo(R, R - miolo); g.lineTo(R, R + miolo); g.stroke();
    [0.33, 0.66].forEach(k => { g.beginPath(); g.arc(R, R, miolo * k, 0, Math.PI * 2); g.stroke(); });
    const p = (v.cw && v.cw[cv.dataset.w]) || [0, 0], x = R + p[0] * miolo, y = R - p[1] * miolo, mod = !!veLcRodaRGB(p);
    if (mod) {
        g.strokeStyle = 'rgba(255,255,255,0.75)';
        g.lineWidth = 1.5 * dpr;
        g.beginPath(); g.moveTo(R, R); g.lineTo(x, y); g.stroke();
    }
    g.beginPath();
    g.arc(R, R, 2 * dpr, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fill();
    g.beginPath();
    g.arc(x, y, 5.5 * dpr, 0, Math.PI * 2);
    g.fillStyle = mod ? '#fff' : 'rgba(255,255,255,0.6)';
    g.fill();
    g.strokeStyle = '#000';
    g.lineWidth = 1.5 * dpr;
    g.stroke();
}

function veLcSetRoda(w, p) {
    veLcChange(f => {
        const cw = { ...(f.v.cw || {}) };
        if (!veLcRodaRGB(p)) delete cw[w]; else cw[w] = [+p[0].toFixed(4), +p[1].toFixed(4)];
        f.v.cw = cw;
    });
}

function veLcRodasInit(pane) {
    const pos = (cv, e) => {
        const r = cv.getBoundingClientRect(), R = r.width / 2 * 0.9;
        return [(e.clientX - r.left - r.width / 2) / R, (r.top + r.height / 2 - e.clientY) / R];
    };
    pane.addEventListener('pointerdown', e => {
        const cv = e.target.closest('.ve-lc-roda-cv');
        if (!cv || e.button !== 0 || !veLcClip()) return;
        e.preventDefault();
        const f = veLcFx(veLcClip()), v = f ? veFxValues(f) : veLcDefaults();
        const p0 = (v.cw && v.cw[cv.dataset.w]) || [0, 0];
        VELCR.drag = { cv, w: cv.dataset.w, p0: p0.slice(), a0: pos(cv, e), hist: false };
        try { cv.setPointerCapture(e.pointerId); } catch (err) { /* solto */ }
    });
    pane.addEventListener('pointermove', e => {
        const d = VELCR.drag;
        if (!d) return;
        if (!d.hist) { vePushHistory(); d.hist = true; VE._fxEdit = true; }
        const a = pos(d.cv, e);
        // como no Resolve: o ponto anda JUNTO com o mouse a partir de onde estava (não pula para o clique), mais
        // devagar que ele; Shift = bem fino
        const k = e.shiftKey ? 0.12 : 0.5;
        let p = [d.p0[0] + (a[0] - d.a0[0]) * k, d.p0[1] + (a[1] - d.a0[1]) * k];
        const n = Math.hypot(p[0], p[1]);
        if (n > 1) p = [p[0] / n, p[1] / n];
        if (n < 0.015) p = [0, 0];   // encaixa no centro
        veLcSetRoda(d.w, p);
    });
    const fim = () => {
        if (!VELCR.drag) return;
        VELCR.drag = null;
        VE._fxEdit = false;
        veRenderClips();
        veDraw();
    };
    pane.addEventListener('pointerup', fim);
    pane.addEventListener('pointercancel', fim);
    pane.addEventListener('dblclick', e => {
        const cv = e.target.closest('.ve-lc-roda-cv'), luz = e.target.closest('.ve-lc-roda-luz');
        if ((!cv && !luz) || !veLcClip()) return;
        vePushHistory();
        if (cv) veLcSetRoda(cv.dataset.w, [0, 0]);
        else veLcSet(luz.dataset.lk, 0);
        veRenderClips();
        veDraw();
    });
}

function veLcAction(el) {
    const a = el.dataset.la;
    if (a === 'sec') {
        const s = el.closest('[data-sec]'), id = s.dataset.sec;
        VELC.open.has(id) ? VELC.open.delete(id) : VELC.open.add(id);
        s.classList.toggle('collapsed', !VELC.open.has(id));
        VELC.key = '';
        veLcRender();
        return;
    }
    if (a === 'nosel') { VELC.node = Number(el.dataset.i); VELC.key = ''; veLcRender(); veRenderFxControls(); return; }
    if (a === 'noadd') { veLcNoNovo(); return; }
    if (a === 'nodel') { veLcNoApagar(); return; }
    if (a === 'gcopy') { veLcCopiarGrade(); return; }
    if (a === 'gpaste') { veLcColarGrade(); return; }
    if (a === 'gprev') { veLcDoAnterior(); return; }
    if (a === 'cmpw') { veLcComparar(1); return; }
    if (a === 'cmpb') { veLcComparar(2); return; }
    if (a === 'ch') { VELC.ch = el.dataset.ch; VELC.key = ''; veLcRender(); return; }
    if (a === 'ctab') { VELC.ct = el.dataset.ct; VELC.key = ''; veLcRender(); return; }
    if (a === 'secfaixa') {
        if (!veLcClip()) return;
        vePushHistory();
        const pele = el.dataset.pele ? { qw: 22, qs0: 15, qs1: 70, ql0: 20, ql1: 90 } : {};
        veLcChange(f => { Object.assign(f.v, { qh: Number(el.dataset.qh), qw: 40, qf: 50, qs0: 10, qs1: 100, ql0: 0, ql1: 100 }, pele); });
        return;
    }
    if (a === 'qtog') {
        if (!veLcClip()) return;
        vePushHistory();
        veLcChange(f => { f.v[el.dataset.k] = f.v[el.dataset.k] ? 0 : 1; });
        veRefresh();
        return;
    }
    if (a === 'qgotas') { veLcGotas(!!el.dataset.mais); return; }
    if (a === 'qdest') { VELC.destacar = !VELC.destacar; VELC.key = ''; veLcRender(); veDrawMonitorSoon(); return; }
    if (a === 'lutload') {
        if (!veLcClip()) return;
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.cube';
        inp.onchange = async () => {
            const file = inp.files && inp.files[0];
            if (!file) return;
            try {
                const cl = veLcCubeParse(await file.text(), file.name);
                vePushHistory();
                veLcChange(f => { f.v.cl = cl; });
                veRefresh();
            } catch (err) { (typeof veToast === 'function' ? veToast : alert)('LUT: ' + err.message); }
        };
        inp.click();
        return;
    }
    if (a === 'mkrast') { veLcRastrear(Number(el.dataset.d), !!el.dataset.um); return; }
    if (a === 'mkparar') { if (VELCT.job) window.pywebview.api.ve_rastro_parar(VELCT.job.id); return; }
    if (a === 'mklimpar' || a === 'mkeixo') {
        if (!veLcClip() || VELCT.job) return;
        vePushHistory();
        veLcChange(f => {
            const k = f.v.mkt || {};
            if (a === 'mklimpar') f.v.mkt = { e: k.e || {} };
            else { const e = { ...(k.e || {}) }, n = el.dataset.e; e[n] = e[n] === 0 ? 1 : 0; f.v.mkt = { ...k, e }; }
        });
        veRefresh();
        return;
    }
    if (a === 'mkforma' || a === 'mkinv') {
        if (!veLcClip()) return;
        vePushHistory();
        veLcChange(f => { if (a === 'mkforma') f.v.mk = Number(el.dataset.mk); else f.v.mki = f.v.mki ? 0 : 1; });
        veRefresh();
        return;
    }
    if (a === 'cstset') {
        if (!veLcClip()) return;
        vePushHistory();
        veLcEditarTodos(x => { x.v[el.dataset.k] = Number(el.dataset.n); return x; }, true);
        veRefresh();
        return;
    }
    if (a === 'lutclear') {
        if (!veLcClip()) return;
        vePushHistory();
        veLcChange(f => { f.v.cl = {}; });
        veRefresh();
        return;
    }
    // vale para todos os clipes selecionados que têm Luz e Cor (o principal decide liga/desliga)
    const c = veLcClip(), f = veLcFx(c);
    if (!f) return;
    vePushHistory();
    if (a === 'on') {
        const on = f.on === false;
        veLcEditarTodos(x => ({ ...x, on }), false);
    } else if (a === 'reset') {
        veLcEditarTodos(x => { x.v = veLcDefaults(); return x; }, false);
    } else if (a === 'rodareset') {
        const r = VE_LC_RODAS.find(x => x[0] === el.dataset.w);
        veLcEditarTodos(x => { const cw = { ...(x.v.cw || {}) }; delete cw[r[0]]; x.v.cw = cw; x.v[r[2]] = 0; return x; }, false);
    } else if (a === 'resetsec') {
        const sec = VE_LC_SECOES.find(x => x.id === el.closest('[data-sec]').dataset.sec);
        veLcEditarTodos(x => {
            if (sec.curvas) { x.v.cv = {}; x.v.hc = {}; }
            else if (sec.lut) { x.v.cl = {}; x.v.lutm = 100; }
            else if (sec.cst) { ['cin', 'ctm', 'cout', 'cexp'].forEach(k => { x.v[k] = veLcParam(k).def; }); }
            else if (sec.mascara) { ['mk', 'mkx', 'mky', 'mkw', 'mkh', 'mkf', 'mki', 'mkr'].forEach(k => { x.v[k] = veLcParam(k).def; }); delete x.v.mkt; }
            else if (sec.rodas) { x.v.cw = {}; VE_LC_RODAS.forEach(([, , k]) => { x.v[k] = 0; }); }
            else sec.grupos.forEach(g => g.ks.forEach(k => { x.v[k] = veLcParam(k).def; }));
            if (sec.id === 'secondary') { x.v.qn = 0; x.v.qni = 0; }
            return x;
        }, false);
    }
    veRefresh();
}

function veLcInit() {
    const pane = $ve('ve-lc');
    if (!pane) return;
    veLcBuild();
    veLcCurveInit($ve('ve-lc-curve'));
    veLcRodasInit(pane);
    pane.addEventListener('click', e => {
        const b = e.target.closest('[data-la]');
        if (!b || (b.dataset.la === 'sec' && e.target.closest('button'))) return;
        e.stopPropagation();
        veLcAction(b);
    });
    // um passo de desfazer por gesto; duplo clique no nome ou no slider restaura o padrão
    pane.addEventListener('input', e => {
        const el = e.target.closest('input[data-lk]');
        if (!el || !veLcClip()) return;
        if (!VE._fxEdit) { vePushHistory(); VE._fxEdit = true; }
        veLcSet(el.dataset.lk, parseFloat(String(el.value).replace(',', '.')));
    });
    pane.addEventListener('change', () => { VE._fxEdit = false; veRenderClips(); veDraw(); });
    pane.addEventListener('dblclick', e => {
        const row = e.target.closest('.ve-lc-row');
        if (!row || e.target.closest('input[type=number]') || !veLcClip()) return;
        const p = veLcParam(row.dataset.lk), f = veLcFx(veLcClip());
        if (!f || veFxValues(f)[p.k] === p.def) return;
        vePushHistory();
        veLcSet(p.k, p.def);
        veRenderClips();
        veDraw();
    });
    pane.addEventListener('dblclick', e => {
        const b = e.target.closest('[data-la="nosel"]');
        if (!b) return;
        VELC.node = Number(b.dataset.i);
        veLcAction({ dataset: { la: 'on' } });
    });
    pane.addEventListener('keydown', e => {
        if (!e.target.matches('input')) {
            if (e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); e.stopPropagation(); veLcNoNovo(); return; }
            if (e.altKey && (e.key === 'w' || e.key === 'W')) { e.preventDefault(); e.stopPropagation(); veLcComparar(1); return; }
            if (e.shiftKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); e.stopPropagation(); veLcComparar(2); return; }
            if (e.key === '=') { e.preventDefault(); e.stopPropagation(); veLcDoAnterior(); return; }
            if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); e.stopPropagation(); veLcAction({ dataset: { la: 'on' } }); return; }
        } if (e.key === 'Enter') e.target.blur(); if (e.target.matches('input')) e.stopPropagation(); });
    // o painel pode mudar de tamanho (docking): redesenha a curva
    new ResizeObserver(() => { VELC.key = ''; veLcRender(); }).observe($ve('ve-lc-curve'));
}

// Alt+arrastar no monitor move a linha do antes/depois
function veLcWipeInit() {
    const sc = $ve('ve-screen');
    if (!sc) return;
    const mover = e => { const r = sc.getBoundingClientRect(); VELC.cmpX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))); veDraw(); };
    sc.addEventListener('pointerdown', e => {
        if (VELC.cmp !== 1 || !e.altKey) return;
        e.preventDefault(); e.stopPropagation();
        mover(e);
        const mv = ev => mover(ev), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    }, true);
}
document.addEventListener('DOMContentLoaded', veLcInit);
document.addEventListener('DOMContentLoaded', veLcWipeInit);
document.addEventListener('DOMContentLoaded', veLcGotasInit);

// ── Contorno da janela no monitor (como o Power Window do DaVinci) ──
// Com o painel Luz e Cor aberto e o nó atual com máscara: linha cheia = borda da forma, tracejada = onde a suavidade
// começa. Arrastar dentro move, alças laterais mudam largura/altura, a bolinha de cima gira. Com rastreamento, mostra a
// janela onde ela está neste quadro e o arraste ajusta a base (o rastreio continua valendo).
const VELCMK = { drag: null };
function veLcMkAtivo() {
    const pane = $ve('ve-lc');
    if (!pane || pane.hidden || !pane.offsetParent || VELC.cmp === 2) return null;
    const c = veLcClip(), f = veLcFx(c);
    if (!c || !f || f.on === false || !veLcMascara(f.v) || veLocked(c)) return null;
    if (VE.playhead < c.st - VE_EPS || VE.playhead >= veEnd(c) - VE_EPS) return null;
    return { c, f };
}
function veLcMkTam(c) { return veIsAdj(c) ? { w: VE.seqW, h: VE.seqH } : veMediaSize(c); }
// px da mídia → px do quadro, e volta
function veLcMkQuadro(c, x, y) {
    if (veIsAdj(c)) return { x, y };
    const p = veProps(c), sz = veMediaSize(c);
    return veTfPaiQuadro(c, veTfQuadro(c, p, x, y, sz));
}
function veLcMkLocal(c, pt) {
    if (veIsAdj(c)) return pt;
    const p = veProps(c), sz = veMediaSize(c);
    const a = veTfPaiPt(c, pt);
    return veTfLocal(c, p, a.x, a.y, sz);
}
// a janela neste quadro, em px da mídia: centro, eixos (vetores de meia largura/altura)
function veLcMkGeo(c, f) {
    const sz = veLcMkTam(c);
    const ts = typeof veSrcAt === 'function' ? veSrcAt(c, VE.playhead) : null;
    const M = veLcMascaraEm(f.v, ts, sz.w, sz.h);
    const co = Math.cos(M.r), si = Math.sin(M.r), ax = M.hx * sz.w, ay = M.hy * sz.h;
    return { M, sz, cx: M.cx * sz.w, cy: M.cy * sz.h, ex: [co * ax, si * ax], ey: [-si * ay, co * ay] };
}
function veLcMkPt(G, a, b) { return [G.cx + G.ex[0] * a + G.ey[0] * b, G.cy + G.ex[1] * a + G.ey[1] * b]; }
function veLcMkAlcas(c, G) {
    const Q = (a, b) => veLcMkQuadro(c, ...veLcMkPt(G, a, b));
    const top = Q(0, -1), cen = Q(0, 0), d = Math.hypot(top.x - cen.x, top.y - cen.y) || 1;
    const q = veTxQuadroTela(), rot = { x: top.x + (top.x - cen.x) / d * 28 / q.s, y: top.y + (top.y - cen.y) / d * 28 / q.s };
    return { c: cen, r: Q(1, 0), l: Q(-1, 0), b: Q(0, 1), t: top, rot };
}
function veLcMkContorno(G, k) {
    const pts = [];
    if (G.M.f === 1) for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; pts.push(veLcMkPt(G, Math.cos(a) * k, Math.sin(a) * k)); }
    else [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([a, b]) => pts.push(veLcMkPt(G, a * k, b * k)));
    return pts;
}
function veLcMkOverlay(ctx, pv) {
    const A = veLcMkAtivo();
    if (!A) return false;
    const { c, f } = A, G = veLcMkGeo(c, f), q = veTxQuadroTela(), tela = pv / q.s;
    const linha = (k, tr) => {
        ctx.beginPath();
        veLcMkContorno(G, k).forEach(([x, y], j) => { const p = veLcMkQuadro(c, x, y); j ? ctx.lineTo(p.x * pv, p.y * pv) : ctx.moveTo(p.x * pv, p.y * pv); });
        ctx.setLineDash(tr ? [5 * tela, 4 * tela] : []);
        ctx.lineWidth = 3 * tela; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
        ctx.lineWidth = 1.5 * tela; ctx.strokeStyle = tr ? 'rgba(255,255,255,0.8)' : veAcc(0.95); ctx.stroke();
    };
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    linha(1, false);
    if (G.M.fe > 0.02) linha(1 - G.M.fe, true);
    ctx.setLineDash([]);
    const H = veLcMkAlcas(c, G), h = 4.5 * tela;
    ctx.lineWidth = 1.5 * tela; ctx.strokeStyle = veAcc(0.95);
    ctx.beginPath(); ctx.moveTo(H.t.x * pv, H.t.y * pv); ctx.lineTo(H.rot.x * pv, H.rot.y * pv); ctx.stroke();
    ['r', 'l', 'b', 't'].forEach(k => { const p = H[k]; ctx.fillStyle = '#fff'; ctx.fillRect(p.x * pv - h, p.y * pv - h, h * 2, h * 2); ctx.strokeRect(p.x * pv - h, p.y * pv - h, h * 2, h * 2); });
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(H.rot.x * pv, H.rot.y * pv, h * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(H.c.x * pv, H.c.y * pv, h * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    return true;
}
function veLcMkAlvo(pt) {
    const A = veLcMkAtivo();
    if (!A) return null;
    const G = veLcMkGeo(A.c, A.f), H = veLcMkAlcas(A.c, G), tol = 9 / veTxQuadroTela().s;
    for (const k of ['rot', 'r', 'l', 'b', 't', 'c']) if (Math.hypot(pt.x - H[k].x, pt.y - H[k].y) <= tol) return { ...A, G, k };
    const m = veLcMkLocal(A.c, pt), dx = m.x - G.cx, dy = m.y - G.cy;
    const ax = (dx * G.ex[0] + dy * G.ex[1]) / (Math.hypot(...G.ex) ** 2 || 1), by = (dx * G.ey[0] + dy * G.ey[1]) / (Math.hypot(...G.ey) ** 2 || 1);
    const dn = G.M.f === 1 ? Math.hypot(ax, by) : Math.max(Math.abs(ax), Math.abs(by));
    return dn <= 1 ? { ...A, G, k: 'c' } : null;
}
function veLcMkDown(e) {
    if (e.button !== 0 || e.altKey || VELC.gotas || !VE.ready || e.target.closest('button, textarea, .ve-mzoom')) return;
    const q = veTxQuadroTela(), pt = { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s };
    const al = veLcMkAlvo(pt);
    if (!al) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (VE.playing) veStop();
    vePushHistory();
    const v = al.f.v, n = (k, d) => (Number.isFinite(v[k]) ? v[k] : d);
    VELCMK.drag = { k: al.k, c: al.c, G: al.G, m0: veLcMkLocal(al.c, pt), v0: { x: n('mkx', 50), y: n('mky', 50), w: n('mkw', 50), h: n('mkh', 50), r: n('mkr', 0) } };
    const mv = ev => veLcMkMove(ev), up = () => { VELCMK.drag = null; window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
}
function veLcMkMove(e) {
    const D = VELCMK.drag;
    if (!D) return;
    e.preventDefault();
    const q = veTxQuadroTela(), m = veLcMkLocal(D.c, { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s });
    const G = D.G, sz = G.sz, lim = (k, x) => { const p = veLcParam(k); return Math.min(p.max, Math.max(p.min, Math.round(x * 10) / 10)); };
    const dx = m.x - G.cx, dy = m.y - G.cy, nx = [G.ex[0], G.ex[1]].map(z => z / (Math.hypot(...G.ex) || 1)), ny = [G.ey[0], G.ey[1]].map(z => z / (Math.hypot(...G.ey) || 1));
    // escala do rastreio neste quadro (janela rastreada pode estar maior/menor que a base)
    const s = (G.M.hx * 200) / (D.v0.w || 1);
    veLcChange(f => {
        const v = f.v;
        if (D.k === 'c') { v.mkx = lim('mkx', D.v0.x + (m.x - D.m0.x) / sz.w * 100); v.mky = lim('mky', D.v0.y + (m.y - D.m0.y) / sz.h * 100); }
        else if (D.k === 'r' || D.k === 'l') v.mkw = lim('mkw', Math.abs(dx * nx[0] + dy * nx[1]) / s / sz.w * 200);
        else if (D.k === 'b' || D.k === 't') v.mkh = lim('mkh', Math.abs(dx * ny[0] + dy * ny[1]) / s / sz.h * 200);
        else if (D.k === 'rot') {
            let a = Math.atan2(dy, dx) * 180 / Math.PI + 90 - (G.M.r * 180 / Math.PI - D.v0.r);
            if (e.shiftKey) a = Math.round(a / 15) * 15;
            v.mkr = lim('mkr', ((a + 540) % 360) - 180);
        }
    });
}
function veLcMkInit() {
    const st = $ve('ve-stage');
    if (st) st.addEventListener('pointerdown', e => veLcMkDown(e), true);   // antes da seleção/transformação do monitor
}
document.addEventListener('DOMContentLoaded', veLcMkInit);

// =========================================================
// Vídeo Kanivete — Pin de marionete (Puppet Pin do After Effects, mais simples de mexer)
//   Ferramenta Pin (grupo da Máscara): clique na imagem põe um pino; arrastar o pino anima (◆ na agulha, sempre);
//   Shift+clique no pino apaga. Alt+arrastar no pino abre a ÁREA FIXA (círculo amarelo): tudo dentro dela anda e
//   gira inteiro com o pino, sem deformar (uma cabeça inteira presa com um pino só). Com a Seleção também arrasta.
//   Cada pino vira UMA faixa na timeline ("Pin 1", "Pin 2"...), abaixo da camada, como Posição/Escala.
//   Loop: repete o movimento feito. Inteligente: se o fim volta ao começo, repete em ciclo; se não, vai e volta.
//   Deformação: mínimos quadrados móveis rígidos (MLS rigid, Schaefer 2006) numa malha desenhada em WebGL:
//   cada pedaço da imagem gira e anda sem esticar, por isso o movimento fica orgânico e sem "borracha".
// Modelo: efeito 'mo_pin' em c.fx; f.v.pins = [[x, y], ...] (repouso, px da mídia); posição de cada pino nos
//   parâmetros ocultos p<N>x / p<N>y (animáveis: c.k['fx.<id>.p<N>x']). soDesenho: exporta como camada desenhada.
// =========================================================

const VE_PIN_MAX = 12;
const VEPIN = { sel: null, gl: null, drag: null };

Object.assign(VE_FX, {
    mo_pin: {
        nome: 'Pin de marionete', cat: 'Distorcer', tag: 'Puppet Pin', soDesenho: true, loopKf: true,
        nota: 'Ferramenta Pin (grupo da Máscara): clique na imagem para pôr pinos · arraste um pino para animar · Shift+clique apaga o pino · Alt+arrastar no pino (direita/esquerda) abre/fecha a área fixa (o que está dentro não deforma) · Alt+arrastar para cima/baixo endurece/suaviza a área',
        params: [
            { k: 'loop', nome: 'Loop (repete o movimento)', tipo: 'bool', def: 0 },
            { k: 'alc', nome: 'Alcance dos pinos', min: 0, max: 100, step: 1, def: 45, un: '%', dica: 'Baixo: cada pino mexe só perto dele · Alto: o movimento se espalha pela imagem' },
            { k: 'malha', nome: 'Detalhe da malha', min: 8, max: 64, step: 1, def: 32, un: '' },
            ...Array.from({ length: VE_PIN_MAX }, (_, j) => [
                { k: `p${j + 1}x`, nome: `Pin ${j + 1} X`, min: -100000, max: 100000, step: 0.1, def: 0, un: 'px', oculto: true },
                { k: `p${j + 1}y`, nome: `Pin ${j + 1} Y`, min: -100000, max: 100000, step: 0.1, def: 0, un: 'px', oculto: true },
            ]).flat(),
        ],
        extra: ['pins', 'raios', 'durezas'],
        neutro: v => !vePinPares(v).some(([p, q]) => Math.abs(p[0] - q[0]) > 0.01 || Math.abs(p[1] - q[1]) > 0.01),
        margem: v => { let m = 0; vePinPares(v).forEach(([p, q]) => { m = Math.max(m, Math.hypot(q[0] - p[0], q[1] - p[1])); }); return m * 1.15 + 4; },
        draw(a, v, env) { return vePinDeformar(a, v, env); },
    },
});

// [[repouso, atual], ...] em px da mídia
function vePinPares(v) {
    const pins = Array.isArray(v.pins) ? v.pins : [];
    return pins.slice(0, VE_PIN_MAX).map((p, j) => [p, [v[`p${j + 1}x`], v[`p${j + 1}y`]]]);
}

// ── Loop inteligente: tempo da fonte "dobrado" dentro do trecho animado de todos os pinos do efeito ──
function vePinLoopT(c, f, tl) {
    const ks = [];
    for (let j = 1; j <= VE_PIN_MAX; j++) ['x', 'y'].forEach(e => { const k = c.k && c.k[`fx.${f.id}.p${j}${e}`]; if (k && k.length > 1) ks.push(k); });
    if (!ks.length) return tl;
    const t0 = Math.min(...ks.map(k => k[0].t)), t1 = Math.max(...ks.map(k => k[k.length - 1].t)), d = t1 - t0;
    if (!(d > 1e-4) || tl <= t1) return tl;
    const ciclo = ks.every(k => Math.abs(veKfValue(k, t0) - veKfValue(k, t1)) < 0.5);
    const u = (tl - t0) % (ciclo ? d : 2 * d);
    return t0 + (ciclo || u <= d ? u : 2 * d - u);
}

// ── MLS rígido: ponto (vx, vy) do repouso → deformado. P/Q: [[x, y]] repouso/atual; a = expoente do peso ──
function vePinMls(vx, vy, P, Q, a) {
    let sw = 0, px = 0, py = 0, qx = 0, qy = 0;
    const w = new Array(P.length);
    for (let i = 0; i < P.length; i++) {
        const dx = P[i][0] - vx, dy = P[i][1] - vy, d2 = dx * dx + dy * dy;
        if (d2 < 1e-8) return [Q[i][0], Q[i][1]];
        w[i] = 1 / Math.pow(d2, a);
        sw += w[i]; px += w[i] * P[i][0]; py += w[i] * P[i][1]; qx += w[i] * Q[i][0]; qy += w[i] * Q[i][1];
    }
    px /= sw; py /= sw; qx /= sw; qy /= sw;
    let rr = 0, ri = 0;
    for (let i = 0; i < P.length; i++) {
        const ax = P[i][0] - px, ay = P[i][1] - py, bx = Q[i][0] - qx, by = Q[i][1] - qy;
        rr += w[i] * (ax * bx + ay * by); ri += w[i] * (ax * by - ay * bx);
    }
    const m = Math.hypot(rr, ri), dx = vx - px, dy = vy - py;
    if (m < 1e-12) return [dx + qx, dy + qy];
    const cr = rr / m, ci = ri / m;
    return [cr * dx - ci * dy + qx, cr * dy + ci * dx + qy];
}
const vePinExpoente = v => 2.2 - 1.6 * Math.max(0, Math.min(100, v.alc ?? 45)) / 100;

// Giro (cos, sin) que melhor leva os outros pinos em volta do pino i (MLS rígido centrado nele)
function vePinGiro(P, Q, i, a) {
    let rr = 0, ri = 0;
    for (let k = 0; k < P.length; k++) {
        if (k === i) continue;
        const ax = P[k][0] - P[i][0], ay = P[k][1] - P[i][1], bx = Q[k][0] - Q[i][0], by = Q[k][1] - Q[i][1];
        const w = 1 / Math.pow(Math.max(1e-8, ax * ax + ay * ay), a);
        rr += w * (ax * bx + ay * by); ri += w * (ax * by - ay * bx);
    }
    const m = Math.hypot(rr, ri);
    return m < 1e-12 ? [1, 0] : [rr / m, ri / m];
}
// Áreas fixas: [{i, r, c, s}] dos pinos com raio > 0 (r no mesmo espaço de P)
function vePinZonas(P, Q, R, a, D) {
    const z = [];
    // a área só segue o PRÓPRIO pino (anda junto, não gira com os outros): pino parado = área presa de verdade
    (R || []).forEach((r, i) => { if (r > 0.5 && i < P.length) { const d = D && D[i] != null ? D[i] : 100; z.push({ i, r, c: 1, s: 0, h: Math.max(0, Math.min(100, d)) / 100 }); } });
    return z;
}
// MLS + áreas fixas. Dureza h: 1 = rígido até o raio e borda de 35%; menor = miolo rígido encolhe
// (r*h), a transição fica longa e o peso máximo cai (o MLS volta a puxar um pouco: área "macia")
function vePinMapa(vx, vy, P, Q, a, Z) {
    const m = vePinMls(vx, vy, P, Q, a);
    if (!Z || !Z.length) return m;
    let sw = 0, sx = 0, sy = 0;
    for (const z of Z) {
        const h = z.h == null ? 1 : z.h, dx = vx - P[z.i][0], dy = vy - P[z.i][1], d = Math.hypot(dx, dy);
        const rc = z.r * h, ro = z.r * 1.35;
        if (d >= ro) continue;
        let w = d <= rc ? 1 : 1 - (d - rc) / (ro - rc);
        w = w * w * (3 - 2 * w) * (0.35 + 0.65 * h);
        sw += w; sx += w * (z.c * dx - z.s * dy + Q[z.i][0]); sy += w * (z.c * dy + z.s * dx + Q[z.i][1]);
    }
    if (sw <= 0) return m;
    const t = Math.min(1, sw);
    return [m[0] * (1 - t) + (sx / sw) * t, m[1] * (1 - t) + (sy / sw) * t];
}

// ── WebGL: malha texturizada (rápida e sem emendas) ──
function vePinGl() {
    // contexto perdido (GPU reiniciou, tela preta): recria; se o novo também nascer perdido, sem WebGL (camada sem deformar)
    if (VEPIN.gl && VEPIN.gl.gl.isContextLost()) VEPIN.gl = null;
    if (VEPIN.gl) return VEPIN.gl;
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: true });
    if (!gl || gl.isContextLost()) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;attribute vec2 u;uniform vec2 S;varying vec2 v;void main(){v=u;gl_Position=vec4(p.x/S.x*2.0-1.0,1.0-p.y/S.y*2.0,0.0,1.0);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform sampler2D T;void main(){gl_FragColor=texture2D(T,v);}'));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    VEPIN.gl = { cv, gl, pr, tex, bp: gl.createBuffer(), bu: gl.createBuffer(), bi: gl.createBuffer(),
                 ap: gl.getAttribLocation(pr, 'p'), au: gl.getAttribLocation(pr, 'u'), uS: gl.getUniformLocation(pr, 'S') };
    return VEPIN.gl;
}

// Desenha a camada deformada. a = canvas da camada (px da mídia × q, com margem simétrica em volta)
function vePinDeformar(a, v, env) {
    const pares = vePinPares(v);
    if (!pares.length) return a;
    const W = a.cv.width, H = a.cv.height, q = env.q || 1;
    const ox = (W - env.mw * q) / 2, oy = (H - env.mh * q) / 2;
    const P = pares.map(([p]) => [p[0] * q + ox, p[1] * q + oy]), Q = pares.map(([, s]) => [s[0] * q + ox, s[1] * q + oy]);
    const G = vePinGl();
    if (!G) return a;
    // células de ~20 px no lado maior (linhas retas, como o microfone, curvam sem quebras); malha = mínimo
    const N = Math.max(8, Math.min(120, Math.max(Math.round(v.malha || 32), Math.ceil(Math.max(W, H) / 20))));
    const nx = W >= H ? N : Math.max(4, Math.round(N * W / H)), ny = H >= W ? N : Math.max(4, Math.round(N * H / W));
    const al = vePinExpoente(v), Z = vePinZonas(P, Q, (v.raios || []).map(r => (r || 0) * q), al, v.durezas);
    // malha guardada: pinos parados (mesma posição, raio, dureza e tamanho) não refazem a conta da deformação
    const chave = W + ',' + H + ',' + nx + ',' + ny + ',' + al + '|' + JSON.stringify([P, Q, Z]);
    let M = (VEPIN.malhas || (VEPIN.malhas = new Map())).get(chave);
    if (!M) {
        const pos = new Float32Array((nx + 1) * (ny + 1) * 2), uv = new Float32Array(pos.length);
        let n = 0;
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
            const x = W * i / nx, y = H * j / ny, r = vePinMapa(x, y, P, Q, al, Z);
            pos[n] = r[0]; pos[n + 1] = r[1]; uv[n] = i / nx; uv[n + 1] = j / ny; n += 2;
        }
        const idx = new Uint16Array(nx * ny * 6);
        n = 0;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const k = j * (nx + 1) + i;
            idx.set([k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1], n); n += 6;
        }
        M = { pos, uv, idx };
        if (VEPIN.malhas.size >= 8) VEPIN.malhas.delete(VEPIN.malhas.keys().next().value);
        VEPIN.malhas.set(chave, M);
    }
    const { pos, uv, idx } = M;
    const { cv, gl } = G;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(G.pr);
    gl.bindTexture(gl.TEXTURE_2D, G.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a.cv);
    gl.uniform2f(G.uS, W, H);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.bp); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(G.ap); gl.vertexAttribPointer(G.ap, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.bu); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(G.au); gl.vertexAttribPointer(G.au, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    const o = veFxOther(a, W, H);
    o.ctx.setTransform(1, 0, 0, 1, 0, 0);
    o.ctx.clearRect(0, 0, W, H);
    o.ctx.drawImage(cv, 0, 0);
    return o;
}

// ─────────────────────────── efeito, pinos e quadros-chave ───────────────────────────
const vePinFx = c => ((c && c.fx) || []).find(f => f.t === 'mo_pin' && f.on !== false);
const vePinChave = (f, j, e) => `fx.${f.id}.p${j + 1}${e}`;

// Pinos do efeito no instante da agulha: [{j, rx, ry (repouso), x, y (atual)}] px da mídia
function vePinLista(c, f) {
    const v = veFxValues(f, c);
    return vePinPares(v).map(([p, s], j) => ({ j, rx: p[0], ry: p[1], x: s[0], y: s[1] }));
}

// ◆ na agulha (sempre animado, como no AE): cria ou atualiza
function vePinPorKf(c, chave, v) {
    const t = veKfTime(c), ks = ((c.k && c.k[chave]) || []).map(q => ({ ...q })), j = veKfIndex(ks, t);
    const r = Math.round(v * 100) / 100;
    if (j >= 0) ks[j].v = r; else { ks.push({ t, v: r, i: 'ease' }); ks.sort((x, y) => x.t - y.t); }
    c.k = { ...(c.k || {}), [chave]: ks };
}

function vePinGarantirFx(c) {
    let f = vePinFx(c);
    if (f) return f;
    const v = {};
    VE_FX.mo_pin.params.forEach(p => { v[p.k] = p.def; });
    v.pins = [];
    f = { id: veFxNewId(), t: 'mo_pin', on: true, v };
    c.fx = [...(c.fx || []), f];
    return f;
}

// Ponto deformado → repouso (inverte o MLS por iteração de ponto fixo)
function vePinRepouso(c, f, x, y) {
    const v = veFxValues(f, c), pares = vePinPares(v);
    if (!pares.length) return [x, y];
    const P = pares.map(([p]) => p), Q = pares.map(([, s]) => s), al = vePinExpoente(v), Z = vePinZonas(P, Q, v.raios, al, v.durezas);
    let rx = x, ry = y;
    for (let n = 0; n < 16; n++) { const d = vePinMapa(rx, ry, P, Q, al, Z); rx += x - d[0]; ry += y - d[1]; }
    return [rx, ry];
}

function vePinNovo(c, x, y) {
    const f0 = vePinFx(c);
    if (f0 && (f0.v.pins || []).length >= VE_PIN_MAX) { veToast(`${veT('Máximo de')} ${VE_PIN_MAX} ${veT('pinos por camada')}`); return null; }
    vePushHistory();
    const f = vePinGarantirFx(c), [rx, ry] = f0 ? vePinRepouso(c, f, x, y) : [x, y], j = (f.v.pins || []).length;
    c.fx = c.fx.map(z => z.id === f.id ? { ...z, v: { ...z.v, pins: [...(z.v.pins || []), [rx, ry]], [`p${j + 1}x`]: rx, [`p${j + 1}y`]: ry } } : z);
    const f2 = c.fx.find(z => z.id === f.id);
    if (veInClip(c)) { vePinPorKf(c, vePinChave(f2, j, 'x'), x); vePinPorKf(c, vePinChave(f2, j, 'y'), y); }
    if (typeof VEKL !== 'undefined') VEKL.grupos.add(vePinChave(f2, j, 'x'));
    VEPIN.sel = { c: c._o || c, j };
    return j;
}

// Apaga o pino j: os de depois descem uma posição (parâmetros e quadros-chave)
function vePinApagar(c, j) {
    const f = vePinFx(c);
    if (!f) return;
    vePushHistory();
    const pins = (f.v.pins || []).slice(), n = pins.length, v = { ...f.v }, k = { ...(c.k || {}) };
    pins.splice(j, 1);
    ['raios', 'durezas'].forEach(k => { if (Array.isArray(v[k])) { v[k] = v[k].slice(); v[k].splice(j, 1); } });
    for (let i = j; i < n; i++) ['x', 'y'].forEach(e => {
        const de = vePinChave(f, i + 1, e), para = vePinChave(f, i, e);
        v[`p${i + 1}${e}`] = i + 1 < n ? f.v[`p${i + 2}${e}`] : 0;
        if (k[de]) k[para] = k[de]; else delete k[para];
        delete k[de];
        if (typeof VEKL !== 'undefined') VEKL.grupos.delete(de);
    });
    v.pins = pins;
    c.fx = c.fx.map(z => z.id === f.id ? { ...z, v } : z);
    c.k = k;
    if (!veHasKf(c)) delete c.k;
    VEPIN.sel = null;
}

// ─────────────────────────── timeline: uma faixa por pino ───────────────────────────
// 'fx.<id>.p<N>x' vira o grupo "Pin N" com as chaves x e y; o y some da lista (vai junto do x)
function vePinGrupo(g, c) {
    const m = /^fx\.([^.]+)\.p(\d+)([xy])$/.exec(String(g));
    if (!m) return null;
    const f = c && (c.fx || []).find(x => x.id === m[1]);
    if (!f || f.t !== 'mo_pin') return null;
    const gx = `fx.${m[1]}.p${m[2]}x`;
    return { g: gx, nome: `${veT('Pin')} ${m[2]}`, keys: [gx, `fx.${m[1]}.p${m[2]}y`], tecla: '', un: 'px', passo: 1, casas: 1, min: -100000, max: 100000 };
}
function vePinEhY(c, k) {
    const m = /^fx\.([^.]+)\.p\d+y$/.exec(String(k));
    return !!(m && c && (c.fx || []).some(f => f.id === m[1] && f.t === 'mo_pin'));
}

// ─────────────────────────── monitor ───────────────────────────
function vePinAlvo(c, pt) {
    const f = vePinFx(c);
    if (!f) return null;
    const q = veTxQuadroTela(), raio = 9 / q.s, M = veMoMundo(c);
    const l = vePinLista(c, f);
    for (let n = l.length - 1; n >= 0; n--) {
        const r = M.transformPoint({ x: l[n].x, y: l[n].y });
        if (Math.hypot(r.x - pt.x, r.y - pt.y) <= raio) return { f, j: l[n].j };
    }
    return null;
}

// Pinos por cima do monitor. Com a ferramenta Pin devolve true (sem as alças de transformação)
function vePinOverlay(ctx, pv) {
    const c = VE.clips[VE.sel], pin = VE.tool === 'pin';
    if (!c || veIsAudio(c) || !veTfVisivel(c)) return pin;
    const f = vePinFx(c);
    if (!f || !(pin || VE.tool === 'select')) return pin;
    const q = veTxQuadroTela(), tela = pv / q.s, M = veMoMundo(c), o = c._o || c;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const raios = (f.v && f.v.raios) || [], esc = Math.hypot(M.a, M.b) * pv;
    vePinLista(c, f).forEach(p => {
        const r = M.transformPoint({ x: p.x, y: p.y }), x = r.x * pv, y = r.y * pv;
        const sel = VEPIN.sel && VEPIN.sel.c === o && VEPIN.sel.j === p.j;
        const ra = (raios[p.j] || 0) * esc;
        if (ra > 1) {   // área fixa: traço fino amarelo
            ctx.beginPath();
            ctx.arc(x, y, ra, 0, Math.PI * 2);
            ctx.lineWidth = (sel ? 1.4 : 1) * tela;
            ctx.strokeStyle = sel ? 'rgba(255,212,0,.95)' : 'rgba(255,212,0,.5)';
            ctx.setLineDash(VEPIN.raio && sel ? [] : [4 * tela, 3 * tela]);
            ctx.stroke();
            ctx.setLineDash([]);
            const h = (((f.v && f.v.durezas) || [])[p.j] ?? 100) / 100;
            if (h < 0.99) {   // miolo rígido (dureza < 100%): círculo interno bem fraco
                ctx.beginPath();
                ctx.arc(x, y, ra * h, 0, Math.PI * 2);
                ctx.lineWidth = 0.8 * tela;
                ctx.strokeStyle = 'rgba(255,212,0,.3)';
                ctx.stroke();
            }
        }
        const anim = veKfOn(c, vePinChave(f, p.j, 'x')) && c.k[vePinChave(f, p.j, 'x')].length > 1;
        ctx.beginPath();
        ctx.arc(x, y, (sel ? 6 : 5) * tela, 0, Math.PI * 2);
        ctx.fillStyle = sel ? '#ffd400' : anim ? 'rgba(255,212,0,.75)' : 'rgba(255,212,0,.35)';
        ctx.fill();
        ctx.lineWidth = 1.6 * tela;
        ctx.strokeStyle = '#111';
        ctx.stroke();
        ctx.fillStyle = '#111';
        ctx.font = `${9 * tela}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(p.j + 1), x, y + 0.5 * tela);
    });
    ctx.restore();
    return pin;
}

function vePinPointer(e) {
    if (e.button !== 0 || !VE.ready) return;
    if (e.target.closest('button, textarea, input, select, .ve-gr-opcoes, .ve-mzoom')) return;
    const c = VE.clips[VE.sel], pin = VE.tool === 'pin';
    if (!pin && VE.tool !== 'select') return;
    const ok = c && !veIsAudio(c) && !veIsAdj(c) && veTfVisivel(c);
    const pt = veTxPontoQuadro(e), alvo = ok ? vePinAlvo(c, pt) : null;
    if (!alvo && !pin) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    VEM.panned = true;
    setTimeout(() => { VEM.panned = false; }, 0);
    if (VE.playing) veStop();
    if (!ok && pin && typeof veTfClipeEm === 'function') {
        // ferramenta Pin: clicar numa camada no monitor já escolhe ela
        const i = veTfClipeEm(pt, z => !veIsAudio(z) && !veIsAdj(z));
        if (i >= 0) { VE.sel = i; VE.multi && VE.multi.clear && VE.multi.clear(); veRefresh(); return vePinPointer(e); }
    }
    if (!ok) { veToast('Pin: clique numa imagem visível na agulha'); return; }
    if (veLocked(c)) { veAvisoBloqueio(); return; }
    if (!veInClip(c)) { veToast('Leve a agulha para dentro do clipe'); return; }
    const o = c._o || c;
    if (alvo && e.shiftKey) { vePinApagar(o, alvo.j); VEFX.key = ''; VEKL.chave = ''; veCacheInvalidate(); veRefresh(); return; }
    if (alvo && e.altKey) return vePinRaioArrasto(e, c, o, alvo);
    if (e.altKey || e.shiftKey) return;
    let j = alvo ? alvo.j : null, hist = false;
    if (j == null) {
        const l = veMoLocalPt(c, pt);
        j = vePinNovo(o, l.x, l.y);
        if (j == null) return;
        hist = true;
        VEFX.key = ''; VEKL.chave = '';
        veCacheInvalidate();
        veRefresh();
    }
    VEPIN.sel = { c: o, j };
    const f = vePinFx(o), p0 = vePinLista(o, f)[j], l0 = veMoLocalPt(c, pt);
    const scr = $ve('ve-screen'), win = scr.ownerDocument.defaultView;
    // arrasto leve: um desenho por quadro de tela (os movimentos do mouse no meio se juntam) e prévia em
    // meia resolução só enquanto arrasta; ao soltar volta à resolução escolhida e redesenha inteiro
    const res0 = VEM.res || 1;
    let ult = null, raf = 0, arrastou = false;
    const aplicar = () => {
        raf = 0;
        if (!ult) return;
        const l = veMoLocalPt(c, veTxPontoQuadro(ult)), dx = l.x - l0.x, dy = l.y - l0.y;
        ult = null;
        if (!hist) { if (Math.hypot(dx, dy) < 0.5) return; vePushHistory(); hist = true; }
        if (!arrastou) { arrastou = true; if (res0 > 0.5) VEM.res = 0.5; VEKL.grupos.add(vePinChave(f, j, 'x')); }
        vePinPorKf(o, vePinChave(f, j, 'x'), p0.x + dx);
        vePinPorKf(o, vePinChave(f, j, 'y'), p0.y + dy);
        veCacheInvalidate();
        veDrawMonitor();
    };
    const move = ev => { ult = ev; if (!raf) raf = win.requestAnimationFrame(aplicar); };
    const up = () => {
        win.removeEventListener('pointermove', move);
        win.removeEventListener('pointerup', up);
        if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
        if (ult) aplicar();
        VEM.res = res0;
        VEFX.key = ''; VEKL.chave = '';
        veCacheInvalidate();
        veRefresh();
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    veDrawMonitor();
}

// Alt+arrastar no pino: direita abre a área fixa, esquerda fecha até o pino (raio em px da mídia, repouso)
function vePinRaioArrasto(e, c, o, alvo) {
    const f = alvo.f, j = alvo.j, scr = $ve('ve-screen'), win = scr.ownerDocument.defaultView;
    const M = veMoMundo(c), q = veTxQuadroTela(), esc = Math.hypot(M.a, M.b) * q.s || 1;   // px de tela por px da mídia
    const r0 = ((f.v.raios || [])[j]) || 0, h0 = ((f.v.durezas || [])[j]) ?? 100, x0 = e.clientX, y0 = e.clientY, res0 = VEM.res || 1;
    let hist = false, raf = 0, ult = null, eixo = null;   // eixo travado no 1º movimento: 'x' raio, 'y' dureza
    VEPIN.sel = { c: o, j }; VEPIN.raio = true;
    const aplicar = () => {
        raf = 0;
        if (!ult) return;
        const dx = ult.clientX - x0, dy = ult.clientY - y0;
        if (!eixo) { if (Math.hypot(dx, dy) < 5) { ult = null; return; } eixo = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'; }
        ult = null;
        if (!hist) { vePushHistory(); hist = true; if (res0 > 0.5) VEM.res = 0.5; }
        const n = (f.v.pins || []).length, lista = (z, k, def) => { const a = (z.v[k] || []).slice(); while (a.length < n) a.push(def); return a; };
        let msg;
        if (eixo === 'x') {
            const r = Math.max(0, Math.round(r0 + dx / esc));
            o.fx = o.fx.map(z => { if (z.id !== f.id) return z; const rs = lista(z, 'raios', 0); rs[j] = r; return { ...z, v: { ...z.v, raios: rs } }; });
            msg = r ? `${veT('Área fixa do')} ${veT('Pin')} ${j + 1}: ${r} px` : `${veT('Pin')} ${j + 1}: ${veT('sem área fixa')}`;
        } else {
            const h = Math.max(0, Math.min(100, Math.round(h0 - dy / 2)));   // para cima endurece, 2 px de tela = 1%
            o.fx = o.fx.map(z => { if (z.id !== f.id) return z; const ds = lista(z, 'durezas', 100); ds[j] = h; return { ...z, v: { ...z.v, durezas: ds } }; });
            msg = `${veT('Dureza da área do')} ${veT('Pin')} ${j + 1}: ${h}%`;
        }
        veCacheInvalidate();
        veDrawMonitor();
        veToast(msg);
    };
    const move = ev => { ult = ev; if (!raf) raf = win.requestAnimationFrame(aplicar); };
    const up = () => {
        win.removeEventListener('pointermove', move);
        win.removeEventListener('pointerup', up);
        if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
        if (ult) aplicar();
        VEM.res = res0; VEPIN.raio = false;
        VEFX.key = '';
        veCacheInvalidate();
        veRefresh();
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    veDrawMonitor();
}

// botão da timeline: liga/desliga a ferramenta Pin
function vePinBotao() { veSetTool(VE.tool === 'pin' ? 'select' : 'pin'); }
function vePinBotaoSync() { const b = $ve('ve-tl-pin'); if (b) b.classList.toggle('on', VE.tool === 'pin'); }

// ─────────────────────────── API (agente) ───────────────────────────
window.VEPIN_API = {
    // pôr pino em (x, y) px da mídia; devolve o índice
    pino(ref, x, y) { const c = veMoClipe(ref); const j = vePinNovo(c, x, y); veMoDepois(); return j; },
    // ◆ do pino j na agulha em (x, y) px da mídia
    mover(ref, j, x, y) { const c = veMoClipe(ref), f = vePinFx(c); vePushHistory(); vePinPorKf(c, vePinChave(f, j, 'x'), x); vePinPorKf(c, vePinChave(f, j, 'y'), y); veMoDepois(); return true; },
    apagar(ref, j) { vePinApagar(veMoClipe(ref), j); veMoDepois(); return true; },
    loop(ref, on = true) { const c = veMoClipe(ref), f = vePinFx(c); vePushHistory(); c.fx = c.fx.map(z => z.id === f.id ? { ...z, v: { ...z.v, loop: on ? 1 : 0 } } : z); veMoDepois(); return true; },
    lista: ref => { const c = veMoClipe(ref), f = vePinFx(c); return f ? vePinLista(c, f) : []; },
};

function vePinIniciar() {
    const scr = $ve('ve-screen');
    if (scr && scr.parentElement && !scr.parentElement._pinOk) {
        scr.parentElement._pinOk = true;
        scr.parentElement.addEventListener('pointerdown', e => { if (scr.contains(e.target)) vePinPointer(e); }, true);
    }
    if (typeof VE_FERR !== 'undefined') {
        const g = VE_FERR.find(x => x.some(f => f.id === 'mascara'));
        if (g && !g.some(f => f.id === 'pin')) g.push({ id: 'pin', ic: 'i-magnet', nome: 'Pin de marionete (clique: pino · arraste: anima · Shift+clique: apaga · Alt+arrastar ↔: área fixa · Alt+arrastar ↕: dureza)', tecla: '' });
        if (typeof veFerrRender === 'function') veFerrRender();
    }
    if (typeof veFerrRender === 'function' && !veFerrRender._pin) {
        const orig = veFerrRender;
        veFerrRender = function () { const r = orig.apply(this, arguments); vePinBotaoSync(); return r; };
        veFerrRender._pin = true;
    }
    // o botão pode estar numa janela solta (outro monitor): liga direto à função desta janela
    const bt = $ve('ve-tl-pin');
    if (bt) { bt.removeAttribute('onclick'); bt.onclick = vePinBotao; }
    vePinBotaoSync();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', vePinIniciar); else vePinIniciar();

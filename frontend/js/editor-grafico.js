// =========================================================
// Pocket Editor — gráficos desenhados pelo próprio editor: Cor sólida, Formas e Pincel
//   Cor sólida (media kind 'cor', item do painel Projeto como a "Cor fosca" do Premiere): m.fill = #rrggbb,
//     do tamanho do quadro; trocar a cor muda todos os clipes dela. (m.cor é a cor do RÓTULO, não confundir.)
//   Forma (media 'forma', uma só e escondida, como a do texto): c.fm = {t: ret|eli|tri|lin, w, h, cor, cOn, cCor,
//     cLarg, raio} — ferramenta Forma (U) na barra: arrastar no monitor cria.
//   Pincel (media 'pincel', escondida): c.br = {w, h, tracos: [{cor, tam, dur, op, pts: [x, y, x, y...]}]} em px do
//     próprio desenho — ferramenta Pincel (B): pintar no monitor cria a camada (ou continua a selecionada).
// Na prévia viram um canvas (veGrafDesenho); na exportação, um PNG (veTxPngs) — valem escala, posição, rotação,
// opacidade, efeitos, animações e transições como qualquer imagem.
// =========================================================

const VE_GRAF = new Set(['cor', 'forma', 'pincel']);
const veEhGrafico = c => { const m = c && veMediaOf(c); return !!m && VE_GRAF.has(m.kind); };
const VE_FORMAS = { ret: 'Retângulo', eli: 'Elipse', tri: 'Triângulo', lin: 'Linha', est: 'Estrela', pol: 'Polígono', flo: 'Flor / Mancha', cam: 'Caminho (Caneta)' };
const VE_FORMAS_ICO = { ret: '▭', eli: '◯', tri: '△', lin: '╱', est: '☆', pol: '⬠', flo: '✿', cam: '✎' };
const VEGR = {
    cache: new WeakMap(),
    pincel: { cor: '#ffffff', tam: 24, dur: 80, op: 100 },
    forma: { t: 'ret', cor: '#F97316', cOn: false, cCor: '#ffffff', cLarg: 8, raio: 0 },
    ctx: null,
};
try { Object.assign(VEGR.pincel, JSON.parse(veLsGet('ve-pincel') || '{}')); } catch (e) { /* padrão */ }
try { Object.assign(VEGR.forma, JSON.parse(veLsGet('ve-forma') || '{}')); } catch (e) { /* padrão */ }
const veGrSalvarOpcoes = () => { veLsSet('ve-pincel', JSON.stringify(VEGR.pincel)); veLsSet('ve-forma', JSON.stringify(VEGR.forma)); };

// Mídia escondida única (a do texto funciona igual)
function veGrMidia(kind, nome) {
    let m = VE.media.find(x => x && x.kind === kind && !x.removido);
    if (!m) { m = { id: VE.media.length, kind, name: nome }; VE.media.push(m); }
    return m;
}

function veGrafTamanho(c) {
    const m = veMediaOf(c);
    if (m.kind === 'forma' && c.fm) {
        // largura/altura animadas ('fm.w'/'fm.h', editor-motion.js): o tamanho da camada acompanha a agulha (antes o
        // canvas ficava no tamanho parado e a forma animada era espremida dentro dele)
        const f = c.k && (veKfOn(c, 'fm.w') || veKfOn(c, 'fm.h')) && typeof veMoFormaEm === 'function' ? veMoFormaEm(c) : c.fm;
        return { w: Math.max(1, f.w), h: Math.max(1, f.h) };
    }
    if (m.kind === 'pincel' && c.br) return { w: c.br.w || VE.seqW, h: c.br.h || VE.seqH };
    return { w: VE.seqW, h: VE.seqH };
}

// ── desenho (canvas no tamanho do gráfico; guardado enquanto nada mudar) ──
function veGrRecuperar() {
    VEGR.cache = new WeakMap();
    VE_GR_GRAO = null;
    veCacheSoltarPlaca();
    if (VE.ready) veDrawMonitorSoon();
}

function veGrCanvas(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    cv.addEventListener('contextlost', veGrRecuperar);
    cv.addEventListener('contextrestored', veGrRecuperar);
    return cv;
}

// Contorno da forma como polilinha fechada (px da forma), começando em cima e no sentido horário (como no AE):
// é o que o Aparar caminho e o tracejado percorrem
// Flor / Mancha orgânica (ref. 01 da Missão Repertório, 2026-11-04): N pétalas com a ponta em bulbo (mais larga que o
// pescoço) e vales arredondados, como as manchas pretas de reel "papel + blob". Pétala = pescoço → arco da ponta passando
// do meio-círculo (bulbo) → pescoço; entre pétalas, um vale no raio interno; depois 4 passadas de Chaikin arredondam tudo.
// fm.pontas (pétalas), fm.raioInt (% do miolo), fm.bulbo (% do raio da ponta), fm.var (% de irregularidade), fm.semente.
function veGrFlor(fm, cx, cy, rx, ry) {
    const n = Math.max(2, Math.round(+fm.pontas || 5)), ri = Math.max(0.05, Math.min(0.9, (fm.raioInt == null ? 38 : +fm.raioInt) / 100));
    const rb0 = Math.max(0.04, Math.min(0.6, (fm.bulbo == null ? 26 : +fm.bulbo) / 100)), vr = Math.max(0, Math.min(100, +fm.var || 0)) / 100;
    let sem = (Math.round(+fm.semente || 1) * 9301 + 49297) % 233280;
    const rnd = () => { sem = (sem * 9301 + 49297) % 233280; return sem / 233280 - 0.5; };
    const P = [];
    for (let k = 0; k < n; k++) {
        const th = -Math.PI / 2 + k * 2 * Math.PI / n + rnd() * vr * 0.5 * Math.PI / n;
        const rb = rb0 * (1 + rnd() * vr * 0.6), d = Math.min(1 - rb, (1 - rb) * (1 + rnd() * vr * 0.35));
        const ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux, wn = rb * 0.62, dn = ri * 0.95, be = 0.42;
        P.push([dn * ux - wn * vx, dn * uy - wn * vy]);
        for (let j = 0; j <= 14; j++) { const f = th - Math.PI / 2 - be + j * (Math.PI + 2 * be) / 14; P.push([d * ux + rb * Math.cos(f), d * uy + rb * Math.sin(f)]); }
        P.push([dn * ux + wn * vx, dn * uy + wn * vy]);
        const tv = th + Math.PI / n, rv = ri * (0.78 + rnd() * vr * 0.2);
        P.push([rv * Math.cos(tv), rv * Math.sin(tv)]);
    }
    let Q = P;
    for (let it = 0; it < 4; it++) {
        const R = [];
        for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length]; R.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
        Q = R;
    }
    // cabe na caixa: normaliza pelo maior alcance em x e y
    let mx = 1e-6, my = 1e-6;
    for (const [x, y] of Q) { mx = Math.max(mx, Math.abs(x)); my = Math.max(my, Math.abs(y)); }
    return Q.map(([x, y]) => [cx + rx * x / mx, cy + ry * y / my]);
}

function veGrPontos(fm, w, h, i) {
    if (fm.t === 'cam') return typeof veCamPolilinha === 'function' ? veCamPolilinha(fm.pts, fm.fech) : [];   // Caneta de caminho
    if (fm.t === 'flo') return veGrFlor(fm, w / 2, h / 2, Math.max(0.5, w / 2 - i), Math.max(0.5, h / 2 - i));
    const out = [], n = Math.max(3, Math.round(+fm.pontas || 5)), rx = Math.max(0.5, w / 2 - i), ry = Math.max(0.5, h / 2 - i), cx = w / 2, cy = h / 2;
    if (fm.t === 'eli') {
        for (let k = 0; k < 160; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / 160; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    } else if (fm.t === 'tri') out.push([w / 2, i], [w - i, h - i], [i, h - i]);
    else if (fm.t === 'est' || fm.t === 'pol') {
        const est = fm.t === 'est', q = est ? 2 * n : n, ri = Math.max(0.01, Math.min(1, (fm.raioInt == null ? 45 : +fm.raioInt) / 100));
        for (let k = 0; k < q; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / q, r = est && k % 2 ? ri : 1; out.push([cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)]); }
    } else {
        // retângulo (com cantos arredondados), começando no meio do lado de cima
        const x0 = i, y0 = i, x1 = w - i, y1 = h - i, r = Math.min((x1 - x0) / 2, (y1 - y0) / 2, Math.min(w, h) / 2 * Math.max(0, Math.min(100, +fm.raio || 0)) / 100);
        const arco = (ax, ay, a0) => { for (let k = 0; k <= 12; k++) { const a = a0 + k * Math.PI / 24; out.push([ax + r * Math.cos(a), ay + r * Math.sin(a)]); } };
        out.push([(x0 + x1) / 2, y0]);
        if (r > 0.01) { arco(x1 - r, y0 + r, -Math.PI / 2); arco(x1 - r, y1 - r, 0); arco(x0 + r, y1 - r, Math.PI / 2); arco(x0 + r, y0 + r, Math.PI); }
        else out.push([x1, y0], [x1, y1], [x0, y1], [x0, y0]);
    }
    return out;
}

// Aparar caminho (Trim Paths): {a, b} em frações do comprimento (com o deslocamento), null = inteiro
function veGrAparar(fm) {
    const ini = Math.max(0, Math.min(100, fm.apIni == null ? 0 : +fm.apIni)) / 100, fim = Math.max(0, Math.min(100, fm.apFim == null ? 100 : +fm.apFim)) / 100;
    if (ini <= 1e-4 && fim >= 1 - 1e-4) return null;
    const d = (+fm.apDesl || 0) / 360;
    return { a: Math.min(ini, fim) + d, b: Math.max(ini, fim) + d, vazio: Math.abs(fim - ini) < 1e-4 };
}

// Trecho [a, b] (frações, podem passar de 1) da polilinha (fechada: dá a volta)
function veGrTrecho(pts, fech, a, b) {
    const P = fech ? [...pts, pts[0]] : pts, L = [0];
    for (let k = 1; k < P.length; k++) L.push(L[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    const tot = L[L.length - 1];
    if (tot <= 0) return [];
    const em = s => {
        s = fech ? ((s % tot) + tot) % tot : Math.max(0, Math.min(tot, s));
        let k = 1;
        while (k < L.length - 1 && L[k] < s) k++;
        const u = (s - L[k - 1]) / Math.max(1e-9, L[k] - L[k - 1]);
        return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * u, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * u, k];
    };
    let s0 = a * tot, s1 = b * tot;
    if (!fech) { s0 = Math.max(0, Math.min(tot, s0)); s1 = Math.max(0, Math.min(tot, s1)); }
    if (s1 - s0 >= tot - 1e-6) return fech ? P.slice(0, -1).concat([P[0]]) : P.slice();
    const out = [], passo = tot / 2000;
    // amostra os vértices no caminho (mantém as quinas) e as pontas exatas
    const ini = em(s0);
    out.push([ini[0], ini[1]]);
    let s = s0;
    while (s < s1 - 1e-6) {
        const pos = fech ? ((s % tot) + tot) % tot : s;
        let k = 1;
        while (k < L.length - 1 && L[k] <= pos + 1e-9) k++;
        const prox = s + Math.max(passo, L[k] - pos);
        s = Math.min(s1, prox);
        const p = em(s);
        out.push([p[0], p[1]]);
    }
    return out;
}

function veGrPoli(x, pts, fech) {
    if (!pts.length) return;
    x.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) x.lineTo(pts[k][0], pts[k][1]);
    if (fech) x.closePath();
}

function veGrForma(x, fm) {
    const { w, h } = fm, b = fm.cOn ? Math.max(0, +fm.cLarg || 0) : 0, i = b / 2;
    const ap = veGrAparar(fm), tr = (+fm.tLen || 0) > 0, pOn = fm.pOn !== false;
    if (ap || tr || fm.t === 'est' || fm.t === 'pol' || fm.t === 'flo' || fm.t === 'cam') {
        // Aparar caminho, tracejado, estrela e polígono: o contorno percorrido como polilinha
        if (ap && ap.vazio) return;
        const tracejar = () => { if (tr) { x.setLineDash([Math.max(0.1, +fm.tLen), Math.max(0, +fm.tVao || 0)]); x.lineDashOffset = -(+fm.tDesl || 0); } };
        x.save();
        x.lineJoin = 'round';
        x.lineCap = fm.pontaR ? 'round' : 'butt';
        if (fm.t === 'lin') {
            // linha: o traço no meio da faixa, com a espessura dela
            const m = fm.pontaR ? h / 2 : 0, P = [[m, h / 2], [Math.max(m, w - m), h / 2]];
            x.strokeStyle = fm.cor;
            x.lineWidth = h;
            tracejar();
            x.beginPath();
            veGrPoli(x, ap ? veGrTrecho(P, false, ap.a, ap.b) : P, false);
            x.stroke();
            x.restore();
            return;
        }
        // caminho da Caneta: aberto ou fechado (fm.fech); as outras formas são sempre fechadas
        const fech = fm.t === 'cam' ? !!fm.fech : true;
        const P = veGrPontos(fm, w, h, i), T = ap ? veGrTrecho(P, fech, ap.a, ap.b) : P;
        if (pOn && fech) { x.beginPath(); veGrPoli(x, T, true); x.fillStyle = fm.cor; x.fill(); }
        if (b > 0) {
            x.lineWidth = b;
            x.strokeStyle = fm.cCor;
            tracejar();
            x.beginPath();
            veGrPoli(x, T, fech && !ap);
            x.stroke();
        }
        x.restore();
        return;
    }
    x.beginPath();
    if (fm.t === 'eli') x.ellipse(w / 2, h / 2, Math.max(0.5, w / 2 - i), Math.max(0.5, h / 2 - i), 0, 0, Math.PI * 2);
    else if (fm.t === 'tri') { x.moveTo(w / 2, i); x.lineTo(w - i, h - i); x.lineTo(i, h - i); x.closePath(); }
    else if (fm.t === 'lin') x.rect(0, 0, w, h);
    else x.roundRect(i, i, Math.max(0.5, w - b), Math.max(0.5, h - b), Math.min(w, h) / 2 * Math.max(0, Math.min(100, +fm.raio || 0)) / 100);
    x.fillStyle = fm.cor;
    if (pOn || fm.t === 'lin') x.fill();
    if (b > 0 && fm.t !== 'lin') {
        x.lineWidth = b;
        x.lineJoin = 'round';
        x.strokeStyle = fm.cCor;
        x.stroke();
    }
}

// Pontas do pincel (t.ponta; padrão redonda). Poucas e diferentes de verdade, para letreiro e rabisco à mão.
const VE_PONTAS = { redonda: 'Redonda', marcador: 'Marcador', giz: 'Giz', caligrafia: 'Caligrafia' };
const VE_PONTAS_ICO = { redonda: '●', marcador: '■', giz: '░', caligrafia: '✒' };
let VE_GR_GRAO = null;   // textura do giz (ruído), feita uma vez
function veGrGrao() {
    if (VE_GR_GRAO) return VE_GR_GRAO;
    const cv = veGrCanvas(160, 160), x = cv.getContext('2d'), im = x.createImageData(160, 160);
    let s = 12345;   // aleatório fixo: o mesmo traço sai igual na prévia e na exportação
    const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < im.data.length; i += 4) { const v = r(); im.data[i + 3] = v < 0.42 ? 255 : v < 0.6 ? 120 : 0; }
    x.putImageData(im, 0, 0);
    return (VE_GR_GRAO = cv);
}

// Traço do pincel: dureza 100 = borda dura; menor = mais esfumado (desfoque proporcional ao tamanho)
function veGrTraco(x, t) {
    const ponta = t.ponta || 'redonda';
    if (ponta !== 'redonda' && (t.pts || []).length >= 4) return veGrTracoPonta(x, t, ponta);
    const macio = Math.max(0, Math.min(1, (100 - (+t.dur || 0)) / 100));
    const larg = Math.max(0.5, t.tam * (1 - macio * 0.45)), desf = t.tam * macio * 0.35, p = t.pts || [];
    if (p.length < 2) return;
    x.save();
    x.globalAlpha = Math.max(0, Math.min(1, (t.op == null ? 100 : t.op) / 100));
    x.strokeStyle = x.fillStyle = t.cor;
    x.lineWidth = larg;
    x.lineCap = x.lineJoin = 'round';
    if (desf > 0.3) x.filter = `blur(${desf.toFixed(2)}px)`;
    x.beginPath();
    if (p.length === 2) { x.arc(p[0], p[1], larg / 2, 0, Math.PI * 2); x.fill(); x.restore(); return; }
    x.moveTo(p[0], p[1]);
    // curva suave pelos pontos médios (sem "quinas" entre as amostras do mouse)
    for (let k = 2; k < p.length - 2; k += 2) x.quadraticCurveTo(p[k], p[k + 1], (p[k] + p[k + 2]) / 2, (p[k + 1] + p[k + 3]) / 2);
    x.lineTo(p[p.length - 2], p[p.length - 1]);
    x.stroke();
    x.restore();
}

// Traços do pincel aparados: [a, b] em frações do comprimento de TODOS os traços somados (um caminho só)
function veGrTracosAparados(x, T, a, b) {
    const lens = T.map(t => { const p = t.pts || []; let L = 0; for (let k = 2; k < p.length; k += 2) L += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); return L; });
    const tot = lens.reduce((s, l) => s + l, 0);
    if (tot <= 0) { T.forEach(t => veGrTraco(x, t)); return; }
    const s0 = Math.max(0, Math.min(1, a)) * tot, s1 = Math.max(0, Math.min(1, b)) * tot;
    let ini = 0;
    T.forEach((t, i) => {
        const L = lens[i], fim = ini + L;
        if (L > 0 && fim > s0 && ini < s1) {
            const p = t.pts, pts = [];
            for (let k = 0; k < p.length; k += 2) pts.push([p[k], p[k + 1]]);
            const pedaco = veGrTrecho(pts, false, Math.max(0, (s0 - ini) / L), Math.min(1, (s1 - ini) / L));
            if (pedaco.length >= 2) veGrTraco(x, { ...t, pts: pedaco.flat() });
        } else if (L === 0 && ini >= s0 && ini <= s1) veGrTraco(x, t);   // ponto solto (um clique)
        ini = fim;
    });
}

function veGrTracoPonta(x, t, ponta) {
    const p = t.pts, larg = Math.max(0.5, +t.tam || 1);
    x.save();
    x.globalAlpha = Math.max(0, Math.min(1, (t.op == null ? 100 : t.op) / 100));
    x.strokeStyle = x.fillStyle = t.cor;
    if (ponta === 'caligrafia') {
        // ponta chata a 45°: a largura muda com a direção do traço (fino num sentido, grosso no outro)
        const nx = Math.cos(-Math.PI / 4) * larg / 2, ny = Math.sin(-Math.PI / 4) * larg / 2;
        x.beginPath();
        for (let k = 2; k < p.length; k += 2) {
            const ax = p[k - 2], ay = p[k - 1], bx = p[k], by = p[k + 1];
            x.moveTo(ax - nx, ay - ny); x.lineTo(ax + nx, ay + ny); x.lineTo(bx + nx, by + ny); x.lineTo(bx - nx, by - ny); x.closePath();
        }
        x.fill();
        x.restore();
        return;
    }
    const caminho = ctx => {
        ctx.beginPath(); ctx.moveTo(p[0], p[1]);
        for (let k = 2; k < p.length - 2; k += 2) ctx.quadraticCurveTo(p[k], p[k + 1], (p[k] + p[k + 2]) / 2, (p[k + 1] + p[k + 3]) / 2);
        ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    };
    if (ponta === 'marcador') {
        // marcador: borda dura, ponta chapada, cor por igual (sem esfumar)
        x.lineWidth = larg; x.lineCap = 'square'; x.lineJoin = 'miter'; x.miterLimit = 2;
        caminho(x); x.stroke();
        x.restore();
        return;
    }
    // giz: o traço desenhado num rascunho do tamanho dele e "comido" pela textura de grão
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); }
    const m = larg, W = Math.ceil(x1 - x0 + 2 * m), H = Math.ceil(y1 - y0 + 2 * m);
    if (W < 1 || H < 1 || W * H > 9e6) { x.lineWidth = larg; x.lineCap = x.lineJoin = 'round'; caminho(x); x.stroke(); x.restore(); return; }
    const cv = veGrCanvas(W, H), r = cv.getContext('2d');
    r.translate(m - x0, m - y0);
    r.strokeStyle = t.cor; r.lineWidth = larg; r.lineCap = r.lineJoin = 'round';
    caminho(r); r.stroke();
    r.setTransform(1, 0, 0, 1, 0, 0);
    r.globalCompositeOperation = 'destination-out';
    r.fillStyle = r.createPattern(veGrGrao(), 'repeat');
    r.translate(-(x0 % 160), -(y0 % 160));   // a textura presa ao quadro (traços vizinhos combinam)
    r.fillRect(x0 % 160, y0 % 160, W, H);
    x.drawImage(cv, x0 - m, y0 - m);
    x.restore();
}

function veGrafDesenho(c) {
    const o = c._o || c, m = veMediaOf(c), sz = veGrafTamanho(c);
    if (m.kind === 'cor') {
        const k = m.fill + '|' + sz.w + 'x' + sz.h;
        let g = VEGR.cache.get(m);
        if (!g || g.k !== k) {
            const cv = veGrCanvas(sz.w, sz.h), x = cv.getContext('2d');
            x.fillStyle = m.fill || '#000000';
            x.fillRect(0, 0, cv.width, cv.height);
            g = { k, cv };
            VEGR.cache.set(m, g);
        }
        return g.cv;
    }
    if (m.kind === 'forma') {
        // propriedades animadas da forma (aparar caminho, tracejado...: 'fm.*', editor-motion.js) no instante da agulha
        const fm = typeof veMoFormaEm === 'function' ? veMoFormaEm(c) : c.fm;
        const k = JSON.stringify(fm);
        let g = VEGR.cache.get(o);
        if (!g || g.k !== k) {
            const cv = veGrCanvas(sz.w, sz.h);
            veGrForma(cv.getContext('2d'), { ...fm, w: cv.width, h: cv.height });
            g = { k, cv };
            VEGR.cache.set(o, g);
        }
        return g.cv;
    }
    // pincel com Aparar caminho (início/fim/deslocamento, animáveis — 'fm.ap*', editor-motion.js): os traços contam
    // como um caminho só, na ordem em que foram pintados; desenha só o trecho [a, b] do comprimento total
    const T = (c.br && c.br.tracos) || [], n = T.length;
    const fmA = (c.fm || (c.k && Object.keys(c.k).some(k => k.startsWith('fm.ap')))) && typeof veMoFormaEm === 'function'
        ? veMoFormaEm({ ...c, fm: c.fm || {} }) : c.fm;
    const ap = fmA ? veGrAparar(fmA) : null;
    if (ap) {
        const kAp = sz.w + 'x' + sz.h + '|' + T.reduce((a, t) => a + t.pts.length, 0) + '|' + ap.a.toFixed(4) + '|' + ap.b.toFixed(4);
        let g = VEGR.cache.get(o);
        if (!g || g.kAp !== kAp) {
            const cv = veGrCanvas(sz.w, sz.h);
            if (!ap.vazio) veGrTracosAparados(cv.getContext('2d'), T, ap.a, ap.b);
            g = { kAp, cv };
            VEGR.cache.set(o, g);
        }
        return g.cv;
    }
    const kBase = sz.w + 'x' + sz.h + '|' + (n - 1) + '|' + T.slice(0, -1).reduce((a, t) => a + t.pts.length, 0);
    let g = VEGR.cache.get(o);
    if (!g || g.kBase !== kBase) {
        const base = veGrCanvas(sz.w, sz.h), x = base.getContext('2d');
        T.slice(0, -1).forEach(t => veGrTraco(x, t));
        g = { kBase, base, cv: veGrCanvas(sz.w, sz.h), kUlt: '' };
        VEGR.cache.set(o, g);
    }
    const ult = T[n - 1], kUlt = ult ? ult.pts.length + '|' + ult.cor + ult.tam + ult.dur + ult.op : '';
    if (g.kUlt !== kUlt) {
        const x = g.cv.getContext('2d');
        x.clearRect(0, 0, g.cv.width, g.cv.height);
        x.drawImage(g.base, 0, 0);
        if (ult) veGrTraco(x, ult);
        g.kUlt = kUlt;
    }
    return g.cv;
}

// ── exportação: cada gráfico vira um PNG (junto com os textos, em veTxPngs) ──
async function veGrafPngs(mapa, filtro, clips = VE.clips) {
    for (const c of clips.filter(c => veEhGrafico(c) && (!filtro || filtro(c)))) {
        const cv = veGrafDesenho(c);
        const r = await veSalvarPngExport(cv.toDataURL('image/png'), c.nome);
        mapa.set(c, { path: r.path, f: 1, w: cv.width, h: cv.height });
    }
}

// ── Cor sólida (painel Projeto) ──
// Seletor de cor do próprio editor (como o "Seletor de cores" do Premiere): quadrado de saturação/brilho, faixa de
// matiz, hex, R/G/B, amostras rápidas, Cancelar e OK. Abre no meio do painel Projeto, na janela dele (pode estar solta),
// sempre inteiro na tela. Antes era o seletor do Windows aberto por um input escondido fora da tela: aparecia num
// canto e sem botões à vista.
const VE_CP_AMOSTRAS = ['#000000', '#FFFFFF', '#808080', '#F97316', '#D4814A', '#EF4444', '#EAB308', '#22C55E', '#06B6D4', '#3B82F6', '#8B5CF6', '#EC4899'];
function veGrEscolherCor(inicial, pronto, doc = document, { titulo = 'Cor sólida', ok = 'OK', aoVivo = null } = {}) {
    doc.getElementById('ve-cp')?.remove();
    const hex2 = n => Math.round(n).toString(16).padStart(2, '0');
    const paraHex = (r, g, b) => ('#' + hex2(r) + hex2(g) + hex2(b)).toUpperCase();
    const deHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const hsvRgb = (h, s, v) => { const f = n => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; }; return [f(5), f(3), f(1)]; };
    const rgbHsv = (r, g, b) => {
        const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, d = mx - mn;
        let h = 0;
        if (d) h = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
        return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx];
    };
    const ini = /^#[0-9a-f]{6}$/i.test(inicial || '') ? inicial.toUpperCase() : '#F97316';
    let [H, S, V] = rgbHsv(...deHex(ini)), atual = ini;
    const box = doc.createElement('div');
    box.id = 've-cp';
    box.className = 've-cp-fundo';
    box.innerHTML = `<div class="ve-cp" role="dialog">
        <div class="ve-cp-tit">${veT(titulo)}</div>
        <div class="ve-cp-corpo">
            <canvas class="ve-cp-sv" width="220" height="170"></canvas><canvas class="ve-cp-h" width="18" height="170"></canvas>
            <div class="ve-cp-lado">
                <div class="ve-cp-comp"><i class="ve-cp-novo" title="${veT('Nova')}"></i><i class="ve-cp-velho" style="background:${ini}" title="${veT('Atual')}"></i></div>
                <label>#<input class="ve-cp-hex" maxlength="7" spellcheck="false"></label>
                ${['R', 'G', 'B'].map((n, i) => `<label>${n}<input type="number" class="ve-cp-c" data-c="${i}" min="0" max="255"></label>`).join('')}
            </div>
        </div>
        <div class="ve-cp-amostras">${VE_CP_AMOSTRAS.map(c => `<button style="background:${c}" data-cor="${c}" title="${c}"></button>`).join('')}</div>
        <div class="ve-cp-pe"><button class="ve-btn ve-btn-ghost" data-cp="nao">${veT('Cancelar')}</button><button class="ve-btn ve-btn-primary" data-cp="ok">${veT(ok)}</button></div>
    </div>`;
    doc.body.appendChild(box);
    const sv = box.querySelector('.ve-cp-sv'), hc = box.querySelector('.ve-cp-h');
    const desenhar = () => {
        const x = sv.getContext('2d'), W = sv.width, Hh = sv.height;
        const [hr, hg, hb] = hsvRgb(H, 1, 1);
        x.fillStyle = `rgb(${hr},${hg},${hb})`; x.fillRect(0, 0, W, Hh);
        let gr = x.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, W, Hh);
        gr = x.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); x.fillStyle = gr; x.fillRect(0, 0, W, Hh);
        x.lineWidth = 2; x.strokeStyle = V > 0.55 ? '#000' : '#fff'; x.beginPath(); x.arc(S * W, (1 - V) * Hh, 6, 0, Math.PI * 2); x.stroke();
        const y = hc.getContext('2d'), gh = y.createLinearGradient(0, 0, 0, hc.height);
        for (let k = 0; k <= 6; k++) { const [a, b2, c] = hsvRgb(k * 60, 1, 1); gh.addColorStop(k / 6, `rgb(${a},${b2},${c})`); }
        y.fillStyle = gh; y.fillRect(0, 0, hc.width, hc.height);
        y.strokeStyle = '#fff'; y.lineWidth = 2; y.strokeRect(1, H / 360 * hc.height - 2, hc.width - 2, 4);
        const rgb = hsvRgb(H, S, V).map(Math.round);
        atual = paraHex(...rgb);
        box.querySelector('.ve-cp-novo').style.background = atual;
        const hx = box.querySelector('.ve-cp-hex');
        if (doc.activeElement !== hx) hx.value = atual.slice(1);
        box.querySelectorAll('.ve-cp-c').forEach(i => { if (doc.activeElement !== i) i.value = rgb[+i.dataset.c]; });
        if (aoVivo) aoVivo(atual);
    };
    const usarRgb = rgb => { [H, S, V] = rgbHsv(...rgb); desenhar(); };
    const arrastar = (el, fn) => el.addEventListener('pointerdown', ev => {
        el.setPointerCapture(ev.pointerId);
        const mv = e => { const rc = el.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width)), Math.min(1, Math.max(0, (e.clientY - rc.top) / rc.height))); desenhar(); };
        mv(ev);
        el.onpointermove = mv;
        el.onpointerup = () => { el.onpointermove = null; };
    });
    arrastar(sv, (u, v) => { S = u; V = 1 - v; });
    arrastar(hc, (u, v) => { H = Math.min(359.9, v * 360); });
    box.querySelector('.ve-cp-hex').addEventListener('input', e => { const v = e.target.value.replace('#', ''); if (/^[0-9a-f]{6}$/i.test(v)) usarRgb(deHex('#' + v)); });
    box.querySelectorAll('.ve-cp-c').forEach(i => i.addEventListener('input', () => {
        const rgb = deHex(atual); rgb[+i.dataset.c] = Math.min(255, Math.max(0, +i.value || 0)); usarRgb(rgb);
    }));
    const fechar = escolheu => {
        box.remove();
        doc.removeEventListener('keydown', teclas, true);
        if (escolheu) pronto(atual);
        else if (aoVivo) aoVivo(ini);   // cancelou: volta a cor de antes
    };
    const teclas = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(false); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); fechar(true); }
        else if (box.contains(e.target)) e.stopPropagation();   // digitar no hex não dispara atalhos do editor
    };
    doc.addEventListener('keydown', teclas, true);
    box.addEventListener('click', e => {
        const a = e.target.closest('[data-cor]');
        if (a) { usarRgb(deHex(a.dataset.cor)); return; }
        const b = e.target.closest('[data-cp]');
        if (b) fechar(b.dataset.cp === 'ok');
        else if (e.target === box) fechar(false);   // clique fora da caixa
    });
    // no meio do painel Projeto (ou da janela), sem sair da tela
    const cx = box.querySelector('.ve-cp'), pj = $ve('ve-pj');
    const ref = pj && pj.ownerDocument === doc && pj.offsetParent ? pj.getBoundingClientRect() : { left: 0, top: 0, width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight };
    const vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight, w = cx.offsetWidth, h = cx.offsetHeight;
    cx.style.left = Math.max(8, Math.min(vw - w - 8, ref.left + (ref.width - w) / 2)) + 'px';
    cx.style.top = Math.max(8, Math.min(vh - h - 8, ref.top + (ref.height - h) / 2)) + 'px';
    desenhar();
    box.querySelector('[data-cp="ok"]').focus();
}

const veGrDocProjeto = () => { const el = $ve('ve-pj-lista'); return (el && el.ownerDocument) || document; };
function vePjNovaCor() {
    if (!VE.ready && typeof veCriarProjetoVazio === 'function') veCriarProjetoVazio({ quieto: true });
    if (!VE.ready) return;
    veGrEscolherCor('#F97316', fill => {
        const n = vePjMidia().filter(m => m.kind === 'cor').length + 1;
        const m = vePjAddMidia({ kind: 'cor', name: 'Cor sólida', fill, nome: `${veT('Cor sólida')} ${n}` }, vePjDestino());
        VEPJ.sel = new Set(['m:' + m.id]);
        vePjAlterou();
        veToast(veT('Cor sólida criada: arraste para a timeline'));
    }, veGrDocProjeto(), { titulo: 'Nova cor sólida', ok: 'Criar' });
}

// Trocar a cor: todos os clipes dela mudam juntos (o monitor acompanha enquanto escolhe; Cancelar volta)
function veGrCorEditar(m) {
    const antes = m.fill;
    veGrEscolherCor(m.fill, fill => {
        m.fill = antes;
        if (fill === antes) { veRefresh(); return; }
        vePushHistory();
        m.fill = fill;
        vePjAlterou();
        veRefresh();
    }, veGrDocProjeto(), { titulo: 'Cor da cor sólida', aoVivo: f => { m.fill = f; veDrawMonitorSoon(); } });
}

// ── ponto do monitor → ponto dentro do gráfico (desfaz posição, rotação e escala do clipe) ──
function veGrLocal(c, pt) {
    const p = veProps(c), [ax, ay] = veAnc(c, p, veMediaSize(c)), k = p.sc / 100;
    const sx = k * (p.sx == null ? 1 : p.sx), sy = k * (p.sy == null ? 1 : p.sy), a = -p.rot * Math.PI / 180;
    const dx = pt.x - p.x, dy = pt.y - p.y;
    return { x: ax + (dx * Math.cos(a) - dy * Math.sin(a)) / sx, y: ay + (dx * Math.sin(a) + dy * Math.cos(a)) / sy };
}

// Trilha livre na agulha, acima das usadas (não sobrepõe nada)
function veGrTrilha(st, b) {
    const tr = typeof veCeTrilhaAcima === 'function' ? veCeTrilhaAcima('v') : Math.max(1, veTrackCount());
    veEnsureTrackIndex(tr);
    return veTrkLocked(tr) || !veTrackFree(tr, st, b, {}) ? Math.max(tr + 1, veTrackCount()) : tr;
}

// ── ferramentas no monitor: Forma (arrastar cria) e Pincel (pintar) ──
function veGrPointer(e) {
    if ((VE.tool !== 'forma' && VE.tool !== 'pincel') || e.button !== 0 || !VE.ready) return;
    if (e.target.closest('button, textarea, input, select, .ve-gr-opcoes, .ve-mzoom')) return;
    if (VE.info && VE.info.audio_only) { veToast('Precisa de um vídeo'); return; }
    e.stopImmediatePropagation();
    e.preventDefault();
    VEM.panned = true;
    if (VE.playing) veStop();
    const scr = $ve('ve-screen'), doc = scr.ownerDocument, win = doc.defaultView, pt0 = veTxPontoQuadro(e);
    if (VE.tool === 'pincel' && e.altKey) {
        // Alt+arrastar: muda o tamanho do pincel (direita aumenta, esquerda diminui), sem pintar (o Shift agora é a
        // linha reta, como no Photoshop/Illustrator)
        const q = veTxQuadroTela(), x0 = e.clientX, y0 = e.clientY, tam0 = VEGR.pincel.tam;
        let moveu = false;
        const move = ev => {
            if (!moveu && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
            moveu = true;
            VEGR.pincel.tam = Math.round(Math.max(1, Math.min(1200, tam0 + (ev.clientX - x0) / q.s)));
            veGrCursor(x0, y0);
            const box = scr.querySelector('.ve-gr-opcoes');
            if (box) { const r = box.querySelector('[data-gr="p.tam"]'), v = box.querySelector('[data-grv="p.tam"]'); if (r) r.value = VEGR.pincel.tam; if (v) v.textContent = VEGR.pincel.tam; }
        };
        const up = () => {
            win.removeEventListener('pointermove', move); win.removeEventListener('pointerup', up); veGrSalvarOpcoes();
            if (!moveu) veGrGotasTela(x0, y0);   // Alt+clique sem arrastar: conta-gotas
        };
        win.addEventListener('pointermove', move);
        win.addEventListener('pointerup', up);
        return;
    }
    const st = veSnapFrame(VE.playhead), b = st + VE_IMG_DUR;
    let c;
    vePushHistory();
    if (VE.tool === 'forma') {
        const f = VEGR.forma, tr = veGrTrilha(st, b);
        c = { tr, st, s: 0, e: VE_IMG_DUR, m: veGrMidia('forma', 'Forma').id,
              fm: { t: f.t, w: 1, h: 1, cor: f.cor, cOn: f.cOn, cCor: f.cCor, cLarg: f.cLarg, raio: f.raio },
              p: { sc: 100, x: pt0.x, y: pt0.y, rot: 0, op: 100 } };
        VE.clips.push(c);
    } else {
        // pinta na camada de desenho selecionada (se a agulha está nela); senão cria uma
        const sel = VE.clips[VE.sel];
        if (sel && veMediaOf(sel).kind === 'pincel' && !veLocked(sel) && veInClip(sel)) c = sel;
        else {
            c = { tr: veGrTrilha(st, b), st, s: 0, e: VE_IMG_DUR, m: veGrMidia('pincel', 'Desenho').id,
                  br: { w: VE.seqW, h: VE.seqH, tracos: [] }, p: { sc: 100, x: VE.seqW / 2, y: VE.seqH / 2, rot: 0, op: 100 } };
            VE.clips.push(c);
        }
        const q = veGrLocal(c, pt0), P = VEGR.pincel;
        c.br = { ...c.br, tracos: [...c.br.tracos, { cor: P.cor, tam: P.tam, dur: P.dur, op: P.op, ponta: P.ponta || 'redonda', pts: [+q.x.toFixed(1), +q.y.toFixed(1)] }] };
    }
    VE.sel = VE.clips.indexOf(c);
    veRelayout();
    const move = ev => {
        const pt = veTxPontoQuadro(ev);
        if (VE.tool === 'forma') {
            let dx = pt.x - pt0.x, dy = pt.y - pt0.y;
            if (c.fm.t === 'lin') {
                // linha: comprimento = distância, espessura = contorno; gira na direção do arraste.
                // Shift: ângulo travado de 45° em 45° (reta horizontal, vertical ou diagonal certinha)
                if (ev.shiftKey) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(dx, dy); dx = Math.cos(a) * l; dy = Math.sin(a) * l; }
                const len = Math.max(2, Math.hypot(dx, dy)), esp = Math.max(2, +VEGR.forma.cLarg || 8);
                c.fm = { ...c.fm, w: Math.round(len), h: Math.round(esp) };
                c.p = { ...c.p, x: (pt0.x + pt.x) / 2, y: (pt0.y + pt.y) / 2, rot: +(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2) };
            } else {
                if (ev.shiftKey) { const l = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * l; dy = Math.sign(dy || 1) * l; }
                c.fm = { ...c.fm, w: Math.max(2, Math.round(Math.abs(dx))), h: Math.max(2, Math.round(Math.abs(dy))) };
                c.p = { ...c.p, x: pt0.x + dx / 2, y: pt0.y + dy / 2 };
            }
        } else {
            const q = veGrLocal(c, pt), T = c.br.tracos, t = T[T.length - 1], p = t.pts;
            if (ev.shiftKey) {
                // Shift: linha RETA do começo do traço até o cursor, travada de 45° em 45° (apoio para não sair torto)
                let dx = q.x - p[0], dy = q.y - p[1];
                const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(dx, dy);
                dx = Math.cos(a) * l; dy = Math.sin(a) * l;
                const n = Math.max(1, Math.ceil(l / 6));   // pontos ao longo da reta (o Aparar caminho percorre o traço)
                t.pts = [p[0], p[1]];
                for (let k = 1; k <= n; k++) t.pts.push(+(p[0] + dx * k / n).toFixed(1), +(p[1] + dy * k / n).toFixed(1));
            } else {
                if (Math.hypot(q.x - p[p.length - 2], q.y - p[p.length - 1]) < 1.5) return;
                p.push(+q.x.toFixed(1), +q.y.toFixed(1));
            }
        }
        veDrawMonitor();
    };
    const up = () => {
        win.removeEventListener('pointermove', move);
        win.removeEventListener('pointerup', up);
        if (VE.tool === 'forma' && c.fm.w <= 2 && c.fm.h <= 2) {
            // só um clique: forma de tamanho padrão no ponto clicado
            const l = Math.round(Math.min(VE.seqW, VE.seqH) * 0.25);
            c.fm = { ...c.fm, w: l, h: c.fm.t === 'lin' ? Math.max(2, +VEGR.forma.cLarg || 8) : l };
        }
        if (typeof VEPP !== 'undefined') VEPP.chave = '';   // Propriedades: contagem de traços, tamanho da forma
        veRefresh();
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    veDrawMonitor();
}

// Trocar cor/contorno nas opções da Forma também muda as formas já selecionadas (um desfazer por gesto)
let veGrFormaSelHist = 0;
function veGrFormaSelAplicar(k, v) {
    if (!['cor', 'cOn', 'cCor', 'cLarg'].includes(k) || typeof veSelLista !== 'function') return;
    const alvos = veSelLista().filter(c => c.fm && veMediaOf(c).kind === 'forma' && !veLocked(c));
    if (!alvos.length) return;
    const agora = Date.now();
    if (agora - veGrFormaSelHist > 700) vePushHistory();
    veGrFormaSelHist = agora;
    for (const c of alvos) c.fm = { ...c.fm, [k]: v };
    if (typeof VEPP !== 'undefined') VEPP.chave = '';
    veRefresh();
}
// Y com a Forma já ativa: alterna o tipo (retângulo → elipse → triângulo → ...)
function veGrFormaProxima() {
    const tipos = Object.keys(VE_FORMAS).filter(t => t !== 'cam');
    VEGR.forma.t = tipos[(tipos.indexOf(VEGR.forma.t) + 1) % tipos.length];
    veGrSalvarOpcoes();
    const box = $ve('ve-screen') && $ve('ve-screen').querySelector('.ve-gr-opcoes');
    if (box && !box.hidden) veGrOpcoesRender(box);
    veToast(veT('Forma') + ': ' + veT(VE_FORMAS[VEGR.forma.t]));
}

// ── opções da ferramenta (caixinha no canto do monitor, como a barra de opções do Photoshop) ──
function veGrOpcoes() {
    const scr = $ve('ve-screen');
    if (!scr) return;
    let box = scr.querySelector('.ve-gr-opcoes');
    if (VE.tool !== 'pincel') veGrCursor(null);
    if (VE.tool !== 'pincel' && VE.tool !== 'forma') { if (box) box.hidden = true; return; }
    if (!box) {
        box = scr.ownerDocument.createElement('div');
        box.className = 've-gr-opcoes';
        scr.appendChild(box);
        box.addEventListener('pointerdown', e => e.stopPropagation());
        box.addEventListener('input', e => {
            const el = e.target.closest('[data-gr]');
            if (!el) return;
            const [o, k] = el.dataset.gr.split('.'), alvo = o === 'p' ? VEGR.pincel : VEGR.forma;
            alvo[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.type === 'number' ? +el.value : el.value;
            const out = box.querySelector(`[data-grv="${el.dataset.gr}"]`);
            if (out) out.textContent = el.value;
            veGrSalvarOpcoes();
            if (o === 'f') veGrFormaSelAplicar(k, alvo[k]);
            const cur = scr.querySelector('.ve-gr-cursor');
            if (cur && !cur.hidden) veGrCursor(parseFloat(cur.style.left) + cur.offsetWidth / 2 + scr.getBoundingClientRect().left,
                parseFloat(cur.style.top) + cur.offsetHeight / 2 + scr.getBoundingClientRect().top);
        });
        box.addEventListener('change', e => { if (e.target.matches('input[type=color][data-gr]')) veGrCorRecente(e.target.value); });
        box.addEventListener('input', e => {
            const h = e.target.closest('[data-grhex]');
            if (!h) return;
            const c = veGrHexValido(h.value);
            if (!c) return;
            veGrCorAplicar(box, h.dataset.grhex, c, false);
            const sw = h.closest('.ve-gr-cor').querySelector('input[type=color]');
            if (sw) sw.value = c;
        });
        box.addEventListener('paste', e => {
            const h = e.target.closest('[data-grhex]');
            if (!h) return;
            const c = veGrHexValido((e.clipboardData || window.clipboardData).getData('text'));
            if (!c) return;
            e.preventDefault();
            veGrCorAplicar(box, h.dataset.grhex, c, true);
        });
        box.addEventListener('keydown', e => { if (e.target.closest('[data-grhex]')) e.stopPropagation(); });
        box.addEventListener('click', async e => {
            const rec = e.target.closest('[data-grrec]');
            if (rec) { veGrCorAplicar(box, rec.dataset.grk, rec.dataset.grrec, true); return; }
            const gt = e.target.closest('[data-grgotas]');
            if (gt) {
                if (!window.EyeDropper) { veToast(veT('Conta-gotas indisponível neste navegador')); return; }
                try { const r = await new EyeDropper().open(); if (r && r.sRGBHex) veGrCorAplicar(box, gt.dataset.grgotas, r.sRGBHex, true); } catch (_) { /* Esc */ }
                return;
            }
            const b = e.target.closest('[data-grt]');
            if (b) { VEGR.forma.t = b.dataset.grt; veGrSalvarOpcoes(); veGrOpcoesRender(box); }
            const bp = e.target.closest('[data-grp]');
            if (bp) { VEGR.pincel.ponta = bp.dataset.grp; veGrSalvarOpcoes(); veGrOpcoesRender(box); }
            if (e.target.closest('[data-gracao="nova"]')) { VE.sel = -1; veRefresh(); veToast(veT('Pinte no monitor: o próximo traço vira uma camada nova')); }
        });
    }
    box.hidden = false;
    veGrOpcoesRender(box);
}
// Alt + clique com o pincel = conta-gotas: pega a cor do quadro sob o mouse (Alt+arrastar continua mudando o tamanho)
function veGrGotasTela(cx, cy) {
    const cv = $ve('ve-canvas'), r = cv.getBoundingClientRect();
    const x = Math.round((cx - r.left) / r.width * cv.width), y = Math.round((cy - r.top) / r.height * cv.height);
    if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return;
    const d = cv.getContext('2d').getImageData(x, y, 1, 1).data;
    const hx = '#' + [d[0], d[1], d[2]].map(c => c.toString(16).padStart(2, '0')).join('');
    const box = $ve('ve-screen').querySelector('.ve-gr-opcoes');
    veGrCorAplicar(box, 'p.cor', hx, true);
    veToast(veT('Cor do pincel') + ': ' + hx);
}
// Segurar Alt com o pincel: cursor vira mira de conta-gotas
(function () {
    const marca = on => { const scr = $ve('ve-screen'); if (scr) scr.classList.toggle('ve-gr-gotas', !!on && VE.tool === 'pincel'); };
    document.addEventListener('keydown', e => { if (e.key === 'Alt') marca(true); }, true);
    document.addEventListener('keyup', e => { if (e.key === 'Alt') marca(false); }, true);
    window.addEventListener('blur', () => marca(false));
})();

// Seletor de cor do pincel/forma: amostra nativa + campo hex que aceita colar (#abc, abc, #aabbcc, rgb(...)),
// conta-gotas da tela e barra de cores recentes
function veGrHexValido(t) {
    t = String(t || '').trim().toLowerCase();
    let m = t.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})/) || t.match(/([0-9a-f]{6})/);
    if (m) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); return '#' + h; }
    m = t.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
    return m ? '#' + [m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('') : null;
}
function veGrCorRecentes() { try { return JSON.parse(localStorage.getItem('ve_cores_recentes') || '[]'); } catch (_) { return []; } }
function veGrCorRecente(c) {
    c = veGrHexValido(c); if (!c) return;
    const l = [c, ...veGrCorRecentes().filter(x => x !== c)].slice(0, 14);
    try { localStorage.setItem('ve_cores_recentes', JSON.stringify(l)); } catch (_) { /* cheio */ }
}
function veGrCorAplicar(box, k, c, rerender) {
    c = veGrHexValido(c); if (!c) return;
    const [o, n] = k.split('.');
    (o === 'p' ? VEGR.pincel : VEGR.forma)[n] = c;
    if (o === 'f') veGrFormaSelAplicar(n, c);
    veGrCorRecente(c);
    veGrSalvarOpcoes();
    if (rerender) veGrOpcoesRender(box);
    const cur = $ve('ve-screen') && $ve('ve-screen').querySelector('.ve-gr-cursor');
    if (cur) cur.style.borderColor = VEGR.pincel.cor;
}
function veGrCorHtml(k, rot, v) {
    const rec = veGrCorRecentes().map(c => `<i class="ve-gr-rec" data-grrec="${c}" data-grk="${k}" style="background:${c}" title="${c}"></i>`).join('');
    return `<div class="ve-gr-cor"><label>${veT(rot)}<input type="color" data-gr="${k}" value="${v}"></label>
        <input class="ve-gr-hex" data-grhex="${k}" value="${v}" maxlength="40" spellcheck="false" title="${veT('Cole o código da cor (#rrggbb)')}">
        <button class="ve-btn ve-btn-sm ve-btn-ghost" data-grgotas="${k}" title="${veT('Conta-gotas: pegar cor da tela')}">⌖</button>
        ${rec ? `<div class="ve-gr-recs">${rec}</div>` : ''}</div>`;
}
function veGrOpcoesRender(box) {
    const P = VEGR.pincel, F = VEGR.forma, faixa = (k, rot, min, max, v, un) =>
        `<label>${veT(rot)}<input type="range" data-gr="${k}" min="${min}" max="${max}" value="${v}"><b data-grv="${k}">${v}</b>${un}</label>`;
    box.innerHTML = VE.tool === 'pincel' ? `
        <span class="ve-gr-tit">${veT('Pincel')}</span>
        <span class="ve-gr-tipos">${Object.entries(VE_PONTAS).map(([t, n]) => `<button class="${(P.ponta || 'redonda') === t ? 'on' : ''}" data-grp="${t}" title="${veT(n)}">${VE_PONTAS_ICO[t]}</button>`).join('')}</span>
        ${veGrCorHtml('p.cor', 'Cor', P.cor)}
        ${faixa('p.tam', 'Tamanho', 1, 1200, P.tam, 'px')}
        ${faixa('p.dur', 'Dureza', 0, 100, P.dur, '%')}
        ${faixa('p.op', 'Opacidade', 1, 100, P.op, '%')}
        <small>${veT('Shift: linha reta · Alt+clique: conta-gotas · Alt+arrastar: tamanho')}</small>
        <button class="ve-btn ve-btn-sm ve-btn-ghost" data-gracao="nova" title="${veT('O próximo traço começa uma camada de desenho nova')}">${veT('Nova camada')}</button>` : `
        <span class="ve-gr-tit">${veT('Forma')}</span>
        <span class="ve-gr-tipos">${Object.entries(VE_FORMAS).filter(([t]) => t !== 'cam').map(([t, n]) => `<button class="${F.t === t ? 'on' : ''}" data-grt="${t}" title="${veT(n)}">${VE_FORMAS_ICO[t]}</button>`).join('')}</span>
        ${veGrCorHtml('f.cor', 'Preenchimento', F.cor)}
        <label><input type="checkbox" data-gr="f.cOn"${F.cOn ? ' checked' : ''}>${veT('Contorno')}<input type="color" data-gr="f.cCor" value="${F.cCor}"></label>
        ${faixa('f.cLarg', 'Espessura', 1, 80, F.cLarg, 'px')}
        <small>${veT('Arraste no monitor · Shift: proporção 1:1')}</small>`;
}

// Pincel e Forma no monitor: antes dos outros ouvintes (Seleção, Texto), como o Texto faz
document.addEventListener('DOMContentLoaded', () => {
    const scr = $ve('ve-screen');
    if (scr) scr.addEventListener('pointerdown', veGrPointer, true);
});

// Silhueta do pincel: um círculo do tamanho real do traço (na escala do monitor) que segue o mouse
function veGrCursor(x, y) {
    const scr = $ve('ve-screen');
    if (!scr) return;
    let el = scr.querySelector('.ve-gr-cursor');
    if (VE.tool !== 'pincel' || x == null) { if (el) el.hidden = true; return; }
    if (!el) {
        el = scr.ownerDocument.createElement('div');
        el.className = 've-gr-cursor';
        scr.appendChild(el);
    }
    const r = scr.getBoundingClientRect(), q = veTxQuadroTela(), d = Math.max(2, VEGR.pincel.tam * q.s);
    el.hidden = false;
    el.style.width = el.style.height = d + 'px';
    el.style.left = (x - r.left - d / 2) + 'px';
    el.style.top = (y - r.top - d / 2) + 'px';
    el.style.borderColor = VEGR.pincel.cor;
}
document.addEventListener('DOMContentLoaded', () => {
    const scr = $ve('ve-screen');
    if (!scr) return;
    scr.addEventListener('pointermove', e => { if (VE.tool === 'pincel') veGrCursor(e.clientX, e.clientY); });
    scr.addEventListener('pointerleave', () => veGrCursor(null));
});

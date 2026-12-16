// =========================================================
// Pocket Editor — seleção e transformação direto no monitor (como no Premiere e no Photoshop)
// Clique seleciona o objeto de cima sob o cursor (texto, imagem, vídeo); clique no vazio desmarca.
// Caixa com 8 alças: arrastar escala a partir do ponto de ancoragem; por fora dos cantos, gira (Shift: de 15°
// em 15°). A mira ⊕ é o ponto de ancoragem: arrastar muda o ponto sem mover o objeto. Alt+arrastar duplica; Alt+clique (sem arrastar) devolve a âncora ao centro.
// Ponto de ancoragem (c.p.ax / c.p.ay, em pixels da mídia; sem valor = centro): é o ponto da mídia que fica na
// Posição e em volta do qual a escala e a rotação acontecem — ponto do quadro = Posição + R·S·(m − âncora).
// =========================================================

const VETF = { drag: null };
const VE_TF_ALCA = 5;       // meia alça (px de tela)
const VE_TF_GIRO = 22;      // faixa por fora dos cantos que gira (px de tela)

function veAnc(c, p = veProps(c), sz = veMediaSize(c)) {
    return [p.ax != null ? p.ax : sz.w / 2, p.ay != null ? p.ay : sz.h / 2];
}

// mídia → quadro e quadro → mídia
function veTfQuadro(c, p, mx, my, sz) {
    const [ax, ay] = veAnc(c, p, sz), k = p.sc / 100, r = p.rot * Math.PI / 180;
    const dx = (mx - ax) * k, dy = (my - ay) * k;
    return { x: p.x + dx * Math.cos(r) - dy * Math.sin(r), y: p.y + dx * Math.sin(r) + dy * Math.cos(r) };
}
function veTfLocal(c, p, fx, fy, sz) {
    const [ax, ay] = veAnc(c, p, sz), k = Math.max(1e-6, p.sc / 100), r = -p.rot * Math.PI / 180;
    const dx = fx - p.x, dy = fy - p.y;
    return { x: ax + (dx * Math.cos(r) - dy * Math.sin(r)) / k, y: ay + (dx * Math.sin(r) + dy * Math.cos(r)) / k };
}

// Posição para o CENTRO do objeto cair em (cx, cy) — botões de centralizar/ajustar respeitam a âncora
function vePosParaCentro(c, p, cx, cy) {
    const sz = veMediaSize(c), m = veTfQuadro(c, { ...p, x: 0, y: 0 }, sz.w / 2, sz.h / 2, sz);
    return { x: Math.round((cx - m.x) * 100) / 100, y: Math.round((cy - m.y) * 100) / 100 };
}

function veTfVisivel(c, t = VE.playhead) {
    return c && !veIsAudio(c) && !veIsAdj(c) && !veOculto(c) && t >= c.st - VE_EPS && t < veEnd(c) - VE_EPS;
}

// Objeto de cima sob o ponto do quadro (-1 = nenhum); filtro opcional
// Camada mãe (editor-motion.js): as contas da transformação acontecem no espaço da mãe. Ponto do quadro → espaço da
// mãe, espaço da mãe → quadro, e quantos px da mãe valem 1 px do quadro
function veTfPaiPt(c, pt) {
    if (!c || !c.pai || typeof veMoPaiMatriz !== 'function') return pt;
    const q = veMoPaiMatriz(c, VE.playhead).inverse().transformPoint({ x: pt.x, y: pt.y });
    return { x: q.x, y: q.y };
}
function veTfPaiQuadro(c, pt) {
    if (!c || !c.pai || typeof veMoPaiMatriz !== 'function') return pt;
    const q = veMoPaiMatriz(c, VE.playhead).transformPoint({ x: pt.x, y: pt.y });
    return { x: q.x, y: q.y };
}
function veTfPaiEscala(c) {
    if (!c || !c.pai || typeof veMoPaiMatriz !== 'function') return 1;
    const m = veMoPaiMatriz(c, VE.playhead);
    return Math.max(1e-6, Math.hypot(m.a, m.b));
}

function veTfClipeEm(pt, filtro) {
    const vis = VE.clips.map((c, i) => ({ c, i })).filter(({ c }) => veTfVisivel(c) && (!filtro || filtro(c)))
        .sort((a, b) => b.c.tr - a.c.tr);
    for (const { c, i } of vis) {
        const q = veTfPaiPt(c, pt), sz = veMediaSize(c), l = veTfLocal(c, veProps(c), q.x, q.y, sz);
        // parte transparente (recorte do Pincel Roto, PNG sem fundo) não pega o clique: passa para a camada de baixo
        if (l.x >= 0 && l.y >= 0 && l.x <= sz.w && l.y <= sz.h && !veTfTransparente(c, l.x, l.y, sz)) return i;
    }
    return -1;
}

// O ponto (pixels da mídia) é transparente nesta camada? Pincel Roto: a máscara do quadro na agulha; imagem: o canal
// alfa do PNG. Sem como saber (ainda carregando, imagem de outra origem), conta como opaco (comportamento antigo).
const VETF_AMOSTRA = { cv: null, x: null };
function veTfAlfaEm(img, u, v) {
    try {
        if (!VETF_AMOSTRA.cv) { VETF_AMOSTRA.cv = document.createElement('canvas'); VETF_AMOSTRA.cv.width = VETF_AMOSTRA.cv.height = 1; VETF_AMOSTRA.x = VETF_AMOSTRA.cv.getContext('2d', { willReadFrequently: true }); }
        const x = VETF_AMOSTRA.x, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) return 255;
        x.clearRect(0, 0, 1, 1);
        x.drawImage(img, -Math.floor(u * w), -Math.floor(v * h));
        return x.getImageData(0, 0, 1, 1).data[3];
    } catch (e) { return 255; }
}
function veTfTransparente(c, lx, ly, sz) {
    const u = lx / Math.max(1, sz.w), v = ly / Math.max(1, sz.h);
    if (typeof veRotoFx === 'function' && veRotoFx(c)) {
        const f = veRotoFx(c), st = f.v && f.v.rd && VERO.st[f.v.rd.rid];
        if (!st) return false;
        const i = veRotoQuadro(st, c);
        const img = i >= 0 && st.ver[i] ? veRotoImg(st, i, true) : null;
        return !!img && veTfAlfaEm(img, u, v) < 128;
    }
    const m = veMediaOf(c);
    if (veIsImage(c) && m && m.img && m.img.complete && /\.(png|webp|gif)(\?|$)/i.test(m.path || m.img.src || '')) return veTfAlfaEm(m.img, u, v) < 32;
    return false;
}

// Alças do selecionado: 8 pontos (mídia) + a âncora
const VE_TF_PONTOS = [[0, 0, 'nw'], [0.5, 0, 'n'], [1, 0, 'ne'], [1, 0.5, 'e'], [1, 1, 'se'], [0.5, 1, 's'], [0, 1, 'sw'], [0, 0.5, 'w']];
const veTfClamp = (v, a, b) => Math.max(a, Math.min(b, v));

function veTfCropBase(c) {
    const f = (c.fx || []).find(x => x.t === 'crop' && x.on !== false);
    return { l: 0, t: 0, r: 0, b: 0, ...(f && f.v || {}) };
}

function veTfCropAtual(c) {
    const f = (c.fx || []).find(x => x.t === 'crop' && x.on !== false);
    return { l: 0, t: 0, r: 0, b: 0, ...(f && f.v || {}) };
}

function veTfCropRect(c, sz) {
    const v = veTfCropAtual(c);
    const l = veTfClamp(+v.l || 0, 0, 99.5), r = veTfClamp(+v.r || 0, 0, 99.5);
    const t = veTfClamp(+v.t || 0, 0, 99.5), b = veTfClamp(+v.b || 0, 0, 99.5);
    const x1 = sz.w * l / 100, y1 = sz.h * t / 100;
    return {
        x1, y1,
        x2: Math.max(x1 + 1, sz.w * (1 - r / 100)),
        y2: Math.max(y1 + 1, sz.h * (1 - b / 100)),
    };
}

function veTfPontoLocal(c, sz, u, v) {
    const R = veTfCropRect(c, sz);
    return { x: R.x1 + (R.x2 - R.x1) * u, y: R.y1 + (R.y2 - R.y1) * v };
}

function veTfCropFx(c) {
    let f = (c.fx || []).find(x => x.t === 'crop');
    if (!f) {
        f = { id: typeof veFxNewId === 'function' ? veFxNewId() : 'crop' + Date.now().toString(36), t: 'crop', on: true, v: { l: 0, t: 0, r: 0, b: 0 } };
        c.fx = [...(c.fx || []), f];
    } else {
        f.on = true;
        f.v = { l: 0, t: 0, r: 0, b: 0, ...(f.v || {}) };
    }
    return f;
}

function veTfCropPorAlca(c, d, pt, sz) {
    const loc = veTfLocal(c, d.p0, pt.x, pt.y, sz);
    const dx = (loc.x - d.loc0.x) / Math.max(1, sz.w) * 100;
    const dy = (loc.y - d.loc0.y) / Math.max(1, sz.h) * 100;
    const v = { ...d.crop0 };
    const folga = 0.5;   // evita inverter a imagem por crop de 100%
    if (d.u === 0) v.l = veTfClamp(d.crop0.l + dx, 0, 100 - d.crop0.r - folga);
    else if (d.u === 1) v.r = veTfClamp(d.crop0.r - dx, 0, 100 - d.crop0.l - folga);
    if (d.v === 0) v.t = veTfClamp(d.crop0.t + dy, 0, 100 - d.crop0.b - folga);
    else if (d.v === 1) v.b = veTfClamp(d.crop0.b - dy, 0, 100 - d.crop0.t - folga);
    return Object.fromEntries(Object.entries(v).map(([k, n]) => [k, Math.round(n * 10) / 10]));
}

// O que está sob o ponteiro no selecionado: {tipo: 'anc' | 'alca' | 'giro', ...} ou null
// ── Seleção múltipla no monitor: uma caixa só em volta de todas (mover, escalar e girar juntas) ──
function veTfCantos(c) {
    const p = veProps(c), sz = veMediaSize(c);
    return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const m = veTfPontoLocal(c, sz, u, v); return veTfPaiQuadro(c, veTfQuadro(c, p, m.x, m.y, sz)); });
}
function veTfGrupo() {
    if (VE.sel < 0 || typeof veSelLista !== 'function') return null;
    const lista = veSelLista().filter(c => veTfVisivel(c) && !veLocked(c));
    if (lista.length < 2) return null;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    lista.forEach(c => veTfCantos(c).forEach(a => { x1 = Math.min(x1, a.x); y1 = Math.min(y1, a.y); x2 = Math.max(x2, a.x); y2 = Math.max(y2, a.y); }));
    // ponto de ancoragem do grupo (escala e giro em volta dele): centro da caixa até o usuário mudar; vale para esta seleção
    const chave = lista.map(c => VE.clips.indexOf(c)).sort((a, b) => a - b).join(',');
    const ga = VETF.gAnc && VETF.gAnc.chave === chave ? VETF.gAnc : null;
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    return { lista, x1, y1, x2, y2, cx, cy, ax: ga ? ga.x : cx, ay: ga ? ga.y : cy, chave };
}
function veTfAlvoGrupo(g, pt, q) {
    const px = 1 / q.s, gp = (u, v) => ({ x: g.x1 + (g.x2 - g.x1) * u, y: g.y1 + (g.y2 - g.y1) * v });
    if (Math.hypot(pt.x - g.ax, pt.y - g.ay) <= 9 * px) return { tipo: 'ganc' };
    for (const [u, v, nome] of VE_TF_PONTOS) {
        const a = gp(u, v);
        if (Math.abs(pt.x - a.x) <= (VE_TF_ALCA + 3) * px && Math.abs(pt.y - a.y) <= (VE_TF_ALCA + 3) * px) return { tipo: 'galca', u, v, nome };
    }
    const fora = pt.x < g.x1 || pt.y < g.y1 || pt.x > g.x2 || pt.y > g.y2;
    if (fora) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const a = gp(u, v);
        if (Math.hypot(pt.x - a.x, pt.y - a.y) <= VE_TF_GIRO * px) return { tipo: 'ggiro' };
    }
    return null;
}

function veTfAlvo(pt, q) {
    const g = veTfGrupo();
    if (g) return veTfAlvoGrupo(g, pt, q);
    const c = VE.clips[VE.sel];
    if (!veTfVisivel(c) || veLocked(c)) return null;
    pt = veTfPaiPt(c, pt);
    const p = veProps(c), sz = veMediaSize(c), px = 1 / q.s / veTfPaiEscala(c);   // 1 px de tela em px do quadro (da mãe)
    if (Math.hypot(pt.x - p.x, pt.y - p.y) <= 9 * px) return { tipo: 'anc' };
    for (const [u, v, nome] of VE_TF_PONTOS) {
        const m = veTfPontoLocal(c, sz, u, v), a = veTfQuadro(c, p, m.x, m.y, sz);
        if (Math.abs(pt.x - a.x) <= (VE_TF_ALCA + 3) * px && Math.abs(pt.y - a.y) <= (VE_TF_ALCA + 3) * px) return { tipo: 'alca', u, v, nome };
    }
    // girar: perto de um canto, do lado de fora da caixa
    const l = veTfLocal(c, p, pt.x, pt.y, sz), k = p.sc / 100;
    const R = veTfCropRect(c, sz), fora = l.x < R.x1 || l.y < R.y1 || l.x > R.x2 || l.y > R.y2;
    if (fora) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const m = veTfPontoLocal(c, sz, u, v), a = veTfQuadro(c, p, m.x, m.y, sz);
        if (Math.hypot(pt.x - a.x, pt.y - a.y) <= VE_TF_GIRO * px && k > 0) return { tipo: 'giro' };
    }
    return null;
}

// Cursor de girar (seta curva)
const VE_TF_CURSOR_GIRO = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 1 3 5.7" fill="none" stroke="black" stroke-width="4"/><path d="M5 12a7 7 0 1 1 3 5.7" fill="none" stroke="white" stroke-width="2"/><path d="M2 9l3 4 4-3" fill="none" stroke="black" stroke-width="4"/><path d="M2 9l3 4 4-3" fill="none" stroke="white" stroke-width="2"/></svg>')}") 12 12, crosshair`;
function veTfCursor(alvo, c) {
    if (!alvo) return '';
    if (alvo.tipo === 'anc' || alvo.tipo === 'ganc') return 'crosshair';
    if (alvo.tipo === 'giro' || alvo.tipo === 'ggiro') return VE_TF_CURSOR_GIRO;
    if (alvo.tipo === 'galca') return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(((Math.atan2(alvo.v - 0.5, alvo.u - 0.5) * 180 / Math.PI + 360) % 180) / 45) % 4];
    // cursor de redimensionar girando junto com o objeto
    const ang = (Math.atan2(alvo.v - 0.5, alvo.u - 0.5) * 180 / Math.PI + veProps(c).rot + 360) % 180;
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(ang / 45) % 4];
}

// ── desenho: caixa, alças e ponto de ancoragem do selecionado (em px do canvas) ──
function veTfDesenhar(ctx, cv, pv) {
    if (typeof veScCaptura === 'function') veScCaptura(cv);   // escopos: o quadro antes das alças
    if (typeof veMoOverlay === 'function') veMoOverlay(ctx, pv);   // máscaras e caneta (editor-motion.js)
    if (typeof veCamOverlay === 'function') veCamOverlay(ctx, pv);   // Caneta de caminho em edição (editor-caminho.js)
    if (typeof vePinOverlay === 'function' && vePinOverlay(ctx, pv)) return;   // Pin de marionete (editor-pin.js)
    if (typeof veCpOverlay === 'function' && veCpOverlay(ctx, pv)) return;   // Fixar cantos: 4 alças (editor-cpin.js)
    if (typeof veRtOverlay === 'function' && veRtOverlay(ctx, pv)) return;   // Rastreador: a caixa no lugar das alças
    if (typeof veLcMkOverlay === 'function' && veLcMkOverlay(ctx, pv)) return;   // Luz e Cor: contorno da janela (Power Window) no lugar das alças
    const g = veTfGrupo();
    if (g) { veTfDesenharGrupo(ctx, pv, g); return; }
    const c = VE.clips[VE.sel];
    if (!veTfVisivel(c) || (VEPP.edit && VEPP.edit.c === c)) return;
    const p = veProps(c), sz = veMediaSize(c);
    const q = veTxQuadroTela(), tela = pv / q.s;   // px do canvas por px de tela
    const P = (u, v) => {
        const m = veTfPontoLocal(c, sz, u, v), a = veTfPaiQuadro(c, veTfQuadro(c, p, m.x, m.y, sz));
        return [a.x * pv, a.y * pv];
    };
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = 1.5 * tela;
    ctx.strokeStyle = veAcc(0.95);
    ctx.beginPath();
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], j) => { const [x, y] = P(u, v); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath();
    ctx.stroke();
    if (!veLocked(c)) {
        const h = VE_TF_ALCA * tela;
        VE_TF_PONTOS.forEach(([u, v]) => {
            const [x, y] = P(u, v);
            ctx.fillStyle = '#fff';
            ctx.fillRect(x - h, y - h, h * 2, h * 2);
            ctx.strokeRect(x - h, y - h, h * 2, h * 2);
        });
        // ponto de ancoragem: círculo com cruz (como no Premiere)
        const pa = veTfPaiQuadro(c, p), ax = pa.x * pv, ay = pa.y * pv, r = 7 * tela;
        ctx.lineWidth = 3 * tela;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.moveTo(ax - r * 1.6, ay); ctx.lineTo(ax + r * 1.6, ay); ctx.moveTo(ax, ay - r * 1.6); ctx.lineTo(ax, ay + r * 1.6); ctx.stroke();
        ctx.lineWidth = 1.5 * tela;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
    }
    ctx.restore();
}

function veTfDesenharGrupo(ctx, pv, g) {
    const tela = pv / veTxQuadroTela().s;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // contorno fino de cada camada e a caixa do grupo com as alças
    ctx.lineWidth = 1 * tela;
    ctx.strokeStyle = veAcc(0.55);
    g.lista.forEach(c => { ctx.beginPath(); veTfCantos(c).forEach((a, j) => j ? ctx.lineTo(a.x * pv, a.y * pv) : ctx.moveTo(a.x * pv, a.y * pv)); ctx.closePath(); ctx.stroke(); });
    ctx.lineWidth = 1.5 * tela;
    ctx.strokeStyle = veAcc(0.95);
    ctx.strokeRect(g.x1 * pv, g.y1 * pv, (g.x2 - g.x1) * pv, (g.y2 - g.y1) * pv);
    const h = VE_TF_ALCA * tela;
    VE_TF_PONTOS.forEach(([u, v]) => {
        const x = (g.x1 + (g.x2 - g.x1) * u) * pv, y = (g.y1 + (g.y2 - g.y1) * v) * pv;
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - h, y - h, h * 2, h * 2);
        ctx.strokeRect(x - h, y - h, h * 2, h * 2);
    });
    // ponto de ancoragem do grupo: círculo com cruz
    const ax = g.ax * pv, ay = g.ay * pv, r = 7 * tela;
    ctx.lineWidth = 3 * tela;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.moveTo(ax - r * 1.6, ay); ctx.lineTo(ax + r * 1.6, ay); ctx.moveTo(ax, ay - r * 1.6); ctx.lineTo(ax, ay + r * 1.6); ctx.stroke();
    ctx.lineWidth = 1.5 * tela;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.restore();
}

// ── interação no monitor (ferramenta Seleção) ──
function veTfIniciar() {
    const scr = $ve('ve-screen');
    if (!scr) return;
    // handlers chamam funções nomeadas: o aplicar.py troca a função e o app aberto já usa a nova
    scr.addEventListener('pointerdown', e => veTfDown(e, scr), true);
    scr.addEventListener('pointermove', e => veTfMove(e, scr), true);
    scr.addEventListener('pointerup', e => veTfFim(e), true);
    scr.addEventListener('pointercancel', e => veTfFim(e), true);
}

function veTfDown(e, scr) {
    if (VE.tool !== 'select' || e.button !== 0 || !VE.ready || e.target.closest('button, textarea, .ve-mzoom')) return;
    const q = veTxQuadroTela(), pt = { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s };
    let alvo = veTfAlvo(pt, q), i = VE.sel;
    // legenda (desenhada por cima de tudo): arrastar muda a posição da legenda selecionada
    const lg = alvo ? -1 : veTxLegendaNoPonto(pt);
    if (lg >= 0) {
        e.stopImmediatePropagation();
        e.preventDefault();
        VEM.panned = true;
        if (VE.playing) veStop();
        if (VE.sel !== -1 || VETX.legSel !== lg) { VE.sel = -1; VE.selx = null; VETX.legSel = lg; veRefresh(); }
        const est = veTxEstiloLegenda(lg);
        VETF.drag = { tipo: 'leg', x0: e.clientX, y0: e.clientY, pt0: pt, px0: +est.px || 0, py0: +est.py || 0, hist: false, ativo: false, id: e.pointerId };
        scr.setPointerCapture(e.pointerId);
        return;
    }
    if (!alvo) {
        i = veTfClipeEm(pt, c => !veLocked(c));
        if (i < 0) {
            // vazio: desmarca (com zoom, o arraste move a visão — fica com o monitor)
            if (VE.sel >= 0 || VETX.legSel >= 0) { VE.sel = -1; VE.selx = null; VETX.legSel = -1; veRefresh(); }
            return;
        }
        alvo = { tipo: 'mover' };
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    VEM.panned = true;
    if (VE.playing) veStop();
    if (e.shiftKey && alvo.tipo === 'mover' && typeof veSelDefinir === 'function') {
        // Shift+clique no monitor: põe ou tira da seleção (como na timeline). Shift+arrastar: move em linha reta
        // (Photoshop) — camada fora da seleção entra já; tirar da seleção só acontece se soltar sem arrastar
        const atual = VE.sel >= 0 ? veSelLista() : [], c = VE.clips[i], tem = atual.includes(c);
        VETX.legSel = -1;
        if (!tem) { veSelDefinir(atual.concat(c), c); veRefresh(); }
        const g = veTfGrupo();
        if (g && g.lista.includes(c)) {
            VETF.drag = { tipo: 'mover', grupo: g.lista.map(o => ({ c: o, p0: { ...veProps(o) } })), g0: g, prim: VE.clips[VE.sel],
                          x0: e.clientX, y0: e.clientY, pt0: pt, hist: false, ativo: false, id: e.pointerId,
                          tirar: tem ? c : null };
            scr.setPointerCapture(e.pointerId);
            return;
        }
        if (tem && atual.length > 1) { veSelDefinir(atual.filter(o => o !== c), null); veRefresh(); return; }
    }
    // grupo: alça/giro da caixa do grupo, ou arrastar uma camada que já faz parte da seleção
    const g = veTfGrupo();
    if (g && (alvo.tipo === 'galca' || alvo.tipo === 'ggiro' || alvo.tipo === 'ganc' || (alvo.tipo === 'mover' && g.lista.includes(VE.clips[i])))) {
        VETF.drag = { ...alvo, grupo: g.lista.map(c => ({ c, p0: { ...veProps(c) } })), g0: g, prim: VE.clips[VE.sel],
                      x0: e.clientX, y0: e.clientY, pt0: pt, hist: false, ativo: false, id: e.pointerId };
        scr.setPointerCapture(e.pointerId);
        return;
    }
    if (i !== VE.sel || VETX.legSel >= 0) { VE.sel = i; VE.selx = null; VETX.legSel = -1; veRefresh(); }
    const c = VE.clips[i], p = veProps(c);
    const sz = veMediaSize(c);
    const crop = alvo.tipo === 'alca' && e.altKey && !veIsAdj(c);
    const alca0 = alvo.tipo === 'alca' ? veTfPontoLocal(c, sz, alvo.u, alvo.v) : null;
    VETF.drag = { ...alvo, i, x0: e.clientX, y0: e.clientY, pt0: veTfPaiPt(c, pt), p0: { ...p }, hist: false, ativo: false, fm0: c.fm ? { ...c.fm } : null,
                  crop, crop0: crop ? veTfCropBase(c) : null, loc0: crop ? alca0 : null, alca0,
                  clonar: e.altKey && alvo.tipo === 'mover', id: e.pointerId };
    scr.setPointerCapture(e.pointerId);
}

function veTfMove(e, scr) {
    const d = VETF.drag;
    if (!d) {
        // cursor conforme o que está sob o ponteiro
        if (VE.tool !== 'select' || !VE.ready || VEM.pan) return;
        const q = veTxQuadroTela(), pt = { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s };
        const alvo = veTfAlvo(pt, q);
        const cur = alvo ? veTfCursor(alvo, VE.clips[VE.sel]) : veTxLegendaNoPonto(pt) >= 0 || veTfClipeEm(pt, c => !veLocked(c)) >= 0 ? 'move' : '';
        if (scr.style.cursor !== cur) scr.style.cursor = cur;
        return;
    }
    e.stopImmediatePropagation();
    if (!d.ativo) {
        if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
        d.ativo = true;
        if (d.clonar) {
            VE.sel = d.i;
            if (!veDuplicarAcima()) { VETF.drag = null; return; }
            d.i = VE.sel;
            d.hist = true;
        }
    }
    if (d.tipo === 'leg') {
        if (!d.hist) { vePushHistory(); d.hist = true; }
        const q = veTxQuadroTela(), pt = { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s };
        let px = Math.round((d.px0 + (pt.x - d.pt0.x) / VE.seqW * 100) * 10) / 10;
        const py = Math.round((d.py0 - (pt.y - d.pt0.y) / VE.seqH * 100) * 10) / 10;
        if (Math.abs(px) < 1 && !e.shiftKey) px = 0;   // gruda no centro
        veTxSetEstiloLegenda(VETX.legSel, { px, py });
        vePpRender();
        veDrawMonitorSoon();
        return;
    }
    if (d.grupo) { veTfArrastarGrupo(d, e); return; }
    const c = VE.clips[d.i];
    if (!c) return;
    if (!d.hist) { vePushHistory(); d.hist = true; }
    const q = veTxQuadroTela(), pt = veTfPaiPt(c, { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s });
    const p0 = d.p0, sz = veMediaSize(c);
    if (d.tipo === 'mover') {
        // encaixa nas guias e nas bordas/centro do quadro (editor-guias.js); Ctrl segurado: livre. Com camada mãe: livre
        // Shift: trava no eixo de maior deslocamento (linha reta, como no Photoshop)
        const trava = e.shiftKey ? (Math.abs(pt.x - d.pt0.x) >= Math.abs(pt.y - d.pt0.y) ? 'h' : 'v') : '';
        if (trava === 'h') pt.y = d.pt0.y; else if (trava === 'v') pt.x = d.pt0.x;
        const nx = Math.round((p0.x + pt.x - d.pt0.x) * 10) / 10, ny = Math.round((p0.y + pt.y - d.pt0.y) * 10) / 10;
        const s = c.pai ? { x: nx, y: ny } : veGuiasEncaixarCamada(c, p0, Math.round(p0.x + pt.x - d.pt0.x), Math.round(p0.y + pt.y - d.pt0.y), q.s, e.ctrlKey);
        if (trava === 'h') s.y = p0.y; else if (trava === 'v') s.x = p0.x;
        veApplyProps(c, s);
        veGuiasRedesenhar();
    } else if (d.tipo === 'alca' && e.shiftKey && d.fm0 && c.fm) {
        // Forma + Shift: estica só o lado puxado (largura e/ou altura da forma), o lado oposto fica parado
        const w0 = d.fm0.w, h0 = d.fm0.h, sz0 = { w: w0, h: h0 };
        const l = veTfLocal(c, p0, pt.x, pt.y, sz0);
        const w = d.u === 0.5 ? w0 : Math.max(2, Math.round(d.u === 1 ? l.x : w0 - l.x));
        const h = d.v === 0.5 ? h0 : Math.max(2, Math.round(d.v === 1 ? l.y : h0 - l.y));
        const esq = d.u === 0 ? w0 - w : 0, topo = d.v === 0 ? h0 - h : 0;   // novo canto sup. esq. (px da forma antiga)
        const [ax0, ay0] = veAnc(c, p0, sz0), ax = ax0 / w0 * w, ay = ay0 / h0 * h;   // âncora na mesma proporção
        const m = veTfQuadro(c, p0, esq + ax, topo + ay, sz0);
        c.fm = { ...c.fm, w, h };
        if (p0.ax != null || p0.ay != null) c.p = { ...veStaticProps(c), ax, ay };
        veApplyProps(c, { x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10 });
        VEPP.chave = '';
    } else if (d.tipo === 'alca' && d.crop) {
        const f = veTfCropFx(c);
        f.v = { ...f.v, ...veTfCropPorAlca(c, d, pt, sz) };
        VEPP.chave = '';
    } else if (d.tipo === 'alca') {
        // escala uniforme a partir da âncora: projeção do ponteiro na direção da alça
        const [ax, ay] = veAnc(c, p0, sz);
        const hp = d.alca0 || { x: d.u * sz.w, y: d.v * sz.h };
        const hx = hp.x - ax, hy = hp.y - ay, n2 = hx * hx + hy * hy;
        if (n2 < 1) return;
        const l = veTfLocal(c, { ...p0, sc: 100 }, pt.x, pt.y, sz);
        const sc = Math.max(1, Math.min(2000, ((l.x - ax) * hx + (l.y - ay) * hy) / n2 * 100));
        veApplyProps(c, { sc: Math.round(sc * 10) / 10 });
    } else if (d.tipo === 'giro') {
        const a0 = Math.atan2(d.pt0.y - p0.y, d.pt0.x - p0.x), a1 = Math.atan2(pt.y - p0.y, pt.x - p0.x);
        let rot = p0.rot + (a1 - a0) * 180 / Math.PI;
        rot = e.shiftKey ? Math.round(rot / 15) * 15 : Math.round(rot * 10) / 10;
        veApplyProps(c, { rot });
    } else if (d.tipo === 'anc') {
        // a âncora vai para o ponto e a Posição acompanha: o objeto fica parado (como no Premiere/Photoshop)
        const l = veTfLocal(c, p0, pt.x, pt.y, sz);
        c.p = { ...veStaticProps(c), ax: Math.round(l.x * 10) / 10, ay: Math.round(l.y * 10) / 10 };
        const m = veTfQuadro(c, p0, l.x, l.y, sz);
        veApplyProps(c, { x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10 });
    }
    if (VEPP.edit) veTxEditarPos();
    veRenderProps();
    veDrawMonitorSoon();
    if (veHasKf(c)) veDraw();
}

function veTfFim(e) {
    const d = VETF.drag;
    if (!d) return;
    VETF.drag = null;
    veGuiasEncaixeFim();
    // Shift+clique sem arrastar numa camada já selecionada: sai da seleção
    if (!d.ativo && d.tirar && typeof veSelDefinir === 'function') {
        const resto = veSelLista().filter(o => o !== d.tirar);
        if (resto.length) { veSelDefinir(resto, null); veRefresh(); }
    }
    e.stopImmediatePropagation();
    setTimeout(() => { VEM.panned = false; }, 0);
    // Alt+clique (sem arrastar) na camada: o ponto de ancoragem volta ao centro (padrão); a cópia só nasce com Alt+arrastar
    if (!d.ativo && d.clonar && d.i != null && VE.clips[d.i]) {
        const c = VE.clips[d.i], p = c.p || {};
        if (p.ax != null || p.ay != null) { VE.sel = d.i; veTfAncoraEm(0.5, 0.5); return; }
    }
    if (d.ativo) veRefresh();
}

// Arraste do grupo: mesma mudança para todas (posição somada; escala e giro em volta do ponto de ancoragem do grupo)
function veTfArrastarGrupo(d, e) {
    if (!d.hist) { vePushHistory(); d.hist = true; }
    const q = veTxQuadroTela(), pt = { x: (e.clientX - q.x0) / q.s, y: (e.clientY - q.y0) / q.s }, g = d.g0;
    const r1 = v => Math.round(v * 10) / 10;
    if (d.tipo === 'ganc') {
        VETF.gAnc = { chave: g.chave, x: r1(pt.x), y: r1(pt.y) };
        veDrawMonitorSoon();
        return;
    }
    if (d.tipo === 'mover') {
        let dx = pt.x - d.pt0.x, dy = pt.y - d.pt0.y;
        const trava = e.shiftKey ? (Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v') : '';
        if (trava === 'h') dy = 0; else if (trava === 'v') dx = 0;
        // encaixe nas guias pela camada principal; as outras acompanham o mesmo deslocamento
        const b = d.grupo.find(o => o.c === d.prim) || d.grupo[0];
        if (!b.c.pai && typeof veGuiasEncaixarCamada === 'function') {
            const s = veGuiasEncaixarCamada(b.c, b.p0, Math.round(b.p0.x + dx), Math.round(b.p0.y + dy), q.s, e.ctrlKey);
            dx = s.x - b.p0.x; dy = s.y - b.p0.y;
            if (trava === 'h') dy = 0; else if (trava === 'v') dx = 0;
        }
        d.grupo.forEach(({ c, p0 }) => {
            const a = veTfPaiPt(c, { x: d.pt0.x, y: d.pt0.y }), z = veTfPaiPt(c, { x: d.pt0.x + dx, y: d.pt0.y + dy });
            veApplyProps(c, { x: r1(p0.x + z.x - a.x), y: r1(p0.y + z.y - a.y) });
        });
        if (VETF.gAnc && VETF.gAnc.chave === g.chave) VETF.gAnc = { chave: g.chave, x: g.ax + dx, y: g.ay + dy };
        if (typeof veGuiasRedesenhar === 'function') veGuiasRedesenhar();
    } else if (d.tipo === 'galca') {
        // escala uniforme a partir do centro: projeção do ponteiro na direção da alça
        const hx = g.x1 + (g.x2 - g.x1) * d.u - g.ax, hy = g.y1 + (g.y2 - g.y1) * d.v - g.ay, n2 = hx * hx + hy * hy;
        if (n2 < 1) return;
        const f = Math.max(0.01, ((pt.x - g.ax) * hx + (pt.y - g.ay) * hy) / n2);
        d.grupo.forEach(({ c, p0 }) => {
            const ctr = veTfPaiPt(c, { x: g.ax, y: g.ay });
            veApplyProps(c, { sc: r1(Math.max(1, Math.min(2000, p0.sc * f))), x: r1(ctr.x + (p0.x - ctr.x) * f), y: r1(ctr.y + (p0.y - ctr.y) * f) });
        });
    } else if (d.tipo === 'ggiro') {
        let da = (Math.atan2(pt.y - g.ay, pt.x - g.ax) - Math.atan2(d.pt0.y - g.ay, d.pt0.x - g.ax)) * 180 / Math.PI;
        if (e.shiftKey) da = Math.round(da / 15) * 15;
        const r = da * Math.PI / 180, co = Math.cos(r), si = Math.sin(r);
        d.grupo.forEach(({ c, p0 }) => {
            const ctr = veTfPaiPt(c, { x: g.ax, y: g.ay }), ox = p0.x - ctr.x, oy = p0.y - ctr.y;
            veApplyProps(c, { rot: r1(p0.rot + da), x: r1(ctr.x + ox * co - oy * si), y: r1(ctr.y + ox * si + oy * co) });
        });
    }
    veRenderProps();
    veDrawMonitorSoon();
    if (d.grupo.some(o => veHasKf(o.c))) veDraw();
}

// ── Propriedades: grade de referência 3×3 (Photoshop) — muda a âncora sem mover o objeto ──
function veTfAncoraEm(u, v) {
    const c = VE.clips[VE.sel];
    if (!c) return;
    const p = veProps(c), sz = veMediaSize(c);
    vePushHistory();
    const m = veTfQuadro(c, p, u * sz.w, v * sz.h, sz);
    c.p = { ...veStaticProps(c), ax: u * sz.w, ay: v * sz.h };
    if (u === 0.5 && v === 0.5) { delete c.p.ax; delete c.p.ay; }   // centro = padrão (acompanha o tamanho)
    veApplyProps(c, { x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10 });
    veRefresh();
}

document.addEventListener('DOMContentLoaded', veTfIniciar);

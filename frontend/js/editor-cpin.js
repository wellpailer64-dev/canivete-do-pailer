// =========================================================
// Vídeo Kanivete — Fixar cantos (Corner Pin do After Effects)
//   Efeito 'cpin' (Perspectiva): os 4 cantos da camada vão para onde você quiser (tela de celular, placa, quadro na
//   parede). Cantos em % da mídia (x1,y1 sup. esq. · x2,y2 sup. dir. · x3,y3 inf. esq. · x4,y4 inf. dir.), animáveis
//   (c.k['fx.<id>.x1']...). "Editar cantos no monitor" mostra 4 alças: arrastar move o canto (com cronômetro ligado,
//   grava ◆ na agulha). O Rastreador planar (editor-rastro.js, modo "Planar") grava esses quadros-chave sozinho.
// Contas iguais às da exportação (video_cutter._cpin_filtro / _cpin_animado): homografia do retângulo da mídia para os
//   4 cantos, margem igual dos 4 lados quando um canto sai da mídia, 2 px de borda transparente (borda suave) e
//   passa-baixa quando a imagem encolhe muito (sem serrilhado).
// =========================================================

const VECPIN = { ativo: false, uid: null, fid: null, drag: null, bar: null, sel: -1, pad: null };
const VE_CP_CANTOS = ['Sup. esq.', 'Sup. dir.', 'Inf. esq.', 'Inf. dir.'];
const VE_CP_PADRAO = { x1: 0, y1: 0, x2: 100, y2: 0, x3: 0, y3: 100, x4: 100, y4: 100 };
const VE_CP_CHAVES = Object.keys(VE_CP_PADRAO);
const VE_CP_FOLGA = 2;

Object.assign(VE_FX, {
    cpin: {
        nome: 'Fixar cantos', cat: 'Perspectiva', tag: 'Corner Pin', soClipe: true,
        botao: 'Editar cantos no monitor', abrir: c => veCpAbrir(c),
        nota: 'Arraste as 4 alças no monitor (Shift: devagar, precisão) · com o cronômetro ligado cada arrasto grava ◆ na agulha · Rastreador de movimento › Planar grava os cantos sozinho',
        animaFF: VE_CP_CHAVES.slice(),   // animado vai pela exportação normal (perspective por quadro, video_cutter._cpin_animado)
        params: VE_CP_CHAVES.map(k => ({
            k, nome: `${VE_CP_CANTOS[+k[1] - 1]} ${k[0].toUpperCase()}`, min: -400, max: 500, step: 0.01, def: VE_CP_PADRAO[k], un: '%',
        })),
        neutro: v => VE_CP_CHAVES.every(k => Math.abs((+v[k] || 0) - VE_CP_PADRAO[k]) < 1e-6),
        margem: (v, env) => veCpMargem(veCpCantos(v, env.mw, env.mh), env.mw, env.mh),
        draw: (a, v, env) => veCpDraw(a, v, env),
    },
});

// ─────────────────────────── contas (iguais às do video_cutter) ───────────────────────────
// cantos em px da mídia: [[x, y] sup. esq., sup. dir., inf. esq., inf. dir.]
const veCpCantos = (v, mw, mh) => [1, 2, 3, 4].map(i => [(+v[`x${i}`] || 0) / 100 * mw, (+v[`y${i}`] || 0) / 100 * mh]);

function veCpConvexo(k) {
    const p = [k[0], k[1], k[3], k[2]], s = [];
    for (let i = 0; i < 4; i++) {
        const [ax, ay] = p[i], [bx, by] = p[(i + 1) % 4], [cx, cy] = p[(i + 2) % 4];
        s.push((bx - ax) * (cy - by) - (by - ay) * (cx - bx));
    }
    return s.every(x => x > 1e-6) || s.every(x => x < -1e-6);
}

// homografia (8 coef.) que leva src → dst: X = (a·x + b·y + c) / (g·x + h·y + 1)
function veCpHomog(src, dst) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
        const [x, y] = src[i], [X, Y] = dst[i];
        A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); B.push(X);
        A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); B.push(Y);
    }
    for (let c = 0; c < 8; c++) {
        let p = c;
        for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
        if (Math.abs(A[p][c]) < 1e-12) return null;
        [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
        for (let r = 0; r < 8; r++) {
            if (r === c || !A[r][c]) continue;
            const k = A[r][c] / A[c][c];
            for (let j = c; j < 8; j++) A[r][j] -= k * A[c][j];
            B[r] -= k * B[c];
        }
    }
    return B.map((b, i) => b / A[i][i]);
}
const veCpPt = (H, x, y) => { const w = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w]; };

function veCpMargem(k, mw, mh) {
    const xs = k.map(p => p[0]), ys = k.map(p => p[1]);
    const ext = Math.max(0, -Math.min(...xs), Math.max(...xs) - mw, -Math.min(...ys), Math.max(...ys) - mh);
    return ext > 1e-6 ? Math.ceil(ext) + 2 : 0;
}

// passa-baixa: fator ≤ 1 da cópia menor por onde a fonte passa quando encolhe muito (1 = nada)
function veCpReducaoDe(k, mw, mh) {
    const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sx = Math.max(d(k[0], k[1]), d(k[2], k[3])) / Math.max(1, mw), sy = Math.max(d(k[0], k[2]), d(k[1], k[3])) / Math.max(1, mh);
    const r = Math.min(1, Math.max(sx, sy) * 1.5);
    return r > 0.66 ? 1 : Math.max(0.02, r);
}
// o menor fator do clipe inteiro (a exportação usa um só: o tamanho não muda no meio)
function veCpReducao(c, f, v, mw, mh) {
    const ks = VE_CP_CHAVES.map(k => c && c.k && c.k[`fx.${f.id}.${k}`]).filter(x => x && x.length);
    if (!ks.length) return veCpReducaoDe(veCpCantos(v, mw, mh), mw, mh);
    const ch = `${f.id}|${JSON.stringify(ks)}|${JSON.stringify(f.v)}|${mw}x${mh}`;
    if (VECPIN._red && VECPIN._red.ch === ch) return VECPIN._red.r;
    let r = 1;
    const ts = [...new Set(ks.flat().map(q => q.t))];
    ts.forEach(t => { r = Math.min(r, veCpReducaoDe(veCpCantos(veFxValues(f, c, veTlAt(c, t)), mw, mh), mw, mh)); });
    VECPIN._red = { ch, r };
    return r;
}

// ─────────────────────────── prévia (WebGL do Básico 3D: veB3dGl) ───────────────────────────
function veCpDraw(a, v, env) {
    const { w, h, q, mw, mh } = env, b = veFxOther(a, w, h);
    b.ctx.setTransform(1, 0, 0, 1, 0, 0);
    b.ctx.clearRect(0, 0, w, h);
    const K = veCpCantos(v, mw, mh);
    if (!veCpConvexo(K)) return b;   // cantos cruzados: nada (a exportação faz igual)
    const H = veCpHomog([[0, 0], [mw, 0], [0, mh], [mw, mh]], K), gl = H && veB3dGl();
    if (!gl) return H ? a : b;
    // canvas = mídia × (w0/mw) com margem simétrica mc em volta (desta e de efeitos antes)
    const w0 = Math.max(1, Math.round(mw * q)), h0 = Math.max(1, Math.round(mh * q));
    const sx = w0 / mw, sy = h0 / mh, mcx = (w - w0) / 2, mcy = (h - h0) / 2;
    // textura com 1 px transparente em volta (borda suave) e, encolhendo muito, menor (passa-baixa)
    const red = veCpReducao(env.c, env.f, v, mw, mh), s = Math.min(1, red / Math.max(sx, sy));
    const iw = Math.max(1, Math.round(w * s)), ih = Math.max(1, Math.round(h * s));
    const P = (VECPIN.pad ||= (() => { const cv = document.createElement('canvas'); return { cv, ctx: cv.getContext('2d') }; })());
    if (P.cv.width !== iw + 2 || P.cv.height !== ih + 2) { P.cv.width = iw + 2; P.cv.height = ih + 2; }
    P.ctx.clearRect(0, 0, iw + 2, ih + 2);
    P.ctx.imageSmoothingEnabled = true;
    P.ctx.imageSmoothingQuality = 'high';
    P.ctx.drawImage(a.cv, 1, 1, iw, ih);
    // cantos da textura (com a borda de 1 px) em px da mídia → destino pela homografia → px do canvas
    const dx = w / iw, dy = h / ih;
    const u0 = (-dx - mcx) / sx, u1 = (w + dx - mcx) / sx, v0 = (-dy - mcy) / sy, v1 = (h + dy - mcy) / sy;
    const d = [], uv = [[0, 0], [1, 0], [0, 1], [1, 1]];
    for (const [i, [x, y]] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]].entries()) {
        const [X, Y, W] = veCpPt(H, x, y);
        if (!(W > 1e-6)) return b;
        const cx = X * sx + mcx, cy = Y * sy + mcy;
        d.push((cx / w * 2 - 1) * W, (1 - cy / h * 2) * W, 0, W, uv[i][0], uv[i][1]);
    }
    const cv = VEB3D.cv;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, P.cv); } catch (e) { return a; }
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    b.ctx.drawImage(cv, 0, 0);
    return b;
}

// ─────────────────────────── efeito no clipe ───────────────────────────
const veCpFx = (c, fid) => ((c && c.fx) || []).find(f => f.t === 'cpin' && (fid ? f.id === fid : f.on !== false)) || null;
const veCpClipe = () => (VECPIN.uid ? VE.clips.find(x => x.uid === VECPIN.uid) || null : null);
const veCpChave = (f, k) => `fx.${f.id}.${k}`;

function veCpGarantir(c) {
    let f = veCpFx(c);
    if (f) return f;
    f = { id: veFxNewId(), t: 'cpin', on: true, v: { ...VE_CP_PADRAO } };
    c.fx = [...(c.fx || []), f];
    return f;
}

// cantos na agulha em px da mídia
function veCpAgora(c, f) { const sz = veMediaSize(c); return veCpCantos(veFxValues(f, c), sz.w, sz.h); }

// grava o canto i em (x, y) px da mídia: com cronômetro ligado (ou anim = true) vira ◆ na agulha
function veCpMudar(c, f, i, x, y, anim) {
    const sz = veMediaSize(c), kx = `x${i + 1}`, ky = `y${i + 1}`;
    const vx = Math.round(x / sz.w * 1e7) / 1e5, vy = Math.round(y / sz.h * 1e7) / 1e5;
    const cx = veCpChave(f, kx), cy = veCpChave(f, ky);
    if (anim && !veKfOn(c, cx)) c.k = { ...(c.k || {}), [cx]: [] };
    if (anim && !veKfOn(c, cy)) c.k = { ...(c.k || {}), [cy]: [] };
    const fixos = {};
    [[cx, kx, vx], [cy, ky, vy]].forEach(([ch, k, val]) => {
        if (c.k && c.k[ch]) {
            const t = veKfTime(c), ks = c.k[ch].map(q => ({ ...q })), j = veKfIndex(ks, t);
            if (j >= 0) ks[j].v = val; else { ks.push({ t, v: val, i: 'lin' }); ks.sort((p, q) => p.t - q.t); }
            c.k = { ...c.k, [ch]: ks };
        } else fixos[k] = val;
    });
    if (Object.keys(fixos).length) c.fx = c.fx.map(z => z.id === f.id ? { ...z, v: { ...z.v, ...fixos } } : z);
}

// ─────────────────────────── editar no monitor ───────────────────────────
function veCpAbrir(c) {
    c = c || VE.clips[VE.sel];
    if (!c || veIsAudio(c) || veIsAdj(c)) { veToast(veT('Selecione um clipe de vídeo ou imagem')); return; }
    if (!veInClip(c)) veSeek(Math.max(c.st, Math.min(VE.playhead, veEnd(c) - veFrame())));
    if (VE.playing) veStop();
    if (!veCpFx(c)) { vePushHistory(); veCpGarantir(c); }
    VE.sel = VE.clips.indexOf(c);
    Object.assign(VECPIN, { ativo: true, uid: veMoUid(c), fid: veCpFx(c).id, sel: -1 });
    if (typeof VERT !== 'undefined' && VERT.ativo) veRtFechar();
    veCpinBarra();
    veRefresh();
}
function veCpFechar() {
    VECPIN.ativo = false;
    VECPIN.drag = null;
    if (VECPIN.bar) VECPIN.bar.hidden = true;
    veDrawMonitorSoon();
}

function veCpinBarra() {
    const scr = $ve('ve-screen');
    if (!scr) return;
    let b = VECPIN.bar;
    if (!b) {
        b = VECPIN.bar = document.createElement('div');
        b.className = 've-rt-barra';
        b.innerHTML = `
            <b>${veT('Fixar cantos')}</b>
            <label title="${veT('Cada arrasto grava ◆ na agulha')}"><input type="checkbox" data-cp="anim"> ${veT('Animar')}</label>
            <button data-cp="reset" title="${veT('Cantos de volta nos da mídia')}">${veT('Zerar')}</button>
            <button data-cp="ok" title="${veT('Concluir (Esc)')}">✓</button>
            <span class="ve-rt-info"></span>`;
        scr.appendChild(b);
        b.addEventListener('pointerdown', e => e.stopPropagation());
        b.addEventListener('click', e => {
            const a = e.target.closest('button[data-cp]');
            if (!a) return;
            const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
            if (a.dataset.cp === 'ok') veCpFechar();
            else if (a.dataset.cp === 'reset' && f) {
                vePushHistory();
                const k = { ...(c.k || {}) };
                VE_CP_CHAVES.forEach(n => delete k[veCpChave(f, n)]);
                c.k = k;
                if (!veHasKf(c)) delete c.k;
                c.fx = c.fx.map(z => z.id === f.id ? { ...z, v: { ...z.v, ...VE_CP_PADRAO } } : z);
                veCpDepois();
            }
        });
    }
    b.hidden = false;
    const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
    b.querySelector('[data-cp="anim"]').checked = !!(f && VE_CP_CHAVES.some(k => veKfOn(c, veCpChave(f, k))));
    veCpInfo();
}
function veCpInfo(txt) {
    const el = VECPIN.bar && VECPIN.bar.querySelector('.ve-rt-info');
    if (!el) return;
    const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
    if (txt || !f) { el.textContent = txt || ''; return; }
    const n = c.k && c.k[veCpChave(f, 'x1')] ? c.k[veCpChave(f, 'x1')].length : 0;
    el.textContent = n ? `${n} ◆` : veT('arraste os cantos');
}
function veCpDepois() {
    if (typeof VEFX !== 'undefined') VEFX.key = '';
    if (typeof VEKL !== 'undefined') VEKL.chave = '';
    veCacheInvalidate();
    veRefresh();
    veCpInfo();
}

// cantos no quadro da sequência (px do quadro)
function veCpTela(c, f) {
    const M = veMoMundo(c);
    return veCpAgora(c, f).map(([x, y]) => { const r = M.transformPoint({ x, y }); return [r.x, r.y]; });
}

function veCpOverlay(ctx, pv) {
    if (!VECPIN.ativo) return false;
    const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
    if (!c || !f || !veTfVisivel(c)) return false;
    const q = veTxQuadroTela(), tela = pv / q.s, P = veCpTela(c, f).map(([x, y]) => [x * pv, y * pv]);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const volta = [P[0], P[1], P[3], P[2]];
    ctx.beginPath(); volta.forEach(([x, y], j) => j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.lineWidth = 3 * tela; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
    ctx.lineWidth = 1.3 * tela; ctx.strokeStyle = veAcc(1); ctx.stroke();
    const anim = VE_CP_CHAVES.some(k => veKfOn(c, veCpChave(f, k)));
    P.forEach(([x, y], i) => {
        const r = (VECPIN.sel === i ? 7 : 5.5) * tela;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = VECPIN.sel === i ? '#fff' : anim ? veAcc(0.95) : 'rgba(255,255,255,0.8)';
        ctx.fill();
        ctx.lineWidth = 1.5 * tela; ctx.strokeStyle = '#111'; ctx.stroke();
        // mira fina no ponto exato (precisão)
        ctx.beginPath(); ctx.moveTo(x - 2 * r, y); ctx.lineTo(x - r, y); ctx.moveTo(x + r, y); ctx.lineTo(x + 2 * r, y);
        ctx.moveTo(x, y - 2 * r); ctx.lineTo(x, y - r); ctx.moveTo(x, y + r); ctx.lineTo(x, y + 2 * r);
        ctx.lineWidth = 1 * tela; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = `${8 * tela}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), x, y + 0.5 * tela);
    });
    ctx.restore();
    return true;
}

function veCpPointer(e) {
    if (!VECPIN.ativo || e.button !== 0 || !VE.ready) return;
    if (e.target.closest('button, textarea, input, select, label, .ve-rt-barra, .ve-mzoom')) return;
    const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
    if (!c || !f || !veTfVisivel(c)) return;
    const pt = veTxPontoQuadro(e), q = veTxQuadroTela(), P = veCpTela(c, f);
    let i = -1, dm = 14 / q.s;
    P.forEach(([x, y], j) => { const d = Math.hypot(x - pt.x, y - pt.y); if (d < dm) { dm = d; i = j; } });
    if (i < 0) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (veLocked(c)) { veAvisoBloqueio(); return; }
    if (!veInClip(c)) { veToast(veT('Leve a agulha para dentro do clipe')); return; }
    VECPIN.sel = i;
    const anim = VECPIN.bar && VECPIN.bar.querySelector('[data-cp="anim"]').checked;
    const k0 = veCpAgora(c, f)[i], l0 = veMoLocalPt(c, pt), scr = $ve('ve-screen'), win = scr.ownerDocument.defaultView;
    let hist = false, ult = null, raf = 0;
    const aplicar = () => {
        raf = 0;
        if (!ult) return;
        const l = veMoLocalPt(c, veTxPontoQuadro(ult)), fino = ult.shiftKey ? 0.2 : 1;   // Shift: 1/5 do movimento
        ult = null;
        const dx = (l.x - l0.x) * fino, dy = (l.y - l0.y) * fino;
        if (!hist) { if (Math.hypot(dx, dy) < 0.05) return; vePushHistory(); hist = true; }
        veCpMudar(c, veCpFx(c, VECPIN.fid), i, k0[0] + dx, k0[1] + dy, anim);
        veCacheInvalidate();
        veDrawMonitor();
    };
    const move = ev => { ult = ev; if (!raf) raf = win.requestAnimationFrame(aplicar); };
    const up = () => {
        win.removeEventListener('pointermove', move);
        win.removeEventListener('pointerup', up);
        if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
        if (ult) aplicar();
        veCpDepois();
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    veDrawMonitor();
}

// setas: canto selecionado anda 1 px da mídia (Shift: 10; Alt: 0,1)
window.addEventListener('keydown', e => {
    if (!VECPIN.ativo) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); veCpFechar(); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || VECPIN.sel < 0 || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
    const c = veCpClipe(), f = c && veCpFx(c, VECPIN.fid);
    if (!c || !f || !veInClip(c)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const p = e.shiftKey ? 10 : e.altKey ? 0.1 : 1, k = veCpAgora(c, f)[VECPIN.sel];
    vePushHistory();
    veCpMudar(c, f, VECPIN.sel, k[0] + d[0] * p, k[1] + d[1] * p, VECPIN.bar && VECPIN.bar.querySelector('[data-cp="anim"]').checked);
    veCpDepois();
}, true);

// timeline: 'fx.<id>.x<N>' vira a faixa "Canto N" com x e y juntos (como o Pin de marionete)
function veCpGrupo(g, c) {
    const m = /^fx\.([^.]+)\.([xy])([1-4])$/.exec(String(g));
    if (!m) return null;
    const f = c && (c.fx || []).find(x => x.id === m[1]);
    if (!f || f.t !== 'cpin') return null;
    const gx = `fx.${m[1]}.x${m[3]}`;
    return { g: gx, nome: `${veT('Canto')} ${m[3]} (${veT(VE_CP_CANTOS[+m[3] - 1])})`, keys: [gx, `fx.${m[1]}.y${m[3]}`], tecla: '', un: '%', passo: 0.01, casas: 2, min: -400, max: 500 };
}
function veCpEhY(c, k) {
    const m = /^fx\.([^.]+)\.y[1-4]$/.exec(String(k));
    return !!(m && c && (c.fx || []).some(f => f.id === m[1] && f.t === 'cpin'));
}

// clipe saiu / efeito apagado: fecha
setInterval(() => { if (VECPIN.ativo && !(veCpClipe() && veCpFx(veCpClipe(), VECPIN.fid))) veCpFechar(); }, 1000);

function veCpIniciar() {
    const scr = $ve('ve-screen');
    if (scr && scr.parentElement && !scr.parentElement._cpOk) {
        scr.parentElement._cpOk = true;
        scr.parentElement.addEventListener('pointerdown', e => { if (scr.contains(e.target)) veCpPointer(e); }, true);
    }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', veCpIniciar); else veCpIniciar();

// ─────────────────────────── API (agente) ───────────────────────────
window.VECP_API = {
    // aplica (ou acha) o efeito no clipe i; cantos opcionais [[x, y] ×4] em px da mídia
    aplicar(i, cantos) {
        const c = VE.clips[i];
        if (!c) return null;
        vePushHistory();
        const f = veCpGarantir(c);
        if (cantos) cantos.forEach(([x, y], j) => veCpMudar(c, veCpFx(c, f.id), j, x, y, false));
        veCpDepois();
        return f.id;
    },
    // canto j (0..3) em (x, y) px da mídia na agulha; anim = grava ◆
    canto(i, j, x, y, anim = false) { const c = VE.clips[i], f = veCpFx(c); if (!f) return false; vePushHistory(); veCpMudar(c, f, j, x, y, anim); veCpDepois(); return true; },
    cantos: i => { const c = VE.clips[i], f = veCpFx(c); return f ? veCpAgora(c, f) : null; },
    abrir: i => veCpAbrir(VE.clips[i]),
    fechar: () => veCpFechar(),
};

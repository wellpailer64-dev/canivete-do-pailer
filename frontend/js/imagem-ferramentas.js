// =========================================================
// Editor de Imagem — ferramentas (barra da esquerda) e a Transformação livre (Ctrl+T).
// Cada ferramenta: {nome, tecla, icone, cursor, down(p, ev, doc), move, up, hover, dbl, sobre(ctx, doc), opcoes()}.
// p = ponto em px do documento (p.sx/p.sy = na tela). Pintura: o traço inteiro vai num canvas de cobertura (o
// tamanho do documento) e a cada movimento a região mexida é refeita = pixels de antes + traço × opacidade (como o
// Photoshop: opacidade limita o traço, fluxo é por pincelada). Máscara selecionada = pinta em tons de cinza nela.
// =========================================================

// ─────────────────────────── ponta do pincel ───────────────────────────
// forma: redondo | quadrado | giz (borda com ruído); ang (graus) e red (redondeza %) achatam e giram a ponta
const iePontas = new Map();
function iePonta(tam, dureza, forma = 'redondo', ang = 0, red = 100) {
    tam = Math.max(1, Math.round(tam));
    ang = ((Math.round(ang / 5) * 5) % 180 + 180) % 180;
    red = ieClamp(Math.round(red / 5) * 5, 5, 100);
    const k = [tam, dureza, forma, ang, red].join('|');
    if (iePontas.has(k)) return iePontas.get(k);
    const lado = Math.ceil(forma === 'quadrado' ? tam * 1.42 : tam) + 2;
    const c = ieCanvas(lado, lado), x = ieCtx(c), r = tam / 2, m = lado / 2;
    x.translate(m, m);
    x.rotate(-ang * Math.PI / 180);
    x.scale(1, red / 100);
    x.translate(-m, -m);
    if (forma === 'quadrado') {
        x.fillStyle = '#fff';
        if (dureza < 100 && tam > 2) x.filter = `blur(${(1 - dureza / 100) * r / 3}px)`;
        x.fillRect(m - r * (dureza < 100 ? 0.85 : 1), m - r * (dureza < 100 ? 0.85 : 1), 2 * r * (dureza < 100 ? 0.85 : 1), 2 * r * (dureza < 100 ? 0.85 : 1));
    } else if (tam <= 2 || dureza >= 100) {
        x.fillStyle = '#fff';
        x.beginPath(); x.arc(m, m, r, 0, Math.PI * 2); x.fill();
    } else {
        // ponta macia calculada pixel a pixel: núcleo cheio até a dureza e queda em COSSENO até a borda (lisa no centro e
        // na borda). A queda antiga ((1-u)², em gradiente) tinha um bico no centro: com dureza baixa os carimbos somavam
        // os bicos e o traço virava um colar de bolinhas (ondulação 18/255 medida em 2026-10-07) e saía fino demais.
        x.setTransform(1, 0, 0, 1, 0, 0);
        const img = x.createImageData(lado, lado), d = img.data;
        const h = ieClamp(dureza / 100, 0, 0.99), a = ang * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), ry = Math.max(0.05, red / 100);
        const N = lado > 240 ? 1 : lado > 80 ? 2 : 3;   // amostras por pixel (borda sem serrilhado; ponta grande já é macia)
        for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) {
            let soma = 0;
            for (let sj = 0; sj < N; sj++) for (let si = 0; si < N; si++) {
                const px = i + (si + 0.5) / N - m, py = j + (sj + 0.5) / N - m;
                const qx = px * ca - py * sa, qy = (px * sa + py * ca) / ry;   // gira e achata como a ponta
                const t = Math.hypot(qx, qy) / r;
                if (t >= 1) continue;
                soma += t <= h ? 1 : 0.5 * (1 + Math.cos(Math.PI * (t - h) / (1 - h)));
            }
            const k = (j * lado + i) * 4;
            d[k] = d[k + 1] = d[k + 2] = 255;
            d[k + 3] = Math.round(soma / (N * N) * 255);
        }
        x.putImageData(img, 0, 0);
    }
    if (forma === 'giz' && tam > 3) {   // giz: textura de grãos (sempre a mesma para o mesmo tamanho)
        x.setTransform(1, 0, 0, 1, 0, 0);
        const ruido = ieCanvas(lado, lado), rx = ieCtx(ruido), img = rx.createImageData(lado, lado);
        let s = tam * 7919;
        for (let i = 0; i < img.data.length; i += 4) { s = (s * 16807) % 2147483647; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = s % 100 < 55 ? 255 : 40; }
        rx.putImageData(img, 0, 0);
        x.globalCompositeOperation = 'destination-in';
        x.drawImage(ruido, 0, 0);
    }
    if (iePontas.size > 120) iePontas.clear();
    iePontas.set(k, c);
    return c;
}

function ieModPinturaAlvo(doc, L) { return doc.mascaraAlvo && L && L.m ? 'm' : 'c'; }

// cinza (0..255) da cor para pintar em máscara
const ieCinza = hex => { const [r, g, b] = ieHexRgb(hex); return Math.round(IE_LUM(r, g, b)); };

// ─────────────────────────── traço (pincel, borracha, carimbo) ───────────────────────────
let IE_TRACO = null;
function ieTracoCanvas(doc) {
    if (!IE.tracoC || IE.tracoC.width !== doc.w || IE.tracoC.height !== doc.h) IE.tracoC = ieCanvas(doc.w, doc.h);
    const x = ieCtx(IE.tracoC);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, doc.w, doc.h);
    return IE.tracoC;
}

function ieChecarPintavel(L, acao) {
    const doc = IE.doc;
    if (!L) { ieToast(ieT('Selecione uma camada')); return false; }
    if (doc.mascaraAlvo && L.m) return true;
    if (L.tipo === 'pixel') {
        if (L.travas & 0x80000000 || L.travas & 2) { ieToast(ieT('Camada travada')); return false; }
        return true;
    }
    iePodePintar(L, acao).then(ok => { if (ok) ieToast(ieT('Camada rasterizada: pode pintar')); });
    return false;
}

function ieTracoIniciar(p, ev, doc, tipo) {
    const L = ieAtiva(doc);
    if (!ieChecarPintavel(L, 'pintar')) return;
    const alvo = ieModPinturaAlvo(doc, L);
    const op = IE.op[tipo];
    if (tipo === 'carimbo') {
        if (ev.altKey) { IE.carimboFonte = { x: p.x, y: p.y }; IE.carimboOff = null; ieToast(ieT('Origem do carimbo definida')); return; }
        if (!IE.carimboFonte) { ieToast(ieT('Alt+clique para escolher de onde copiar')); return; }
        if (!op.alinhado || !IE.carimboOff) IE.carimboOff = { x: Math.round(IE.carimboFonte.x - p.x), y: Math.round(IE.carimboFonte.y - p.y) };
    }
    const o = ieGravavel(L, alvo);
    const fundo = alvo === 'm' ? (L.m.fundo || 0) : 0;
    const base = o.c ? { c: ieClonar(o.c), x: o.x, y: o.y } : null;
    let fonte = null;
    if (tipo === 'carimbo') fonte = op.todas ? ieClonar(doc.comp) : (() => {
        const c = ieCanvas(doc.w, doc.h);
        if (L.c) ieCtx(c).drawImage(L.c, L.x, L.y);
        return c;
    })();
    const corHex = tipo === 'borracha' ? IE.cor[1] : IE.cor[0];
    IE_TRACO = {
        L, alvo, tipo, op, base, fundo, fonte, traco: ieTracoCanvas(doc), sujo: null, ult: null, resto: 0,
        cor: corHex, cinza: alvo === 'm' ? ieCinza(corHex) : 0, Rantes: ieRCamada(L),
    };
    // Shift+clique: linha reta desde o último ponto
    if (ev.shiftKey && IE.ultimoPonto && IE.ultimoPonto.doc === doc.id) {
        IE_TRACO.ult = { x: IE.ultimoPonto.x, y: IE.ultimoPonto.y };
        ieTracoPara(p);
    } else ieTracoPara(p, true);
}

function ieTracoDab(t, x, y) {
    const o = t.op;
    // dinâmica da ponta (Configurações do pincel): variação de tamanho e ângulo, dispersão
    let tam = o.tam, ang = o.angulo || 0;
    if (o.varTam) tam *= 1 - Math.random() * o.varTam / 100;
    if (o.varAng) ang += (Math.random() * 2 - 1) * o.varAng / 100 * 180;
    if (o.dispersao) { const d = Math.random() * o.dispersao / 100 * o.tam, a = Math.random() * Math.PI * 2; x += Math.cos(a) * d; y += Math.sin(a) * d; }
    const ponta = iePonta(tam, o.dureza, o.forma || 'redondo', ang, o.redondeza ?? 100);
    const ctx = ieCtx(t.traco);
    const dx = x - ponta.width / 2, dy = y - ponta.height / 2;
    if (t.tipo === 'carimbo') {
        // posição e deslocamento inteiros: a cópia sai pixel a pixel, sem reamostrar (meio pixel borrava cada pincelada)
        const xi = Math.round(dx), yi = Math.round(dy), ox = Math.round(IE.carimboOff.x), oy = Math.round(IE.carimboOff.y);
        const d = ieCanvas(ponta.width, ponta.height), dc = ieCtx(d);
        dc.imageSmoothingEnabled = false;
        dc.drawImage(t.fonte, -(xi + ox), -(yi + oy));
        dc.globalCompositeOperation = 'destination-in';
        dc.drawImage(ponta, 0, 0);
        ctx.globalAlpha = t.op.fluxo / 100;
        ctx.drawImage(d, xi, yi);
    } else {
        ctx.globalAlpha = t.op.fluxo / 100;
        ctx.drawImage(ponta, dx, dy);
    }
    const R = { x: Math.floor(dx), y: Math.floor(dy), w: ponta.width + 2, h: ponta.height + 2 };
    t.sujoPasso = ieRUniao(t.sujoPasso, R);
}

function ieTracoPara(p, primeiro) {
    const t = IE_TRACO;
    if (!t) return;
    t.sujoPasso = null;
    if (primeiro || !t.ult) { ieTracoDab(t, p.x, p.y); t.ult = { x: p.x, y: p.y }; }
    else {
        const passo = Math.max(1, t.op.tam * (t.op.espaco ?? 18) / 100);
        const dx = p.x - t.ult.x, dy = p.y - t.ult.y, dist = Math.hypot(dx, dy);
        let s = passo - t.resto;
        while (s <= dist) {
            ieTracoDab(t, t.ult.x + dx * s / dist, t.ult.y + dy * s / dist);
            s += passo;
        }
        t.resto = dist - (s - passo);
        t.ult = { x: p.x, y: p.y };
    }
    const doc = IE.doc;
    const D = ieRInter(t.sujoPasso, ieRDoc(doc));
    if (!D) return;
    t.sujo = ieRUniao(t.sujo, D);
    ieTracoAplicar(t, D, doc);
}

// Mistura cor × cobertura × opacidade sobre os pixels de antes em ponto flutuante e arredonda com ruído fino (dither,
// fixo por posição). O canvas arredondava cada passo (alfa pré-multiplicado de 8 bits): pincel macio, grande e de
// opacidade baixa virava faixas largas de tom. Devolve false se não deu para ler os pixels (cai no caminho antigo).
function ieMisturarPincel(ctx, tc, P, lx, ly, corHex, opac, o) {
    try {
        const cov = tc.getImageData(0, 0, P.w, P.h).data;
        const dst = ctx.getImageData(lx, ly, P.w, P.h), d = dst.data;
        const [cr, cg, cb] = ieHexRgb(corHex);
        const ox = P.x, oy = P.y;
        for (let j = 0, k = 0; j < P.h; j++) {
            for (let i = 0; i < P.w; i++, k += 4) {
                const a = cov[k + 3] / 255 * opac;
                if (a <= 0) continue;
                // ruído triangular (-1..1) estável por posição do documento
                let h = Math.imul((ox + i) | 0, 374761393) ^ Math.imul((oy + j) | 0, 668265263);
                h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
                const n1 = (h & 255) / 255, n2 = ((h >>> 8) & 255) / 255, n = n1 + n2 - 1;
                const da = d[k + 3] / 255, oa = a + da * (1 - a);
                if (oa <= 0) continue;
                const wd = da * (1 - a) / oa, wc = a / oa;
                d[k] = Math.max(0, Math.min(255, Math.round(cr * wc + d[k] * wd + n * 0.75)));
                d[k + 1] = Math.max(0, Math.min(255, Math.round(cg * wc + d[k + 1] * wd + n * 0.75)));
                d[k + 2] = Math.max(0, Math.min(255, Math.round(cb * wc + d[k + 2] * wd + n * 0.75)));
                d[k + 3] = da >= 1 ? 255 : Math.max(0, Math.min(255, Math.round(oa * 255 + n * 0.5)));
            }
        }
        ctx.putImageData(dst, lx, ly);
        return true;
    } catch (e) { return false; }
}

// refaz a região D do plano: pixels de antes + traço
function ieTracoAplicar(t, D, doc) {
    const L = t.L;
    const o = t.alvo === 'm' ? L.m : L;
    if (t.tipo !== 'borracha' || t.alvo === 'm') ieCrescer(o, D, t.fundo);
    if (!o.c) return;
    const P = ieRInter(D, ieRPlano(o));
    if (!P) return;
    const ctx = ieCtx(o.c);
    const lx = P.x - o.x, ly = P.y - o.y;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.rect(lx, ly, P.w, P.h); ctx.clip();
    ctx.clearRect(lx, ly, P.w, P.h);
    if (t.fundo) {
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = t.fundo / 255;
        ctx.fillRect(lx, ly, P.w, P.h);
        ctx.globalAlpha = 1;
        if (t.base) ctx.clearRect(t.base.x - o.x, t.base.y - o.y, t.base.c.width, t.base.c.height);
    }
    if (t.base) ctx.drawImage(t.base.c, P.x - t.base.x, P.y - t.base.y, P.w, P.h, lx, ly, P.w, P.h);
    // cobertura da região (traço ∩ seleção)
    const tmp = ieTemp(30, P.w, P.h), tc = ieCtx(tmp);
    tc.drawImage(t.traco, P.x, P.y, P.w, P.h, 0, 0, P.w, P.h);
    if (doc.sel) {
        tc.globalCompositeOperation = 'destination-in';
        tc.drawImage(doc.sel.c, P.x, P.y, P.w, P.h, 0, 0, P.w, P.h);
    }
    const opac = t.op.opac / 100;
    if (t.alvo === 'm') {
        const v = t.tipo === 'borracha' ? ieCinza(IE.cor[1]) : t.cinza;
        ctx.globalAlpha = opac;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(tmp, 0, 0, P.w, P.h, lx, ly, P.w, P.h);
        if (v > 0) {
            ctx.globalAlpha = opac * v / 255;
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(tmp, 0, 0, P.w, P.h, lx, ly, P.w, P.h);
        }
    } else if (t.tipo === 'borracha') {
        ctx.globalAlpha = opac;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(tmp, 0, 0, P.w, P.h, lx, ly, P.w, P.h);
    } else if (t.tipo === 'pincel' && !(L.travas & 1) && ieMisturarPincel(ctx, tc, P, lx, ly, t.cor, opac, o)) {
        // misturado em ponto flutuante com ruído (veja ieMisturarPincel): sem faixas
    } else {
        if (t.tipo === 'pincel') {
            tc.globalCompositeOperation = 'source-in';
            tc.fillStyle = t.cor;
            tc.fillRect(0, 0, P.w, P.h);
        }
        ctx.globalAlpha = opac;
        ctx.globalCompositeOperation = L.travas & 1 ? 'source-atop' : 'source-over';
        ctx.drawImage(tmp, 0, 0, P.w, P.h, lx, ly, P.w, P.h);
    }
    ctx.restore();
    // só a região mexida (cache da camada atualizado no lugar); com efeitos a camada inteira, como antes
    if (ieRasterRegiao(L, D)) ieAgendar(D, doc);
    else { ieInvalidar(L); ieAgendar(L.fx || L.m ? ieRUniao(D, ieRCamada(L)) : D, doc); }
}

function ieTracoFim() {
    const t = IE_TRACO;
    IE_TRACO = null;
    if (!t) return;
    const doc = IE.doc;
    if (t.ult) IE.ultimoPonto = { doc: doc.id, x: t.ult.x, y: t.ult.y };
    if (!t.sujo) return;
    if (t.alvo === 'm') t.L.sujoM = true; else t.L.sujoPx = true;
    ieCamadaMudou(t.L, t.Rantes);
    const nome = { pincel: 'Pincel', borracha: 'Borracha', carimbo: 'Carimbo' }[t.tipo];
    ieHist(ieT(nome));
    if (typeof ieAtenuavel === 'function') ieAtenuavel(t.L, t.alvo, t.base, nome, doc);   // Editar › Atenuar
}

function ieCursorPincel(ctx, doc, tam) {
    if (!IE.mouse || IE.ponteiro?.f === IE_FERR.mao) return;
    const r = Math.max(0.5, tam / 2 * doc.zoom);
    const s = ieDocTela(IE.mouse.x, IE.mouse.y, doc);
    ctx.save();
    const aj = IE._pincelAjuste;
    if (aj && aj.dur != null) {   // durante o ajuste: bolinha suave mostra a dureza (miolo cheio até a dureza, depois esmaece)
        const h = ieClamp(aj.dur, 0, 100) / 100, g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        g.addColorStop(0, 'rgba(80,170,255,.38)');
        g.addColorStop(Math.min(h, 0.995), 'rgba(80,170,255,.38)');
        g.addColorStop(1, 'rgba(80,170,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,.7)';
    ctx.beginPath(); ctx.arc(s.x, s.y, r + 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(0.5, r - 0.5), 0, Math.PI * 2); ctx.stroke();
    if (r < 4) { ctx.beginPath(); ctx.moveTo(s.x - 6, s.y); ctx.lineTo(s.x + 6, s.y); ctx.moveTo(s.x, s.y - 6); ctx.lineTo(s.x, s.y + 6); ctx.stroke(); }
    ctx.restore();
}

// ─────────────────────────── amostra de pixels (varinha, balde, conta-gotas) ───────────────────────────
function ieAmostra(doc, todas, L) {
    if (todas || !L) return ieCtx(doc.comp).getImageData(0, 0, doc.w, doc.h);
    const c = ieCanvas(doc.w, doc.h), x = ieCtx(c);
    const r = L.tipo === 'grupo' ? { c: ieAchatar(doc, [L]), x: 0, y: 0 } : ieRasterTudo(L);
    if (r && r.c) x.drawImage(r.c, r.x, r.y);
    return x.getImageData(0, 0, doc.w, doc.h);
}

// região parecida com o pixel clicado: Uint8Array (1 = dentro) do tamanho do documento
function ieRegiao(img, px, py, tol, contiguo) {
    const W = img.width, H = img.height, d = img.data;
    px = Math.floor(px); py = Math.floor(py);
    const out = new Uint8Array(W * H);
    if (px < 0 || py < 0 || px >= W || py >= H) return out;
    const i0 = (py * W + px) * 4;
    const r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], a0 = d[i0 + 3];
    const igual = i => {
        const k = i * 4;
        if (a0 === 0) return d[k + 3] <= tol;
        return Math.abs(d[k] - r0) <= tol && Math.abs(d[k + 1] - g0) <= tol && Math.abs(d[k + 2] - b0) <= tol && Math.abs(d[k + 3] - a0) <= tol;
    };
    if (!contiguo) { for (let i = 0; i < W * H; i++) if (igual(i)) out[i] = 1; return out; }
    const pilha = [px, py];
    while (pilha.length) {
        const y = pilha.pop(), x0 = pilha.pop();
        let x = x0;
        const lin = y * W;
        while (x >= 0 && !out[lin + x] && igual(lin + x)) x--;
        x++;
        let cima = false, baixo = false;
        while (x < W && !out[lin + x] && igual(lin + x)) {
            out[lin + x] = 1;
            if (y > 0) {
                const k = lin - W + x;
                if (!out[k] && igual(k)) { if (!cima) { pilha.push(x, y - 1); cima = true; } } else cima = false;
            }
            if (y < H - 1) {
                const k = lin + W + x;
                if (!out[k] && igual(k)) { if (!baixo) { pilha.push(x, y + 1); baixo = true; } } else baixo = false;
            }
            x++;
        }
    }
    return out;
}
function ieRegiaoCanvas(reg, W, H) {
    const c = ieCanvas(W, H), x = ieCtx(c);
    const img = x.createImageData(W, H), d = img.data;
    for (let i = 0; i < reg.length; i++) if (reg[i]) { const k = i * 4; d[k] = d[k + 1] = d[k + 2] = d[k + 3] = 255; }
    x.putImageData(img, 0, 0);
    return c;
}

// modo da seleção como no Photoshop: Shift = adicionar, Alt = subtrair, Shift+Alt = interseção; sem tecla, o modo
// escolhido nos 4 botões da barra de opções (Nova / Adicionar / Subtrair / Interseção)
IE.op.sel = IE.op.sel || { modo: 'nova' };
function ieOpSel(ev) {
    if (ev.shiftKey && ev.altKey) return 'cruzar';
    if (ev.shiftKey) return 'somar';
    if (ev.altKey) return 'subtrair';
    return (IE.op.sel && IE.op.sel.modo) || 'nova';
}
// cursor do conta-gotas (também no Alt do pincel): a ponta é o ponto amostrado, como no Photoshop
function ieCursorContagotas() {
    const g = '<path d="M3 21l1.2-4.2 9-9 3 3-9 9z"/><path d="M13.2 7.8l2.3-2.3a2.2 2.2 0 013.1 3.1l-2.3 2.3"/><path d="M12 6.6l5.4 5.4"/>';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="3">${g}</g><g stroke="#000" stroke-width="1.2">${g}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 3 21, crosshair`;
}
// cursor das ferramentas de seleção com o sinal do modo no canto (+ adicionar, − subtrair, × interseção)
function ieCursorSel(base, ev) {
    const e = ev && 'shiftKey' in ev ? ev : (IE._mods || {});
    const op = ieOpSel({ shiftKey: !!e.shiftKey, altKey: !!e.altKey });
    const sinal = { somar: '<path d="M18 15v6M15 18h6"/>', subtrair: '<path d="M15 18h6"/>', cruzar: '<path d="M15.5 15.5l5 5M20.5 15.5l-5 5"/>' }[op] || '';
    const icone = {
        laco: '<path d="M7 13c-3-1-4-3.5-3-6 2-4 11-5 13-1.5 1.5 2.5-1 5.5-5 6.5-2.5.5-4.5 0-5.2-.8"/><path d="M6.8 13c0 1.8.8 3.5 2.6 3.5"/>',
        lacoMag: '<path d="M7 13c-3-1-4-3.5-3-6 2-4 11-5 13-1.5 1.5 2.5-1 5.5-5 6.5"/><path d="M10 11l1.5 4 1.2-1.3 1.5 1.3"/>',
        varinha: '<path d="m3 14 9-9M10.5 3.5l3 3M14 1v3M12.5 2.5h3"/>',
        cruz: '<path d="M8 1v14M1 8h14"/>',
    }[base] || '';
    const pt = base === 'cruz' ? '8 8' : base === 'varinha' ? '3 14' : '7 13';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="3">${icone}${sinal}</g><g stroke="#000" stroke-width="1.2">${icone}${sinal}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${pt}, crosshair`;
}
// Shift/Alt apertados: o cursor troca na hora (sem precisar mexer o mouse)
for (const t of ['keydown', 'keyup']) document.addEventListener(t, ev => {
    if (ev.key !== 'Shift' && ev.key !== 'Alt') return;
    IE._mods = { shiftKey: ev.shiftKey, altKey: ev.altKey };
    // o Alt sozinho liga o "modo menu" do Windows e o próximo clique/arrasto é engolido em parte: no editor, nunca
    if (ev.key === 'Alt' && document.querySelector('#page-editor-imagem.active') && !/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) ev.preventDefault();
    if (['letreiro', 'laco', 'lacoPoli', 'lacoMag', 'varinha'].includes(IE.ferr) && IE.mouse) ieCursor(IE._mods);
}, true);

// pinta uma cobertura (canvas do tamanho do documento) na camada ativa com cor/opacidade, respeitando a seleção
function iePintarCobertura(doc, L, cob, R, nome, { cor, opac = 1, borracha = false, colorido = false, preservar = false } = {}) {
    const alvo = ieModPinturaAlvo(doc, L);
    const o = ieGravavel(L, alvo);
    const fundo = alvo === 'm' ? (L.m.fundo || 0) : 0;
    R = ieRInter(R, ieRDoc(doc));
    if (!R) return;
    const Rantes = ieRCamada(L);
    ieCrescer(o, R, fundo);
    const tmp = ieCanvas(R.w, R.h), tc = ieCtx(tmp);
    tc.drawImage(cob, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h);
    if (doc.sel) { tc.globalCompositeOperation = 'destination-in'; tc.drawImage(doc.sel.c, R.x, R.y, R.w, R.h, 0, 0, R.w, R.h); }
    const ctx = ieCtx(o.c);
    ctx.save();
    const lx = R.x - o.x, ly = R.y - o.y;
    if (alvo === 'm') {
        const v = ieCinza(cor || IE.cor[0]);
        ctx.globalAlpha = opac; ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(tmp, lx, ly);
        if (v) { ctx.globalAlpha = opac * v / 255; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(tmp, lx, ly); }
        L.sujoM = true;
    } else {
        if (!colorido && !borracha) { tc.globalCompositeOperation = 'source-in'; tc.fillStyle = cor || IE.cor[0]; tc.fillRect(0, 0, R.w, R.h); }
        ctx.globalAlpha = opac;
        ctx.globalCompositeOperation = borracha ? 'destination-out' : (L.travas & 1 || preservar ? 'source-atop' : 'source-over');
        ctx.drawImage(tmp, lx, ly);
        L.sujoPx = true;
    }
    ctx.restore();
    ieCamadaMudou(L, Rantes);
    ieHist(ieT(nome));
}

// ─────────────────────────── mover ───────────────────────────
// camada visível com pixel no ponto (de cima para baixo), para a "Seleção automática"
// camada sob o clique (Seleção automática): o pixel VISÍVEL da própria camada — alfa × opacidade × preenchimento ×
// máscara, e dentro da base quando presa por máscara de corte. Sombra/brilho (efeitos) não contam (antes a sombra do
// Daniel, brilhos e a palavra-eco a 7% roubavam o clique de quem estava embaixo)
function ieAlfaEm(L, x, y, semOpacidade = false) {
    const c = L.c;
    if (!c || x < L.x || y < L.y || x >= L.x + c.width || y >= L.y + c.height) return 0;
    let a = ieCtx(c).getImageData(Math.floor(x - L.x), Math.floor(y - L.y), 1, 1).data[3] / 255;
    if (!semOpacidade) a *= (L.op ?? 1) * (L.fill ?? 1);
    const m = L.m;
    if (a > 0 && m && !m.desativada) {
        const dentro = m.c && x >= m.x && y >= m.y && x < m.x + m.c.width && y < m.y + m.c.height;
        a *= dentro ? ieCtx(m.c).getImageData(Math.floor(x - m.x), Math.floor(y - m.y), 1, 1).data[3] / 255 : (m.fundo || 0) / 255;
    }
    return a;
}
// camada bloqueada ("Travar tudo" nela ou num grupo acima): o clique na tela passa por ela e pega a de baixo
// (pedido do Pailer, 2026-10-19 — como o Photoshop com a Seleção automática)
const ieTravadaTudo = L => !!(L && L.travas & IE_TRAVA.tudo);
function ieCamadaNoPonto(doc, x, y) {
    const ordem = [];
    const visitar = (lista, visivel, trav) => {
        let base = null;   // a camada de baixo de uma sequência presa por máscara de corte
        for (const L of lista) {
            const v = visivel && L.visivel, t = trav || ieTravadaTudo(L);
            if (!L.clip) base = L;
            if (L.filhos) visitar(L.filhos, v, t);
            else if (v && !t && ieRaster0(L)) ordem.push({ L, base: L.clip ? base : null });
        }
    };
    visitar(doc.camadas, true);
    // camada clarinha (marca d'água, palavra-eco: pixel cheio, mas opacidade baixa): perde para o conteúdo de verdade
    // embaixo dela, mas ganha do FUNDO do slide (antes a engrenagem a 6% sobre o fundo nunca era selecionada)
    let fraca = null;
    for (let i = ordem.length - 1; i >= 0; i--) {
        const { L, base } = ordem[i];
        if (base && base !== L && base.c && ieAlfaEm(base, x, y) <= 0.08) continue;   // fora da base do corte: não aparece
        if (ieAlfaEm(L, x, y) <= 0.08) {
            if (!fraca && ieAlfaEm(L, x, y, true) > 0.08) fraca = L;
            continue;
        }
        return fraca && ieEhFundo(doc, L) ? fraca : L;
    }
    return fraca;
}

// alvo do clique: o pixel visível OU a caixa das linhas de um texto (clicar entre as letras também pega o texto) —
// o que estiver mais em cima na pilha
function ieAlvoNoPonto(doc, p) {
    const a = ieCamadaNoPonto(doc, p.x, p.y), t = typeof ieTextoNoPonto === 'function' ? ieTextoNoPonto(doc, p) : null;
    if (!t || t === a) return a;
    if (!a) return t;
    const ord = ieTodas(doc);
    return ord.indexOf(t) > ord.indexOf(a) ? t : a;
}
// fundo = camada que cobre quase toda a página ou uma fatia (slide do carrossel): clicar nele não o arrasta, começa a
// seleção por arrasto (mover o fundo: selecione no painel ou Ctrl+arrastar)
function ieEhFundo(doc, L) {
    if (!L || L.tipo === 'ajuste') return false;
    // só a BASE da pilha (primeira do slide/grupo), uma camada chamada Fundo, ou travada: foto de página inteira por
    // cima do fundo é conteúdo e seleciona normalmente (antes não selecionava)
    const a = ieAchar(doc, L.id);
    const base = a && a.lista.findIndex(X => X.visivel !== false && X.tipo !== 'ajuste') === a.i;
    if (!base && !/^(fundo|background|camada de fundo|slide \d+)$/i.test(L.nome || '') && !(L.travas & 4)) return false;
    const R = ieRCamada(L); if (!R) return false;
    const areas = [{ x: 0, y: 0, w: doc.w, h: doc.h }, ...(doc.fatias || [])];
    return areas.some(F => {
        const ix = Math.max(0, Math.min(R.x + R.w, F.x + F.w) - Math.max(R.x, F.x)), iy = Math.max(0, Math.min(R.y + R.h, F.y + F.h) - Math.max(R.y, F.y));
        return ix * iy >= F.w * F.h * 0.85;
    });
}
// camadas que tocam o retângulo (visíveis, sem trava de posição, que não sejam fundo); grupo aberto conta as filhas
function ieSelecionarPorCaixa(doc, c, somar, alvoClique = null) {
    const R = { x: Math.min(c.x0, c.x1), y: Math.min(c.y0, c.y1), w: Math.abs(c.x1 - c.x0), h: Math.abs(c.y1 - c.y0) };
    if (R.w < 3 && R.h < 3) {   // clique simples: no fundo seleciona o fundo (como no Photoshop); no vazio, limpa
        if (alvoClique) ieAtivar(alvoClique.id, doc, { somar }); else if (!somar) ieLimparCamadas(doc);
        return;
    }
    const ids = [];
    const grupoTravado = new Set();   // grupo com "Travar tudo": as filhas também ficam de fora (2026-12-14)
    iePercorrer(doc.camadas, (L, lista, i, pai) => {
        if (L.tipo === 'grupo' && (ieTravadaTudo(L) || (pai && grupoTravado.has(pai.id)))) grupoTravado.add(L.id);
        if (L.tipo === 'grupo' || L.visivel === false || (pai && pai.visivel === false) || L.tipo === 'ajuste' || L.clip) return;
        if (ieTravadaTudo(L) || (pai && grupoTravado.has(pai.id))) return;   // camada travada: o arrasto também passa por ela
        if (ieEhFundo(doc, L) || (L.travas & 4)) return;
        const B = ieRCamada(L); if (!B) return;
        if (B.x < R.x + R.w && R.x < B.x + B.w && B.y < R.y + R.h && R.y < B.y + B.h) ids.push(L.id);
    });
    doc.selIds = somar ? [...new Set([...doc.selIds, ...ids])] : ids;
    if (ids.length) doc.ativa = ids[ids.length - 1];
    ieUiCamadas?.(); ieUiProps?.();
}

function ieMoverAlvoAuto(doc, L) {
    IE.op.mover.alvo = IE.op.mover.alvo || 'camada';
    if (!L || IE.op.mover.alvo !== 'grupo') return L;
    const a = ieAchar(doc, L.id);
    // prancheta não conta como grupo: dentro dela, o grupo é o próprio item
    return a?.pai && !a.pai.prancheta ? a.pai : L;
}

function ieAlvosMover(doc) {
    const sel = ieSelecionadas(doc);
    const out = new Set();
    const add = L => { if (L.tipo === 'grupo') { out.add(L); L.filhos.forEach(add); } else out.add(L); };
    sel.forEach(add);
    return [...out];
}

function ieMoverCamada(L, dx, dy) {
    if (L.c) { L.x += dx; L.y += dy; }
    if (L.vet) for (const s of L.vet.subs) for (const q of s.pts) { q.x += dx; q.y += dy; if (q.i) q.i = [q.i[0] + dx, q.i[1] + dy]; if (q.o) q.o = [q.o[0] + dx, q.o[1] + dy]; }   // camada de forma
    if (L.m) { L.m.x += dx; L.m.y += dy; }
    if (L.tf) L.tf = ieMatMul([1, 0, 0, 1, dx, dy], L.tf);
    if (L.txt) L.txt.m = ieMatMul([1, 0, 0, 1, dx, dy], L.txt.m || IE_ID);
    if (L._raster && L._raster.c !== L.c) {
        const f = L._raster.forma;
        L._raster = { ...L._raster, x: L._raster.x + dx, y: L._raster.y + dy, forma: f && { ...f, x: f.x + dx, y: f.y + dy } };
    }
}

// mover respeitando a corrente camada ↔ máscara (como no Photoshop): ligada, andam juntas; desligada (L.m.solta),
// com a máscara como alvo move só a máscara, senão só a imagem
function ieMoverPeloElo(doc, L, dx, dy) {
    const m = L.m;
    if (!m || !m.solta) { ieMoverCamada(L, dx, dy); return; }
    if (doc.mascaraAlvo && L.id === doc.ativa) { m.x += dx; m.y += dy; L.sujoM = true; }
    else { const mx = m.x, my = m.y; ieMoverCamada(L, dx, dy); m.x = mx; m.y = my; }
    ieInvalidar(L);
}

function ieDuplicarCamada(doc, L, manterNome = false) {
    const s = ieFotoCamadas([L])[0];
    const N = ieRestaurarCamadas([s])[0];
    const renova = X => {
        const doPsd = X.ref != null;
        X.id = ++doc.seq;
        X.uid = 'u' + doc.id + '_' + X.id + '_' + Math.random().toString(36).slice(2, 7);
        X.ref = null; X.sujoPx = true; X.sujoM = !!X.m;
        if (X.tipo !== 'pixel' && X.tipo !== 'grupo' && X.tipo !== 'ajuste') {
            // Objeto inteligente (do editor OU do PSD) continua objeto inteligente na cópia, com o MESMO original em c0
            // (como as instâncias do Photoshop); ao salvar no PSD a cópia vai como objeto inteligente incorporado novo
            // com esse original (_so_novo). Antes a cópia do que veio do PSD virava pixels (Alt+arrastar e Ctrl+J,
            // 2026-10-13). Texto/forma do PSD sem dados editáveis no editor ainda viram pixels.
            const textoEditor = !doPsd && X.tipo === 'texto' && (X.txt || X.texto);
            const formaEditor = !doPsd && X.tipo === 'forma' && (X.vet || X.kind === 'shape');
            if (!textoEditor && !formaEditor && !X.txt && !(X.tipo === 'inteligente' && X.c0)) { X.tipo = 'pixel'; delete X.c0; delete X.tf; delete X.texto; }
        }
        if (X.filhos) X.filhos.forEach(renova);
    };
    renova(N);
    N.nome = manterNome ? L.nome : L.nome + ' ' + ieT('cópia');
    return N;
}

// caixa dos pixels das camadas selecionadas (a mesma que a Transformação livre usa), guardada até mudarem
// caixa dos pixels de uma camada, sem os efeitos (como o Photoshop alinha e mostra os controles)
function ieCaixaCamada(L) {
    if (!L) return null;
    if (L.tipo === 'grupo') { let R = null; L.filhos.forEach(X => { if (X.visivel) R = ieRUniao(R, ieCaixaCamada(X)); }); return R; }
    if (!ieRaster0(L) || !L.c) return null;
    if (L._caixa && L._caixa.v === L._v && L._caixa.c === L.c) {   // só andou: desloca a caixa guardada
        const k = L._caixa, R = k.R;
        return R && { x: R.x + L.x - k.x, y: R.y + L.y - k.y, w: R.w, h: R.h };
    }
    const b = L.c0 ? { x: L.x, y: L.y, w: L.c.width, h: L.c.height } : ieLimites(L.c, L.x, L.y);
    L._caixa = { v: L._v, c: L.c, x: L.x, y: L.y, R: b };
    return b;
}
function ieCaixaAlvos(doc) {
    return ieSelecionadas(doc).reduce((R, L) => ieRUniao(R, ieCaixaCamada(L)), null);
}
// cursor de girar: seta curva dupla, branca com contorno preto (legível em qualquer fundo)
const IE_CURSOR_GIRAR = (() => {
    const seta = 'M6 9a8 8 0 0 1 12 0M18 9l1-4M18 9l-4-1M18 15a8 8 0 0 1-12 0M6 15l-1 4M6 15l4 1';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${seta}" stroke="#000" stroke-width="4"/><path d="${seta}" stroke="#fff" stroke-width="2"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, alias`;
})();

// alça da caixa de controles da ferramenta Mover (Mostrar controles de transformação); fora dos cantos = girar
function ieMoverAlca(doc, p) {
    if (!IE.op.mover.controles || IE.transf) return null;
    const R = ieCaixaAlvos(doc);
    if (!R) return null;
    const h = ieAlcaRet(R, p, doc);
    if (h && h !== 'dentro') return h;
    if (h === 'dentro') return null;
    const tol = 7 / doc.zoom;
    const cantos = [[R.x, R.y], [R.x + R.w, R.y], [R.x, R.y + R.h], [R.x + R.w, R.y + R.h]];
    if (cantos.some(([x, y]) => Math.hypot(p.x - x, p.y - y) <= tol * 3.5)) return 'girar';
    return null;
}

// bolinha do raio dos cantos (como no Photoshop): só retângulo básico, uma camada, sem giro
function ieRaioAlca(doc) {
    if (!IE.op.mover.controles || IE.transf || IE.semExtras) return null;
    const sel = ieSelecionadas(doc);
    const L = sel.length === 1 ? sel[0] : null;
    if (!L || L.tipo !== 'forma' || !L.vet || !L.vet.bas || L.vet.bas.tipo !== 'ret' || !(L.vet.subs && L.vet.subs.length === 1)) return null;
    const R = ieCaixaCamada(L);
    if (!R || R.w < 8 || R.h < 8) return null;
    const bas = L.vet.bas, off = 22 / doc.zoom, max = Math.min(R.w, R.h) / 2;
    const rs = (bas.raios || [bas.raio || 0, bas.raio || 0, bas.raio || 0, bas.raio || 0]).map(v => Math.min(v || 0, max));
    // 4 cantos (tl, tr, br, bl): a bolinha fica na borda de cima/baixo, a (raio + off) do canto, e off para dentro
    const alcas = [[0, 0, 1, 1], [1, 0, -1, 1], [1, 1, -1, -1], [0, 1, 1, -1]].map(([cx, cy, sx, sy], i) => {
        const X = R.x + cx * R.w, Y = R.y + cy * R.h;
        return { i, cx: X, cy: Y, sx, x: X + sx * (rs[i] + off), y: Y + sy * off };
    });
    return { L, R, off, max, rs, alcas };
}
function ieRaioAcha(ra, p, doc) {
    if (!ra) return null;
    return ra.alcas.find(a => Math.hypot(p.x - a.x, p.y - a.y) <= 8 / doc.zoom) || null;
}
function ieRaioBola(ctx, doc, a) {
    const q = ieDocTela(a.x, a.y, doc);
    const ativa = IE.mov && IE.mov.raio ? IE.mov.alca.i === a.i : IE._raioHover === a.i;
    ctx.save(); ctx.fillStyle = ativa ? '#4aa3ff' : '#fff'; ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ativa ? '#fff' : '#4aa3ff'; ctx.beginPath(); ctx.arc(q.x, q.y, 1.7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
const IE_MOVER = {
    nome: 'Mover', tecla: 'V', icone: 'pointer',
    cursor() {
        const doc = IE.doc;
        const ra = doc && IE.mouse && !IE.mov ? ieRaioAlca(doc) : null;
        if (ieRaioAcha(ra, IE.mouse, doc)) return 'default';
        const h = doc && IE.mouse && !IE.mov ? ieMoverAlca(doc, IE.mouse) : null;
        if (!h) return 'default';
        if (h === 'girar') return IE_CURSOR_GIRAR;
        return ['tl', 'br'].includes(h) ? 'nwse-resize' : ['tr', 'bl'].includes(h) ? 'nesw-resize' : ['t', 'b'].includes(h) ? 'ns-resize' : 'ew-resize';
    },
    down(p, ev, doc) {
        const ra = ieRaioAlca(doc);
        const al = ieRaioAcha(ra, p, doc);
        if (al) {
            ieGravavel?.(ra.L);
            IE.mov = { raio: ra, alca: al, so: !!ev.altKey };   // Alt: só esse canto; sem Alt: os quatro
            return;
        }
        // alça da caixa: entra na Transformação livre já arrastando (Enter aplica, Esc cancela)
        const alca = ieMoverAlca(doc, p);
        if (alca) {
            ieTransfIniciar();
            if (IE.transf) {
                const t = IE.transf;
                t.doMover = true;   // veio das alças do Mover: clicar longe aplica e volta ao Mover
                t.arr = { h: alca, p0: p, s: { cx: t.cx, cy: t.cy, sx: t.sx, sy: t.sy, rot: t.rot } };
                IE.mov = { transf: true };
                return;
            }
        }
        const auto = IE.op.mover.auto !== ev.ctrlKey;
        let alternar = null;   // Shift+clique num já selecionado: sai da seleção só se NÃO arrastar (Shift+arrastar = linha reta)
        if (auto) {
            const L = ieAlvoNoPonto(doc, p);
            // seleção por arrasto (como no Photoshop): começando no vazio ou num FUNDO que não está selecionado,
            // desenha um retângulo e seleciona as camadas que ele toca (Shift soma). Ctrl+arrastar move o fundo.
            if ((!L || (ieEhFundo(doc, L) && !doc.selIds.includes(L.id))) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
                IE.mov = { caixa: { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, somar: ev.shiftKey, alvoClique: L || null };   // clique sem arrastar seleciona o fundo
                return;
            }
            const alvo = ieMoverAlvoAuto(doc, L);
            if (alvo && ev.shiftKey && doc.selIds.includes(alvo.id)) alternar = alvo.id;
            else if (alvo && !(doc.selIds.length > 1 && doc.selIds.includes(alvo.id))) ieAtivar(alvo.id, doc, { somar: ev.shiftKey });
            else if (!alvo && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
                ieLimparCamadas(doc);
                return;
            }
        }
        let alvos = ieAlvosMover(doc);
        if (!alvos.length) return;
        if (alvos.some(L => L.travas & 4 || L.travas & 0x80000000)) { ieToast(ieT('Camada com posição travada')); return; }
        // Alt+arrastar: duplica antes de mover
        if (ev.altKey) {
            const sel = ieSelecionadas(doc);
            const novas = sel.map(L => { const N = ieDuplicarCamada(doc, L); const a = ieAchar(doc, L.id); a.lista.splice(a.i + 1, 0, N); return N; });
            doc.selIds = novas.map(N => N.id);
            doc.ativa = novas[novas.length - 1]?.id ?? doc.ativa;
            alvos = ieAlvosMover(doc);
            ieUiCamadas?.();
        }
        const L = ieAtiva(doc);
        const flutuar = doc.sel && alvos.length === 1 && L && L.tipo === 'pixel' && L.c && !doc.mascaraAlvo;
        IE.mov = { p0: p, dx: 0, dy: 0, alvos, R: alvos.reduce((R, X) => ieRUniao(R, ieRCamada(X)), null), dup: ev.altKey, B: ieCaixaAlvos(doc), alternar };
        if (flutuar) {
            ieGravavel(L);
            const R = ieRPlano(L);
            const s = ieSelRegiao(doc, R);
            const f = ieClonar(L.c), fx = ieCtx(f);
            fx.globalCompositeOperation = 'destination-in';
            fx.drawImage(s, 0, 0);
            const buraco = ieClonar(L.c), bx = ieCtx(buraco);
            bx.globalCompositeOperation = 'destination-out';
            bx.drawImage(s, 0, 0);
            IE.mov.flut = { L, f, fx0: L.x, fy0: L.y, buraco, bx0: L.x, by0: L.y, sel0: doc.sel };
        }
    },
    move(p, ev, doc) {
        const m = IE.mov;
        if (!m) return;
        if (m.caixa) { m.caixa.x1 = p.x; m.caixa.y1 = p.y; ieDesenharSobre(); return; }
        if (m.raio) {
            const ra = m.raio, al = m.alca, bas = ra.L.vet.bas;
            const r = Math.round(Math.max(0, Math.min(ra.max, (p.x - al.cx) * al.sx - ra.off)));
            const solo = !!ev.altKey, atual = bas.raios || [bas.raio || 0, bas.raio || 0, bas.raio || 0, bas.raio || 0];
            const novo = solo ? atual.map((v, k) => k === al.i ? r : v) : [r, r, r, r];
            if (novo.every((v, k) => v === Math.min(atual[k] || 0, ra.max))) return;
            bas.raios = novo; bas.raio = novo.every(v => v === novo[0]) ? novo[0] : Math.max(...novo); m.mudou = true;
            if (novo.every(v => v === novo[0])) delete bas.raios;
            const novas = ieFormaBasicaSubs(bas, { x: ra.R.x, y: ra.R.y, w: ra.R.w, h: ra.R.h });
            if (novas) { ra.L.vet.subs = novas; ieFormaRender(ra.L, doc); ieAgendar(ra.R, doc); ra.rs = novo; for (const q of ra.alcas) { q.x = q.cx + q.sx * (novo[q.i] + ra.off); } ieDesenharSobre(); }
            return;
        }
        if (m.transf) { IE_TRANSF.move(p, ev, doc); return; }
        let dx = Math.round(p.x - m.p0.x), dy = Math.round(p.y - m.p0.y);
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (m.B && typeof ieAjustarDelta === 'function' && !ev.ctrlKey) {   // Exibir > Ajustar (Ctrl segura o encaixe, como no Photoshop)
            const ids = []; for (const X of m.alvos) iePercorrer([X], Y => { ids.push(Y.id); });
            const a = ieAjustarDelta({ x: m.B.x + dx, y: m.B.y + dy, w: m.B.w, h: m.B.h }, { camadas: ids }, doc);
            if (!(ev.shiftKey && Math.abs(dx) <= Math.abs(dy))) dx += Math.round(a.dx);
            if (!(ev.shiftKey && Math.abs(dx) > Math.abs(dy))) dy += Math.round(a.dy);
        }
        if (m.B && typeof ieGICalc === 'function') {   // guias inteligentes: alinhamento e vão igual
            const ids = []; for (const X of m.alvos) iePercorrer([X], Y => { ids.push(Y.id); });
            const tinha = IE._gi;
            IE._gi = ieGICalc(doc, { x: m.B.x + dx, y: m.B.y + dy, w: m.B.w, h: m.B.h }, ids);
            if (tinha || IE._gi) ieDesenharSobre();
        }
        const ddx = dx - m.dx, ddy = dy - m.dy;
        if (!ddx && !ddy) return;
        m.dx = dx; m.dy = dy;
        if (m.flut) {
            const f = m.flut, L = f.L;
            const nx = f.fx0 + dx, ny = f.fy0 + dy;
            const R = ieRUniao({ x: f.bx0, y: f.by0, w: f.buraco.width, h: f.buraco.height }, { x: nx, y: ny, w: f.f.width, h: f.f.height });
            const c = ieCanvas(R.w, R.h), x = ieCtx(c);
            x.drawImage(f.buraco, f.bx0 - R.x, f.by0 - R.y);
            x.drawImage(f.f, nx - R.x, ny - R.y);
            L.c = c; L.x = R.x; L.y = R.y;
            ieInvalidar(L);
            doc._selDx = dx; doc._selDy = dy;
            ieAgendar(ieRUniao(m.R, R), doc);
            return;
        }
        for (const L of m.alvos) ieMoverPeloElo(doc, L, ddx, ddy);
        const R = m.alvos.reduce((R, X) => ieRUniao(R, ieRCamada(X)), null);
        // só onde a camada estava no quadro anterior + onde está agora (antes entrava também o lugar do começo do
        // arraste: a região crescia com a distância e cada quadro ficava mais lento)
        ieAgendar(ieRUniao(R, m.Rult || m.R), doc);
        m.Rult = R;
        ieUiPropsPos?.();
    },
    up(p, ev, doc) {
        const m = IE.mov;
        IE.mov = null; IE._cong = null;   // solta o que o arraste rápido guardou
        if (IE._gi) { IE._gi = null; ieDesenharSobre(); }
        if (!m) return;
        if (m.caixa) { ieSelecionarPorCaixa(doc, m.caixa, m.somar, m.alvoClique); ieDesenharSobre(); return; }
        if (m.raio) { if (m.mudou) { m.raio.L.sujoPx = true; ieHist(ieT('Raio dos cantos')); } ieDesenharSobre(); return; }
        if (m.alternar != null && !m.dx && !m.dy) {   // Shift+clique sem arrastar num já selecionado: sai da seleção
            doc.selIds = doc.selIds.filter(i => i !== m.alternar);
            doc.ativa = doc.selIds.length ? doc.selIds[doc.selIds.length - 1] : null;
            ieUiCamadas?.(); ieUiProps?.(); ieDesenharSobre();
            return;
        }
        if (m.transf) { IE_TRANSF.up(p, ev, doc); return; }
        if (m.flut) {
            doc._selDx = doc._selDy = 0;
            if (m.dx || m.dy) {
                const c = ieSelNova(doc);
                ieCtx(c).drawImage(m.flut.sel0.c, m.dx, m.dy);
                ieSelDefinir(doc, c, m.flut.sel0.forma ? { ...m.flut.sel0.forma, x: m.flut.sel0.forma.x + m.dx, y: m.flut.sel0.forma.y + m.dy } : null);
                m.flut.L.sujoPx = true;
                ieHist(ieT('Mover seleção'));
            }
            return;
        }
        if (m.dx || m.dy || m.dup) {
            m.alvos.forEach(L => { if (L.c && !L.c0) L.sujoPx = L.sujoPx || false; L.movido = true; });
            ieHist(ieT(m.dup ? 'Duplicar e mover' : 'Mover'));
            ieUiCamadas?.();
        }
    },
    // Ctrl parado sobre outro objeto: distâncias até ele (guias inteligentes do Photoshop)
    hover(p, ev, doc) {
        const antes = IE._giHover, raioAntes = IE._raioHover;
        const al = !IE.mov && ieRaioAcha(ieRaioAlca(doc), p, doc);
        IE._raioHover = al ? al.i : null;
        IE._giHover = (ev.ctrlKey || ev.metaKey) && !IE.mov && typeof ieGIMedirAte === 'function' && ieGuiasIntLigadas() ? ieGIMedirAte(doc, p) : null;
        if (antes || IE._giHover || raioAntes !== IE._raioHover) ieDesenharSobre();
    },
    dbl(p, ev, doc) {
        const L = (typeof ieTextoNoPonto === 'function' && ieTextoNoPonto(doc, p)) || ieCamadaNoPonto(doc, p.x, p.y);
        if (L && L.tipo === 'forma' && L.vet) { ieFormaCorEditar(doc, L, ieAncoraNoMouse(ev)); return; }
        if (L && (L.txt || L.texto)) {
            ieEscolherFerr('texto');
            ieTextoEditar(L, false, p);
        }
    },
    sobre(ctx, doc) {
        const cx = IE.mov && IE.mov.caixa;
        if (cx) {   // retângulo da seleção por arrasto
            const a = ieDocTela(Math.min(cx.x0, cx.x1), Math.min(cx.y0, cx.y1), doc), w = Math.abs(cx.x1 - cx.x0) * doc.zoom, h = Math.abs(cx.y1 - cx.y0) * doc.zoom;
            ctx.save(); ctx.fillStyle = 'rgba(74,163,255,.12)'; ctx.fillRect(a.x, a.y, w, h);
            ctx.strokeStyle = '#4aa3ff'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.round(w), Math.round(h)); ctx.restore();
            return;
        }
        if (IE.mov && IE.mov.raio) { const ra = ieRaioAlca(doc); if (ra) ra.alcas.forEach(a => ieRaioBola(ctx, doc, a)); return; }
        if (!IE.op.mover.controles || IE.transf || IE.mov || IE.semExtras) return;
        const R = ieCaixaAlvos(doc);
        if (!R) return;
        const a = ieDocTela(R.x, R.y, doc), w = R.w * doc.zoom, h = R.h * doc.zoom;
        ctx.save();
        ctx.strokeStyle = '#4aa3ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.round(w), Math.round(h));
        ctx.restore();
        ieAlcasDesenhar(ctx, [[a.x, a.y], [a.x + w / 2, a.y], [a.x + w, a.y], [a.x + w, a.y + h / 2], [a.x + w, a.y + h], [a.x + w / 2, a.y + h], [a.x, a.y + h], [a.x, a.y + h / 2]]);
        const ra = ieRaioAlca(doc);
        if (ra) ra.alcas.forEach(a => ieRaioBola(ctx, doc, a));
    },
};

// ─────────────────────────── letreiro (retângulo/elipse) ───────────────────────────
function ieRetArrasto(p0, p, ev, quadrado) {
    let x0 = p0.x, y0 = p0.y, w = p.x - p0.x, h = p.y - p0.y;
    if (quadrado) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
    if (ev.altKey && IE.arr && IE.arr.op === 'nova') { x0 -= w; y0 -= h; w *= 2; h *= 2; }
    let x = Math.min(x0, x0 + w), y = Math.min(y0, y0 + h);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.abs(w)), h: Math.round(Math.abs(h)) };
}

const IE_LETREIRO = {
    nome: 'Letreiro', tecla: 'M', icone: 'marquee', cursor: ev => ieCursorSel('cruz', ev),
    down(p, ev, doc) {
        const op = ieOpSel(ev);
        if (op === 'nova' && doc.sel && ieSelDentro(doc, p)) { IE.arr = { moverSel: true, p0: p, dx: 0, dy: 0 }; return; }
        IE.arr = { p0: { x: Math.round(p.x), y: Math.round(p.y) }, p, op, ev };
    },
    move(p, ev, doc) {
        const a = IE.arr; if (!a) return;
        if (a.moverSel) { a.dx = Math.round(p.x - a.p0.x); a.dy = Math.round(p.y - a.p0.y); doc._selDx = a.dx; doc._selDy = a.dy; ieDesenharSobre(); return; }
        a.p = p; a.r = ieRetArrasto(a.p0, p, ev, ev.shiftKey && a.op === 'nova'); ieDesenharSobre();
    },
    up(p, ev, doc) {
        const a = IE.arr; IE.arr = null;
        if (!a) return;
        if (a.moverSel) { doc._selDx = doc._selDy = 0; ieSelDeslocar(doc, a.dx, a.dy); return; }
        const r = a.r;
        if (!r || r.w < 1 || r.h < 1) { if (a.op === 'nova' && doc.sel) ieSelNada(); return; }
        const eli = IE.op.letreiro.forma === 'eli';
        ieSelAplicar(doc, x => {
            if (eli) { x.beginPath(); x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); x.fill(); }
            else x.fillRect(r.x, r.y, r.w, r.h);
        }, a.op, { t: eli ? 'eli' : 'ret', ...r }, IE.op.letreiro.suav);
        ieHist(ieT(eli ? 'Letreiro elíptico' : 'Letreiro retangular'));
    },
    sobre(ctx, doc) {
        const a = IE.arr;
        if (!a || !a.r) return;
        const s = ieDocTela(a.r.x, a.r.y, doc), w = a.r.w * doc.zoom, h = a.r.h * doc.zoom;
        ctx.save();
        ctx.lineWidth = 1;
        for (const [cor, dash] of [['#fff', []], ['#000', [4, 4]]]) {
            ctx.strokeStyle = cor; ctx.setLineDash(dash);
            ctx.beginPath();
            if (IE.op.letreiro.forma === 'eli') ctx.ellipse(s.x + w / 2, s.y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
            else ctx.rect(Math.round(s.x) + 0.5, Math.round(s.y) + 0.5, Math.round(w), Math.round(h));
            ctx.stroke();
        }
        ctx.restore();
    },
};

function ieSelDentro(doc, p) {
    if (!doc.sel || p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return false;
    return ieCtx(doc.sel.c).getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data[3] >= 128;
}
function ieSelDeslocar(doc, dx, dy) {
    if (!doc.sel || (!dx && !dy)) return;
    const c = ieSelNova(doc);
    ieCtx(c).drawImage(doc.sel.c, dx, dy);
    const f = doc.sel.forma;
    ieSelDefinir(doc, c, f ? { ...f, x: f.x + dx, y: f.y + dy } : null);
    ieHist(ieT('Mover seleção'));
}

// ─────────────────────────── laço ───────────────────────────
const IE_LACO = {
    nome: 'Laço', tecla: 'L', icone: 'lasso', cursor: ev => ieCursorSel('laco', ev),
    down(p, ev, doc) {
        const poli = !!(this && this.poligonal);   // Laço = livre (arrastar); Laço poligonal = clicar os pontos
        if (poli) {
            if (!IE.laco) IE.laco = { pts: [], op: ieOpSel(ev), poli: true };
            const l = IE.laco, q = l.pts[0];
            if (q && l.pts.length > 2 && Math.hypot((q.x - p.x) * doc.zoom, (q.y - p.y) * doc.zoom) < 8) return ieLacoFechar(doc);
            l.pts.push({ x: p.x, y: p.y });
            ieDesenharSobre();
            return;
        }
        IE.laco = { pts: [{ x: p.x, y: p.y }], op: ieOpSel(ev) };
    },
    move(p) { const l = IE.laco; if (l && !l.poli) { l.pts.push({ x: p.x, y: p.y }); ieDesenharSobre(); } },
    hover() { if (IE.laco && IE.laco.poli) ieDesenharSobre(); },
    up(p, ev, doc) { const l = IE.laco; if (l && !l.poli) ieLacoFechar(doc); },
    dbl(p, ev, doc) { if (IE.laco && IE.laco.poli) ieLacoFechar(doc); },
    sobre(ctx, doc) {
        const l = IE.laco;
        if (!l || !l.pts.length) return;
        ctx.save();
        ctx.lineWidth = 1;
        const pts = l.poli && IE.mouse ? [...l.pts, IE.mouse] : l.pts;
        for (const [cor, dash] of [['#fff', []], ['#000', [4, 4]]]) {
            ctx.strokeStyle = cor; ctx.setLineDash(dash);
            ctx.beginPath();
            pts.forEach((q, i) => { const s = ieDocTela(q.x, q.y, doc); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
            ctx.stroke();
        }
        ctx.restore();
    },
};
function ieLacoFechar(doc) {
    const l = IE.laco;
    IE.laco = null;
    if (!l || l.pts.length < 3) { ieDesenharSobre(); return; }
    ieSelAplicar(doc, x => {
        x.beginPath();
        l.pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y)));
        x.closePath();
        x.fill();
    }, l.op, null, IE.op.laco.suav);
    ieHist(ieT(l.poli ? 'Laço poligonal' : 'Laço'));
}

// ─────────────────────────── varinha mágica ───────────────────────────
const IE_VARINHA = {
    nome: 'Varinha mágica', tecla: 'W', icone: 'wand', cursor: ev => ieCursorSel('varinha', ev),
    down(p, ev, doc) {
        const o = IE.op.varinha;
        const img = ieAmostra(doc, o.todas, ieAtiva(doc));
        const reg = ieRegiao(img, p.x, p.y, o.tol, o.contiguo);
        const c = ieRegiaoCanvas(reg, doc.w, doc.h);
        ieSelAplicar(doc, x => x.drawImage(c, 0, 0), ieOpSel(ev));
        ieHist(ieT('Varinha mágica'));
    },
};

// ─────────────────────────── conta-gotas ───────────────────────────
function ieAmostrarCor(doc, p, todas) {
    if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return null;
    let d;
    if (todas) d = ieCtx(doc.comp).getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
    else {
        const L = ieAtiva(doc), r = L && ieRasterTudo(L);
        if (!r) return null;
        d = ieCtx(r.c).getImageData(Math.floor(p.x - r.x), Math.floor(p.y - r.y), 1, 1).data;
    }
    if (!d[3]) return null;
    return ieRgbHex(d[0], d[1], d[2]);
}
const IE_CONTAGOTAS = {
    nome: 'Conta-gotas', tecla: 'I', icone: 'dropper', cursor: () => ieCursorContagotas(),
    down(p, ev, doc) { this.move(p, ev, doc); },
    move(p, ev, doc) {
        if (!IE.ponteiro) return;
        const c = ieAmostrarCor(doc, p, IE.op.contagotas.todas);
        if (c) { IE.cor[IE.ferrTemp === 'contagotas' ? 0 : ev.altKey ? 1 : (IE.corAlvo || 0)] = c; ieUiCores?.(); IE._gotaCor = c; }
    },
    // ao soltar: a cor pega vai também para a forma básica ou o texto selecionado (uma entrada no histórico só)
    up(p, ev) {
        const c = IE._gotaCor; IE._gotaCor = null;
        if (c && IE.ferr === 'contagotas' && IE.ferrTemp !== 'contagotas' && !(ev && ev.altKey) && typeof ieAmostraNasCamadas === 'function') ieAmostraNasCamadas(c);
    },
};

// ─────────────────────────── pincel, borracha, carimbo ───────────────────────────
const iePintor = (tipo, nome, tecla, icone) => ({
    nome, tecla, icone, cursorPincel: true,
    cursor: () => (IE.op[tipo].tam * (IE.doc?.zoom || 1) >= 6 ? 'none' : 'crosshair'),
    down(p, ev, doc) { ieTracoIniciar(p, ev, doc, tipo); },
    move(p) { ieTracoPara(p); },
    up() { ieTracoFim(); },
    // Alt + botão direito arrastando para os lados: tamanho (como no Photoshop); o círculo fica parado onde clicou
    rightDown(p, ev) {
        IE._pincelAjuste = null;
        if (ev.altKey) {
            IE._pincelAjuste = { x0: ev.clientX, tam0: IE.op[tipo].tam, y0: ev.clientY, dur0: IE.op[tipo].dureza, p0: IE.mouse || p };
            return;
        }
        if (typeof iePincelPopup === 'function') iePincelPopup(ev);
    },
    rightMove(p, ev) {
        const a = IE._pincelAjuste;
        if (!a) return;
        IE.mouse = a.p0;
        IE.op[tipo].tam = Math.round(ieClamp(a.tam0 + (ev.clientX - a.x0) / (IE.doc?.zoom || 1), 1, 2500));
        if (a.dur0 != null) a.dur = IE.op[tipo].dureza = Math.round(ieClamp(a.dur0 + (a.y0 - ev.clientY) / 2, 0, 100));   // para cima = mais duro; para baixo = macio
        ieOpcoesRender?.();
        ieDesenharSobre();
    },
    rightUp() { IE._pincelAjuste = null; },
    sobre(ctx, doc) {
        ieCursorPincel(ctx, doc, IE.op[tipo].tam);
        if (tipo === 'carimbo' && IE.carimboFonte && IE.mouse) {
            const off = IE.carimboOff && IE_TRACO ? IE.carimboOff : null;
            const q = off ? { x: IE.mouse.x + off.x, y: IE.mouse.y + off.y } : IE.carimboFonte;
            const s = ieDocTela(q.x, q.y, doc);
            ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(s.x - 7, s.y); ctx.lineTo(s.x + 7, s.y); ctx.moveTo(s.x, s.y - 7); ctx.lineTo(s.x, s.y + 7); ctx.stroke();
            ctx.restore();
        }
    },
});

// ─────────────────────────── balde de tinta ───────────────────────────
const IE_BALDE = {
    nome: 'Balde de tinta', tecla: 'G', icone: 'bucket', cursor: 'crosshair',
    down(p, ev, doc) {
        const L = ieAtiva(doc);
        if (!ieChecarPintavel(L, 'pintar')) return;
        if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return;
        const o = IE.op.balde;
        const img = ieAmostra(doc, o.todas, doc.mascaraAlvo ? null : L);
        const reg = ieRegiao(img, p.x, p.y, o.tol, o.contiguo);
        const cob = ieRegiaoCanvas(reg, doc.w, doc.h);
        iePintarCobertura(doc, L, cob, ieRDoc(doc), 'Balde de tinta', { opac: o.opac / 100 });
    },
};

// ─────────────────────────── borracha mágica e borracha de plano de fundo (como no Photoshop) ───────────────────────────
// Diferença de cor (a mesma régua do Balde/Varinha: o maior desvio entre os canais) → quanto apagar: até a tolerância
// apaga tudo; numa faixa de mais 50% da tolerância apaga em degradê (borda sem serrilhado e sem auréola da cor do fundo)
function ieApagarCor(dif, tol, suave) {
    if (dif <= tol) return 1;
    if (!suave) return 0;
    const faixa = Math.max(4, tol * 0.5);
    return dif >= tol + faixa ? 0 : 1 - (dif - tol) / faixa;
}

// Borracha mágica: um clique apaga a cor clicada (contígua ou em toda a camada)
const IE_BORRACHA_MAGICA = {
    nome: 'Borracha mágica', tecla: 'E', icone: 'eraser', cursor: 'crosshair',
    down(p, ev, doc) {
        const L = ieAtiva(doc);
        if (!ieChecarPintavel(L, 'apagar')) return;
        if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return;
        const o = IE.op.borrachaMagica;
        const img = ieAmostra(doc, o.todas, L), d = img.data, W = img.width, H = img.height, N = W * H;
        const m = ieBMagicaMascara(d, W, H, p.x, p.y, o);
        const opac = o.opac / 100, alvo = ieModPinturaAlvo(doc, L);
        // caminho preciso: apaga direto na camada e tira a cor do fundo que ficou misturada na borda (sem auréola)
        if (alvo === 'c' && L.c && !doc.sel) {
            const g = ieGravavel(L), Rantes = ieRCamada(L), lw = g.c.width, lh = g.c.height, ox = g.x || 0, oy = g.y || 0;
            const ctx = ieCtx(g.c), li = ctx.getImageData(0, 0, lw, lh), ld = li.data, [r0, g0, b0] = m.cor;
            let mudou = false;
            for (let y = 0; y < lh; y++) {
                const dy = y + oy;
                if (dy < 0 || dy >= H) continue;
                for (let x = 0; x < lw; x++) {
                    const dx = x + ox;
                    if (dx < 0 || dx >= W) continue;
                    const a = m.a[dy * W + dx] * opac;
                    if (a <= 0) continue;
                    const k = (y * lw + x) * 4;
                    if (!ld[k + 3]) continue;
                    mudou = true;
                    if (a >= 0.999) { ld[k + 3] = 0; continue; }
                    const fica = 1 - a;
                    if (o.suave && m.a[dy * W + dx] < 1) {   // descontamina: C = fica·F + a·fundo → F
                        ld[k] = ieClamp(Math.round((ld[k] - a * r0) / fica), 0, 255);
                        ld[k + 1] = ieClamp(Math.round((ld[k + 1] - a * g0) / fica), 0, 255);
                        ld[k + 2] = ieClamp(Math.round((ld[k + 2] - a * b0) / fica), 0, 255);
                    }
                    ld[k + 3] = Math.round(ld[k + 3] * fica);
                }
            }
            if (!mudou) return;
            ctx.putImageData(li, 0, 0);
            L.sujoPx = true;
            ieCamadaMudou(L, Rantes);
            ieHist(ieT('Borracha mágica'));
            return;
        }
        const cob = ieCanvas(W, H), cx = ieCtx(cob), ci = cx.createImageData(W, H), c = ci.data;
        for (let i = 0; i < N; i++) { const a = m.a[i]; if (a > 0) { const k = i * 4; c[k] = c[k + 1] = c[k + 2] = 255; c[k + 3] = Math.round(a * 255); } }
        cx.putImageData(ci, 0, 0);
        iePintarCobertura(doc, L, cob, ieRDoc(doc), 'Borracha mágica', { opac, borracha: true });
    },
};

// Máscara da borracha mágica (0..1 por pixel): cor de referência = média 3×3 do clique (ignora ruído/JPEG); distância
// perceptual (redmean, escala 0..255) em vez do maior canal; preenchimento até tol + faixa suave; depois a borda
// ganha um anti-serrilhado de 1 px (desfoque só na fronteira) e os furinhos isolados do ruído são fechados.
function ieBMagicaMascara(d, W, H, px, py, o) {
    const N = W * H, X = Math.floor(px), Y = Math.floor(py);
    let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
    for (let y = Math.max(0, Y - 1); y <= Math.min(H - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(W - 1, X + 1); x++) {
        const k = (y * W + x) * 4; sr += d[k]; sg += d[k + 1]; sb += d[k + 2]; sa += d[k + 3]; n++;
    }
    const r0 = sr / n, g0 = sg / n, b0 = sb / n, a0 = sa / n;
    const tol = o.tol, faixa = o.suave ? Math.max(6, tol * 0.6) : 0, tolMax = tol + faixa;
    const dist = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const k = i * 4;
        if (a0 < 8) { dist[i] = d[k + 3]; continue; }   // clicou no vazio: régua é a transparência
        const dr = d[k] - r0, dg = d[k + 1] - g0, db = d[k + 2] - b0, rm = (d[k] + r0) / 2;
        dist[i] = Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3 + Math.abs(d[k + 3] - a0) * 0.5;
    }
    let a = new Float32Array(N);
    const val = v => v <= tol ? 1 : (v >= tolMax ? 0 : 1 - (v - tol) / faixa);
    if (o.contiguo) {
        const vis = new Uint8Array(N), pilha = [Y * W + X];
        if (X < 0 || Y < 0 || X >= W || Y >= H) return { a, cor: [r0, g0, b0] };
        vis[pilha[0]] = 1;
        while (pilha.length) {
            const i = pilha.pop(), v = dist[i];
            if (v >= tolMax) continue;
            a[i] = val(v);
            if (v > tol) continue;   // a faixa suave entra, mas não espalha (não vaza para dentro do objeto)
            const x = i % W;
            if (x > 0 && !vis[i - 1]) { vis[i - 1] = 1; pilha.push(i - 1); }
            if (x < W - 1 && !vis[i + 1]) { vis[i + 1] = 1; pilha.push(i + 1); }
            if (i >= W && !vis[i - W]) { vis[i - W] = 1; pilha.push(i - W); }
            if (i < N - W && !vis[i + W]) { vis[i + W] = 1; pilha.push(i + W); }
        }
    } else for (let i = 0; i < N; i++) if (dist[i] < tolMax) a[i] = val(dist[i]);
    if (!o.suave) { for (let i = 0; i < N; i++) a[i] = a[i] >= 0.5 ? 1 : 0; return { a, cor: [r0, g0, b0] }; }
    // fecha pontinhos de ruído: pixel não apagado cercado (≥7 de 8) por apagado vira apagado, e o inverso
    const b = new Float32Array(a);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        let s = 0;
        for (let j = -1; j <= 1; j++) for (let q = -1; q <= 1; q++) if (j || q) s += a[i + j * W + q] > 0.5 ? 1 : 0;
        if (a[i] <= 0.5 && s >= 7) b[i] = 1; else if (a[i] > 0.5 && s <= 1) b[i] = 0;
    }
    a = b;
    // anti-serrilhado: só onde há fronteira, troca pelo desfoque 3×3 ponderado (tenda) — miolo continua 0 ou 1
    const out = new Float32Array(a);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, v = a[i];
        const mn = Math.min(v, a[i - 1], a[i + 1], a[i - W], a[i + W]), mx = Math.max(v, a[i - 1], a[i + 1], a[i - W], a[i + W]);
        if (mx - mn < 0.02) continue;
        const s = 4 * v + 2 * (a[i - 1] + a[i + 1] + a[i - W] + a[i + W]) + a[i - W - 1] + a[i - W + 1] + a[i + W - 1] + a[i + W + 1];
        out[i] = Math.max(v * 0.5, s / 16);   // não "devolve" fundo já apagado com força
    }
    return { a: out, cor: [r0, g0, b0] };
}

// Borracha de plano de fundo: pincel que só apaga a cor que está debaixo da mira (amostra contínua ou só no clique),
// com tolerância; "proteger a cor de frente" deixa intacta a cor escolhida (ex.: o cabelo). O tamanho grande pega a
// imagem inteira de uma vez, como no Photoshop.
const IE_BORRACHA_FUNDO = {
    nome: 'Borracha de plano de fundo', tecla: 'E', icone: 'eraser', cursorPincel: true,
    cursor: () => 'none',
    down(p, ev, doc) {
        const L = ieAtiva(doc);
        if (!ieChecarPintavel(L, 'apagar') || !L.c) return;
        ieGravavel(L);
        IE.bfundo = { L, Rantes: ieRCamada(L), amostra: null, ult: null };
        IE_BORRACHA_FUNDO.dab(p, doc);
    },
    // Alt + botão direito arrastando: tamanho, igual ao pincel
    rightDown(p, ev) { IE._pincelAjuste = ev.altKey ? { x0: ev.clientX, tam0: IE.op.borrachaFundo.tam, p0: IE.mouse || p } : null; },
    rightMove(p, ev) {
        const a = IE._pincelAjuste;
        if (!a) return;
        IE.mouse = a.p0;
        IE.op.borrachaFundo.tam = Math.round(ieClamp(a.tam0 + (ev.clientX - a.x0) / (IE.doc?.zoom || 1), 1, 2500));
        ieOpcoesRender?.();
        ieDesenharSobre();
    },
    rightUp() { IE._pincelAjuste = null; },
    move(p, ev, doc) {
        const b = IE.bfundo;
        if (!b) return;
        const o = IE.op.borrachaFundo, passo = Math.max(1, o.tam * 0.25), u = b.ult;
        const dist = Math.hypot(p.x - u.x, p.y - u.y), n = Math.ceil(dist / passo);
        for (let k = 1; k <= n; k++) IE_BORRACHA_FUNDO.dab({ x: u.x + (p.x - u.x) * k / n, y: u.y + (p.y - u.y) * k / n }, doc);
    },
    up(p, ev, doc) {
        const b = IE.bfundo; IE.bfundo = null;
        if (!b) return;
        b.L.sujoPx = true;
        ieCamadaMudou(b.L, b.Rantes);
        ieHist(ieT('Borracha de plano de fundo'));
    },
    dab(p, doc) {
        const b = IE.bfundo, L = b.L, o = IE.op.borrachaFundo, R = o.tam / 2;
        b.ult = { x: p.x, y: p.y };
        const lx = Math.floor(p.x - L.x), ly = Math.floor(p.y - L.y);
        const x0 = Math.max(0, Math.floor(lx - R)), y0 = Math.max(0, Math.floor(ly - R));
        const x1 = Math.min(L.c.width, Math.ceil(lx + R)), y1 = Math.min(L.c.height, Math.ceil(ly + R));
        if (x1 <= x0 || y1 <= y0) return;
        const ctx = ieCtx(L.c), img = ctx.getImageData(x0, y0, x1 - x0, y1 - y0), d = img.data, w = x1 - x0;
        // amostra: a cor debaixo da mira (contínua) ou a do primeiro clique (uma vez)
        if (!b.amostra || o.amostra === 'continuo') {
            const mx = Math.min(x1 - 1, Math.max(x0, lx)) - x0, my = Math.min(y1 - 1, Math.max(y0, ly)) - y0, k = (my * w + mx) * 4;
            if (d[k + 3] === 0 && b.amostra) { /* mira em área já apagada: mantém a amostra */ }
            else b.amostra = [d[k], d[k + 1], d[k + 2]];
        }
        const [r0, g0, b0] = b.amostra, prot = o.proteger ? ieHexRgb(IE.cor[0]) : null;
        const reg = o.limites === 'contiguo' ? ieRegiao(img, Math.min(w - 1, Math.max(0, lx - x0)), Math.min(y1 - y0 - 1, Math.max(0, ly - y0)), o.tol + Math.max(4, o.tol * 0.5), true) : null;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const dx = x + 0.5 - lx, dy = y + 0.5 - ly;
            if (dx * dx + dy * dy > R * R) continue;
            const i = (y - y0) * w + (x - x0), k = i * 4;
            if (!d[k + 3] || (reg && !reg[i])) continue;
            if (prot && Math.max(Math.abs(d[k] - prot[0]), Math.abs(d[k + 1] - prot[1]), Math.abs(d[k + 2] - prot[2])) <= o.tol) continue;
            const a = ieApagarCor(Math.max(Math.abs(d[k] - r0), Math.abs(d[k + 1] - g0), Math.abs(d[k + 2] - b0)), o.tol, true);
            if (a > 0) d[k + 3] = Math.round(d[k + 3] * (1 - a));
        }
        ctx.putImageData(img, x0, y0);
        ieInvalidar(L);
        ieDesenharVista?.();
    },
    sobre(ctx, doc) {
        ieCursorPincel(ctx, doc, IE.op.borrachaFundo.tam);
        if (IE.mouse) {   // mira no centro (o ponto que dá a cor a apagar)
            const s = ieDocTela(IE.mouse.x, IE.mouse.y, doc);
            ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(s.x - 5, s.y); ctx.lineTo(s.x + 5, s.y); ctx.moveTo(s.x, s.y - 5); ctx.lineTo(s.x, s.y + 5); ctx.stroke(); ctx.restore();
        }
    },
};

// ─────────────────────────── degradê ───────────────────────────
const IE_DEGRADE = {
    nome: 'Degradê', tecla: 'G', icone: 'gradient', cursor: 'crosshair',
    down(p, ev, doc) {
        const L = ieAtiva(doc);
        if (!ieChecarPintavel(L, 'pintar')) return;
        IE.deg = { a: p, b: p };
    },
    move(p, ev) {
        if (!IE.deg) return;
        let b = p;
        if (ev.shiftKey) {
            const a = IE.deg.a, ang = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(p.x - a.x, p.y - a.y);
            b = { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d };
        }
        IE.deg.b = b;
        ieDesenharSobre();
    },
    up(p, ev, doc) {
        const g = IE.deg; IE.deg = null;
        ieDesenharSobre();
        if (!g || Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) < 1) return;
        const o = IE.op.degrade, L = ieAtiva(doc);
        const c = ieCanvas(doc.w, doc.h), x = ieCtx(c);
        let grad;
        if (o.tipo === 'radial') grad = x.createRadialGradient(g.a.x, g.a.y, 0, g.a.x, g.a.y, Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y));
        else if (o.tipo === 'refletido') grad = x.createLinearGradient(2 * g.a.x - g.b.x, 2 * g.a.y - g.b.y, g.b.x, g.b.y);
        else grad = x.createLinearGradient(g.a.x, g.a.y, g.b.x, g.b.y);
        let c1 = IE.cor[0], c2 = o.cores === 'frente-transp' ? null : IE.cor[1];
        const [r1, g1, b1] = ieHexRgb(c1), cor2 = c2 ? ieHexRgb(c2) : [r1, g1, b1];
        const stops = [[0, `rgba(${r1},${g1},${b1},1)`], [1, `rgba(${cor2[0]},${cor2[1]},${cor2[2]},${c2 ? 1 : 0})`]];
        if (o.inverter) stops.reverse().forEach(s => (s[0] = 1 - s[0]));
        if (o.tipo === 'refletido') {
            grad.addColorStop(0, stops[1][1]); grad.addColorStop(0.5, stops[0][1]); grad.addColorStop(1, stops[1][1]);
        } else stops.forEach(([t, cc]) => grad.addColorStop(t, cc));
        x.fillStyle = grad;
        x.fillRect(0, 0, doc.w, doc.h);
        const R = doc.sel ? doc.sel.bbox : ieRDoc(doc);
        iePintarCobertura(doc, L, c, R, 'Degradê', { opac: o.opac / 100, colorido: true });
    },
    sobre(ctx, doc) {
        const g = IE.deg;
        if (!g) return;
        const a = ieDocTela(g.a.x, g.a.y, doc), b = ieDocTela(g.b.x, g.b.y, doc);
        ctx.save();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
        for (const q of [a, b]) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(q.x, q.y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
        ctx.restore();
    },
};

// ─────────────────────────── formas (raster) ───────────────────────────
const IE_FORMA = {
    nome: 'Forma', tecla: 'U', icone: 'shape', cursor: 'crosshair',
    down(p, ev) { IE.arr = { p0: { x: Math.round(p.x), y: Math.round(p.y) }, op: 'nova' }; },
    move(p, ev) {
        const a = IE.arr; if (!a) return;
        if (IE.op.forma.tipo === 'linha') a.r = { x1: a.p0.x, y1: a.p0.y, x2: p.x, y2: p.y };
        else a.r = ieRetArrasto(a.p0, p, ev, ev.shiftKey);
        ieDesenharSobre();
    },
    up(p, ev, doc) {
        const a = IE.arr; IE.arr = null;
        if (!a || !a.r) return;
        const o = IE.op.forma, cor = IE.cor[0];
        // forma básica = CAMADA DE FORMA (vetor): fica nítida ao transformar e o duplo clique troca a cor (como no
        // Photoshop); rasterizar ou converter em objeto inteligente tira isso
        if (typeof ieFormaRender === 'function') {
            const subs = ieFormaBasicaSubs(o, a.r);
            if (!subs) return;
            const nomeF = { eli: 'Elipse', tri: 'Triângulo', poli: 'Polígono', linha: 'Linha' }[o.tipo] || 'Retângulo';
            const L = ieNovaCamada(doc, { tipo: 'forma', nome: ieNomeLivre(doc, ieT(nomeF)), vet: { subs, cor, bas: o.tipo === 'ret' || o.tipo === 'tri' || o.tipo === 'poli' ? { tipo: o.tipo, raio: o.raio || 0, lados: o.lados } : null }, sujoPx: true });
            ieInserirAcima(doc, L, iePranchetaRef(doc, doc.selIds.length ? ieAtiva(doc) : null, a.r.x + a.r.w / 2, a.r.y + a.r.h / 2));
            ieFormaRender(L, doc);
            doc.ativa = L.id; doc.selIds = [L.id];
            ieHist(ieT(nomeF));
            ieUiCamadas?.();
            return;
        }
        let c, x0, y0, nome;
        if (o.tipo === 'linha') {
            const larg = Math.max(1, o.contorno || 4), r = a.r;
            const R = ieRInt({ x: Math.min(r.x1, r.x2) - larg, y: Math.min(r.y1, r.y2) - larg, w: Math.abs(r.x2 - r.x1) + 2 * larg, h: Math.abs(r.y2 - r.y1) + 2 * larg });
            c = ieCanvas(R.w, R.h); const x = ieCtx(c);
            x.strokeStyle = cor; x.lineWidth = larg; x.lineCap = 'round';
            x.beginPath(); x.moveTo(r.x1 - R.x, r.y1 - R.y); x.lineTo(r.x2 - R.x, r.y2 - R.y); x.stroke();
            x0 = R.x; y0 = R.y; nome = 'Linha';
        } else {
            const r = a.r;
            if (r.w < 1 || r.h < 1) return;
            c = ieCanvas(r.w, r.h); const x = ieCtx(c);
            x.fillStyle = cor;
            x.beginPath();
            if (o.tipo === 'eli') x.ellipse(r.w / 2, r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
            else if (o.tipo === 'tri' || o.tipo === 'poli') ieFormaPoligono(x, o.tipo === 'tri' ? 3 : (o.lados || 6), r.w, r.h, o.raio || 0);
            else if (o.raio > 0 && x.roundRect) x.roundRect(0, 0, r.w, r.h, Math.min(o.raio, r.w / 2, r.h / 2));
            else x.rect(0, 0, r.w, r.h);
            x.fill();
            x0 = r.x; y0 = r.y; nome = { eli: 'Elipse', tri: 'Triângulo', poli: 'Polígono' }[o.tipo] || 'Retângulo';
        }
        const L = ieNovaCamada(doc, { nome: ieNomeLivre(doc, ieT(nome)), c, x: x0, y: y0, sujoPx: true });
        ieInserirAcima(doc, L, ieAtiva(doc));
        ieCamadaMudou(L);
        ieHist(ieT(nome));
        ieUiCamadas?.();
    },
    sobre(ctx, doc) {
        const a = IE.arr;
        if (!a || !a.r) return;
        ctx.save();
        ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 1;
        ctx.beginPath();
        if (IE.op.forma.tipo === 'linha') {
            const p1 = ieDocTela(a.r.x1, a.r.y1, doc), p2 = ieDocTela(a.r.x2, a.r.y2, doc);
            ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        } else {
            const s = ieDocTela(a.r.x, a.r.y, doc), w = a.r.w * doc.zoom, h = a.r.h * doc.zoom;
            if (IE.op.forma.tipo === 'tri' || IE.op.forma.tipo === 'poli') { ctx.save(); ctx.translate(s.x, s.y); ieFormaPoligono(ctx, IE.op.forma.tipo === 'tri' ? 3 : (IE.op.forma.lados || 6), w, h, 0); ctx.restore(); }
            else if (IE.op.forma.tipo === 'eli') ctx.ellipse(s.x + w / 2, s.y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
            else ctx.rect(s.x + 0.5, s.y + 0.5, w, h);
        }
        ctx.stroke();
        ctx.restore();
    },
};

// ─────────────────────────── corte demarcado ───────────────────────────
const IE_CORTE = {
    nome: 'Corte demarcado', tecla: 'C', icone: 'crop', cursor: 'crosshair',
    ativar(doc) { if (doc) IE.corte = { r: ieRDoc(doc) }; ieDesenharSobre(); },
    desativar() { IE.corte = null; },
    down(p, ev, doc) {
        if (!IE.corte) IE.corte = { r: ieRDoc(doc) };
        const c = IE.corte, r = c.r;
        const h = ieAlcaRet(r, p, doc);
        c.arr = { h, p0: p, r0: { ...r } };
        if (!h) c.arr.novo = true;
    },
    move(p, ev, doc) {
        const c = IE.corte;
        if (!c || !c.arr) return;
        const a = c.arr, dx = p.x - a.p0.x, dy = p.y - a.p0.y;
        let { x, y, w, h } = a.r0;
        if (a.novo) { c.r = ieRetArrasto({ x: Math.round(a.p0.x), y: Math.round(a.p0.y) }, p, ev, ev.shiftKey); }
        else if (a.h === 'dentro') { c.r = { x: Math.round(x + dx), y: Math.round(y + dy), w, h }; }
        else {
            let x1 = x, y1 = y, x2 = x + w, y2 = y + h;
            if (a.h.includes('l')) x1 += dx;
            if (a.h.includes('r')) x2 += dx;
            if (a.h.includes('t')) y1 += dy;
            if (a.h.includes('b')) y2 += dy;
            c.r = { x: Math.round(Math.min(x1, x2)), y: Math.round(Math.min(y1, y2)), w: Math.round(Math.abs(x2 - x1)), h: Math.round(Math.abs(y2 - y1)) };
        }
        ieDesenharSobre();
        ieOpcoesRender?.();
    },
    up() { if (IE.corte) IE.corte.arr = null; },
    dbl(p, ev, doc) { ieCorteAplicar(doc); },
    cursor() {
        const doc = IE.doc;
        if (!IE.corte || !IE.mouse || !doc) return 'crosshair';
        const h = ieAlcaRet(IE.corte.r, IE.mouse, doc);
        return { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize', t: 'ns-resize', b: 'ns-resize', l: 'ew-resize', r: 'ew-resize', dentro: 'move' }[h] || 'crosshair';
    },
    sobre(ctx, doc) {
        if (!IE.corte) return;
        const r = IE.corte.r, a = ieDocTela(r.x, r.y, doc), w = r.w * doc.zoom, h = r.h * doc.zoom;
        const c = ctx.canvas, dpr = window.devicePixelRatio || 1, W = c.width / dpr, H = c.height / dpr;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(a.x, a.y, w, h); ctx.fill('evenodd');
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
        ctx.strokeRect(a.x + 0.5, a.y + 0.5, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath();
        for (const k of [1, 2]) { ctx.moveTo(a.x + w * k / 3, a.y); ctx.lineTo(a.x + w * k / 3, a.y + h); ctx.moveTo(a.x, a.y + h * k / 3); ctx.lineTo(a.x + w, a.y + h * k / 3); }
        ctx.stroke();
        ieAlcasDesenhar(ctx, [[a.x, a.y], [a.x + w / 2, a.y], [a.x + w, a.y], [a.x + w, a.y + h / 2], [a.x + w, a.y + h], [a.x + w / 2, a.y + h], [a.x, a.y + h], [a.x, a.y + h / 2]]);
        ctx.restore();
    },
};

function ieAlcasDesenhar(ctx, pts) {
    ctx.save();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#222'; ctx.lineWidth = 1;
    for (const [x, y] of pts) { ctx.fillRect(Math.round(x) - 3.5, Math.round(y) - 3.5, 7, 7); ctx.strokeRect(Math.round(x) - 3.5, Math.round(y) - 3.5, 7, 7); }
    ctx.restore();
}
function ieAlcaRet(r, p, doc) {
    const tol = 7 / doc.zoom;
    const perto = (a, b) => Math.abs(a - b) <= tol;
    const L = perto(p.x, r.x), Rr = perto(p.x, r.x + r.w), T = perto(p.y, r.y), B = perto(p.y, r.y + r.h);
    const dx = p.x >= r.x - tol && p.x <= r.x + r.w + tol, dy = p.y >= r.y - tol && p.y <= r.y + r.h + tol;
    if (T && L) return 'tl'; if (T && Rr) return 'tr'; if (B && L) return 'bl'; if (B && Rr) return 'br';
    if (T && dx) return 't'; if (B && dx) return 'b'; if (L && dy) return 'l'; if (Rr && dy) return 'r';
    if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return 'dentro';
    return null;
}

async function ieCorteAplicar(doc = IE.doc, r = IE.corte && IE.corte.r) {
    if (!doc || !r || r.w < 1 || r.h < 1 || IE._corteGerando) return false;
    r = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
    if (IE.op.corte.preenchimento === 'generativo' && (r.x < 0 || r.y < 0 || r.x + r.w > doc.w || r.y + r.h > doc.h)) {
        IE._corteGerando = true;
        try {
            const ok = await ieExpansaoGenerativa(doc, { caixa: r, apagar: IE.op.corte.apagar });
            if (ok && IE.doc === doc) {
                IE.corte = IE.ferr === 'corte' ? { r: ieRDoc(doc) } : null;
                ieOpcoesRender(); ieDesenharSobre();
            }
            return ok;
        } finally { IE._corteGerando = false; }
    }
    if (r.x === 0 && r.y === 0 && r.w === doc.w && r.h === doc.h) { ieToast(ieT('Nada para cortar')); return; }
    ieRedimTela(doc, r.x, r.y, r.w, r.h, IE.op.corte.apagar);
    IE.corte = IE.ferr === 'corte' ? { r: ieRDoc(doc) } : null;
    ieHist(ieT('Cortar'));
}

// muda o tamanho da tela: tudo anda (-x, -y); com apagar, pixels fora são cortados
function ieRedimTela(doc, x, y, w, h, apagar) {
    iePercorrer(doc.camadas, L => {
        if (L.c && apagar && L.tipo === 'pixel') {
            const R = ieRInter(ieRPlano(L), { x, y, w, h });
            if (!R) { L.c = null; } else {
                const n = ieCanvas(R.w, R.h);
                ieCtx(n).drawImage(L.c, L.x - R.x, L.y - R.y);
                L.c = n; L.x = R.x; L.y = R.y;
            }
            L.sujoPx = true;
        }
        ieMoverCamada(L, -x, -y);
        L.movido = true;
    });
    doc.w = Math.round(w); doc.h = Math.round(h);
    iePercorrer(doc.camadas, L => { if (L.pre) iePreRender(L, doc); });   // preenchimento cobre a tela nova
    ieFatiasTransformar?.(doc, [1, 0, 0, 1, -x, -y]);
    doc.comp = ieCanvas(doc.w, doc.h);
    doc.sel = null;
    doc.telaMudou = true;
    ieAjustarVista(doc);
    ieTudo(doc);
}

// ─────────────────────────── mão e zoom ───────────────────────────
const IE_MAO = {
    nome: 'Mão', tecla: 'H', icone: 'hand', cursor: 'grab',
    down(p, ev, doc) { IE.mao = { sx: p.sx, sy: p.sy, px: doc.px, py: doc.py }; },
    move(p, ev, doc) { const m = IE.mao; if (!m) return; doc.px = m.px + (p.sx - m.sx); doc.py = m.py + (p.sy - m.sy); ieDesenharVista(); ieDesenharSobre(); },
    up() { IE.mao = null; },
    dbl(p, ev, doc) { ieAjustarVista(doc); },
};
const IE_ZOOM = {
    nome: 'Zoom', tecla: 'Z', icone: 'zoom', cursor: ev => (ev && ev.altKey ? 'zoom-out' : 'zoom-in'),
    down(p, ev, doc) { IE.zm = { sx: p.sx, sy: p.sy, z0: doc.zoom, mov: false }; },
    move(p, ev, doc) {
        const z = IE.zm; if (!z) return;
        const d = p.sx - z.sx;
        if (Math.abs(d) > 3) z.mov = true;
        if (z.mov) { IE._interagindo = performance.now(); ieZoomEm(z.z0 * Math.exp(d / 150), z.sx, z.sy); }
    },
    up(p, ev, doc) {
        const z = IE.zm; IE.zm = null;
        if (z && !z.mov) ieZoomPasso(ev.altKey ? -1 : 1, p.sx, p.sy);
    },
    dbl(p, ev, doc) { ieZoomReal(1); },
};

// ferramenta Girar (R): arrastar gira as camadas selecionadas em volta do centro (entra na Transformação livre:
// Enter aplica, Esc cancela; Shift = de 15 em 15°). A barra de opções tem 90°, espelhar e ângulo exato.
const IE_GIRAR = {
    nome: 'Girar', tecla: 'R', icone: 'rotate', cursor: () => IE_CURSOR_GIRAR,
    down(p, ev, doc) {
        if (!IE.transf) ieTransfIniciar();
        const t = IE.transf;
        if (!t) return;
        t.arr = { h: 'girar', p0: p, s: { cx: t.cx, cy: t.cy, sx: t.sx, sy: t.sy, rot: t.rot } };
    },
};
// ─────────────────────────── registro ───────────────────────────
const IE_FERR = {
    mover: IE_MOVER,
    girar: IE_GIRAR,
    letreiro: IE_LETREIRO,
    laco: IE_LACO,
    varinha: IE_VARINHA,
    corte: IE_CORTE,
    contagotas: IE_CONTAGOTAS,
    carimbo: iePintor('carimbo', 'Carimbo', 'S', 'stamp'),
    pincel: iePintor('pincel', 'Pincel', 'B', 'brush'),
    borracha: iePintor('borracha', 'Borracha', 'E', 'eraser'),
    borrachaFundo: IE_BORRACHA_FUNDO,
    borrachaMagica: IE_BORRACHA_MAGICA,
    degrade: IE_DEGRADE,
    balde: IE_BALDE,
    texto: null,   // imagem-texto.js
    forma: IE_FORMA,
    mao: IE_MAO,
    zoom: IE_ZOOM,
};
// subdemarcador da forma básica (pontos com alças de Bézier, o formato da Caneta): retângulo/polígono com cantos
// arredondados, elipse e linha (faixa da espessura escolhida). r = {x, y, w, h} ou {x1, y1, x2, y2} na linha
function ieFormaBasicaSubs(o, r) {
    const K = 0.5523;
    const poligono = (P, raio) => {
        if (!(Array.isArray(raio) ? raio.some(v => v > 0) : raio)) return P.map(([x, y]) => ({ x, y }));
        const out = [], n = P.length;
        for (let i = 0; i < n; i++) {
            const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
            const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), rr = Math.min(Array.isArray(raio) ? raio[i] || 0 : raio, la / 2, lc / 2);
            if (rr <= 0) { out.push({ x: b[0], y: b[1] }); continue; }
            const p1 = [b[0] + (a[0] - b[0]) / la * rr, b[1] + (a[1] - b[1]) / la * rr], p2 = [b[0] + (c[0] - b[0]) / lc * rr, b[1] + (c[1] - b[1]) / lc * rr];
            out.push({ x: p1[0], y: p1[1], o: [p1[0] + (b[0] - p1[0]) * K, p1[1] + (b[1] - p1[1]) * K] });
            out.push({ x: p2[0], y: p2[1], i: [p2[0] + (b[0] - p2[0]) * K, p2[1] + (b[1] - p2[1]) * K] });
        }
        return out;
    };
    let pts;
    if (o.tipo === 'linha') {
        const e = Math.max(1, o.contorno || 4) / 2, dx = r.x2 - r.x1, dy = r.y2 - r.y1, L = Math.hypot(dx, dy);
        if (L < 1) return null;
        const nx = -dy / L * e, ny = dx / L * e;
        pts = poligono([[r.x1 + nx, r.y1 + ny], [r.x2 + nx, r.y2 + ny], [r.x2 - nx, r.y2 - ny], [r.x1 - nx, r.y1 - ny]], 0);
    } else {
        if (r.w < 1 || r.h < 1) return null;
        const { x, y, w, h } = r;
        if (o.tipo === 'eli') {
            const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2, kx = rx * K, ky = ry * K;
            pts = [{ x: cx, y: y, i: [cx - kx, y], o: [cx + kx, y] }, { x: x + w, y: cy, i: [x + w, cy - ky], o: [x + w, cy + ky] },
                { x: cx, y: y + h, i: [cx + kx, y + h], o: [cx - kx, y + h] }, { x, y: cy, i: [x, cy + ky], o: [x, cy - ky] }];
        } else if (o.tipo === 'tri' || o.tipo === 'poli') {
            const n = o.tipo === 'tri' ? 3 : Math.max(3, o.lados || 6), U = [];
            for (let i = 0; i < n; i++) { const t = -Math.PI / 2 + i * 2 * Math.PI / n; U.push([Math.cos(t), Math.sin(t)]); }
            const xs = U.map(p => p[0]), ys = U.map(p => p[1]), mx = Math.min(...xs), my = Math.min(...ys), sx = w / (Math.max(...xs) - mx), sy = h / (Math.max(...ys) - my);
            pts = poligono(U.map(([a, b]) => [x + (a - mx) * sx, y + (b - my) * sy]), o.raio || 0);
        } else pts = poligono([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], o.tipo === 'ret' && o.raios ? o.raios : o.raio || 0);
    }
    return [{ pts, fechado: true, op: 'somar' }];
}
// duplo clique numa camada de forma: seletor de cor; muda ao vivo e entra um passo só no histórico
function ieFormaCorEditar(doc, L, ancora) {
    if (!L || !L.vet) return;
    const antes = L.vet.cor;
    let t = 0;
    ieSeletorCor(ancora, antes || '#000000', c => {
        L.vet.cor = c; ieFormaRender(L, doc);
        clearTimeout(t); t = setTimeout(() => { if (L.vet.cor !== antes) ieHist(ieT('Cor da forma')); }, 600);
    });
}
// ── camada de preenchimento (Camada › Nova camada de preenchimento › Cor sólida / Degradê, como no Photoshop) ──
// L.tipo = 'preenchimento', L.pre = {tipo: 'cor', cor} | {tipo: 'degrade', grad: {cores, ops}, estilo, ang, escala,
// inverter, alinhar, ofx, ofy} (os campos da Sobreposição de degradê). Cobre o documento inteiro (a máscara recorta);
// com seleção ativa nasce com a máscara da seleção; duplo clique na miniatura edita; painel Propriedades mostra tudo.
// Degradê "alinhado com a camada" usa a caixa da máscara (a da seleção); sem máscara, o documento.
// Vai para o PSD como camada de preenchimento (SoCo / GdFl).
function iePreCaixa(L, doc) {
    if (L.pre.alinhar !== false && L.m && L.m.c && !L.m.fundo) return { x: L.m.x, y: L.m.y, w: L.m.c.width, h: L.m.c.height };
    return { x: 0, y: 0, w: doc.w, h: doc.h };
}
function iePreRender(L, doc = IE.doc) {
    if (!L || !L.pre) return;
    const R0 = ieRCamada(L), p = L.pre;
    let c;
    if (p.tipo === 'degrade') c = ieFxDegrade(doc.w, doc.h, iePreCaixa(L, doc), p.grad || IE_GRAD_PADRAO(), p.estilo || 'linear', p.ang ?? 90, p.escala ?? 100, !!p.inverter, p.ofx || 0, p.ofy || 0);
    else { c = ieCanvas(doc.w, doc.h); const x = ieCtx(c); x.fillStyle = p.cor || '#000000'; x.fillRect(0, 0, doc.w, doc.h); }
    L.c = c; L.x = 0; L.y = 0; L.sujoPx = true;
    ieInvalidar(L); ieCamadaMudou(L, R0);
}
// degradê novo: da cor de frente para a de fundo, linear 90°, como o Photoshop
function iePreDegPadrao() { return { tipo: 'degrade', grad: { cores: [[0, IE.cor[0]], [1, IE.cor[1]]], ops: [[0, 100], [1, 100]] }, estilo: 'linear', ang: 90, escala: 100, inverter: false, alinhar: true, ofx: 0, ofy: 0 }; }
async function iePreNovo(doc, cor, pre) {
    if (!doc) return null;
    pre = pre || { tipo: 'cor', cor: cor || IE.cor[0] };
    const L = ieNovaCamada(doc, { tipo: 'preenchimento', nome: ieNomeLivre(doc, ieT(pre.tipo === 'degrade' ? 'Preenchimento de degradê' : 'Preenchimento de cor')), pre, sujoPx: true });
    ieInserirAcima(doc, L, doc.selIds.length ? ieAtiva(doc) : null);
    iePreRender(L, doc);
    doc.ativa = L.id; doc.selIds = [L.id];
    if (doc.sel && doc === IE.doc) { await ieCmd('mascaraSel'); doc.mascaraAlvo = false; if (pre.tipo === 'degrade') iePreRender(L, doc); }   // como no Photoshop
    ieHist(ieT('Camada de preenchimento'));
    ieUiCamadas?.();
    return L;
}
function iePreCorEditar(doc, L, ancora) {
    if (!L || !L.pre) return;
    if (L.pre.tipo === 'degrade') {   // degradê: o editor de paradas (o mesmo do Estilo de camada) no painel Propriedades
        ieUiProps?.();
        const sw = document.querySelector('[data-pre-grad]');
        if (sw) sw.click();
        return;
    }
    const antes = L.pre.cor;
    let t = 0;
    ieSeletorCor(ancora, antes || '#000000', c => {
        L.pre.cor = c; iePreRender(L, doc);
        clearTimeout(t); t = setTimeout(() => { if (L.pre.cor !== antes) ieHist(ieT('Cor do preenchimento')); }, 600);
    });
}
function ieAncoraNoMouse(ev) {   // âncora para o seletor de cor na posição do clique
    return { getBoundingClientRect: () => new DOMRect(ev.clientX, ev.clientY, 1, 1) };
}
// polígono regular de n lados inscrito na caixa w×h (triângulo: ponta para cima), com cantos arredondados opcionais
function ieFormaPoligono(x, n, w, h, raio) {
    const pts = [];
    for (let i = 0; i < n; i++) { const t = -Math.PI / 2 + i * 2 * Math.PI / n; pts.push([Math.cos(t), Math.sin(t)]); }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), sx = w / (Math.max(...xs) - x0), sy = h / (Math.max(...ys) - y0);
    const P = pts.map(([a, b]) => [(a - x0) * sx, (b - y0) * sy]);
    if (!raio) { x.moveTo(...P[0]); P.slice(1).forEach(p => x.lineTo(...p)); x.closePath(); return; }
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    x.moveTo(...m(P[n - 1], P[0]));
    for (let i = 0; i < n; i++) x.arcTo(P[i][0], P[i][1], P[(i + 1) % n][0], P[(i + 1) % n][1], raio);
    x.closePath();
}
// grupo de formas da barra (como no Photoshop): cada uma é a ferramenta Forma com o tipo escolhido
const IE_FORMAS_GRUPO = ['forma', 'formaEli', 'formaTri', 'formaPoli', 'formaLinha'];
IE_FERR.forma = { ...IE_FORMA, nome: 'Retângulo', icone: 'fRet', ativar() { IE.op.forma.tipo = 'ret'; } };
// Letreiro elíptico como ferramenta própria no grupo do Letreiro (como no Photoshop); a retangular volta ao retângulo
IE_FERR.letreiroEli = { ...IE_LETREIRO, nome: 'Letreiro elíptico', icone: 'marqueeEli', ativar() { IE.op.letreiro.forma = 'eli'; } };
IE_FERR.letreiro.nome = 'Letreiro retangular';
IE_FERR.letreiro.ativar = () => { IE.op.letreiro.forma = 'ret'; };
IE_FERR.formaEli = { ...IE_FORMA, nome: 'Elipse', icone: 'fEli', ativar() { IE.op.forma.tipo = 'eli'; } };
IE_FERR.formaTri = { ...IE_FORMA, nome: 'Triângulo', icone: 'fTri', ativar() { IE.op.forma.tipo = 'tri'; } };
IE_FERR.formaPoli = { ...IE_FORMA, nome: 'Polígono', icone: 'fPoli', ativar() { IE.op.forma.tipo = 'poli'; } };
IE_FERR.formaLinha = { ...IE_FORMA, nome: 'Linha', icone: 'fLinha', ativar() { IE.op.forma.tipo = 'linha'; } };
// Laço poligonal: a mesma ferramenta, clicando os pontos (duplo clique, Enter ou clicar no início fecha)
const IE_LACO_POLI = { ...IE_LACO, nome: 'Laço poligonal', icone: 'lassoPoli', poligonal: true, cursor: ev => ieCursorSel('laco', ev) };
IE_FERR.lacoPoli = IE_LACO_POLI;
const IE_FERR_ORDEM = ['mover', 'girar', 'letreiro', 'laco', 'lacoPoli', 'varinha', 'corte', 'contagotas', '|', 'carimbo', 'pincel', 'borracha', 'borrachaFundo', 'borrachaMagica', 'degrade', 'balde', '|', 'texto', 'forma', '|', 'mao', 'zoom'];

function ieFerrCancelar() {
    IE.laco = null; IE.arr = null; IE.deg = null;
    if (IE.transf) ieTransfCancelar();
    ieDesenharSobre();
}

function ieEscolherFerr(nome) {
    if (!IE_FERR[nome]) return;
    if (IE.transf) ieTransfAplicar();
    ieTextoEncerrar?.(true);
    const antes = IE_FERR[IE.ferr];
    if (IE.ferr !== nome) { antes?.desativar?.(IE.doc); IE.laco = null; IE.arr = null; }
    IE.ferr = nome;
    IE_FERR[nome].ativar?.(IE.doc);
    ieUiFerr?.();
    ieOpcoesRender?.();
    ieDesenharSobre();
    ieCursor({});
}

// ─────────────────────────── matrizes (transformação) ───────────────────────────
// [a, b, c, d, e, f]: x' = a x + c y + e; y' = b x + d y + f (como o canvas)
function ieMatMul(m, n) {   // m depois de n
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
function ieMatInv(m) {
    const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
    return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
const ieMatPt = (m, x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
const IE_ID = [1, 0, 0, 1, 0, 0];
// tira o resíduo de seno/cosseno (girar 180°/90°, inverter): 0,9999999999 vira 1 e o espelho fica pixel a pixel
// (antes cada inversão crescia 1 px e reamostrava a imagem, deixando-a levemente borrada)
const ieMatLimpa = m => m.map(v => (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : v));

// plano transformado por M (px do documento): {c, x, y}
function ieTransformarPlano(o, M, fundo = 0) {
    if (!o || !o.c) return null;
    M = ieMatLimpa(M);
    const w = o.c.width, h = o.c.height;
    const cs = [ieMatPt(M, o.x, o.y), ieMatPt(M, o.x + w, o.y), ieMatPt(M, o.x, o.y + h), ieMatPt(M, o.x + w, o.y + h)];
    const x1 = Math.floor(Math.min(...cs.map(p => p.x))), y1 = Math.floor(Math.min(...cs.map(p => p.y)));
    const x2 = Math.ceil(Math.max(...cs.map(p => p.x))), y2 = Math.ceil(Math.max(...cs.map(p => p.y)));
    if (x2 - x1 > 30000 || y2 - y1 > 30000) return null;
    const c = ieCanvas(x2 - x1, y2 - y1), x = ieCtx(c);
    if (fundo) { x.fillStyle = '#fff'; x.globalAlpha = fundo / 255; x.fillRect(0, 0, c.width, c.height); x.globalAlpha = 1; }
    x.imageSmoothingQuality = 'high';
    if (IE._vizinho) x.imageSmoothingEnabled = false;   // Tamanho da imagem › Vizinho mais próximo (pixel art)
    x.setTransform(M[0], M[1], M[2], M[3], M[4] - x1, M[5] - y1);
    let src = o.c, sw = w, sh = h;
    // redução grande: em passos (fica mais nítido que um drawImage só)
    const esc = Math.hypot(M[0], M[1]);
    if (esc < 0.5) {
        let k = 1;
        while (esc * k < 0.5 && sw / 2 >= 1 && sh / 2 >= 1) {
            const n = ieCanvas(Math.ceil(sw / 2), Math.ceil(sh / 2));
            const nx = ieCtx(n); nx.imageSmoothingQuality = 'high'; if (IE._vizinho) nx.imageSmoothingEnabled = false;
            nx.drawImage(src, 0, 0, sw, sh, 0, 0, n.width, n.height);
            src = n; sw = n.width; sh = n.height; k *= 2;
        }
        x.drawImage(src, 0, 0, sw, sh, o.x, o.y, w, h);
    } else {
        if (fundo) { x.save(); x.globalCompositeOperation = 'destination-out'; x.fillRect(o.x, o.y, w, h); x.restore(); }
        x.drawImage(src, o.x, o.y);
    }
    return { c, x: x1, y: y1 };
}

function ieQuadMap(R, q, x, y) {
    const u = R.w ? (x - R.x) / R.w : 0, v = R.h ? (y - R.y) / R.h : 0;
    if (q.w) return ieWarpPt(q.w, u, v);   // Deformação (Warp): malha de Bézier
    const a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v;
    return { x: q.tl.x * a + q.tr.x * b + q.br.x * c + q.bl.x * d, y: q.tl.y * a + q.tr.y * b + q.br.y * c + q.bl.y * d };
}
function ieTriImg(x, img, A, B, C, a, b, c, ox, oy) {
    const den = a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y);
    if (Math.abs(den) < 1e-6) return;
    const m0 = (A.x * (b.y - c.y) + B.x * (c.y - a.y) + C.x * (a.y - b.y)) / den;
    const m1 = (A.y * (b.y - c.y) + B.y * (c.y - a.y) + C.y * (a.y - b.y)) / den;
    const m2 = (A.x * (c.x - b.x) + B.x * (a.x - c.x) + C.x * (b.x - a.x)) / den;
    const m3 = (A.y * (c.x - b.x) + B.y * (a.x - c.x) + C.y * (b.x - a.x)) / den;
    const m4 = (A.x * (b.x * c.y - c.x * b.y) + B.x * (c.x * a.y - a.x * c.y) + C.x * (a.x * b.y - b.x * a.y)) / den;
    const m5 = (A.y * (b.x * c.y - c.x * b.y) + B.y * (c.x * a.y - a.x * c.y) + C.y * (a.x * b.y - b.x * a.y)) / den;
    x.save();
    x.beginPath();
    // recorte um pouco maior que o triângulo: a borda suavizada de dois triângulos vizinhos não somava 100% e deixava
    // fios claros (a "grade" dentro da forma distorcida); com a sobra de ~0,6 px as costuras fecham
    const gx = (A.x + B.x + C.x) / 3, gy = (A.y + B.y + C.y) / 3, ext = (P) => {
        const dx = P.x - gx, dy = P.y - gy, n = Math.hypot(dx, dy) || 1;
        return [P.x - ox + dx / n * 1.2, P.y - oy + dy / n * 1.2];
    };
    const [Ae, Be, Ce] = [ext(A), ext(B), ext(C)];
    x.moveTo(Ae[0], Ae[1]); x.lineTo(Be[0], Be[1]); x.lineTo(Ce[0], Ce[1]); x.closePath();
    x.clip();
    x.setTransform(m0, m1, m2, m3, m4 - ox, m5 - oy);
    x.drawImage(img, 0, 0);
    x.restore();
}
// Desenha a malha deformada na GPU (WebGL2). mapa(u,v) → [x,y] no quadro de saída. null = sem GPU (cai nos triângulos).
function ieWarpGL(t, src, W, H, n, mapa) {
    let G = ieWarpGL._g;
    try {
        if (!G) {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true, alpha: true });
            if (!gl) return null;
            const sh = (tp, s) => { const o = gl.createShader(tp); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
            const pr = gl.createProgram();
            gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p;in vec2 uv;uniform vec2 tam;out vec2 vv;void main(){vv=uv;gl_Position=vec4(p.x/tam.x*2.0-1.0,1.0-p.y/tam.y*2.0,0.0,1.0);}'));
            gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 vv;uniform sampler2D tx;out vec4 cor;void main(){cor=texture(tx,vv);}'));
            gl.linkProgram(pr);
            if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
            G = ieWarpGL._g = { c, gl, pr, bp: gl.createBuffer(), bu: gl.createBuffer(), tex: gl.createTexture(), src: null, t: null,
                lp: gl.getAttribLocation(pr, 'p'), lu: gl.getAttribLocation(pr, 'uv'), lt: gl.getUniformLocation(pr, 'tam'), max: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
        }
        const gl = G.gl;
        if (gl.isContextLost()) { ieWarpGL._g = null; return null; }
        if (src.width > G.max || src.height > G.max || W > G.max || H > G.max || W < 1 || H < 1) return null;
        G.c.width = W; G.c.height = H;
        gl.viewport(0, 0, W, H);
        gl.useProgram(G.pr);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, G.tex);
        if (G.src !== src || G.t !== t) {   // sobe a textura só uma vez por sessão de Warp
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            G.src = src; G.t = t;
        }
        const P = new Float32Array((n + 1) * (n + 1) * 2);
        for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k += 2) { const m = mapa(i / n, j / n); P[k] = m[0]; P[k + 1] = m[1]; }
        const pos = new Float32Array(n * n * 12), uv = new Float32Array(n * n * 12);
        let k = 0;
        const put = (i, j) => { const a = (j * (n + 1) + i) * 2; pos[k] = P[a]; pos[k + 1] = P[a + 1]; uv[k] = i / n; uv[k + 1] = j / n; k += 2; };
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { put(i, j); put(i + 1, j); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i, j + 1); }
        gl.bindBuffer(gl.ARRAY_BUFFER, G.bp); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(G.lp); gl.vertexAttribPointer(G.lp, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, G.bu); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(G.lu); gl.vertexAttribPointer(G.lu, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(G.lt, W, H);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);   // dobras da malha somam como no Photoshop
        gl.drawArrays(gl.TRIANGLES, 0, n * n * 6);
        return G.c;
    } catch (e) { console.warn('Warp GPU indisponível, usando o caminho por triângulos', e); ieWarpGL._g = null; return null; }
}
function ieTransformarPlanoQuad(o, t, fundo = 0) {
    if (!o || !o.c || !t || !t.quad) return null;
    const w = o.c.width, h = o.c.height, R = t.R0, q = t.quad;
    const pts = [ieQuadMap(R, q, o.x, o.y), ieQuadMap(R, q, o.x + w, o.y), ieQuadMap(R, q, o.x + w, o.y + h), ieQuadMap(R, q, o.x, o.y + h)];
    if (q.w) for (let n = 1; n < 24; n++) {   // a malha curva passa dos cantos: mede a borda inteira
        const f = n / 24;
        pts.push(ieQuadMap(R, q, o.x + w * f, o.y), ieQuadMap(R, q, o.x + w * f, o.y + h), ieQuadMap(R, q, o.x, o.y + h * f), ieQuadMap(R, q, o.x + w, o.y + h * f));
    }
    const x1 = Math.floor(Math.min(...pts.map(p => p.x))), y1 = Math.floor(Math.min(...pts.map(p => p.y)));
    const x2 = Math.ceil(Math.max(...pts.map(p => p.x))), y2 = Math.ceil(Math.max(...pts.map(p => p.y)));
    if (x2 - x1 > 30000 || y2 - y1 > 30000) return null;
    const out = ieCanvas(x2 - x1, y2 - y1), x = ieCtx(out);
    if (fundo) { x.fillStyle = '#fff'; x.globalAlpha = fundo / 255; x.fillRect(0, 0, out.width, out.height); x.globalAlpha = 1; }
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    if (q.w) {   // Warp pela GPU: malha densa numa chamada só, amostragem com mipmap (sem costuras, sem moiré, sem atraso)
        const nm = ieClamp(Math.ceil(Math.max(w, h) / 10), 32, 160);
        const g = ieWarpGL(t, o.c, out.width, out.height, nm, (u, v) => { const p = ieQuadMap(R, q, o.x + u * w, o.y + v * h); return [p.x - x1, p.y - y1]; });
        if (g) { x.drawImage(g, 0, 0); return { c: out, x: x1, y: y1 }; }
    }
    const n = ieClamp(Math.ceil(Math.max(w, h) / (q.w ? 40 : 90)), q.w ? 16 : 4, q.w ? 64 : 48);
    for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
        const sx0 = ix / n * w, sy0 = iy / n * h, sx1 = (ix + 1) / n * w, sy1 = (iy + 1) / n * h;
        const d00 = ieQuadMap(R, q, o.x + sx0, o.y + sy0), d10 = ieQuadMap(R, q, o.x + sx1, o.y + sy0);
        const d11 = ieQuadMap(R, q, o.x + sx1, o.y + sy1), d01 = ieQuadMap(R, q, o.x + sx0, o.y + sy1);
        const s00 = { x: sx0, y: sy0 }, s10 = { x: sx1, y: sy0 }, s11 = { x: sx1, y: sy1 }, s01 = { x: sx0, y: sy1 };
        ieTriImg(x, o.c, d00, d10, d11, s00, s10, s11, x1, y1);
        ieTriImg(x, o.c, d00, d11, d01, s00, s11, s01, x1, y1);
    }
    return { c: out, x: x1, y: y1 };
}
function ieQuadAfim(t, eps = 1) {
    if (!t || !t.quad || t.quad.w || !t.R0 || !t.R0.w || !t.R0.h) return null;
    const r = t.R0, q = t.quad;
    const a = (q.tr.x - q.tl.x) / r.w, b = (q.tr.y - q.tl.y) / r.w;
    const c = (q.bl.x - q.tl.x) / r.h, d = (q.bl.y - q.tl.y) / r.h;
    const e = q.tl.x - a * r.x - c * r.y, f = q.tl.y - b * r.x - d * r.y;
    const br = ieMatPt([a, b, c, d, e, f], r.x + r.w, r.y + r.h);
    return Math.hypot(br.x - q.br.x, br.y - q.br.y) <= eps ? [a, b, c, d, e, f] : null;
}

// ─────────────────────────── Transformação livre (Ctrl+T) ───────────────────────────
// estado: centro (cx, cy), escala (sx, sy), rotação (rad) aplicados à caixa original R0
function ieTransfMat(t) {
    const cx0 = t.R0.x + t.R0.w / 2, cy0 = t.R0.y + t.R0.h / 2;
    const cos = Math.cos(t.rot), sin = Math.sin(t.rot);
    // T(c) * R * S * T(-c0)
    const a = cos * t.sx, b = sin * t.sx, c = -sin * t.sy, d = cos * t.sy;
    return ieMatLimpa([a, b, c, d, t.cx - (a * cx0 + c * cy0), t.cy - (b * cx0 + d * cy0)]);
}

async function ieTransfIniciar(M0) {
    const doc = IE.doc;
    if (!doc) return;
    if (IE.transf) return;
    ieTextoEncerrar?.(true);
    const sel = ieSelecionadas(doc);
    const alvos = [];
    const add = L => { if (L.tipo === 'grupo') L.filhos.forEach(add); else if (ieRaster0(L)) alvos.push(L); };
    sel.forEach(add);
    if (!alvos.length) { ieToast(ieT('Selecione uma camada com pixels')); return; }
    // texto cuja matriz ficou fora do lugar desenhado (senão pula para outro ponto ao redesenhar na nova escala)
    for (const L of alvos) {
        if (!L.txt || L.txt.circ || !L.c) continue;
        try {
            const tmp = { txt: { ...L.txt } }; ieTextoRender(tmp);
            if (!tmp.c) continue;
            const dx = L.x - tmp.x, dy = L.y - tmp.y;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) L.txt.m = ieMatMul([1, 0, 0, 1, dx, dy], L.txt.m || IE_ID);
        } catch (e) { /* segue sem corrigir */ }
    }
    if (alvos.some(L => L.travas & 4 || L.travas & 0x80000000)) { ieToast(ieT('Camada com posição travada')); return; }
    if (alvos.some(L => L.tipo === 'preenchimento')) { ieToast(ieT('Camada de preenchimento não se transforma')); return; }
    // texto do PSD ainda não editado: vira texto do editor para ser redesenhado nítido em qualquer escala (como no
    // Photoshop). Só se a fonte está instalada e o texto tem um estilo só; senão continua esticando os pixels.
    const prep = alvos.filter(L => L.tipo === 'texto' && !L.txt && L.texto && !L._txtVetor && !L._txtSemVetor).map(async L => {
        const t = await ieTextoDoPsd(L, true);
        if (t && !t.semFonte && !t.misto && IE.fontesOk.has(t.css)) L._txtVetor = t; else L._txtSemVetor = true;
    });
    if (M0 && prep.length) await Promise.all(prep);
    // seleção numa camada de pixels: transforma só o recorte (vira a camada flutuante)
    let R0 = null;
    for (const L of alvos) {
        const o = L.c0 ? null : L;
        const b = o && o.c ? ieLimites(o.c, o.x, o.y) : (L.c ? { x: L.x, y: L.y, w: L.c.width, h: L.c.height } : null);
        R0 = ieRUniao(R0, b);
    }
    if (!R0) { ieToast(ieT('A camada está vazia')); return; }
    const t = {
        alvos, R0, cx: R0.x + R0.w / 2, cy: R0.y + R0.h / 2, sx: 1, sy: 1, rot: 0,
        orig: alvos.map(L => ({ L, c: L.c, x: L.x, y: L.y, m: L.m ? { ...L.m } : null, tf: L.tf ? [...L.tf] : null, Rantes: ieRCamada(L) })),
    };
    IE.transf = t;
    doc._esconderSel = true;
    if (M0) { ieTransfDeMat(t, M0); ieTransfPrevia(); ieTransfAplicar(); return; }
    ieTransfPrevia();
    ieOpcoesRender?.();
}
function ieTransfDeMat(t, M) {
    // decompõe M (sem cisalhamento) em escala/rotação/centro
    const cx0 = t.R0.x + t.R0.w / 2, cy0 = t.R0.y + t.R0.h / 2;
    const sx = Math.hypot(M[0], M[1]), rot = Math.atan2(M[1], M[0]);
    const det = M[0] * M[3] - M[1] * M[2];
    const sy = det / sx;
    const c = ieMatPt(M, cx0, cy0);
    Object.assign(t, { sx, sy, rot, cx: c.x, cy: c.y });
}

function ieTransfAgendar() {
    const t = IE.transf;
    if (!t || t._prevQuadro != null) return;
    // Eventos do mouse podem chegar várias vezes no mesmo quadro; desenha só a posição mais recente.
    t._prevQuadro = requestAnimationFrame(() => {
        t._prevQuadro = null;
        if (IE.transf !== t) return;
        ieTransfPrevia();
        ieOpcoesRender?.(true);
        ieDesenharSobre();
    });
}

function ieTransfPrevia() {
    const t = IE.transf, doc = IE.doc;
    if (!t) return;
    if (t._prevQuadro != null) { cancelAnimationFrame(t._prevQuadro); t._prevQuadro = null; }
    const Mq = ieQuadAfim(t), M = Mq || ieTransfMat(t);
    let R = null;
    for (const o of t.orig) {
        const L = o.L;
        if (!t.Rult) R = ieRUniao(R, o.Rantes);   // o lugar original só no primeiro quadro (depois basta o quadro anterior)
        const txt = L.tipo === 'texto' && (L.txt || L._txtVetor);
        if (t.quad && !Mq) L._tfPrev = ieTransformarPlanoQuad({ c: o.c, x: o.x, y: o.y }, t);
        else if (txt) {   // texto: redesenhado com a fonte na escala nova (nítido), não esticado
            const tmp = { txt: { ...txt, m: ieMatMul(M, txt.m || IE_ID) } };
            ieTextoRender(tmp);
            L._tfPrev = tmp.c ? { c: tmp.c, x: tmp.x, y: tmp.y } : null;
        } else if (L.c0) {
            const tf = ieMatMul(M, o.tf || IE_ID);
            L._tfPrev = (L.filtrosInt || []).length ? ieIntPlano(L, tf) : ieTransformarPlano({ c: L.c0.c, x: L.c0.x, y: L.c0.y }, tf);
        } else L._tfPrev = ieTransformarPlano({ c: o.c, x: o.x, y: o.y }, M);
        // a máscara ligada acompanha na prévia também (antes ficava parada até confirmar)
        if (L.m && L.m.c && !L.m.solta) {
            const n = t.quad && !Mq ? ieTransformarPlanoQuad(L.m, t, L.m.fundo || 0) : ieTransformarPlano(L.m, M, L.m.fundo || 0);
            L._mPrev = n ? { ...L.m, ...n } : null;
        } else if (L.m && !L.m.solta) { const q = t.quad && !Mq ? ieQuadMap(t.R0, t.quad, L.m.x, L.m.y) : ieMatPt(M, L.m.x, L.m.y); L._mPrev = { ...L.m, x: Math.round(q.x), y: Math.round(q.y) }; }
        L._raster = null;
        if (L._tfPrev) R = ieRUniao(R, ieRCamada(L));
    }
    ieAgendar(ieRUniao(R, t.Rult), doc);
    t.Rult = R;
}

function ieTransfAplicar() {
    const t = IE.transf, doc = IE.doc;
    if (!t) return;
    if (t._prevQuadro != null) ieTransfPrevia();
    IE.transf = null; IE._cong = null;
    doc._esconderSel = false;
    const Mq = ieQuadAfim(t), M = Mq || ieTransfMat(t);
    const ident = !t.quad && Math.abs(M[0] - 1) < 1e-9 && Math.abs(M[3] - 1) < 1e-9 && !M[1] && !M[2] && !M[4] && !M[5];
    let R = t.Rult;
    for (const o of t.orig) {
        const L = o.L;
        const prev = L._tfPrev;
        L._tfPrev = null; L._mPrev = null;
        if (ident) continue;
        if (t.quad && !Mq) {
            if (L.tipo !== 'pixel') L.rasterizar = true;
            delete L.c0; delete L.tf; delete L.tfBase; delete L.txt; delete L.texto; delete L._txtVetor; delete L.vet; delete L.pre;
            L.tipo = 'pixel';
        } else if (L.tf) L.tf = ieMatMul(M, o.tf || IE_ID);
        if (prev) { L.c = prev.c; L.x = prev.x; L.y = prev.y; }
        if ((!t.quad || Mq) && !L.txt && L._txtVetor) { L.txt = L._txtVetor; delete L.c0; }   // a partir daqui a tela mostra o texto desenhado aqui
        delete L._txtVetor;
        if ((!t.quad || Mq) && L.txt) L.txt.m = ieMatMul(M, L.txt.m || IE_ID);
        if ((!t.quad || Mq) && L.vet) {   // camada de forma: transforma os pontos e redesenha (fica nítida, como vetor)
            const T = (x, y) => { const q = ieMatPt(M, x, y); return [q.x, q.y]; };
            const semGiro = Math.abs(M[1]) < 1e-9 && Math.abs(M[2]) < 1e-9 && M[0] > 0 && M[3] > 0;
            let refeita = false;
            if (L.vet.bas && semGiro && L.vet.subs.length === 1) {   // só esticar/mover: refaz a forma na caixa nova e o raio dos cantos NÃO achata
                const ps = []; L.vet.subs[0].pts.forEach(q => { ps.push([q.x, q.y]); if (q.i) ps.push(q.i); if (q.o) ps.push(q.o); });
                const [a0, b0] = T(Math.min(...ps.map(q => q[0])), Math.min(...ps.map(q => q[1]))), [a1, b1] = T(Math.max(...ps.map(q => q[0])), Math.max(...ps.map(q => q[1])));
                const novas = ieFormaBasicaSubs(L.vet.bas, { x: a0, y: b0, w: a1 - a0, h: b1 - b0 });
                if (novas) { L.vet.subs = novas; refeita = true; }
            } else if (L.vet.bas) L.vet.bas = null;   // girou/entortou: vira vetor comum
            if (!refeita) for (const s of L.vet.subs) for (const q of s.pts) { [q.x, q.y] = T(q.x, q.y); if (q.i) q.i = T(...q.i); if (q.o) q.o = T(...q.o); }
            ieFormaRender(L, doc);
        }
        if (L.m && L.m.solta) { /* corrente desligada: só a imagem (como no Photoshop) */ }
        else if (L.m && L.m.c) {
            const n = t.quad && !Mq ? ieTransformarPlanoQuad(L.m, t, L.m.fundo || 0) : ieTransformarPlano(L.m, M, L.m.fundo || 0);
            if (n) { L.m = { ...L.m, ...n }; L.sujoM = true; }
        } else if (L.m) { const p = t.quad && !Mq ? ieQuadMap(t.R0, t.quad, L.m.x, L.m.y) : ieMatPt(M, L.m.x, L.m.y); L.m = { ...L.m, x: Math.round(p.x), y: Math.round(p.y) }; }
        L.sujoPx = true;
        L.movido = true;
        ieInvalidar(L);
        if (L.txt && typeof ieTextoRender === 'function') ieTextoRender(L);
        R = ieRUniao(R, ieRCamada(L));
    }
    ieAgendar(R, doc);
    if (!ident) { IE.ultimaTransf = M; ieHist(ieT('Transformação livre')); }   // Transformar de novo (Shift+Ctrl+T)
    ieOpcoesRender?.();
    ieDesenharSobre();
}

function ieTransfCancelar() {
    const t = IE.transf, doc = IE.doc;
    if (!t) return;
    if (t._prevQuadro != null) { cancelAnimationFrame(t._prevQuadro); t._prevQuadro = null; }
    IE.transf = null; IE._cong = null;
    doc._esconderSel = false;
    for (const o of t.orig) { o.L._tfPrev = null; o.L._mPrev = null; ieInvalidar(o.L); }
    ieAgendar(t.orig.reduce((R, o) => ieRUniao(R, o.Rantes), t.Rult), doc);   // volta para o lugar de antes
    ieOpcoesRender?.();
    ieDesenharSobre();
}

function ieTransfCantos(t) {
    if (t.quad) {
        const q = t.quad, meio = (a, b) => ({ x: (q[a].x + q[b].x) / 2, y: (q[a].y + q[b].y) / 2 });
        return { tl: q.tl, t: meio('tl', 'tr'), tr: q.tr, r: meio('tr', 'br'), br: q.br, b: meio('br', 'bl'), bl: q.bl, l: meio('bl', 'tl') };
    }
    const M = ieTransfMat(t), r = t.R0;
    return {
        tl: ieMatPt(M, r.x, r.y), t: ieMatPt(M, r.x + r.w / 2, r.y), tr: ieMatPt(M, r.x + r.w, r.y), r: ieMatPt(M, r.x + r.w, r.y + r.h / 2),
        br: ieMatPt(M, r.x + r.w, r.y + r.h), b: ieMatPt(M, r.x + r.w / 2, r.y + r.h), bl: ieMatPt(M, r.x, r.y + r.h), l: ieMatPt(M, r.x, r.y + r.h / 2),
    };
}
function ieTransfQuadAtual(t) {
    const k = ieTransfCantos({ ...t, quad: null });
    return { tl: { ...k.tl }, tr: { ...k.tr }, br: { ...k.br }, bl: { ...k.bl } };
}
function ieTransfAtivarQuad(t, modo = 'distorcer') {
    if (!t.quad) t.quad = ieTransfQuadAtual(t);
    t.modo = modo;
}
function ieQuadMover(q, dx, dy) {
    for (const k of ['tl', 'tr', 'br', 'bl']) { q[k].x += dx; q[k].y += dy; }
}
function ieQuadRot(q, cx, cy, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const k of ['tl', 'tr', 'br', 'bl']) {
        const x = q[k].x - cx, y = q[k].y - cy;
        q[k] = { x: cx + x * c - y * s, y: cy + x * s + y * c };
    }
}
function ieTransfQuadArrastar(t, a, p) {
    const q = Object.fromEntries(Object.entries(a.s.quad || ieTransfQuadAtual(t)).map(([k, v]) => [k, { ...v }]));
    const mid = (A, B) => ({ x: (q[A].x + q[B].x) / 2, y: (q[A].y + q[B].y) / 2 });
    const d = (P0 = a.p0) => ({ x: p.x - P0.x, y: p.y - P0.y });
    const add = (k, dx, dy) => { q[k].x += dx; q[k].y += dy; };
    if (t.modo === 'inclinar') {
        const D = d();
        if (a.h === 't') { add('tl', D.x, 0); add('tr', D.x, 0); }
        else if (a.h === 'b') { add('bl', D.x, 0); add('br', D.x, 0); }
        else if (a.h === 'l') { add('tl', 0, D.y); add('bl', 0, D.y); }
        else if (a.h === 'r') { add('tr', 0, D.y); add('br', 0, D.y); }
        else {
            const horiz = Math.abs(D.x) >= Math.abs(D.y);
            add(a.h, horiz ? D.x : 0, horiz ? 0 : D.y);
        }
    } else if (t.modo === 'perspectiva' && ['tl', 'tr', 'br', 'bl'].includes(a.h)) {
        const D = d();
        const top = ['tl', 'tr'].includes(a.h), left = ['tl', 'bl'].includes(a.h);
        if (Math.abs(D.x) >= Math.abs(D.y)) { add(top ? 'tl' : 'bl', left ? D.x : -D.x, 0); add(top ? 'tr' : 'br', left ? -D.x : D.x, 0); }
        else { add(left ? 'tl' : 'tr', 0, top ? D.y : -D.y); add(left ? 'bl' : 'br', 0, top ? -D.y : D.y); }
    } else if (['tl', 'tr', 'br', 'bl'].includes(a.h)) q[a.h] = { x: p.x, y: p.y };
    else {
        const lados = { t: ['tl', 'tr'], r: ['tr', 'br'], b: ['br', 'bl'], l: ['bl', 'tl'] }[a.h];
        if (lados) {
            const m = mid(lados[0], lados[1]), D = d(m);
            lados.forEach(k => add(k, D.x, D.y));
        }
    }
    t.quad = q;
    t.cx = (q.tl.x + q.tr.x + q.br.x + q.bl.x) / 4;
    t.cy = (q.tl.y + q.tr.y + q.br.y + q.bl.y) / 4;
}
function ieTransfSobre(ctx, doc) {
    const t = IE.transf;
    if (!t) return;
    if (t.quad?.w) { ieWarpSobre(ctx, doc, t); return; }
    const k = ieTransfCantos(t);
    const s = q => ieDocTela(q.x, q.y, doc);
    ctx.save();
    ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 1;
    ctx.beginPath();
    ['tl', 'tr', 'br', 'bl'].forEach((n, i) => { const q = s(k[n]); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.closePath(); ctx.stroke();
    ieAlcasDesenhar(ctx, Object.values(k).map(q => { const a = s(q); return [a.x, a.y]; }));
    const c = s({ x: t.cx, y: t.cy });
    ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, Math.PI * 2); ctx.moveTo(c.x - 7, c.y); ctx.lineTo(c.x + 7, c.y); ctx.moveTo(c.x, c.y - 7); ctx.lineTo(c.x, c.y + 7); ctx.stroke();
    ctx.restore();
}
function ieTransfAlca(t, p, doc) {
    if (t.quad?.w) return ieWarpAlca(t, p, doc);
    const k = ieTransfCantos(t), tol = 8 / doc.zoom;
    for (const n of ['tl', 'tr', 'br', 'bl', 't', 'r', 'b', 'l']) if (Math.hypot(k[n].x - p.x, k[n].y - p.y) <= tol) return n;
    if (t.quad) {
        const cs = [k.tl, k.tr, k.br, k.bl];
        let dentro = false;
        for (let i = 0, j = cs.length - 1; i < cs.length; j = i++) {
            const a = cs[i], b = cs[j];
            if (((a.y > p.y) !== (b.y > p.y)) && p.x < (b.x - a.x) * (p.y - a.y) / ((b.y - a.y) || 1e-9) + a.x) dentro = !dentro;
        }
        if (dentro) return 'dentro';
        for (const n of ['tl', 'tr', 'br', 'bl']) if (Math.hypot(k[n].x - p.x, k[n].y - p.y) <= tol * 4) return 'girar';
        return t.doMover ? 'fora' : 'girar';
    }
    // dentro da caixa (em coordenadas locais)
    const Mi = ieMatInv(ieTransfMat(t)), q = ieMatPt(Mi, p.x, p.y), r = t.R0;
    if (q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h) return 'dentro';
    // perto dos cantos por fora = girar
    for (const n of ['tl', 'tr', 'br', 'bl']) if (Math.hypot(k[n].x - p.x, k[n].y - p.y) <= tol * 4) return 'girar';
    return t.doMover ? 'fora' : 'girar';   // Ctrl+T: fora gira (Photoshop); pelas alças do Mover: fora confirma
}

const IE_TRANSF = {
    down(p, ev, doc) {
        const t = IE.transf;
        const h = !t.quad?.w && (IE.ferr === 'girar' || t.modo === 'girar') ? 'girar' : ieTransfAlca(t, p, doc);   // ferramenta Girar: arrastar em qualquer lugar gira
        if (h === 'nada') return;   // Deformação: clique fora da malha não faz nada (Photoshop)
        if (h === 'fora') {   // aplica e o clique segue para o Mover (seleciona o objeto clicado ou começa a seleção por arrasto)
            ieTransfAplicar();
            const m = IE_FERR.mover;
            if (IE.ponteiro) IE.ponteiro.f = m;
            m.down(p, ev, doc);
            return;
        }
        t.arr = { h, p0: p, s: { cx: t.cx, cy: t.cy, sx: t.sx, sy: t.sy, rot: t.rot, quad: t.quad && Object.fromEntries(Object.entries(t.quad).map(([k, v]) => [k, { ...v }])) } };
    },
    move(p, ev, doc) {
        const t = IE.transf, a = t && t.arr;
        if (!a) return;
        const s = a.s;
        if (t.quad?.w && /^w/.test(a.h)) { ieWarpArrastar(t, a, p, ev); ieTransfAgendar(); return; }
        if (a.h === 'dentro') {
            let dx = p.x - a.p0.x, dy = p.y - a.p0.y;
            if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }   // Shift: só na horizontal ou na vertical
            // caixa de agora (sem o arraste) para o encaixe e as guias inteligentes
            const k = ieTransfCantos({ ...t, cx: s.cx, cy: s.cy, quad: s.quad }), xs = [k.tl.x, k.tr.x, k.br.x, k.bl.x], ys = [k.tl.y, k.tr.y, k.br.y, k.bl.y];
            const B = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
            const ids = t.alvos.map(L => L.id);
            if (typeof ieAjustarDelta === 'function' && !ev.ctrlKey) {   // Exibir > Ajustar (Ctrl segura o encaixe)
                const aj = ieAjustarDelta({ ...B, x: B.x + dx, y: B.y + dy }, { camadas: ids }, doc);
                if (!(ev.shiftKey && !dx)) dx += aj.dx;
                if (!(ev.shiftKey && !dy)) dy += aj.dy;
            }
            if (s.quad) { t.quad = Object.fromEntries(Object.entries(s.quad).map(([k, v]) => [k, { x: v.x + dx, y: v.y + dy }])); }
            t.cx = s.cx + dx; t.cy = s.cy + dy;
            IE._gi = typeof ieGICalc === 'function' ? ieGICalc(doc, { ...B, x: B.x + dx, y: B.y + dy }, ids) : null;
        }
        else if (a.h === 'girar') {
            const a0 = Math.atan2(a.p0.y - s.cy, a.p0.x - s.cx), a1 = Math.atan2(p.y - s.cy, p.x - s.cx);
            let r = s.rot + a1 - a0;
            if (ev.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12);
            if (t.quad) { t.quad = Object.fromEntries(Object.entries(s.quad).map(([k, v]) => [k, { ...v }])); ieQuadRot(t.quad, s.cx, s.cy, r - s.rot); }
            else t.rot = r;
        } else {
            if (ev.ctrlKey || ['distorcer', 'perspectiva', 'inclinar'].includes(t.modo)) {
                ieTransfAtivarQuad(t, ev.ctrlKey ? 'distorcer' : t.modo);
                if (!a.s.quad) a.s.quad = Object.fromEntries(Object.entries(t.quad).map(([k, v]) => [k, { ...v }]));
                ieTransfQuadArrastar(t, a, p);
                ieTransfAgendar();
                return;
            }
            // escala: em coordenadas locais (sem rotação), âncora no lado oposto (Alt = no centro)
            const cos = Math.cos(s.rot), sin = Math.sin(s.rot);
            const loc = q => ({ x: (q.x - s.cx) * cos + (q.y - s.cy) * sin, y: -(q.x - s.cx) * sin + (q.y - s.cy) * cos });
            const u = loc(p);
            const hw = t.R0.w / 2 * s.sx, hh = t.R0.h / 2 * s.sy;
            const sxk = a.h.includes('l') ? -1 : a.h.includes('r') ? 1 : 0;
            const syk = a.h.includes('t') ? -1 : a.h.includes('b') ? 1 : 0;
            const centro = ev.altKey;
            let nhw = hw, nhh = hh, ncx = 0, ncy = 0;
            if (sxk) {
                const anc = centro ? 0 : -sxk * hw;
                nhw = (u.x - anc) / 2 * sxk * (centro ? 2 : 1);
                ncx = centro ? 0 : (u.x + anc) / 2;
            }
            if (syk) {
                const anc = centro ? 0 : -syk * hh;
                nhh = (u.y - anc) / 2 * syk * (centro ? 2 : 1);
                ncy = centro ? 0 : (u.y + anc) / 2;
            }
            // cantos: proporcional (Shift solta)
            if (sxk && syk && !ev.shiftKey) {
                const k = Math.max(Math.abs(nhw / (hw || 1)), Math.abs(nhh / (hh || 1)));
                const nw2 = Math.sign(nhw || 1) * Math.abs(hw) * k, nh2 = Math.sign(nhh || 1) * Math.abs(hh) * k;
                if (!centro) { ncx = -sxk * hw + sxk * nw2; ncy = -syk * hh + syk * nh2; }
                nhw = nw2; nhh = nh2;
            }
            t.sx = (nhw / (t.R0.w / 2)) || 0.001;
            t.sy = (nhh / (t.R0.h / 2)) || 0.001;
            if (!sxk) ncx = 0;
            if (!syk) ncy = 0;
            t.cx = s.cx + ncx * cos - ncy * sin;
            t.cy = s.cy + ncx * sin + ncy * cos;
        }
        ieTransfAgendar();
    },
    up() {
        if (IE.transf) {
            if (IE.transf._prevQuadro != null) { ieTransfPrevia(); ieOpcoesRender?.(true); }
            IE.transf.arr = null;
        }
        IE._gi = null;
        ieDesenharSobre();
    },
    dbl() { ieTransfAplicar(); },
    cursor(ev) {
        const t = IE.transf, doc = IE.doc;
        if (!t || !IE.mouse) return 'default';
        const h = t.arr ? t.arr.h : ieTransfAlca(t, IE.mouse, doc);
        if (t.quad?.w) return h === 'nada' ? 'default' : h === 'wd' ? 'move' : 'crosshair';
        if (IE.ferr === 'girar') return IE_CURSOR_GIRAR;
        if (h === 'dentro') return 'move';
        if (h === 'girar') return IE_CURSOR_GIRAR;
        if (ev?.ctrlKey || ['distorcer', 'perspectiva', 'inclinar'].includes(t.modo)) return 'crosshair';
        return ['tl', 'br'].includes(h) ? 'nwse-resize' : ['tr', 'bl'].includes(h) ? 'nesw-resize' : ['t', 'b'].includes(h) ? 'ns-resize' : 'ew-resize';
    },
};

function ieTransfModo(modo) {
    if (!IE.doc) return;
    if (!IE.transf) ieTransfIniciar();
    const t = IE.transf;
    if (!t) return;
    if (t.quad?.w && modo !== 'warp') { ieToast(ieT('Aplique a deformação (Enter) antes de trocar o modo')); return; }
    t.modo = modo || 'livre';
    if (t.modo === 'warp') ieWarpIniciar(t);
    if (['distorcer', 'perspectiva', 'inclinar'].includes(t.modo)) ieTransfAtivarQuad(t, t.modo);
    ieOpcoesRender?.(true);
    ieDesenharSobre();
}
function ieTransfMenuContexto(ev) {
    ieMenuContextoItens(ev, [
        ['Transformação livre', 'tf:livre', '', !IE.transf?.modo || IE.transf?.modo === 'livre'],
        '-',
        ['Escala', 'tf:escala', '', IE.transf?.modo === 'escala'],
        ['Girar', 'tf:girar', '', IE.transf?.modo === 'girar'],
        ['Inclinar', 'tf:inclinar', '', IE.transf?.modo === 'inclinar'],
        ['Distorcer', 'tf:distorcer', 'Ctrl + alça', IE.transf?.modo === 'distorcer'],
        ['Perspectiva', 'tf:perspectiva', '', IE.transf?.modo === 'perspectiva'],
        ['Deformação', 'tf:warp', '', IE.transf?.modo === 'warp'],
        '-',
        ['Girar 180°', 'g180'], ['Girar 90° horário', 'g90h'], ['Girar 90° anti-horário', 'g90a'],
        '-',
        ['Inverter horizontal', 'fh'], ['Inverter vertical', 'fv'],
    ]);
}

// girar as camadas selecionadas um ângulo exato (°, + = horário), em volta do centro — prévia na Transformação livre
function ieGirarAngulo(graus) {
    if (!graus || !IE.doc) return;
    if (!IE.transf) ieTransfIniciar();
    const t = IE.transf;
    if (!t || t.quad?.w) return;
    if (t.quad) ieQuadRot(t.quad, t.cx, t.cy, graus * Math.PI / 180);
    else t.rot += graus * Math.PI / 180;
    ieTransfPrevia(); ieOpcoesRender?.(true); ieDesenharSobre();
}

// girar/inverter a camada (Editar > Transformar)
function ieTransfRapida(tipo) {
    const doc = IE.doc;
    if (!doc) return;
    if (IE.transf) ieTransfAplicar();
    const R = ieSelecionadas(doc).reduce((R, L) => ieRUniao(R, L.tipo === 'grupo' ? ieRCamada(L) : (L.c ? ieRPlano(L) : null)), null);
    if (!R) return;
    const cx = R.x + R.w / 2, cy = R.y + R.h / 2;
    const em = m => ieMatMul([1, 0, 0, 1, cx, cy], ieMatMul(m, [1, 0, 0, 1, -cx, -cy]));
    const M = { g180: em([-1, 0, 0, -1, 0, 0]), g90h: em([0, 1, -1, 0, 0, 0]), g90a: em([0, -1, 1, 0, 0, 0]), fh: em([-1, 0, 0, 1, 0, 0]), fv: em([1, 0, 0, -1, 0, 0]) }[tipo];
    ieTransfIniciar(M);
}

// ─────────────────────────── Deformação (Warp, como no Photoshop) ───────────────────────────
// malha de Bézier bicúbica 4×4 (t.quad.w, índice j*4+i, linha j): cantos 0/3/12/15, alças nas bordas, 4 pontos internos.
// Arrastar dentro da malha puxa a superfície naquele ponto (como no Photoshop); modelos prontos na barra de opções.
const IE_WARP_ESTILOS = [['personalizado', 'Personalizado'], ['arco', 'Arco'], ['arcoInf', 'Arco inferior'], ['arcoSup', 'Arco superior'],
    ['bojo', 'Bojo'], ['concha', 'Concha'], ['bandeira', 'Bandeira'], ['onda', 'Onda'], ['inflar', 'Inflar'], ['apertar', 'Apertar'], ['subida', 'Subida'], ['torcer', 'Torcer']];
function ieWarpB(u) { const m = 1 - u; return [m * m * m, 3 * u * m * m, 3 * u * u * m, u * u * u]; }
function ieWarpPt(w, u, v) {
    const bu = ieWarpB(u), bv = ieWarpB(v);
    let x = 0, y = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = bu[i] * bv[j], P = w[j * 4 + i]; x += P.x * k; y += P.y * k; }
    return { x, y };
}
function ieWarpCopia(w) { return w.map(p => ({ x: p.x, y: p.y })); }
function ieWarpSincCantos(q) {
    const w = q.w;
    q.tl = { ...w[0] }; q.tr = { ...w[3] }; q.br = { ...w[15] }; q.bl = { ...w[12] };
}
function ieWarpDaBase(base, f) {   // f(u, v) → {u, v} normalizado; mapeia pela caixa/quad de partida (bilinear, aceita fora de 0..1)
    const w = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const n = f(i / 3, j / 3, i, j), u = n.u, v = n.v;
        const a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v;
        w.push({ x: base.tl.x * a + base.tr.x * b + base.br.x * c + base.bl.x * d, y: base.tl.y * a + base.tr.y * b + base.br.y * c + base.bl.y * d });
    }
    return w;
}
function ieWarpIniciar(t) {
    ieTransfAtivarQuad(t, 'warp');
    if (!t.quad.w) {
        t.warpBase = { tl: { ...t.quad.tl }, tr: { ...t.quad.tr }, br: { ...t.quad.br }, bl: { ...t.quad.bl } };
        t.quad.w = ieWarpDaBase(t.warpBase, (u, v) => ({ u, v }));
        t.warp = t.warp || { estilo: 'personalizado', curvar: 50, h: 0, v: 0, vertical: false };
    }
}
// modelos prontos (curvar −100..100, distorção H/V −100..100), no espaço normalizado da caixa de partida
function ieWarpEstilo(t) {
    const W = t.warp, b = (W.curvar || 0) / 100, dh = (W.h || 0) / 100, dvv = (W.v || 0) / 100, K = 4 / 3;
    const ofs = (nome, i, j) => {   // deslocamento [du, dv] do ponto (i, j) para curvar = 1, na horizontal
        const meio = i === 1 || i === 2, meioJ = j === 1 || j === 2, sx = i < 1.5 ? -1 : 1, sy = j < 1.5 ? -1 : 1;
        switch (nome) {
            case 'arco': return [0, meio ? -0.5 * K : 0];
            case 'arcoInf': return [0, meio ? 0.5 * K * (j / 3) : 0];
            case 'arcoSup': return [0, meio ? -0.5 * K * (1 - j / 3) : 0];
            case 'bojo': return [0, meio ? 0.5 * K * (j / 3 - 0.5) * 2 * 0.5 : 0];
            case 'concha': return [0, meio ? -0.5 * K * (j / 3 - 0.5) * 2 * 0.5 : 0];
            case 'bandeira': return [0, i === 1 ? -0.45 : i === 2 ? 0.45 : 0];
            case 'onda': return [0, (i === 1 ? -0.45 : i === 2 ? 0.45 : 0) * (j < 1.5 ? 1 : -1)];
            case 'inflar': return [meioJ ? sx * 0.25 * K : 0, meio ? sy * 0.25 * K : 0];
            case 'apertar': return [meioJ ? -sx * 0.25 * K : 0, meio ? sy * 0.25 * K : 0];
            case 'subida': return [0, i < 1.5 ? 0.35 : -0.35];
            case 'torcer': return [(j / 3 - 0.5) * (i / 3 - 0.5) * -1.2, (i / 3 - 0.5) * (j / 3 - 0.5) * 1.2 + (meio ? -0.25 : 0) * (j < 1.5 ? 1 : -1)];
        }
        return [0, 0];
    };
    t.quad.w = ieWarpDaBase(t.warpBase, (u, v, i, j) => {
        let du, dv;
        if (W.vertical) { const [a, c] = ofs(W.estilo, j, i); du = c * b; dv = a * b; }   // vertical: o mesmo modelo girado 90°
        else { const [a, c] = ofs(W.estilo, i, j); du = a * b; dv = c * b; }
        // distorção horizontal/vertical (perspectiva simples do Photoshop): estica um lado e encolhe o outro
        const px = dh * (u - 0.5) * (v - 0.5) * -0.8, py = dvv * (v - 0.5) * (u - 0.5) * -0.8;
        const ex = dvv ? dvv * 0.5 * (u - 0.5) * (1 - 2 * v) * -0.5 : 0, ey = dh ? dh * 0.5 * (v - 0.5) * (1 - 2 * u) * -0.5 : 0;
        return { u: u + du + px + ex, v: v + dv + py + ey };
    });
    ieWarpSincCantos(t.quad);
}
function ieWarpDefinir(cfg = {}) {   // API: ieWarpDefinir({estilo:'arco', curvar:50, h:0, v:0, vertical:false})
    if (!IE.doc) return false;
    if (!IE.transf) ieTransfIniciar();
    const t = IE.transf;
    if (!t) return false;
    t.modo = 'warp';
    ieWarpIniciar(t);
    Object.assign(t.warp, cfg);
    if (t.warp.estilo !== 'personalizado') ieWarpEstilo(t);
    ieTransfPrevia(); ieOpcoesRender?.(); ieDesenharSobre();
    return true;
}
function ieWarpOpcoes(t) {
    const W = t.warp || {};
    const opt = IE_WARP_ESTILOS.map(([k, n]) => `<option value="${k}" ${W.estilo === k ? 'selected' : ''}>${ieT(n)}</option>`).join('');
    const num = (k, rot) => `<label class="ie-op-campo">${ieT(rot)} <input type="number" data-warp="${k}" value="${Math.round(W[k] || 0)}" min="-100" max="100" step="1" style="width:56px">%</label>`;
    return `<label class="ie-op-campo">${ieT('Deformação')} <select data-warp="estilo">${opt}</select></label>
        <button class="ie-btn ie-btn-mini" data-warp="vertical" onclick="ieWarpOpcao(this)" title="${ieT('Mudar a orientação da deformação')}">${W.vertical ? ieT('Vertical') : ieT('Horizontal')}</button>
        ${num('curvar', 'Curvar')}${num('h', 'H')}${num('v', 'V')}
        <button class="ie-btn ie-btn-mini" data-warp="reset" onclick="ieWarpOpcao(this)" title="${ieT('Voltar a malha ao início')}">${ieT('Redefinir')}</button>`;
}
function ieWarpOpcao(el) {
    const t = IE.transf;
    if (!t) return;
    if (!t.quad?.w) ieWarpIniciar(t);
    const k = el.dataset.warp, W = t.warp;
    if (k === 'reset') { t.quad.w = ieWarpDaBase(t.warpBase, (u, v) => ({ u, v })); ieWarpSincCantos(t.quad); Object.assign(W, { estilo: 'personalizado', curvar: 50, h: 0, v: 0 }); }
    else if (k === 'vertical') { W.vertical = !W.vertical; if (W.estilo !== 'personalizado') ieWarpEstilo(t); }
    else if (k === 'estilo') { W.estilo = el.value; if (W.estilo !== 'personalizado') ieWarpEstilo(t); }
    else {
        const v = parseFloat(el.value);
        if (!isFinite(v)) return;
        W[k] = ieClamp(v, -100, 100);
        if (W.estilo === 'personalizado' && k === 'curvar') return;   // curvar só vale com um modelo escolhido
        if (W.estilo !== 'personalizado' || W.h || W.v) { if (W.estilo === 'personalizado') { W.estilo = 'arco'; W.curvar = 0; } ieWarpEstilo(t); }
    }
    ieTransfPrevia(); ieOpcoesRender?.(k !== 'reset' && k !== 'vertical' && k !== 'estilo'); ieDesenharSobre();
}
function ieWarpUV(w, p) {   // ponto da tela → (u, v) da malha: busca na grade e refina por Newton
    let best = null, bd = Infinity;
    const N = 24;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const q = ieWarpPt(w, i / N, j / N), d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < bd) { bd = d; best = { u: i / N, v: j / N }; }
    }
    let { u, v } = best;
    for (let it = 0; it < 8; it++) {
        const e = 1e-4, P = ieWarpPt(w, u, v), Pu = ieWarpPt(w, u + e, v), Pv = ieWarpPt(w, u, v + e);
        const a = (Pu.x - P.x) / e, b = (Pv.x - P.x) / e, c = (Pu.y - P.y) / e, d = (Pv.y - P.y) / e, det = a * d - b * c;
        if (Math.abs(det) < 1e-9) break;
        const rx = p.x - P.x, ry = p.y - P.y;
        u = ieClamp(u + (d * rx - b * ry) / det, 0, 1); v = ieClamp(v + (-c * rx + a * ry) / det, 0, 1);
    }
    const P = ieWarpPt(w, u, v);
    return { u, v, d: Math.hypot(P.x - p.x, P.y - p.y) };
}
function ieWarpAlca(t, p, doc) {
    const w = t.quad.w, tol = 8 / doc.zoom;
    for (const k of [0, 3, 12, 15]) if (Math.hypot(w[k].x - p.x, w[k].y - p.y) <= tol) return 'w' + k;
    for (const k of [1, 2, 4, 8, 7, 11, 13, 14]) if (Math.hypot(w[k].x - p.x, w[k].y - p.y) <= tol) return 'w' + k;
    const uv = ieWarpUV(w, p);
    return uv.d <= Math.max(2, 3 / doc.zoom) ? 'wd' : 'nada';
}
// alça de borda → canto dono (no Photoshop a alça gira em volta do canto); canto leva junto as duas alças e o ponto interno
const IE_WARP_VIZ = { 0: [1, 4, 5], 3: [2, 7, 6], 12: [8, 13, 9], 15: [11, 14, 10] };
function ieWarpArrastar(t, a, p, ev) {
    if (!a.w0) a.w0 = ieWarpCopia(t.quad.w);
    const w = ieWarpCopia(a.w0), dx = p.x - a.p0.x, dy = p.y - a.p0.y;
    if (a.h === 'wd') {   // puxa a superfície: menor mudança nos 16 pontos que leva o ponto agarrado até o mouse
        if (!a.uv) a.uv = ieWarpUV(a.w0, a.p0);
        const bu = ieWarpB(a.uv.u), bv = ieWarpB(a.uv.v);
        let s2 = 0; const k = [];
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = bu[i] * bv[j]; k.push(v); s2 += v * v; }
        for (let n = 0; n < 16; n++) { w[n].x += dx * k[n] / s2; w[n].y += dy * k[n] / s2; }
    } else {
        const n = +a.h.slice(1);
        w[n].x += dx; w[n].y += dy;
        if (IE_WARP_VIZ[n] && !ev.altKey) for (const m of IE_WARP_VIZ[n]) { w[m].x += dx; w[m].y += dy; }   // Alt: só o canto
    }
    t.quad.w = w;
    ieWarpSincCantos(t.quad);
    if (t.warp) t.warp.estilo = 'personalizado';
    t.cx = (w[0].x + w[3].x + w[12].x + w[15].x) / 4; t.cy = (w[0].y + w[3].y + w[12].y + w[15].y) / 4;
}
function ieWarpSobre(ctx, doc, t) {
    const w = t.quad.w, s = q => ieDocTela(q.x, q.y, doc), N = 32;
    ctx.save();
    ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 1;
    const curva = (f) => { ctx.beginPath(); for (let n = 0; n <= N; n++) { const q = s(f(n / N)); n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); };
    for (const g of [0, 1 / 3, 2 / 3, 1]) { curva(u => ieWarpPt(w, u, g)); curva(v => ieWarpPt(w, g, v)); }
    // alças (linhas do canto até a alça + bolinha), como no Photoshop
    ctx.strokeStyle = '#9ccfff';
    for (const [c, al] of [[0, [1, 4]], [3, [2, 7]], [12, [8, 13]], [15, [11, 14]]]) for (const k of al) {
        const A = s(w[c]), B = s(w[k]);
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(B.x, B.y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#222'; ctx.stroke(); ctx.strokeStyle = '#9ccfff';
    }
    ieAlcasDesenhar(ctx, [0, 3, 12, 15].map(k => { const a = s(w[k]); return [a.x, a.y]; }));
    ctx.restore();
}

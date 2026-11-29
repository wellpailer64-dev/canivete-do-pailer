// =========================================================
// Vídeo Kanivete — Criar MOGRT (botão direito nas camadas → "Criar MOGRT…")
//   As camadas selecionadas (cor sólida, imagem, texto, com quadros-chave) viram um .mogrt que abre no Premiere Pro e
//   no After Effects, com os campos do Gráficos essenciais que o Pailer marcar (texto, cor, posição, escala, mídia...).
//   Diferente de Criar Comp: a Comp fica dentro do Kanivete; o MOGRT é um arquivo para compartilhar.
//   Python: Functions/mogrt_export.py (py-aep escreve o .aep) · ponte ve_mogrt_exportar · guia Instructions/agente/mogrt.md
// =========================================================

// tempo da fonte do clipe → tempo da Comp (velocidade 1: st + t − s)
const veMgxT = (c, t) => +(c.st + (t - (c.s || 0)) / (veVel(c) || 1)).toFixed(4);

// Quadros-chave de um canal já em tempo da Comp e só com lin/hold/bez; Elástico/Quicar são "assados" quadro a quadro
function veMgxChaves(c, ch, fator = 1) {
    const ks = c.k && c.k[ch];
    if (!ks || !ks.length) return null;
    const fr = 1 / (VE.fps || 30), out = [];
    ks.forEach((q, j) => {
        const nx = ks[j + 1];
        const base = { t: veMgxT(c, q.t), v: q.v * fator };
        if (!nx || q.i === 'hold') { out.push({ ...base, i: q.i === 'hold' ? 'hold' : 'lin' }); return; }
        if (VE_KF_ESPECIAL && VE_KF_ESPECIAL[q.i]) {
            out.push({ ...base, i: 'lin' });
            const t0 = veMgxT(c, q.t), t1 = veMgxT(c, nx.t);
            for (let t = t0 + fr; t < t1 - 1e-6; t += fr) out.push({ t: +t.toFixed(4), v: (q.v + (nx.v - q.v) * veKfEase(q, (t - t0) / (t1 - t0))) * fator, i: 'lin' });
            return;
        }
        const bz = q.i === 'lin' || !q.i ? null : veKfCurve(q);
        out.push(bz ? { ...base, i: 'bez', b: bz } : { ...base, i: 'lin' });
    });
    return out;
}

// Escala X/Y: junta sc, sx e sy (cada um com os seus quadros) numa lista só, em % (sc × sx e sc × sy)
function veMgxEscala(c, p) {
    const canais = ['sc', 'sx', 'sy'].filter(ch => c.k && c.k[ch] && c.k[ch].length);
    if (!canais.length) return null;
    const tempos = [...new Set(canais.flatMap(ch => c.k[ch].map(q => veMgxT(c, q.t))))].sort((a, b) => a - b);
    const val = (ch, tl, fb) => (c.k[ch] && c.k[ch].length ? veKfValue(c.k[ch], tl) : fb);
    return tempos.map(t => {
        const tl = (c.s || 0) + (t - c.st) * (veVel(c) || 1);
        const fonte = canais.map(ch => c.k[ch].find(q => Math.abs(veMgxT(c, q.t) - t) < 1e-3)).find(Boolean) || {};
        const sc = val('sc', tl, p.sc ?? 100), sx = val('sx', tl, p.sx ?? 1), sy = val('sy', tl, p.sy ?? 1);
        const o = { t, v: [sc * sx, sc * sy], i: fonte.i === 'hold' ? 'hold' : 'lin' };
        const bz = fonte.i && fonte.i !== 'lin' && fonte.i !== 'hold' && !(VE_KF_ESPECIAL && VE_KF_ESPECIAL[fonte.i]) ? veKfCurve(fonte) : null;
        if (bz) { o.i = 'bez'; o.b = bz; }
        return o;
    });
}

// Uma camada do editor → camada do spec (null se ainda não vai para o MOGRT)
function veMgxCamada(c, avisos) {
    const m = veMediaOf(c), nome = (veIsTexto(c) && c.tx && !c.nome ? String(c.tx.t || '').split('\n')[0].slice(0, 24) : c.nome) || veNomeClipe(c) || 'Camada';
    if (Math.abs((veVel(c) || 1) - 1) > 1e-4) avisos.push(`${nome}: ${veT('velocidade ≠ 100% ficou em 100%')}`);
    if (c.fx && c.fx.length) avisos.push(`${nome}: ${veT('efeitos não vão para o MOGRT')}`);
    if (c.mt || c.pai) avisos.push(`${nome}: ${veT('mãe/fosco não vão (a camada vai solta)')}`);
    if (c.k) Object.keys(c.k).forEach(ch => { if (/^(fx|mk|fm)\./.test(ch) && !/^fm\.[wh]$/.test(ch) && c.k[ch].length) avisos.push(`${nome}: ${veT('quadro-chave de efeito/máscara não vai')}`); });
    const p = veStaticProps(c);
    const base = {
        uid: c.uid || (c.uid = 'k' + Math.random().toString(36).slice(2, 9)), nome, ini: c.st, fim: veEnd(c), off: !!veClipOff(c),
        p: { x: p.x, y: p.y, sx: (p.sc ?? 100) * (p.sx ?? 1), sy: (p.sc ?? 100) * (p.sy ?? 1), rot: p.rot || 0, op: p.op ?? 100 },
        k: {},
    };
    const k = { x: veMgxChaves(c, 'x'), y: veMgxChaves(c, 'y'), esc: veMgxEscala(c, p), rot: veMgxChaves(c, 'rot'), op: veMgxChaves(c, 'op') };
    Object.keys(k).forEach(ch => { if (k[ch]) base.k[ch] = k[ch]; });
    if (m.kind === 'forma' && c.fm && (c.fm.t === 'ret' || c.fm.t === 'eli')) {
        if (c.mk && c.mk.length) avisos.push(`${nome}: ${veT('máscara da forma não vai')}`);
        const wk = veMgxChaves(c, 'fm.w'), hk = veMgxChaves(c, 'fm.h');
        if (wk || hk) {
            const tempos = [...new Set([...(wk || []), ...(hk || [])].map(q => q.t))].sort((a, b) => a - b);
            const val = (ch, t, fb) => { const ks = c.k && c.k[ch]; return ks && ks.length ? veKfValue(ks, (c.s || 0) + (t - c.st) * (veVel(c) || 1)) : fb; };
            base.k.tam = tempos.map(t => {
                const f = [wk, hk].map(l => l && l.find(q => Math.abs(q.t - t) < 1e-3)).find(Boolean) || {};
                const o = { t, v: [val('fm.w', t, c.fm.w), val('fm.h', t, c.fm.h)], i: f.i || 'lin' };
                if (f.b) o.b = f.b;
                return o;
            });
        }
        return { ...base, tipo: 'forma', forma: { t: c.fm.t === 'eli' ? 'elipse' : 'ret', w: c.fm.w, h: c.fm.h, cor: c.fm.cor, preencher: c.fm.pOn !== false, contorno: !!c.fm.cOn, cCor: c.fm.cCor, cLarg: c.fm.cLarg, raio: c.fm.raio } };
    }
    if (m.kind === 'cor') return { ...base, tipo: 'cor', cor: m.fill || '#000000', w: VE.seqW, h: VE.seqH };
    if (m.kind === 'image' && m.path) return { ...base, tipo: 'imagem', arquivo: m.path, w: m.w || (m.img && m.img.naturalWidth) || 0, h: m.h || (m.img && m.img.naturalHeight) || 0 };
    if (veIsTexto(c) && c.tx) {
        const x = c.tx, L = veTxLayout(x);
        const ox = x.alin === 'center' ? L.m + L.tw / 2 : x.alin === 'right' ? L.m + L.tw : L.m;
        base.p.ax = L.w / 2 - ox;                 // âncora do editor = centro do quadro do texto; a do After = origem do texto
        base.p.ay = L.h / 2 - (L.m + L.asc);
        if (x.fOn || x.sOn) avisos.push(`${nome}: ${veT('fundo e sombra do texto não vão')}`);
        return { ...base, tipo: 'texto', texto: { t: x.t, fonte: x.fam || x.fonte, peso: x.peso || (x.neg ? 700 : 400), ita: !!x.ita, tam: x.tam, alin: x.alin, cor: x.cor, esp: x.esp, ent: x.ent,
                                                   contorno: x.cOn ? { cor: x.cCor, larg: x.cLarg } : null } };
    }
    avisos.push(`${nome}: ${veT('este tipo de camada (vídeo/Comp) ainda não vai para o MOGRT')}`);
    return null;
}

// Campos do Gráficos essenciais que o editor sugere para o spec (o Pailer marca/desmarca na janela)
function veMgxCamposSugeridos(camadas) {
    const r = [];
    camadas.forEach(c => {
        const pre = c.nome;
        if (c.tipo === 'texto') r.push({ uid: c.uid, prop: 'texto', nome: `${pre} · ${veT('Texto')}`, on: true });
        if (c.tipo === 'cor' || (c.tipo === 'forma' && c.forma.preencher)) r.push({ uid: c.uid, prop: 'cor', nome: `${pre} · ${veT('Cor')}`, on: true });
        if (c.tipo === 'imagem') r.push({ uid: c.uid, prop: 'midia', nome: `${pre} · ${veT('Imagem')}`, on: true });
        r.push({ uid: c.uid, prop: 'x', nome: `${pre} · ${veT('Posição X')}`, on: false });
        r.push({ uid: c.uid, prop: 'y', nome: `${pre} · ${veT('Posição Y')}`, on: false });
        r.push({ uid: c.uid, prop: 'escala', nome: `${pre} · ${veT('Escala')}`, on: false });
        r.push({ uid: c.uid, prop: 'op', nome: `${pre} · ${veT('Opacidade')}`, on: false });
    });
    return r;
}

// Monta o spec das camadas selecionadas (trilha de baixo primeiro, como no After: a de cima por último)
function veMgxSpec(clips, nome) {
    const avisos = [];
    const camadas = clips.slice().sort((a, b) => a.tr - b.tr || a.st - b.st).map(c => veMgxCamada(c, avisos)).filter(Boolean);
    const t0 = Math.min(...clips.map(c => c.st)), t1 = Math.max(...clips.map(veEnd));
    // tudo no tempo da Comp do MOGRT, que começa na primeira camada
    const sh = t => +(t - t0).toFixed(4);
    camadas.forEach(c => {
        c.ini = sh(c.ini); c.fim = sh(c.fim);
        Object.values(c.k).forEach(l => l.forEach(q => { q.t = sh(q.t); }));
    });
    return { spec: { nome, w: VE.seqW, h: VE.seqH, fps: VE.fps || 30, dur: +(t1 - t0).toFixed(4), camadas, campos: [] }, avisos };
}

function veMogrtCriarDialogo(clips) {
    clips = (clips || veSelLista()).filter(c => VE.clips.includes(c));
    if (!clips.length) { veToast(veT('Selecione as camadas do MOGRT')); return; }
    const nome0 = (typeof veCompNomeLivre === 'function' ? veCompNomeLivre() : 'MOGRT').replace(/^Comp/, 'MOGRT');
    const { spec, avisos } = veMgxSpec(clips, nome0);
    if (!spec.camadas.length) { veToast(avisos[0] || veT('Nada para exportar')); return; }
    const sug = veMgxCamposSugeridos(spec.camadas);
    let md = $ve('ve-mgxdlg');
    if (md) md.remove();
    md = document.createElement('div');
    md.className = 've-modal';
    md.id = 've-mgxdlg';
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    md.innerHTML = `<div class="ve-modal-box ve-seqcfg-box" style="max-width:980px;width:auto">
        <div class="ve-modal-head"><span>${veT('Criar MOGRT')}</span><button class="ve-icon-btn" data-mg="fechar" tabindex="-1" title="Fechar (Esc)"><svg class="i"><use href="#i-x"/></svg></button></div>
        <div class="ve-modal-body" style="display:flex;gap:14px;align-items:flex-start">
            <canvas id="ve-mg-prev" style="background:#000;border-radius:6px;flex:none;width:380px"></canvas>
            <div style="width:520px;min-width:0">
            <div class="ve-field"><label for="ve-mg-nome">${veT('Nome do modelo')}</label><input class="ve-select" id="ve-mg-nome" maxlength="80" value="${esc(nome0)}"></div>
            <small class="ve-seqcfg-dica">${spec.camadas.length} ${veT('camadas')} · ${veShort(spec.dur)} · ${spec.w} × ${spec.h} · ${veT('campos do Gráficos essenciais (Premiere / After Effects):')}</small>
            <div style="max-height:280px;overflow:auto;margin-top:6px">${sug.map((s, i) => `<label style="display:flex;gap:6px;align-items:center;margin:2px 0"><input type="checkbox" data-mg-on="${i}"${s.on ? ' checked' : ''}><input class="ve-select" data-mg-nome="${i}" tabindex="-1" value="${esc(s.nome)}" style="flex:1;min-width:0"></label>`).join('')}</div>
            ${avisos.length ? `<small class="ve-seqcfg-dica" style="color:#e0a050">${[...new Set(avisos)].map(esc).join('<br>')}</small>` : ''}
            </div>
        </div>
        <div class="ve-modal-foot"><button class="ve-btn ve-btn-ghost" data-mg="fechar">${veT('Cancelar')}</button><button class="ve-btn ve-btn-primary" data-mg="ok">${veT('Criar MOGRT')}</button></div>
    </div>`;
    $ve('ve').appendChild(md);
    const ok = async () => {
        spec.nome = md.querySelector('#ve-mg-nome').value.trim() || nome0;
        spec.campos = sug.map((s, i) => ({ ...s, on: md.querySelector(`[data-mg-on="${i}"]`).checked, nome: md.querySelector(`[data-mg-nome="${i}"]`).value.trim() || s.nome })).filter(s => s.on)
            .map(({ uid, prop, nome }) => ({ uid, prop, nome }));
        md.remove();
        const r = await veMogrtExportar(spec);
        // além de salvar na pasta, as camadas viram o MOGRT na timeline
        if (r && r.success && r.path && typeof veMogrtAbrir === 'function') await veMogrtAbrir(r.path, { trocar: clips });
    };
    md.addEventListener('click', e => {
        const b = e.target.closest('[data-mg]');
        if (!b) { if (e.target === md) md.remove(); return; }
        if (b.dataset.mg === 'ok') ok(); else md.remove();
    });
    // teclado: já digita o nome; Enter cria; Tab desce pelas opções; Espaço marca/desmarca; Esc cancela
    md.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); md.remove(); }
        else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); ok(); }
    });
    md.hidden = false;
    veMgxPreview(md.querySelector('#ve-mg-prev'), clips);
    const campo = md.querySelector('#ve-mg-nome');
    campo.focus(); campo.select();
    setTimeout(() => { if (document.body.contains(campo)) { campo.focus(); campo.select(); } }, 30);
}

// Prévia do MOGRT na caixa: só as camadas escolhidas, fundo preto, animação em loop (para quando a caixa fecha)
function veMgxPreview(cv, clips) {
    if (!cv || typeof veDesenharItens !== 'function' || typeof veMoFonte !== 'function') return;
    const W = VE.seqW, H = VE.seqH, larg = 380, pv = larg / W;
    cv.width = larg; cv.height = Math.round(H * pv);
    cv.style.height = cv.height + 'px';
    const ctx = cv.getContext('2d');
    const ord = clips.slice().sort((a, b) => a.tr - b.tr || a.st - b.st);
    const t0 = Math.min(...clips.map(c => c.st)), t1 = Math.max(...clips.map(veEnd)), dur = Math.max(0.04, t1 - t0);
    const ini = performance.now();
    let ocupado = false;
    const quadro = async () => {
        if (!document.body.contains(cv)) return;
        if (!ocupado) {
            ocupado = true;
            const t = t0 + ((performance.now() - ini) / 1000) % dur;
            try {
                const itens = [];
                for (const c of ord) if (t >= c.st && t < veEnd(c)) itens.push({ c, src: await veMoFonte(c, t, pv) });
                const ph = VE.playhead; VE.playhead = t;
                try {
                    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
                    ctx.setTransform(pv, 0, 0, pv, 0, 0); ctx.imageSmoothingQuality = 'high';
                    veDesenharItens(ctx, cv, itens, pv, t, true);
                } finally { VE.playhead = ph; }
            } catch (e) { console.warn('[MOGRT] prévia', e); }
            ocupado = false;
        }
        requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
}

// Miniatura do MOGRT: o quadro do monitor (a agulha precisa estar com as camadas visíveis)
function veMgxThumb() {
    try {
        const cv = $ve('ve-canvas');
        if (!cv || !cv.width) return null;
        const s = 320 / cv.width, o = document.createElement('canvas');
        o.width = 320; o.height = Math.round(cv.height * s);
        o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height);
        return o.toDataURL('image/png');
    } catch (e) { return null; }
}

async function veMogrtExportar(spec) {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.ve_mogrt_exportar) { veToast(veT('Exportar MOGRT não está disponível aqui')); return null; }
    // sem destino fixo: vai para a pasta MOGRT ao lado do projeto; projeto nunca salvo pede para salvar antes
    if (!spec.saida && !spec.pasta) {
        if (!VE.projectPath) {
            veToast(veT('Salve o projeto primeiro: o MOGRT fica numa pasta ao lado dele'));
            const ok = typeof veSaveProject === 'function' ? await veSaveProject(true) : false;
            if (!ok || !VE.projectPath) return { success: false, cancelled: true };
        }
        spec.pasta = VE.projectPath.replace(/[\\/][^\\/]*$/, '') + '\\MOGRT';
    }
    veToast(veT('Criando MOGRT…'));
    if (!spec.thumb) spec.thumb = veMgxThumb();
    const r = await api.ve_mogrt_exportar(spec, spec.saida || '');
    if (!r || !r.success) { if (!(r && r.cancelled)) veToast(`${veT('Erro ao criar MOGRT')}: ${(r && r.error) || ''}`); return r; }
    veToast(`${veT('MOGRT criado')}: ${r.path} · ${r.campos} ${veT('campos')}${r.avisos && r.avisos.length ? ' · ' + r.avisos.length + ' ' + veT('avisos') : ''}`);
    return r;
}

// =========================================================
// Pocket Editor — painel Projeto (como o Project do Premiere): os materiais do projeto
// Tudo o que o projeto usa ou vai usar: o vídeo, imagens, áudios, camadas de ajuste, legendas (.srt) e outros
// vídeos, organizados em pastas (bins). Recebe arquivos e pastas arrastados do Windows (ou Importar); dá para
// criar pastas, arrastar itens para dentro delas, recortar/copiar/colar, duplicar, renomear, dar cor e apagar.
// Arrastar um item para a timeline (ou para o monitor) coloca ele na sequência.
// Dados: VE.media[id] ganha pasta (id da pasta), cor e nome (renomeado); VE.bins = [{id, nome, pai, cor, aberta}].
// O id da mídia é o índice em VE.media: apagar do projeto marca removido (não reordena).
// =========================================================

// pasta = pasta aberta no modo grade (o modo e o tamanho do card ficam em PREFS: pjModo, pjTam)
const VEPJ = { sel: new Set(), foco: null, busca: '', clip: null, ordem: { col: 'nome', dir: 1 }, conf: 0, nBin: 0, pasta: null };
const vePjEmGrade = () => PREFS.pjModo === 'grade';
const vePjTam = () => Math.max(90, Math.min(260, +PREFS.pjTam || 132));

const VE_PJ_TIPOS = {
    video: ['i-film', 'Vídeo'], image: ['i-image', 'Imagem'], audio: ['i-music', 'Áudio'],
    ajuste: ['i-sliders', 'Camada de ajuste'], legenda: ['i-captions', 'Legendas'], timeline: ['i-film', 'Timeline'],
    cor: ['i-swatch', 'Cor sólida'], comp: ['i-layers', 'Comp'],
};
// tipo mostrado no painel (a Comp é uma mídia de vídeo por baixo: editor-comp.js)
const vePjTipo = m => VE_PJ_TIPOS[m.comp ? 'comp' : m.kind];
const VE_EXT_LEG = /\.(srt|vtt|ass|ssa|sbv|txt)$/i;   // legendas (Functions/legendas_formatos.py)

// (variações de Comp com Propriedades essenciais — m.ovDe — ficam escondidas: são da faixa, não do Projeto)
const vePjMidia = () => VE.media.filter(m => m && !m.removido && !m.base && m.rvDe == null && m.stDe == null && m.rmxDe == null && m.ovDe == null && VE_PJ_TIPOS[m.kind]);
const vePjNome = m => m.nome || m.name || vePjTipo(m)[1];
const vePjBin = id => (VE.bins || []).find(b => b.id === id);
function vePjUso(m) {
    if (m.kind === 'timeline') return m.sequenceId === VE.activeSequence ? 'ativa' : '';
    if (typeof veSeqSalvarAtiva === 'function') veSeqSalvarAtiva();
    const seqs = VE.sequences && VE.sequences.length ? VE.sequences : [{ clips: VE.clips }];
    return seqs.reduce((n, s) => n + (s.clips || []).filter(c => (c.m || 0) === m.id).length, 0);
}
// pasta do item (a de uma pasta que não existe mais = raiz)
const vePjPastaDe = m => (m.pasta && vePjBin(m.pasta) ? m.pasta : null);
function vePjNovoBin(nome, pai = null) {
    VE.bins = VE.bins || [];
    const b = { id: 'p' + Date.now().toString(36) + (VEPJ.nBin++), nome, pai, aberta: true };
    VE.bins.push(b);
    return b;
}
function vePjDescendentes(id) {
    const out = new Set([id]);
    let mudou = true;
    while (mudou) { mudou = false; (VE.bins || []).forEach(b => { if (b.pai && out.has(b.pai) && !out.has(b.id)) { out.add(b.id); mudou = true; } }); }
    return out;
}
function vePjAlterou() { if (!VE.dirty) { VE.dirty = true; veUpdateTitle(); } vePjRender(); }

// Duração e informações de cada item (colunas)
function vePjInfo(m) {
    if (m.kind === 'timeline') {
        const seq = (VE.sequences || []).find(s => s.id === m.sequenceId);
        const dur = m.sequenceId === VE.activeSequence ? VE.dur : veSeqDur(seq);
        return { dur, info: m.sequenceId === VE.activeSequence ? veT('aberta agora') : `${(seq && (seq.clips || []).length) || 0} clipes` };
    }
    if (veMediaOffline(m)) return { dur: m.dur || (m.info && m.info.duration) || null, info: veT('Mídia offline · relinque ou apague') };
    if (m.comp) {
        const seq = (VE.sequences || []).find(s => s.id === m.sequenceId), r = typeof veCompInfo === 'function' ? veCompInfo(m) : null;
        const n = m.sequenceId === VE.activeSequence ? VE.clips.length : ((seq && seq.clips) || []).length;
        return { dur: m.dur || (m.info && m.info.duration) || null, info: `${n} ${veT(n === 1 ? 'camada' : 'camadas')}${r ? ' · ' + r : m.sequenceId === VE.activeSequence ? ' · ' + veT('aberta agora') : ''}` };
    }
    if (m.kind === 'video') {
        const inf = m.id === 0 ? VE.info : m.info, fps = inf && (m.id === 0 ? VE.fps : inf.fps);
        if (m.erro) return { dur: null, info: veT('erro: ') + m.erro };
        if (!inf) return { dur: null, info: veT('preparando...') };
        const estado = !m.id || m.url ? '' : m.leve ? ` · ${veT('prévia ao usar')}` : ` · ${veT('prévia')} ${m.pct || 0}%`;
        return { dur: m.id === 0 ? VE.srcDur : inf.duration, info: `${inf.width}×${inf.height} · ${String(+(fps || 30).toFixed(2)).replace('.', ',')} qps${estado}` };
    }
    if (m.kind === 'image') return { dur: null, info: m.w ? `${m.w}×${m.h}` : '' };
    if (m.kind === 'cor') return { dur: null, info: `${String(m.fill || '').toUpperCase()} · ${VE.seqW}×${VE.seqH}` };
    if (m.kind === 'audio') return { dur: m.dur || null, info: '48 kHz' };
    if (m.kind === 'legenda') return { dur: m.itens && m.itens.length ? m.itens[m.itens.length - 1].en : null, info: `${(m.itens || []).length} legendas` };
    return { dur: null, info: '' };
}

// ─────────────────────────── lista ───────────────────────────
function vePjFilhos(pai) {
    const bins = (VE.bins || []).filter(b => (b.pai || null) === pai);
    const med = vePjMidia().filter(m => vePjPastaDe(m) === pai);
    const { col, dir } = VEPJ.ordem;
    const chave = m => col === 'tipo' ? vePjTipo(m)[1] : col === 'dur' ? (vePjInfo(m).dur || 0) : vePjNome(m).toLowerCase();
    bins.sort((a, b) => a.nome.localeCompare(b.nome) * (col === 'nome' ? dir : 1));
    med.sort((a, b) => { const x = chave(a), y = chave(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    return { bins, med };
}

function vePjLinhaMidia(m, nivel) {
    const k = 'm:' + m.id, [ic, tipo] = vePjTipo(m), inf = vePjInfo(m), uso = vePjUso(m);
    const cor = m.cor ? veCor({ cor: m.cor }) : null;
    const ativa = m.kind === 'timeline' && m.sequenceId === VE.activeSequence;
    const lost = veMediaOffline(m);
    return `<div class="ve-pj-row${VEPJ.sel.has(k) ? ' sel' : ''}${ativa ? ' atual' : ''}${m.kind === 'video' && m.id && !m.url ? ' fraco' : ''}${lost ? ' lost' : ''}" data-k="${k}" data-kind="${m.kind}" draggable="true" style="--n:${nivel}">
        <span class="ve-pj-cor"${cor ? ` style="background:${cor}"` : ''}></span><span class="ve-pj-seta"></span>
        <svg class="i"><use href="#${ic}"/></svg><span class="ve-pj-nome" title="${veEsc(m.path || vePjNome(m))}">${veEsc(vePjNome(m))}</span>${veMelSelo(m)}
        <span class="ve-pj-c">${veT(tipo)}</span><span class="ve-pj-c mono">${inf.dur ? veTC(inf.dur).slice(0, 11) : ''}</span>
        <span class="ve-pj-c">${veEsc(inf.info)}</span><span class="ve-pj-c mono">${uso || ''}</span></div>`;
}

function vePjLinhaBin(b, nivel) {
    const k = 'b:' + b.id, cor = b.cor ? veCor({ cor: b.cor }) : null;
    const n = vePjMidia().filter(m => vePjDescendentes(b.id).has(m.pasta)).length;
    return `<div class="ve-pj-row bin${VEPJ.sel.has(k) ? ' sel' : ''}" data-k="${k}" draggable="true" style="--n:${nivel}">
        <span class="ve-pj-cor"${cor ? ` style="background:${cor}"` : ''}></span><span class="ve-pj-seta" data-seta>${b.aberta ? '▾' : '▸'}</span>
        <svg class="i"><use href="#i-folder"/></svg><span class="ve-pj-nome">${veEsc(b.nome)}</span>
        <span class="ve-pj-c">${veT('Pasta')}</span><span class="ve-pj-c"></span><span class="ve-pj-c">${n} ${veT(n === 1 ? 'item' : 'itens')}</span><span class="ve-pj-c"></span></div>`;
}

function vePjArvore(pai, nivel) {
    const { bins, med } = vePjFilhos(pai);
    return bins.map(b => vePjLinhaBin(b, nivel) + (b.aberta ? vePjArvore(b.id, nivel + 1) : '')).join('') +
        med.map(m => vePjLinhaMidia(m, nivel)).join('');
}

// Capa de uma timeline: o primeiro quadro da camada de base (a trilha mais baixa com imagem/vídeo no começo;
// vídeo com transparência — GC, assinatura — e logos por cima não contam se houver outra)
function veSeqCapa(seqId) {
    const seq = (VE.sequences || []).find(s => s.id === seqId);
    const clips = seqId === VE.activeSequence ? VE.clips : (seq && seq.clips) || [];
    const cands = clips.filter(c => {
        const m = VE.media[c.m || 0];
        return m && !m.removido && !veMediaOffline(m) && c.x !== 'a' && (m.kind === 'image' || m.kind === 'video');
    });
    if (!cands.length) return '';
    const alfa = c => { const m = VE.media[c.m || 0]; return m.kind === 'image' || !!(m.info && m.info.alfa); };
    const c = cands.sort((a, b) => a.st - b.st || alfa(a) - alfa(b) || a.tr - b.tr)[0];
    const m = VE.media[c.m || 0];
    if (m.kind === 'image') return m.url || '';
    const th = (m.id === 0 ? VE.thumbs : m.thumbs) || [];
    const tb = th.length ? veThumbFor(c.s + 0.05, th) || th[0] : null;
    return tb ? tb.url : '';
}

// ─────────────────────────── grade (cards com prévia, como o modo ícones do Premiere) ───────────────────────────
// capa do card: a imagem, ou a miniatura do vídeo no ponto f (0..1) — passar o mouse percorre o vídeo
function vePjCapa(m, f = 0.35) {
    if (veMediaOffline(m)) return '';
    if (m.kind === 'timeline') return veSeqCapa(m.sequenceId);
    if (m.kind === 'image') return m.url || '';
    const th = m.kind === 'video' ? (m.id === 0 ? VE.thumbs : m.thumbs) || [] : [];
    return th.length ? th[Math.min(th.length - 1, Math.floor(f * th.length))].url : '';
}

function vePjCardMidia(m) {
    const k = 'm:' + m.id, [ic, tipo] = vePjTipo(m), inf = vePjInfo(m), capa = vePjCapa(m);
    const cor = m.cor ? veCor({ cor: m.cor }) : null;
    const ativa = m.kind === 'timeline' && m.sequenceId === VE.activeSequence;
    const lost = veMediaOffline(m);
    return `<div class="ve-pj-card${VEPJ.sel.has(k) ? ' sel' : ''}${ativa ? ' atual' : ''}${m.kind === 'video' && m.id && !m.url ? ' fraco' : ''}${lost ? ' lost' : ''}" data-k="${k}" data-kind="${m.kind}" draggable="true" title="${veEsc((m.path || vePjNome(m)) + (inf.info ? '\n' + inf.info : ''))}">
        <div class="ve-pj-capa">${m.kind === 'cor' ? `<div class="ve-pj-swatch" style="background:${veEsc(m.fill || '#000')}"></div>` : lost ? `<div class="ve-pj-lost">${veT('MÍDIA OFFLINE')}</div>` : capa ? `<img src="${veEsc(capa)}" alt="" draggable="false" crossorigin="anonymous">${m.kind === 'timeline' ? `<svg class="i ve-pj-capa-ic"><use href="#${ic}"/></svg>` : ''}` : `<svg class="i"><use href="#${ic}"/></svg>`}
            ${inf.dur ? `<span class="ve-pj-dur">${veTC(inf.dur).slice(0, 11)}</span>` : ''}</div>
        <div class="ve-pj-rotulo"><span class="ve-pj-cor"${cor ? ` style="background:${cor}"` : ''}></span><svg class="i"><use href="#${ic}"/></svg><span class="ve-pj-nome">${veEsc(vePjNome(m))}</span></div>${veMelSelo(m)}
        <div class="ve-pj-sub">${veT(tipo)}${inf.info ? ' · ' + veEsc(inf.info) : ''}</div></div>`;
}

function vePjCardBin(b) {
    const k = 'b:' + b.id, cor = b.cor ? veCor({ cor: b.cor }) : null;
    const n = vePjMidia().filter(m => vePjDescendentes(b.id).has(m.pasta)).length;
    return `<div class="ve-pj-card bin${VEPJ.sel.has(k) ? ' sel' : ''}" data-k="${k}" draggable="true" title="${veT('Clique duas vezes para abrir a pasta')}">
        <div class="ve-pj-capa"><svg class="i"><use href="#i-folder"/></svg></div>
        <div class="ve-pj-rotulo"><span class="ve-pj-cor"${cor ? ` style="background:${cor}"` : ''}></span><svg class="i"><use href="#i-folder"/></svg><span class="ve-pj-nome">${veEsc(b.nome)}</span></div>
        <div class="ve-pj-sub">${n} ${veT(n === 1 ? 'item' : 'itens')}</div></div>`;
}

// caminho da pasta aberta na grade (clicar volta para ela)
function vePjTrilha() {
    const cad = [];
    for (let b = vePjBin(VEPJ.pasta); b; b = b.pai ? vePjBin(b.pai) : null) cad.unshift(b);
    return `<div class="ve-pj-trilha"><button data-ir="" title="${veT('Voltar para a raiz do projeto')}"><svg class="i"><use href="#i-folder"/></svg>${veT('Projeto')}</button>` +
        cad.map(b => `<span>›</span><button data-ir="${b.id}">${veEsc(b.nome)}</button>`).join('') + '</div>';
}

function vePjGrade() {
    if (VEPJ.pasta && !vePjBin(VEPJ.pasta)) VEPJ.pasta = null;
    const { bins, med } = vePjFilhos(VEPJ.pasta);
    const cards = bins.map(vePjCardBin).join('') + med.map(vePjCardMidia).join('');
    return (VEPJ.pasta ? vePjTrilha() : '') +
        `<div class="ve-pj-grade">${cards || `<div class="ve-clips-empty">${veT('Pasta vazia')}</div>`}</div>`;
}

// pasta mostrada no painel: a aberta na grade; na lista, a raiz
const vePjPastaVista = () => (vePjEmGrade() && !VEPJ.busca.trim() && vePjBin(VEPJ.pasta) ? VEPJ.pasta : null);

function vePjAbrirPasta(id) {
    VEPJ.pasta = id || null;
    VEPJ.sel.clear();
    VEPJ.foco = null;
    vePjRender();
}

function vePjModo(modo) {
    PREFS.pjModo = modo === 'grade' ? 'grade' : 'lista';
    prefsSave();
    vePjRender();
}

function vePjTamanho(v) {
    PREFS.pjTam = +v;
    const box = $ve('ve-pj');
    if (box) box.style.setProperty('--pj-card', vePjTam() + 'px');
    clearTimeout(VEPJ.tamT);
    VEPJ.tamT = setTimeout(prefsSave, 400);
}

function vePjRender() {
    const box = $ve('ve-pj-lista');
    if (!box) return;
    if (VE.ready && typeof veSeqSalvarAtiva === 'function') veSeqSalvarAtiva();
    const grade = vePjEmGrade(), pj = $ve('ve-pj');
    pj.classList.toggle('grade', grade);
    pj.style.setProperty('--pj-card', vePjTam() + 'px');
    pj.querySelectorAll('[data-pj-modo]').forEach(b => b.classList.toggle('on', (b.dataset.pjModo === 'grade') === grade));
    const tam = pj.querySelector('.ve-pj-tam');
    if (tam) tam.value = vePjTam();
    const total = vePjMidia().length + (VE.bins || []).length;
    $ve('ve-pj-conta').textContent = VEPJ.sel.size ? `${VEPJ.sel.size} de ${total} selecionado(s)` : `${total} ${total === 1 ? 'item' : 'itens'}`;
    $ve('ve-pj-proj').textContent = VE.projectPath ? VE.projectPath.split(/[\\/]/).pop() : (VE.ready ? veT('Projeto não salvo') : '');
    if (!VE.ready) { box.innerHTML = `<div class="ve-clips-empty">${veT('Crie um projeto ou importe mídia. Pastas, camadas de ajuste e cores sólidas podem nascer antes de qualquer vídeo.')}</div>`; return; }
    const q = VEPJ.busca.trim().toLowerCase();
    if (q) {
        const achados = vePjMidia().filter(m => vePjNome(m).toLowerCase().includes(q));
        box.innerHTML = !achados.length ? `<div class="ve-clips-empty">${veT('Nada encontrado')}</div>`
            : grade ? `<div class="ve-pj-grade">${achados.map(vePjCardMidia).join('')}</div>` : achados.map(m => vePjLinhaMidia(m, 0)).join('');
        return;
    }
    box.innerHTML = grade ? vePjGrade() : vePjArvore(null, 0) + '<div class="ve-pj-fim" data-k="raiz"></div>';
}

// ─────────────────────────── importar ───────────────────────────
function vePjAddMidia(obj, pasta) {
    const m = { ...obj, id: VE.media.length, pasta: pasta || null };
    VE.media.push(m);
    return m;
}

async function vePjImportarArquivo(path, pasta) {
    const api = window.pywebview.api, nome = path.split(/[\\/]/).pop();
    // PSD/PSB: Comp com as camadas, só no projeto (editor-psd.js)
    if (typeof VE_EXT_PSD !== 'undefined' && VE_EXT_PSD.test(path)) return !!(await vePsdAbrir(path, { pasta, soProjeto: true }));
    if (typeof VE_EXT_MOGRT !== 'undefined' && VE_EXT_MOGRT.test(path)) return !!(await veMogrtAbrir(path, { pasta, soProjeto: true }));
    if (VE_EXT_IMG.test(path)) {
        const r = await api.video_cutter_add_media(path);
        if (!r || !r.success) return false;
        const m = vePjAddMidia({ kind: 'image', path: r.path, url: r.url, name: r.name, img: new Image(), w: 0, h: 0 }, pasta);
        m.img.crossOrigin = 'anonymous';
        m.img.onload = () => { m.w = m.img.naturalWidth; m.h = m.img.naturalHeight; vePjRender(); };
        m.img.src = r.url;
        return true;
    }
    if (EXT_AUDIO.test(path) && !EXT_VIDEO.test(path)) {
        const r = await api.video_cutter_add_audio(path);
        if (!r || !r.success) return false;
        const m = vePjAddMidia({ kind: 'audio', path: r.path, name: r.name, dur: r.dur, peaks: r.peaks || [], url: r.url, quadros: r.quadros }, pasta);
        veAudioRegistrar(m.id, r.url, r.quadros);
        return true;
    }
    if (VE_EXT_LEG.test(path)) {
        const r = await api.ve_ler_legenda(path);
        if (!r || !r.success || !r.itens.length) { veToast(`${nome}: ${(r && r.error) || veT('nenhuma legenda encontrada')}`); return false; }
        vePjAddMidia({ kind: 'legenda', path, name: nome, itens: r.itens }, pasta);
        return true;
    }
    if (EXT_VIDEO.test(path)) {
        if (path === VE.path) { VEPJ._jaTem = (VEPJ._jaTem || 0) + 1; return false; }   // a mídia principal já está no painel
        veMidiaPreparar(vePjAddMidia({ kind: 'video', path, name: nome }, pasta));
        return true;
    }
    return false;
}

async function vePjImportarPasta(path, pai) {
    const r = await window.pywebview.api.ve_listar_pasta(path);
    if (!r || !r.success) return 0;
    const b = vePjNovoBin(r.nome, pai);
    let n = 0;
    for (const a of r.arquivos) if (await vePjImportarArquivo(a, b.id)) n++;
    const sub = async (no, paiId) => {
        const bb = vePjNovoBin(no.nome, paiId);
        for (const a of no.arquivos) if (await vePjImportarArquivo(a, bb.id)) n++;
        for (const p of no.pastas) await sub(p, bb.id);
    };
    for (const p of r.pastas) await sub(p, b.id);
    return n;
}

// itens = [{path, pasta: bool}]; destino = pasta do projeto (ou raiz)
async function vePjImportar(itens, destino = vePjDestino()) {
    if (!VE.ready) {
        if (typeof veCriarProjetoVazio === 'function') veCriarProjetoVazio({ quieto: true });
        if (!VE.ready) { veToast('Crie um projeto primeiro'); return; }
    }
    veToast('Importando...');
    let n = 0;
    VEPJ._jaTem = 0;
    for (const it of itens) n += it.pasta ? await vePjImportarPasta(it.path, destino) : (await vePjImportarArquivo(it.path, destino) ? 1 : 0);
    vePjAlterou();
    veToast(n ? `${n} ${n === 1 ? 'item importado' : 'itens importados'} para o projeto`
        : VEPJ._jaTem ? 'Este vídeo já está no projeto' : 'Nenhum arquivo compatível');
}

function vePjImportarDialogo() {
    if (!VE.ready && typeof veCriarProjetoVazio === 'function') veCriarProjetoVazio({ quieto: true });
    if (!VE.ready) return;
    window.pywebview.api.ve_importar_dialogo().then(r => {
        if (r && r.success) vePjImportar(r.paths.map(path => ({ path, pasta: false })));
    });
}

// Pasta onde entram itens novos/colados: a pasta selecionada, ou a pasta do item selecionado
function vePjDestino() {
    const k = VEPJ.foco || [...VEPJ.sel][0];
    if (!k) return vePjPastaVista();
    if (k.startsWith('b:')) return k.slice(2);
    const m = VE.media[+k.slice(2)];
    return (m && m.pasta) || null;
}

function vePjNovaPasta() {
    if (!VE.ready && typeof veCriarProjetoVazio === 'function') veCriarProjetoVazio({ quieto: true });
    if (!VE.ready) return;
    const b = vePjNovoBin(veT('Nova pasta'), vePjDestino());
    const pai = vePjBin(b.pai);
    if (pai) pai.aberta = true;
    VEPJ.sel = new Set(['b:' + b.id]);
    VEPJ.foco = 'b:' + b.id;
    vePjAlterou();
    vePjRenomear('b:' + b.id);
}

function vePjNovoAjuste() {
    if (!VE.ready && typeof veCriarProjetoVazio === 'function') veCriarProjetoVazio({ quieto: true });
    if (!VE.ready) return;
    const n = vePjMidia().filter(m => m.kind === 'ajuste').length + 1;
    const m = vePjAddMidia({ kind: 'ajuste', name: 'Camada de ajuste', nome: n > 1 ? `${veT('Camada de ajuste')} ${n}` : undefined }, vePjDestino());
    VEPJ.sel = new Set(['m:' + m.id]);
    vePjAlterou();
    veToast('Camada de ajuste criada: arraste para a timeline');
}

// ─────────────────────────── editar ───────────────────────────
function vePjRenomear(k) {
    const row = $ve('ve-pj-lista').querySelector(`[data-k="${k}"] .ve-pj-nome`);
    if (!row) return;
    const b = k.startsWith('b:') ? vePjBin(k.slice(2)) : null, m = b ? null : VE.media[+k.slice(2)];
    const inp = row.ownerDocument.createElement('input');
    inp.className = 've-pj-ren';
    inp.value = b ? b.nome : vePjNome(m);
    row.replaceWith(inp);
    inp.focus(); inp.select();
    let feito = false;
    const fim = ok => {
        if (feito) return;
        feito = true;
        const v = inp.value.trim();
        if (ok && v) {
            if (b) b.nome = v;
            else {
                m.nome = v;
                if (m.kind === 'timeline' || m.comp) {
                    const seq = (VE.sequences || []).find(s => s.id === m.sequenceId);
                    if (seq) seq.name = v;
                }
            }
            vePjAlterou();
            if (!b && (m.kind === 'timeline' || m.comp)) veSeqTabsRender();
        } else vePjRender();
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') fim(true); if (e.key === 'Escape') fim(false); });
    inp.addEventListener('blur', () => setTimeout(() => fim(true), 0));
}

function vePjCopiaMidia(m, pasta) {
    if (m.kind === 'timeline') {
        return typeof veCreateTimeline === 'function' ? veCreateTimeline({ cloneId: m.sequenceId, pasta }) && veSeqMedia(VE.activeSequence) : null;
    }
    if (m.comp) return veCompDuplicar(m, pasta);   // Comp nova com a timeline copiada (editor-comp.js)
    const n = vePjAddMidia({ ...m, nome: `${vePjNome(m)} ${veT('cópia')}`, itens: m.itens ? m.itens.map(x => ({ ...x })) : undefined }, pasta);
    delete n.removido;
    if (n.kind === 'audio' && n.url) veAudioRegistrar(n.id, n.url, n.quadros);
    if (n.kind === 'video') {
        // outro item do mesmo arquivo: prévia e áudio próprios (preparados de novo; o que já existe em disco é reaproveitado)
        ['url', 'info', 'thumbs', 'peaks', 'dur', 'pct', 'erro'].forEach(k => delete n[k]);
        n.path = n.path || VE.path;
        veMidiaPreparar(n);
    }
    return n;
}

function vePjCopiaBin(b, pai) {
    const nb = vePjNovoBin(`${b.nome} ${veT('cópia')}`, pai);
    nb.cor = b.cor;
    (VE.bins || []).filter(x => x.pai === b.id).forEach(x => vePjCopiaBin(x, nb.id));
    vePjMidia().filter(m => m.pasta === b.id).forEach(m => vePjCopiaMidia(m, nb.id));
    return nb;
}

function vePjDuplicar(keys = [...VEPJ.sel]) {
    if (!keys.length) return;
    keys.forEach(k => {
        if (k.startsWith('b:')) { const b = vePjBin(k.slice(2)); if (b) vePjCopiaBin(b, b.pai); }
        else { const m = VE.media[+k.slice(2)]; if (m) vePjCopiaMidia(m, m.pasta); }
    });
    vePjAlterou();
    veToast(keys.length === 1 ? 'Item duplicado' : `${keys.length} itens duplicados`);
}

function vePjMover(keys, destino) {
    const proibido = new Set();
    keys.filter(k => k.startsWith('b:')).forEach(k => vePjDescendentes(k.slice(2)).forEach(x => proibido.add(x)));
    if (destino && proibido.has(destino)) { veToast('Uma pasta não pode ir para dentro dela mesma'); return false; }
    keys.forEach(k => {
        if (k.startsWith('b:')) { const b = vePjBin(k.slice(2)); if (b) b.pai = destino || null; }
        else { const m = VE.media[+k.slice(2)]; if (m) m.pasta = destino || null; }
    });
    const d = vePjBin(destino);
    if (d) d.aberta = true;
    vePjAlterou();
    return true;
}

function vePjCopiar(modo) {
    if (!VEPJ.sel.size) return;
    VEPJ.clip = { modo, keys: [...VEPJ.sel] };
    veToast(modo === 'recortar' ? 'Recortado: Ctrl+V cola na pasta selecionada' : 'Copiado: Ctrl+V cola na pasta selecionada');
}

function vePjColar() {
    const cb = VEPJ.clip;
    if (!cb) return;
    const destino = vePjDestino();
    if (cb.modo === 'recortar') { if (vePjMover(cb.keys, destino)) VEPJ.clip = null; return; }
    cb.keys.forEach(k => {
        if (k.startsWith('b:')) { const b = vePjBin(k.slice(2)); if (b) vePjCopiaBin(b, destino); }
        else { const m = VE.media[+k.slice(2)]; if (m && !m.removido) vePjCopiaMidia(m, destino); }
    });
    vePjAlterou();
}

function vePjApagar(keys = [...VEPJ.sel]) {
    if (!keys.length) return;
    const bins = new Set();
    keys.filter(k => k.startsWith('b:')).forEach(k => vePjDescendentes(k.slice(2)).forEach(x => bins.add(x)));
    const midias = new Set(keys.filter(k => k.startsWith('m:')).map(k => +k.slice(2)));
    vePjMidia().forEach(m => { if (bins.has(m.pasta)) midias.add(m.id); });
    [...midias].forEach(id => {
        const m = VE.media[id];
        if (m && m.kind === 'timeline') {
            veDeleteTimeline(m.sequenceId);
            midias.delete(id);
        }
    });
    if (!midias.size && !bins.size) { VEPJ.sel.clear(); vePjRender(); return; }
    if (midias.has(0) && !veMediaOffline(VE.media[0])) { veToast('O vídeo principal do projeto não pode ser apagado'); midias.delete(0); if (!midias.size && !bins.size) return; }
    if (typeof veSeqSalvarAtiva === 'function') veSeqSalvarAtiva();
    const seqs = VE.sequences && VE.sequences.length ? VE.sequences : [{ id: VE.activeSequence, clips: VE.clips }];
    const usados = seqs.reduce((n, s) => n + (s.clips || []).filter(c => midias.has(c.m || 0)).length, 0);
    // em uso na timeline: pede confirmação (clicar/apertar de novo), como o aviso do Premiere
    if (usados && !(VEPJ.conf && Date.now() - VEPJ.conf < 5000)) {
        VEPJ.conf = Date.now();
        veToast(`${usados} clipe(s) da timeline usam esse material e sairão junto. Apague de novo para confirmar.`);
        return;
    }
    VEPJ.conf = 0;
    if (usados) {
        vePushHistory();
        seqs.forEach(s => { s.clips = (s.clips || []).filter(c => !midias.has(c.m || 0)); });
        const ativa = seqs.find(s => s.id === VE.activeSequence);
        VE.clips = ativa ? ativa.clips : VE.clips.filter(c => !midias.has(c.m || 0));
        VE.sel = -1;
        veRelayout();
        veAfterEdit(Math.min(VE.playhead, VE.dur));
    }
    midias.forEach(id => {
        VE.media[id].removido = true;
        if (id === 0) {
            VE.path = null;
            VE.info = { duration: 0, fps: VE.fps || 30, width: VE.seqW, height: VE.seqH, has_audio: false, offline: true };
            VE.srcDur = 0;
            VE.thumbs = [];
            VE.peaks = [];
            $ve('ve-export-btn').disabled = true;
            $ve('ve-meta').textContent = 'Mídia principal removida';
        }
    });
    VE.bins = (VE.bins || []).filter(b => !bins.has(b.id));
    VEPJ.sel.clear();
    vePjAlterou();
}

function vePjCor(keys, cor) {
    keys.forEach(k => {
        const o = k.startsWith('b:') ? vePjBin(k.slice(2)) : VE.media[+k.slice(2)];
        if (!o) return;
        if (cor) o.cor = cor; else delete o.cor;
    });
    vePjAlterou();
}

function vePjRelink(id) {
    const m = VE.media[id];
    if (!m || m.removido || !['video', 'audio', 'image'].includes(m.kind)) return;
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.select_file) { veToast('A ponte com o app ainda não está pronta'); return; }
    api.select_file('video-cutter').then(r => {
        if (!r || !r.success || !r.path) return;
        veTrocarArquivo(m, r.path);
    });
}

// O arquivo é do mesmo tipo da mídia? (substituir/relincar)
function veArquivoServe(m, path) {
    if (m.kind === 'image') return VE_EXT_IMG.test(path);
    if (m.kind === 'audio') return EXT_AUDIO.test(path) && !EXT_VIDEO.test(path);
    return EXT_VIDEO.test(path) || EXT_AUDIO.test(path);
}

// Substituir mídia (Replace Footage do Premiere) / relincar: a mídia passa a usar outro arquivo e TODOS os clipes
// dela na timeline (cortes, posições, efeitos) continuam iguais — só a imagem/o som mudam. Ex.: o mesmo vídeo com
// o som melhorado em outro programa.
function veTrocarArquivo(m, path, silencioso) {
    const api = window.pywebview.api, nome = vePathNome(path);
    if (!veArquivoServe(m, path)) {
        veToast(m.kind === 'image' ? 'Escolha um arquivo de imagem' : m.kind === 'audio' ? 'Escolha um arquivo de áudio' : 'Escolha um vídeo ou áudio');
        return false;
    }
    const substituindo = !veMediaOffline(m);
    if (typeof veCacheInvalidate === 'function') veCacheInvalidate();   // o monitor não mostra quadros do arquivo antigo
    if (typeof vePrInvalidar === 'function') vePrInvalidar();
    // cópias invertidas (Reverse Speed) da mídia antiga: geradas de novo a partir do arquivo novo
    const invertidas = VE.media.filter(x => x && !x.removido && x.rvDe === m.id);
    ['mel', 'melOff', '_aMel', '_aOrig'].forEach(k => delete m[k]);
    Object.assign(m, { path, name: m.nome ? m.name || nome : nome });
    delete m.offline; delete m.missing; delete m.lost; delete m.erro;
    if (m.kind === 'image') {
        api.video_cutter_add_media(path).then(rr => {
            if (!rr || !rr.success) { m.offline = true; m.erro = (rr && rr.error) || 'erro'; vePjRender(); return; }
            Object.assign(m, { path: rr.path, url: rr.url, name: m.nome ? m.name : rr.name, img: new Image(), w: 0, h: 0 });
            m.img.crossOrigin = 'anonymous';
            m.img.onload = () => { m.w = m.img.naturalWidth; m.h = m.img.naturalHeight; veRelinkDone(m); };
            m.img.onerror = () => { m.offline = true; m.erro = 'erro'; vePjRender(); };
            m.img.src = rr.url;
        });
    } else if (m.kind === 'audio') {
        api.video_cutter_add_audio(path).then(rr => {
            if (!rr || !rr.success) { m.offline = true; m.erro = (rr && rr.error) || 'erro'; vePjRender(); return; }
            Object.assign(m, { path: rr.path, name: m.nome ? m.name : rr.name, dur: rr.dur, peaks: rr.peaks || [], url: rr.url, quadros: rr.quadros });
            veAudioRegistrar(m.id, rr.url, rr.quadros);
            veRelinkDone(m);
        });
    } else if (m.id === 0) {
        VE.path = path;
        VE.info = null;
        VE.thumbs = [];
        VE.peaks = [];
        m.dur = m.dur || VE.srcDur || 1;
        veLoading('Relincando mídia...', 10);
        api.ve_preparar_midia(path, 0);
        veRelinkDone(m, true);
    } else {
        delete m.info; delete m.url; delete m.thumbs; delete m.peaks;
        veMidiaPreparar(m, true);
        veRelinkDone(m, true);
    }
    if (typeof veRvRestaurar === 'function') invertidas.forEach(nm => { nm.missing = true; veRvRestaurar(nm); });
    if (!silencioso && substituindo) veToast(`${vePjNome(m)}: ${veT('substituída — os clipes da timeline continuam com os mesmos cortes')}`);
    return true;
}

// Replace Footage no clipe da timeline: escolhe o arquivo (abre na pasta do projeto) e troca SÓ este clipe.
// Mídia usada por outros clipes vira uma cópia nova no Projeto; posição, duração, cortes, keyframes e efeitos ficam.
function veClipeSubstituirMidia(c) {
    const m = c && veMediaOf(c), api = window.pywebview && window.pywebview.api;
    if (!m || !['video', 'audio', 'image'].includes(m.kind) || m.base) { veToast('Este clipe não tem arquivo para substituir'); return; }
    if (!api || !api.select_file) { veToast('A ponte com o app ainda não está pronta'); return; }
    const pasta = String(VE.projectPath || '').replace(/[\/][^\/]*$/, '') || null;
    api.select_file('video-cutter', pasta).then(r => {
        if (!r || !r.success || !r.path) return;
        if (!veArquivoServe(m, r.path)) { veTrocarArquivo(m, r.path); return; }
        vePushHistory();
        const outros = VE.clips.some(o => o && o !== c && (o.m || 0) === (c.m || 0));
        let alvo = m;
        if (outros || m.id === 0) {
            alvo = Object.assign({}, m, { id: VE.media.length });
            ['img', 'info', 'url', 'thumbs', 'peaks', 'quadros', 'rvDe', 'stDe', 'rmxDe', 'nome'].forEach(k => delete alvo[k]);
            VE.media.push(alvo);
            c.m = alvo.id;
        }
        veTrocarArquivo(alvo, r.path, true);
        veToast(veT('Mídia do clipe substituída'));
    });
}

function veRelinkDone(m, preparando) {
    if (!VE.dirty) { VE.dirty = true; veUpdateTitle(); }
    vePjRender();
    veDraw();
    veDrawMonitorSoon();
    if (!preparando) veToast(`${vePjNome(m)} ${veT('atualizada')}`);
}

// Substituir várias de uma vez: escolhe a pasta com as versões novas; cada mídia pega o arquivo de mesmo nome
// (ou o que começa com o nome dela: "IMG_0013_comprimido_melhorado.mp4" serve para "IMG_0013_comprimido.mp4")
function vePjSubstituirVarios(ids) {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.select_folder) return;
    const midias = ids.map(id => VE.media[id]).filter(m => m && ['video', 'audio', 'image'].includes(m.kind));
    api.select_folder('video-cutter').then(r => {
        if (!r || !r.success || !r.path) return;
        api.ve_listar_pasta(r.path).then(lst => {
            const arqs = [];
            const junta = n => { (n.arquivos || []).forEach(a => arqs.push(a)); (n.pastas || []).forEach(junta); };
            if (lst && lst.success) junta(lst);
            const radical = p => vePathNome(p).replace(/\.[^.]+$/, '').toLowerCase();
            let ok = 0;
            const faltou = [];
            midias.forEach(m => {
                const base = radical(m.path || m.name || '');
                const servem = arqs.filter(a => veArquivoServe(m, a) && a.toLowerCase() !== String(m.path || '').toLowerCase());
                const achou = servem.find(a => radical(a) === base) || servem.filter(a => radical(a).startsWith(base)).sort((x, y) => x.length - y.length)[0];
                if (achou && veTrocarArquivo(m, achou, true)) ok++; else faltou.push(vePjNome(m));
            });
            veToast(`${ok} ${veT(ok === 1 ? 'mídia substituída' : 'mídias substituídas')}` + (faltou.length ? ` · ${veT('sem arquivo correspondente')}: ${faltou.slice(0, 4).join(', ')}${faltou.length > 4 ? '…' : ''}` : ''));
        });
    });
}

// ── Melhorar áudio (botão direito no Projeto ou no clipe): Sidon + OmniVoice no fundo, uma mídia por vez. Gera só o
// som ("<nome>_melhorado.wav", no tempo do vídeo) e a mídia passa a tocar e exportar esse som no lugar do dela:
// a imagem e os cortes não mudam. O original fica guardado: a chave "Áudio melhorado" volta a ele (m.melOff). ──
const VEMA = { fila: [], atual: null, path: '', pct: -1, anim: 0, t0: 0, tUlt: 0, etapa: '', parando: false };

function vePjMelhorarAudio(ids) {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.melhorar_audio_midia) return;
    ids.forEach(id => { if (VEMA.atual !== id && !VEMA.fila.includes(id)) VEMA.fila.push(id); });
    veToast(veT('Melhorando o áudio no fundo — dá para continuar editando'));
    veMaProximo();
    veMaAtualizar(true);
}

function veMaProximo() {
    while (VEMA.atual == null && VEMA.fila.length) {
        const id = VEMA.fila.shift(), m = VE.media[id];
        if (!m || m.removido || !m.path) continue;
        Object.assign(VEMA, { atual: id, path: m.path, pct: -1, t0: Date.now(), tUlt: Date.now(), etapa: '', parando: false });
        window.pywebview.api.melhorar_audio_midia(m.path, id);
    }
}

// Parar: tira da fila ou derruba o processo que está rodando (o original fica como estava)
function veMaParar(ids) {
    let parou = false;
    ids.forEach(id => {
        const n = VEMA.fila.indexOf(id);
        if (n >= 0) { VEMA.fila.splice(n, 1); parou = true; }
        if (VEMA.atual === id && !VEMA.parando) {
            VEMA.parando = true;
            window.pywebview.api.melhorar_audio_cancelar();
            parou = true;
        }
    });
    if (parou) veToast(veT('Parando a melhoria do áudio — o som original continua'));
    veMaAtualizar(true);
}

// descarta o som melhorado: volta ao original (o .wav fica no disco; "Melhorar áudio" faz de novo)
function veMelDescartar(m) {
    if (!m || !m.mel) return;
    const orig = m._aOrig;
    ['mel', 'melOff', '_aMel'].forEach(k => delete m[k]);
    if (orig) veAudioRegistrar(m.id, orig.url, orig.quadros);
    vePjAlterou();
    if (!VE.dirty) { VE.dirty = true; veUpdateTitle(); }
    vePjRender();
    veDraw();
    veToast(`${vePjNome(m)}: ${veT('voltou ao áudio original')}`);
}

// a mídia está melhorando agora ({pct}) ou na fila ({fila: n})? (outro projeto aberto no meio: o id não vale)
function veMaEstado(id) {
    const m = VE.media[id];
    if (!m) return null;
    if (VEMA.atual === id && m.path === VEMA.path) return { pct: VEMA.pct, atual: true };
    const n = VEMA.fila.indexOf(id);
    return n >= 0 ? { fila: n + 1 } : null;
}

function veMaRotulo(e) {
    if (e.rot) return e.rot;   // outro processo no fundo (Anti Noise: editor-audio.js)
    if (e.fila) return `${veT('Melhorando')} · ${veT('na fila')}`;
    if (VEMA.parando) return `${veT('Parando')}…`;
    // relógio andando + etapa: dá para ver se está indo; sem notícia há 2 min = provável travada
    const agora = Date.now(), seg = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const quieto = (agora - VEMA.tUlt) / 1000;
    const etapa = quieto > 120 ? `${veT('sem resposta há')} ${seg(quieto)}` : VEMA.etapa.replace(/\.+$/, '');
    return `${veT('Melhorando')}${e.pct >= 0 ? ` ${Math.round(e.pct)}%` : '…'} · ${seg((agora - VEMA.t0) / 1000)}${etapa ? ` · ${etapa}` : ''}`;
}

// por cima da faixa de áudio: escurece a onda, listras andando, barra de progresso e o rótulo
function veMaDesenhar(ctx, x, y, w, h, e) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x, y, w, h);
    const d = (performance.now() / 45) % 16;
    ctx.strokeStyle = e.fila ? 'rgba(255,255,255,0.07)' : veAcc(0.22);
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let k = x - h - 16 + d; k < x + w + 16; k += 16) { ctx.moveTo(k, y + h); ctx.lineTo(k + h, y); }
    ctx.stroke();
    if (!e.fila && e.pct >= 0) {
        ctx.fillStyle = veAcc();
        ctx.fillRect(x, y + h - 3, w * Math.min(1, e.pct / 100), 3);
    }
    if (w > 46 && h >= 12) {
        ctx.font = '600 10px Segoe UI';
        const txt = veMaRotulo(e), tw = Math.min(w - 8, ctx.measureText(txt).width + 12), ty = y + Math.min(h / 2 - 7, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(x + 4, ty, tw, 14);
        ctx.fillStyle = e.fila ? '#bbb' : '#FB8A3C';
        ctx.fillText(txt, x + 10, ty + 10.5, tw - 12);
    }
    ctx.restore();
}

// timeline animada e selos do painel Projeto enquanto houver algo melhorando
function veMaAtualizar(redesenharPainel) {
    const ativo = VEMA.atual != null || VEMA.fila.length > 0;
    if (ativo && !VEMA.anim) VEMA.anim = setInterval(() => { veDraw(); if (Date.now() % 1000 < 120) veMaAtualizar(false); }, 120);
    if (!ativo && VEMA.anim) { clearInterval(VEMA.anim); VEMA.anim = 0; }
    if (redesenharPainel) { veDraw(); vePjRender(); return; }
    const lista = $ve('ve-pj-lista');
    if (lista) lista.querySelectorAll('[data-enh]').forEach(el => {
        const e = veMaEstado(+el.dataset.enh);
        if (e && el.firstChild) el.firstChild.textContent = veMaRotulo(e);
    });
}

function veMelhorarAudioProgresso(d) {
    const id = VEMA.atual, m = VE.media[id];
    const nome = m ? vePjNome(m) : '';
    if (!d.complete) {
        if (d.percent != null && d.percent >= 0) VEMA.pct = d.percent;
        if (d.status) VEMA.etapa = d.status;
        VEMA.tUlt = Date.now();
        veMaAtualizar(false);
        return;
    }
    VEMA.atual = null;
    const parado = VEMA.parando;
    VEMA.parando = false;
    if (parado) veToast(`${nome}: ${veT('melhoria cancelada — o áudio original continua')}`);
    else if (d.error) veToast(`${nome}: ${veT('não foi possível melhorar o áudio')} — ${d.error}`);
    else if (d.saida && m && m.path === VEMA.path) {   // outro projeto aberto no meio: não troca nada
        m.mel = d.saida;
        delete m.melOff;
        veMelCarregar(m, true);
    } else if (d.saida) veToast(`${veT('Áudio melhorado salvo em')} ${vePathNome(d.saida)}`);
    veMaProximo();
    veMaAtualizar(true);
}
window.veMelhorarAudioProgresso = veMelhorarAudioProgresso;

// ── som melhorado da mídia ──
function veMelLigado(m) { return !!(m && m.mel && !m.melOff && m._aMel); }

// veAudioRegistrar (editor-audio.js) passa por aqui: guarda o som original e devolve o que deve tocar
function veMelFonte(m, url, quadros) {
    if (!m._aMel || url !== m._aMel.url) m._aOrig = { url, quadros };
    const f = m.melOff || !m._aMel ? m._aOrig : m._aMel;
    return f ? [f.url, f.quadros] : null;
}

// arquivo de som do clipe na exportação (null = o vídeo aberto)
function veMelArquivo(id) {
    const m = VE.media[id];
    if (m && m.mel && !m.melOff) return m.mel;
    return id ? m.path : null;
}

// lê o .wav (PCM para o mixer e forma de onda) e passa a tocá-lo
function veMelCarregar(m, avisar) {
    window.pywebview.api.video_cutter_add_audio(m.mel).then(r => {
        if (!r || !r.success) {
            veToast(`${vePjNome(m)}: ${veT('o áudio melhorado não foi encontrado — voltou ao original')}`);
            ['mel', 'melOff', '_aMel'].forEach(k => delete m[k]);
            if (m._aOrig) veAudioRegistrar(m.id, m._aOrig.url, m._aOrig.quadros);
            vePjAlterou();
            veDraw();
            return;
        }
        // o som original já tocava antes de a mídia ganhar o melhorado: guarda para a chave voltar a ele
        const atual = typeof VEAU !== 'undefined' && VEAU.fontes.get(m.id);
        if (!m._aOrig && atual && atual.url !== r.url) m._aOrig = { url: atual.url, quadros: atual.quadros };
        m._aMel = { url: r.url, quadros: r.quadros, peaks: r.peaks || [] };
        veAudioRegistrar(m.id, r.url, r.quadros);
        if (avisar) {
            if (!VE.dirty) { VE.dirty = true; veUpdateTitle(); }
            veToast(`${vePjNome(m)}: ${veT('áudio melhorado — a imagem e os cortes continuam iguais')}`);
        }
        vePjRender();
        veDraw();
    });
}

// chave melhorado / original (dá para comparar tocando: o mixer troca a fonte no próximo bloco)
function veMelAlternar(m) {
    if (!m || !m.mel) return;
    m.melOff = !m.melOff;
    const f = m.melOff ? m._aOrig : m._aMel;
    if (f) veAudioRegistrar(m.id, f.url, f.quadros);
    vePjAlterou();
    veDraw();
    veToast(`${vePjNome(m)}: ${veT(m.melOff ? 'áudio original' : 'áudio melhorado')}`);
}

// selo no painel Projeto: "Melhorando 42%" enquanto processa; depois, a chave do som melhorado
function veMelSelo(m) {
    const e = veMaEstado(m.id);
    if (e) return `<span class="ve-pj-enh${e.fila ? ' fila' : ''}" data-enh="${m.id}"><i>${veMaRotulo(e)}</i><b data-mastop title="${veT('Parar a melhoria')}">✕</b></span>`;
    if (!m.mel) return '';
    return `<span class="ve-pj-mel${m.melOff ? ' off' : ''}" data-mel title="${veT(m.melOff ? 'Tocando o áudio original: clique para usar o melhorado' : 'Tocando o áudio melhorado: clique para ouvir o original')}">${veT(m.melOff ? 'Original' : 'Melhorado')}</span>`;
}

function veMelMenuItens(m, attr, soChave) {
    if (!m || !['video', 'audio'].includes(m.kind) || !m.path || veMediaOffline(m)) return '';
    const chave = m.mel ? `<button class="ve-ctx-item" ${attr}="mel">${m.melOff ? '' : '✓ '}${veT('Áudio melhorado')}</button>`
        + `<button class="ve-ctx-item" ${attr}="melrm" title="${veT('Volta ao som original do arquivo (o _melhorado.wav fica no disco)')}">${veT('Descartar áudio melhorado')}</button>` : '';
    if (soChave) return chave;
    const acao = veMaEstado(m.id) ? `<button class="ve-ctx-item perigo" ${attr}="mastop">■ ${veT('Parar melhoria do áudio')}</button>`
        : `<button class="ve-ctx-item" ${attr}="ma">${veT('Melhorar áudio')}</button>`;
    return `<div class="ve-ctx-sep"></div>${acao}${chave}`;
}

// ── Mostrar no projeto (botão direito no clipe da timeline, como o Reveal in Project do Premiere) ──
function veMostrarNoProjeto(c) {
    let m = c && veMediaOf(c);
    if (m && m.rvDe != null) m = VE.media[m.rvDe] || m;   // clipe invertido: a mídia original
    if (m && m.stDe != null) m = VE.media[m.stDe] || m;   // clipe estabilizado: idem
    if (m && m.rmxDe != null) m = VE.media[m.rmxDe] || m;   // música do Remix: a original
    if (!m || !VE_PJ_TIPOS[m.kind] || m.base || m.removido) { veToast('Este clipe não tem um item no painel Projeto'); return; }
    for (let b = vePjBin(m.pasta); b; b = vePjBin(b.pai)) b.aberta = true;   // abre as pastas até ele
    if (PREFS.pjModo === 'grade') VEPJ.pasta = m.pasta || null;
    VEPJ.sel = new Set(['m:' + m.id]);
    VEPJ.foco = 'm:' + m.id;
    if (typeof vedShow === 'function') vedShow('projeto');
    vePjRender();
    setTimeout(() => {
        const box = $ve('ve-pj-lista'), el = box && box.querySelector(`[data-k="m:${m.id}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.remove('pj-piscar');
        void el.offsetWidth;
        el.classList.add('pj-piscar');
        setTimeout(() => el.classList.remove('pj-piscar'), 1800);
    }, 60);
}

// ─────────────────────────── para a timeline ───────────────────────────
// ids arrastados do painel e soltos em (x, y) da tela: cada item entra no ponto/trilha do soltar (os seguintes, em fila)
function vePjColocar(ids, drop) {
    if (!VE.ready) return;
    const wrapEl = $ve('ve-tl-wrap'), wrap = wrapEl.getBoundingClientRect();
    const mesmoDoc = !drop || !drop.doc || drop.doc === wrapEl.ownerDocument;
    const naTl = mesmoDoc && drop && drop.x >= wrap.left && drop.x <= wrap.right && drop.y >= wrap.top + VE_RULER && drop.y <= wrap.bottom;
    let t = Number.isFinite(drop && drop.t) ? drop.t : naTl ? Math.max(0, VE.view + (drop.x - wrap.left) / VE.pps) : VE.playhead;
    const row = Number.isFinite(drop && drop.tr) ? { kind: drop.rowKind || 'v', _tr: drop.tr } : naTl ? veRowAt(drop.y - wrap.top) : null;
    let colocados = 0;
    ids.map(id => VE.media[id]).filter(m => m && !m.removido).forEach(m => {
        if (m.kind === 'timeline') { veOpenTimeline(m.sequenceId); return; }
        if (veMediaOffline(m)) { veToast('Relinque a mídia offline antes de colocar na timeline'); return; }
        // uma Comp não entra nela mesma (nem numa Comp que está dentro dela)
        if (m.comp && typeof veCompContem === 'function' && veCompContem(m.sequenceId, VE.activeSequence)) { veToast('Uma Comp não pode entrar nela mesma'); return; }
        const st = veSnapFrame(t);
        if (m.kind === 'image' || m.kind === 'ajuste' || m.kind === 'cor') {
            veInsertImageClip(m, naTl ? { x: wrap.left + (st - VE.view) * VE.pps, y: drop.y, at: Date.now() } : null, 0,
                m.kind === 'ajuste' ? 'Camada de ajuste adicionada' : m.kind === 'cor' ? 'Cor sólida adicionada' : 'Imagem adicionada', false);
            const c = VE.clips[VE.sel];
            if (c && m.cor) c.cor = m.cor;
            t = st + VE_IMG_DUR; colocados++;
        } else if (m.kind === 'video') {
            const dur = m.id === 0 ? VE.srcDur : m.info && m.info.duration;
            if (!dur) {
                if (!m.erro) veMidiaPriorizar(m);
                veToast(m.erro ? 'Esse vídeo não pôde ser preparado: ' + m.erro : 'Esse vídeo ainda está sendo preparado');
                return;
            }
            // só a imagem (x: 'v') ou só o áudio (x: 'a'): o mesmo clipe que o "desvincular" deixa, sem par
            const parte = drop && (drop.parte === 'v' || drop.parte === 'a') ? drop.parte : null;
            const temSom = m.id === 0 ? !!(VE.info && VE.info.has_audio) : !!(m.info && m.info.has_audio);
            if (parte === 'a' && !temSom) { veToast('Esse vídeo não tem som'); return; }
            if (!m.url && parte !== 'a') veMidiaPriorizar(m);
            const tr = Number.isFinite(drop && drop.tr) ? drop.tr : row && row.kind !== 'l' ? veTrackIndex(row) : 0;
            if (veTrkLocked(tr)) { veAvisoBloqueio(); return; }
            vePushHistory();
            const s0 = Number.isFinite(drop && drop.srcIn) ? Math.max(0, Math.min(dur, drop.srcIn)) : 0;
            const e0 = Number.isFinite(drop && drop.srcOut) ? Math.max(s0 + veFrame(), Math.min(dur, drop.srcOut)) : dur;
            const clip = { tr, st, s: s0, e: e0 };
            if (m.id) clip.m = m.id;
            if (m.cor) clip.cor = m.cor;
            if (parte) clip.x = parte;
            vePlaceClip(clip);
            if (parte) veToast(parte === 'a' ? `${veT('Só o áudio')} → A${tr + 1}` : `${veT('Só a imagem')} → V${tr + 1}`);
            veAfterEdit(VE.playhead);
            t = st + veLen(clip); colocados++;
        } else if (m.kind === 'audio') {
            const trA = row && row.kind === 'a' ? veTrackIndex(row) : -1;
            const s0 = Number.isFinite(drop && drop.srcIn) ? Math.max(0, Math.min(m.dur, drop.srcIn)) : 0;   // trecho do Source
            const e0 = Number.isFinite(drop && drop.srcOut) ? Math.max(s0 + veFrame(), Math.min(m.dur, drop.srcOut)) : m.dur;
            if (vePjAudioEm(m, st, trA, s0, e0)) { t = st + (e0 - s0); colocados++; }
        } else if (m.kind === 'legenda') {
            if ((VE.legendas || []).length && !veConfirmarTroca()) return;
            vePushHistory();
            const d = naTl ? st : 0;
            VE.legendas = m.itens.map(x => ({ st: +(x.st + d).toFixed(3), en: +(x.en + d).toFixed(3), texto: x.texto }));
            veRefresh();
            veToast(`${m.itens.length} legendas na trilha LEG`);
            colocados++;
        }
    });
    if (colocados) vePjRender();
}

// Áudio do projeto em st: na trilha pedida se estiver livre; senão, abaixo da última trilha de áudio usada
function vePjAudioEm(m, st, trPedida, s0 = 0, e0 = m.dur) {
    const b = st + (e0 - s0), novo = { m: m.id };
    const livre = k => !veTrkLocked(k) && veTrackFree(k, st, b, novo);
    let tr = trPedida >= 0 && livre(trPedida) ? trPedida : -1;
    if (tr < 0) {
        const usadas = VE.clips.filter(veOcupaA).map(c => c.tr), ultima = usadas.length ? Math.max(...usadas) : -1;
        tr = veTrackIndexes().find(k => k > ultima && livre(k));
        if (tr == null) tr = veTrackIndexes().find(livre);
        if (tr == null) { tr = Math.max(0, ultima + 1, veTrackCount()); veEnsureTrackIndex(tr); }
    }
    if (tr == null || tr < 0 || !livre(tr)) { veToast('Não há trilha de áudio livre nesse ponto'); return false; }
    vePushHistory();
    const clip = { tr, st, s: s0, e: e0, m: m.id };
    if (m.cor) clip.cor = m.cor;
    VE.clips.push(clip);
    VE.sel = VE.clips.indexOf(clip);
    veRelayout();
    veAfterEdit(VE.playhead);
    const linha = VE_TRACKS.find(x => x.id === 'A' + (tr + 1));
    if (linha && linha.h < 40) { linha.h = 48; veBuildHeads(); veLsSet('ve-track-h', JSON.stringify(VE_TRACKS.map(t => t.h))); veDraw(); }
    veToast(`Áudio adicionado em A${tr + 1}`);
    return true;
}

// ─────────────────────────── Forçar Full HD (Functions/otimizar.py) ───────────────────────────
// Vídeos maiores que Full HD viram uma cópia 1080 (lado menor) em "Otimizados FullHD" ao lado do original; no fim,
// pergunta se troca no projeto (e nos clipes da timeline, com a escala corrigida: 8K a 25% vira 1080 a 100%).
const VEFHD = { fila: null, pct: -1 };
const veFhdTam = m => m.id === 0 ? VE.info || {} : m.info || { width: m.w, height: m.h };
function vePjGrandes(keys) {
    return keys.filter(k => k.startsWith('m:')).map(k => VE.media[+k.slice(2)]).filter(m => {
        if (!m || m.removido || m.kind !== 'video' || !m.path || veMediaOffline(m)) return false;
        const t = veFhdTam(m);
        return !t.width || Math.min(t.width, t.height) > 1080;   // sem tamanho ainda: o Python confere
    });
}

function vePjForcarFullHD() {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.ve_otimizar_fullhd) return;
    if (VEFHD.fila) { veToast('Forçar Full HD já está convertendo'); return; }
    const itens = vePjGrandes([...VEPJ.sel]);
    if (!itens.length) { veToast('Selecione no Projeto vídeos maiores que Full HD'); return; }
    VEFHD.fila = { n: itens.length, i: 0, feitos: [], erros: [], t0: Date.now(), id: itens[0].id, motor: '' };
    VEFHD.pct = -1;
    veToast(`Forçar Full HD: ${itens.length} ${itens.length === 1 ? 'vídeo' : 'vídeos'}...`);
    vePjFhdBarra();
    api.ve_otimizar_fullhd(itens.map(m => [m.id, m.path]));
}

// Barra acima do rodapé do Projeto: vídeo atual, GPU/CPU, % do total e tempo que falta (pelo ritmo até agora)
function vePjFhdBarra() {
    const q = VEFHD.fila, box = $ve('ve-pj-fhd');
    if (!box) return;
    box.hidden = !q;
    if (!q) return;
    const pct = Math.max(0, VEFHD.pct);
    const total = Math.min(100, (q.i + pct / 100) / q.n * 100);
    const m = VE.media[q.id];
    $ve('ve-pj-fhd-txt').textContent = `Full HD ${Math.min(q.i + 1, q.n)}/${q.n} · ${m ? vePjNome(m) : ''}`;
    $ve('ve-pj-fhd-txt').title = $ve('ve-pj-fhd-txt').textContent;
    const mo = $ve('ve-pj-fhd-motor');
    mo.textContent = q.motor; mo.hidden = !q.motor; mo.className = 've-pj-fhd-motor ' + q.motor.toLowerCase();
    mo.title = q.motor === 'GPU' ? 'Convertendo na placa de vídeo' : 'Convertendo no processador (mais lento)';
    const passado = (Date.now() - q.t0) / 1000;
    $ve('ve-pj-fhd-pct').textContent = `${Math.floor(total)}%` + (total > 2 ? ` · falta ~${veHuman(passado / total * (100 - total))}` : '');
    $ve('ve-pj-fhd-fill').style.width = total.toFixed(1) + '%';
    const av = $ve('ve-pj-fhd-aviso');
    av.textContent = q.aviso || ''; av.hidden = !q.aviso;
}

function vePjFhdCancelar() {
    const api = window.pywebview && window.pywebview.api;
    if (VEFHD.fila && api && api.ve_otimizar_cancelar) { api.ve_otimizar_cancelar(); $ve('ve-pj-fhd-txt').textContent = 'Cancelando...'; }
}

window.veOnOtimizar = async ev => {
    const q = VEFHD.fila;
    if (!q) return;
    if (!ev.done && !ev.fim) {
        if (ev.motor) { q.id = ev.id; q.motor = ev.motor; q.aviso = ev.aviso || ''; VEFHD.pct = 0; }
        else if (ev.pct !== VEFHD.pct) { q.id = ev.id; VEFHD.pct = ev.pct; }
        vePjFhdBarra();
        return;
    }
    if (ev.done) {
        q.i++;
        VEFHD.pct = -1;
        if (ev.success && ev.saida) q.feitos.push(ev); else if (!ev.success) q.erros.push(`${vePjNome(VE.media[ev.id])}: ${ev.error}`);
        vePjFhdBarra();
        return;
    }
    VEFHD.fila = null;
    vePjFhdBarra();
    if (q.refazer) {   // cópias refeitas no formato de edição: troca sem perguntar (a pessoa já pediu)
        q.feitos.forEach(r => veFhdTrocar(VE.media[r.id], r));
        if (q.feitos.length) veRefresh();
        veToast(q.erros.length ? `Cópias de edição: ${q.erros.slice(0, 2).join(' · ')}`
            : `${q.feitos.length} ${q.feitos.length === 1 ? 'cópia refeita' : 'cópias refeitas'}: editar e arrastar a agulha ficou mais rápido`);
        return;
    }
    if (q.erros.length) veToast(`Forçar Full HD: ${q.erros.slice(0, 2).join(' · ')}`);
    if (!q.feitos.length) { if (!q.erros.length) veToast(ev.cancelado ? 'Forçar Full HD cancelado' : 'Nenhum vídeo precisava de conversão'); return; }
    const naTl = q.feitos.filter(r => veMidiaNaTimeline(r.id)).length;
    const sim = await appConfirm({
        titulo: 'Forçar Full HD concluído',
        texto: `${q.feitos.length} ${q.feitos.length === 1 ? 'vídeo otimizado' : 'vídeos otimizados'} na pasta "Otimizados FullHD".` +
            (naTl ? ` ${naTl} ${naTl === 1 ? 'está' : 'estão'} na timeline.` : '') +
            ' Substituir no projeto' + (naTl ? ' e na timeline' : '') + ' pelos otimizados? (cortes e posições ficam iguais)',
        botoes: [{ rotulo: 'Sim', valor: true, tipo: 'primario' }, { rotulo: 'Não', valor: false, tipo: 'secundario' }],
    });
    if (!sim) return;
    q.feitos.forEach(r => veFhdTrocar(VE.media[r.id], r));
    veRefresh();
    veToast(`${q.feitos.length} ${q.feitos.length === 1 ? 'vídeo trocado' : 'vídeos trocados'} pelo Full HD`);
};

// Cópias Full HD feitas antes de 2026-10-10 têm quadro-chave a cada 4–8 s: pular e arrastar a agulha nelas é ~10× mais
// lento (Functions/otimizar.py). Ao abrir o projeto, oferece refazer em segundo plano — uma vez por projeto; "Agora não"
// fica lembrado. No fim a troca é automática (veOnOtimizar, q.refazer) e a URL nova faz o player recarregar.
async function vePjVerCopiasAntigas() {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.ve_copias_antigas || VEFHD.fila || !VE.projectPath) return;
    const chave = 've.copiasAntigas.nao:' + VE.projectPath;
    if (veLsGet(chave) === '1') return;
    const midias = VE.media.filter(m => m && !m.removido && m.kind === 'video' && m.path && !veMediaOffline(m) && /[\\/]Otimizados FullHD[\\/]/i.test(m.path));
    if (!midias.length) return;
    const r = await api.ve_copias_antigas(midias.map(m => m.path));
    const itens = ((r && r.itens) || []).map(x => [midias.find(m => m.path === x.path), x.original]).filter(([m]) => m);
    if (!itens.length || VEFHD.fila) return;
    const sim = await appConfirm({
        titulo: 'Cópias de edição mais rápidas',
        texto: `${itens.length} ${itens.length === 1 ? 'vídeo deste projeto usa uma cópia Full HD' : 'vídeos deste projeto usam cópias Full HD'} no formato antigo, ` +
            'mais lento para editar (arrastar a agulha e pular ficam até 10× mais lentos). Refazer agora em segundo plano? ' +
            'As cópias ficam ~40% maiores; os cortes e as posições não mudam.',
        botoes: [{ rotulo: 'Refazer', valor: true, tipo: 'primario' }, { rotulo: 'Agora não', valor: false, tipo: 'secundario' }],
    });
    if (!sim) { veLsSet(chave, '1'); return; }
    if (VEFHD.fila) return;
    VEFHD.fila = { n: itens.length, i: 0, feitos: [], erros: [], t0: Date.now(), id: itens[0][0].id, motor: '', refazer: true };
    VEFHD.pct = -1;
    vePjFhdBarra();
    api.ve_otimizar_fullhd(itens.map(([m, original]) => [m.id, original]));
}

// Troca o arquivo e corrige a escala dos clipes (a escala é em % do tamanho da mídia; âncora em px da mídia)
function veFhdTrocar(m, r) {
    if (!m) return;
    const t = veFhdTam(m), k = t.width && r.w ? t.width / r.w : 1;
    if (Math.abs(k - 1) > 1e-3) {
        const clips = new Set([...VE.clips, ...(VE.sequences || []).flatMap(s => s.clips || [])]);
        clips.forEach(c => {
            if (veMid(c) !== m.id) return;
            if (c.p) {
                if (c.p.sc != null) c.p.sc *= k;
                if (c.p.ax != null) c.p.ax /= k;
                if (c.p.ay != null) c.p.ay /= k;
            }
            if (c.k && c.k.sc) c.k.sc.forEach(x => { x.v *= k; });
        });
    }
    veTrocarArquivo(m, r.saida, true);
}

// ─────────────────────────── menu do botão direito ───────────────────────────
function vePjMenu(x, y, doc) {
    veClipMenuFechar();
    const keys = [...VEPJ.sel], um = keys.length === 1;
    const midiaUm = um && keys[0].startsWith('m:') ? VE.media[+keys[0].slice(2)] : null;
    const podeRelink = midiaUm && ['video', 'audio', 'image'].includes(midiaUm.kind);
    const comSom = keys.filter(k => k.startsWith('m:')).map(k => +k.slice(2))
        .filter(id => { const x = VE.media[id]; return x && !x.removido && ['video', 'audio'].includes(x.kind) && x.path && !veMediaOffline(x); });
    const varias = keys.length > 1 ? keys.filter(k => k.startsWith('m:')).map(k => +k.slice(2)).filter(id => ['video', 'audio', 'image'].includes((VE.media[id] || {}).kind)) : [];
    const m = doc.createElement('div');
    m.className = 've-ctx';
    m.innerHTML = `
        ${keys.length ? `<div class="ve-ctx-sub">Cor do rótulo</div>
        <div class="ve-ctx-cores">
            <button class="ve-ctx-cor padrao" data-cor="" title="Padrão"></button>
            ${VE_CORES.map(([k, nome, hex]) => `<button class="ve-ctx-cor" data-cor="${k}" title="${nome}" style="--c:${hex}"></button>`).join('')}
        </div><div class="ve-ctx-sep"></div>` : ''}
        ${um ? '<button class="ve-ctx-item" data-pj="ren">Renomear<kbd>F2</kbd></button>' : ''}
        ${podeRelink ? `<button class="ve-ctx-item${veMediaOffline(midiaUm) ? ' offline' : ''}" data-pj="rel" title="${veMediaOffline(midiaUm) ? '' : 'Troca o arquivo e mantém os clipes na timeline com os mesmos cortes e posições'}">${veMediaOffline(midiaUm) ? 'Relincar mídia...' : 'Substituir mídia...'}</button>` : ''}
        ${varias.length > 1 ? `<button class="ve-ctx-item" data-pj="relv" title="Escolha a pasta com as versões novas: cada mídia pega o arquivo de mesmo nome">Substituir ${varias.length} mídias (escolher pasta)...</button>` : ''}
        ${comSom.some(id => veMaEstado(id)) ? `<button class="ve-ctx-item perigo" data-pj="mastop">■ ${veT('Parar melhoria do áudio')}</button>` : ''}
        ${comSom.length ? `<button class="ve-ctx-item" data-pj="ma" title="${veT('Voz com som de estúdio (Sidon + OmniVoice). Gera o _melhorado.wav ao lado do original e troca só o som: a imagem e os cortes ficam iguais')}">${veT('Melhorar áudio')}${comSom.length > 1 ? ` (${comSom.length})` : ''}</button>` : ''}
        ${midiaUm && midiaUm.mel ? veMelMenuItens(midiaUm, 'data-pj', true) : ''}
        ${vePjGrandes(keys).length ? `<button class="ve-ctx-item" data-pj="fhd" title="Converte para 1080 no lado menor, sem perda visível, na pasta Otimizados FullHD">Forçar Full HD (${vePjGrandes(keys).length})…</button>` : ''}
        ${keys.length ? `<button class="ve-ctx-item" data-pj="dup">Duplicar<kbd>Ctrl+D</kbd></button>
        <button class="ve-ctx-item" data-pj="cut">Recortar<kbd>Ctrl+X</kbd></button>
        <button class="ve-ctx-item" data-pj="copy">Copiar<kbd>Ctrl+C</kbd></button>` : ''}
        <button class="ve-ctx-item" data-pj="paste"${VEPJ.clip ? '' : ' disabled'}>Colar<kbd>Ctrl+V</kbd></button>
        <div class="ve-ctx-sep"></div>
        <button class="ve-ctx-item" data-pj="bin">Nova pasta<kbd>Ctrl+B</kbd></button>
        <button class="ve-ctx-item" data-pj="tl">Nova timeline<kbd>Ctrl+N</kbd></button>
        <button class="ve-ctx-item" data-pj="aj">Nova camada de ajuste</button>
        <button class="ve-ctx-item" data-pj="cor">Nova cor sólida</button>
        <button class="ve-ctx-item" data-pj="c3d">Nova cena 3D</button>
        <button class="ve-ctx-item" data-pj="imp">Importar...<kbd>Ctrl+I</kbd></button>
        ${keys.length ? '<div class="ve-ctx-sep"></div><button class="ve-ctx-item perigo" data-pj="del">Apagar<kbd>Delete</kbd></button>' : ''}`;
    doc.body.appendChild(m);
    veCtxPosicionar(m, x, y, doc);
    m.addEventListener('click', e => {
        const cor = e.target.closest('[data-cor]'), it = e.target.closest('[data-pj]');
        if (cor) vePjCor(keys, cor.dataset.cor);
        else if (it) ({ ren: () => vePjRenomear(keys[0]), dup: () => vePjDuplicar(keys), cut: () => vePjCopiar('recortar'),
            copy: () => vePjCopiar('copiar'), paste: vePjColar, bin: vePjNovaPasta, aj: vePjNovoAjuste, cor: vePjNovaCor, imp: vePjImportarDialogo, c3d: () => ve3dNovaUi(),
            tl: () => veCreateTimeline(), rel: () => vePjRelink(+keys[0].slice(2)), relv: () => vePjSubstituirVarios(varias), fhd: () => vePjForcarFullHD(), ma: () => vePjMelhorarAudio(comSom), mastop: () => veMaParar(comSom), mel: () => veMelAlternar(midiaUm), melrm: () => veMelDescartar(midiaUm), del: () => vePjApagar(keys) })[it.dataset.pj]();
        else return;
        veClipMenuFechar();
    });
    const fora = e => { if (!m.contains(e.target)) veClipMenuFechar(); };
    const tecla = e => { if (e.key === 'Escape') veClipMenuFechar(); };
    setTimeout(() => { doc.addEventListener('pointerdown', fora, true); doc.addEventListener('keydown', tecla, true); }, 0);
    VE._ctx = { m, fechar: () => { doc.removeEventListener('pointerdown', fora, true); doc.removeEventListener('keydown', tecla, true); m.remove(); } };
}

// ─────────────────────────── eventos ───────────────────────────
function vePjInit() {
    const box = $ve('ve-pj');
    if (!box) return;
    const lista = $ve('ve-pj-lista');
    const chaves = () => [...lista.querySelectorAll('[data-k]:not([data-k="raiz"])')].map(r => r.dataset.k);
    lista.addEventListener('click', e => {
        const ir = e.target.closest('[data-ir]');
        if (ir) { vePjAbrirPasta(ir.dataset.ir); return; }
        const row = e.target.closest('[data-k]');
        if (row && e.target.closest('[data-mastop]')) { veMaParar([+row.dataset.k.slice(2)]); return; }
        if (row && e.target.closest('[data-mel]')) { veMelAlternar(VE.media[+row.dataset.k.slice(2)]); return; }
        if (e.target.closest('[data-seta]')) { const b = vePjBin(row.dataset.k.slice(2)); b.aberta = !b.aberta; vePjRender(); return; }
        if (!row || row.dataset.k === 'raiz') { VEPJ.sel.clear(); VEPJ.foco = null; vePjRender(); return; }
        const k = row.dataset.k;
        // duplo clique vem por aqui (e.detail): o 1º clique redesenha o painel e o dblclick se perderia
        if (e.detail === 2 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { duplo(e, row, k); return; }
        if (e.shiftKey && VEPJ.foco) {
            const ks = chaves(), a = ks.indexOf(VEPJ.foco), b = ks.indexOf(k);
            VEPJ.sel = new Set(ks.slice(Math.min(a, b), Math.max(a, b) + 1));
        } else if (e.ctrlKey || e.metaKey) {
            VEPJ.sel.has(k) ? VEPJ.sel.delete(k) : VEPJ.sel.add(k);
            VEPJ.foco = k;
        } else { VEPJ.sel = new Set([k]); VEPJ.foco = k; }
        vePjRender();
    });
    const duplo = (e, row, k) => {
        if (k.startsWith('m:')) {
            const m = VE.media[+k.slice(2)];
            if (m && m.kind === 'timeline') { veOpenTimeline(m.sequenceId); return; }
            if (m && m.comp && veCompAbrir(m)) return;   // Comp: abre a timeline dela (editor-comp.js)
            if (m && typeof ve3dEh === 'function' && ve3dEh(m)) { const c = VE.clips.find(x => veMediaOf(x) === m); if (c) { ve3dTelaAbrir(c); return; } }   // Cena 3D
            if (m && m.kind === 'cor') { veGrCorEditar(m); return; }   // duplo clique troca a cor
            if (m && veMediaOffline(m)) { vePjRelink(m.id); return; }
            if (m && (m.kind === 'video' || m.kind === 'audio')) { veSrcOpen(m.id); return; }   // áudio: forma de onda
        }
        if (e.target.closest('.ve-pj-nome')) { vePjRenomear(k); return; }
        if (k.startsWith('b:') && row.classList.contains('ve-pj-card')) { vePjAbrirPasta(k.slice(2)); return; }
        if (k.startsWith('b:')) { const b = vePjBin(k.slice(2)); b.aberta = !b.aberta; vePjRender(); }
    };
    lista.addEventListener('contextmenu', e => {
        e.preventDefault();
        const row = e.target.closest('[data-k]');
        if (row && row.dataset.k !== 'raiz' && !VEPJ.sel.has(row.dataset.k)) { VEPJ.sel = new Set([row.dataset.k]); VEPJ.foco = row.dataset.k; vePjRender(); }
        if (!row || row.dataset.k === 'raiz') { VEPJ.sel.clear(); vePjRender(); }
        vePjMenu(e.clientX, e.clientY, lista.ownerDocument);
    });
    // arrastar: para dentro de pastas (no painel) ou para a timeline/monitor
    lista.addEventListener('dragstart', e => {
        const row = e.target.closest('[data-k]');
        if (!row) return;
        if (!VEPJ.sel.has(row.dataset.k)) { VEPJ.sel = new Set([row.dataset.k]); VEPJ.foco = row.dataset.k; }
        VE._pjDrag = [...VEPJ.sel];
        e.dataTransfer.setData('text/x-ve-projeto', JSON.stringify(VE._pjDrag));
        e.dataTransfer.effectAllowed = 'copyMove';
    });
    lista.addEventListener('dragend', () => { VE._pjDrag = null; VE._srcDrag = null; veDropGhostClear(); });
    lista.addEventListener('dragover', e => {
        if (![...e.dataTransfer.types].includes('text/x-ve-projeto')) return;
        e.preventDefault();
        lista.querySelectorAll('.alvo').forEach(x => x.classList.remove('alvo'));
        const row = e.target.closest('[data-k]');
        (row && row.dataset.k.startsWith('b:') ? row : lista).classList.add('alvo');
    });
    lista.addEventListener('dragleave', e => { if (!lista.contains(e.relatedTarget)) lista.querySelectorAll('.alvo').forEach(x => x.classList.remove('alvo')); lista.classList.remove('alvo'); });
    lista.addEventListener('drop', e => {
        const dados = e.dataTransfer.getData('text/x-ve-projeto');
        lista.querySelectorAll('.alvo').forEach(x => x.classList.remove('alvo'));
        lista.classList.remove('alvo');
        if (!dados) return;
        e.preventDefault();
        e.stopPropagation();
        const row = e.target.closest('[data-k]');
        vePjMover(JSON.parse(dados), row && row.dataset.k.startsWith('b:') ? row.dataset.k.slice(2) : row && row.dataset.k.startsWith('m:') ? VE.media[+row.dataset.k.slice(2)].pasta : vePjPastaVista());
    });
    // atalhos do painel (Ctrl+C/V/X/D, F2, Delete...) não vão para a timeline
    box.addEventListener('keydown', e => {
        if (e.target.matches('input')) { if (e.target.id !== 've-pj-busca') return; if (e.key === 'Escape') { e.target.value = ''; VEPJ.busca = ''; vePjRender(); } e.stopPropagation(); return; }
        const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
        const acoes = {
            'c': ctrl && (() => vePjCopiar('copiar')), 'x': ctrl && (() => vePjCopiar('recortar')), 'v': ctrl && vePjColar,
            'd': ctrl && (() => vePjDuplicar()), 'b': ctrl && vePjNovaPasta, 'i': ctrl && vePjImportarDialogo,
            'n': ctrl && veCreateTimeline,
            'a': ctrl && (() => { VEPJ.sel = new Set(chaves()); vePjRender(); }),
            'f2': !ctrl && VEPJ.foco && (() => vePjRenomear(VEPJ.foco)),
            'delete': !ctrl && (() => vePjApagar()), 'backspace': !ctrl && (() => vePjApagar()),
        };
        const fn = acoes[k];
        if (fn) { e.preventDefault(); e.stopPropagation(); fn(); }
        else if (ctrl && k !== 'z' && k !== 'y' && k !== 's') e.stopPropagation();
    });
    // grade: passar o mouse num card de vídeo percorre as miniaturas (como o Premiere)
    let scrub = null;
    lista.addEventListener('mousemove', e => {
        const card = e.target.closest('.ve-pj-card[data-kind="video"]'), img = card && card.querySelector('.ve-pj-capa img');
        if (scrub && scrub.card !== card) { scrub.img.src = scrub.orig; scrub.card.style.removeProperty('--pj-f'); scrub = null; }
        if (!img) return;
        const r = card.getBoundingClientRect(), f = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width));
        if (!scrub) scrub = { card, img, orig: img.getAttribute('src') };
        const url = vePjCapa(VE.media[+card.dataset.k.slice(2)], f);
        if (url && img.getAttribute('src') !== url) img.src = url;
        card.style.setProperty('--pj-f', f);
    });
    lista.addEventListener('mouseleave', () => { if (scrub) { scrub.img.src = scrub.orig; scrub.card.style.removeProperty('--pj-f'); scrub = null; } });
    box.querySelectorAll('[data-pj-modo]').forEach(b => b.addEventListener('click', () => vePjModo(b.dataset.pjModo)));
    box.querySelector('.ve-pj-tam').addEventListener('input', e => vePjTamanho(e.target.value));
    $ve('ve-pj-busca').addEventListener('input', e => { VEPJ.busca = e.target.value; vePjRender(); });
    box.querySelector('.ve-pj-cab').addEventListener('click', e => {
        const c = e.target.closest('[data-ord]');
        if (!c) return;
        VEPJ.ordem = { col: c.dataset.ord, dir: VEPJ.ordem.col === c.dataset.ord ? -VEPJ.ordem.dir : 1 };
        box.querySelectorAll('[data-ord]').forEach(x => x.dataset.dir = x === c ? (VEPJ.ordem.dir > 0 ? '↑' : '↓') : '');
        vePjRender();
    });

    // soltar itens do painel na timeline ou no monitor
    const alvo = el => {
        el.addEventListener('dragover', e => {
            const tipos = [...e.dataTransfer.types];
            if (tipos.includes('text/x-ve-projeto') || tipos.includes('text/x-ve-source')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (el.id === 've-tl-wrap') veDropGhostUpdate(e);
            }
        });
        el.addEventListener('dragleave', e => {
            if (el.id === 've-tl-wrap' && !el.contains(e.relatedTarget)) veDropGhostClear();
        });
        el.addEventListener('drop', e => {
            veDropGhostClear();
            const src = e.dataTransfer.getData('text/x-ve-source');
            if (src) {
                e.preventDefault();
                e.stopPropagation();
                veSrcDrop(JSON.parse(src), { x: e.clientX, y: e.clientY, doc: el.ownerDocument });
                VE._srcDrag = null;
                return;
            }
            const dados = e.dataTransfer.getData('text/x-ve-projeto');
            if (!dados) return;
            e.preventDefault();
            e.stopPropagation();
            const ids = JSON.parse(dados).filter(k => k.startsWith('m:')).map(k => +k.slice(2));
            // pasta arrastada: tudo o que está dentro dela
            JSON.parse(dados).filter(k => k.startsWith('b:')).forEach(k => {
                const d = vePjDescendentes(k.slice(2));
                vePjMidia().filter(m => d.has(m.pasta)).forEach(m => ids.push(m.id));
            });
            vePjColocar(ids, { x: e.clientX, y: e.clientY });
            veSrcClose();
            VE._pjDrag = null;
        });
    };
    alvo($ve('ve-tl-wrap'));
    alvo($ve('ve-screen'));
    vePjRender();
}

// ─────────────────────────── preparar outros vídeos (um por vez) ───────────────────────────
// vídeos em preparação: leitura de 3 em 3 (na ordem da timeline); conversão, miniaturas e áudio
// têm limite próprio no Python (video_cutter: _SEM_PROXY/_SEM_EXTRAS)
const VEPJF = { fila: [], ativos: new Set(), max: 3 };
// urgente = vídeo na timeline (ou pedido agora): passa na frente dos que só estão no painel, aqui e na fila
// de conversão do Python — senão, num projeto com 30 vídeos, o da timeline podia ser o último a tocar.
// Os que só estão no painel vão "leves": dados e miniaturas; a prévia leve sai quando forem usados (veMidiaPriorizar)
function veMidiaPreparar(m, urgente) {
    if (!m || m.kind !== 'video' || !m.id || !m.path) return;
    m.pct = 0;
    delete m.erro;
    delete m.leve;
    if (urgente || veMidiaNaTimeline(m.id)) { m._urgente = true; VEPJF.fila.unshift(m.id); } else VEPJF.fila.push(m.id);
    veMidiaProxima();
}
// a mídia tem clipe em alguma sequência (a aberta ou as outras do projeto)?
function veMidiaNaTimeline(id) {
    if (VE.clips.some(c => veMid(c) === id)) return true;
    return (VE.sequences || []).some(s => s.id !== VE.activeSequence && (s.clips || []).some(c => veMid(c) === id));
}
// Timeline mudou (veRefresh): vídeo que entrou nela e ainda está só com os dados ganha a prévia leve agora
function veMidiaUsadasPreparar() {
    if (typeof VEPJF === 'undefined') return;
    const vistos = new Set();
    VE.clips.forEach(c => {
        const id = veMid(c);
        if (!id || vistos.has(id)) return;
        vistos.add(id);
        const m = VE.media[id];
        if (m && m.leve && !m.url) veMidiaPriorizar(m);
    });
}
// ordem da fila: urgentes (na timeline) primeiro e, entre eles, o que está mais perto à frente da agulha — abrir um
// projeto grande (Premiere) e tocar já ganha a prévia leve onde se está, não na ordem em que as mídias entraram
function veMidiaOrdem() {
    if (VEPJF.fila.length < 2) return;
    const ph = VE.playhead || 0, dist = {};
    for (const c of VE.clips) {
        const id = veMid(c), x = veEnd(c) < ph ? 1e5 + ph - veEnd(c) : Math.max(0, c.st - ph);
        if (dist[id] == null || x < dist[id]) dist[id] = x;
    }
    const pri = id => { const m = VE.media[id]; return (m && m._urgente ? 0 : 1e7) + Math.min(dist[id] ?? 1e6, 1e6); };
    VEPJF.fila.sort((a, b) => pri(a) - pri(b));
}
function veMidiaProxima() {
    veMidiaOrdem();
    while (VEPJF.ativos.size < VEPJF.max && VEPJF.fila.length) {
        const id = VEPJF.fila.shift(), m = VE.media[id];
        if (!m || m.removido) continue;
        VEPJF.ativos.add(id);
        window.pywebview.api.ve_preparar_midia(m.path, id, !!m._urgente, !m._urgente, false, m._urgente ? veMidiaTrechos(id) : null);
    }
}
// Trechos (s da fonte) que as timelines usam deste vídeo: a prévia sai primeiro só deles (prévia parcial no Python)
function veMidiaTrechos(id) {
    const out = [], ver = clips => (clips || []).forEach(c => { if (veMid(c) === id && c.e > c.s) out.push([+c.s.toFixed(3), +c.e.toFixed(3)]); });
    ver(VE.clips);
    (VE.sequences || []).forEach(s => { if (s.id !== VE.activeSequence) ver(s.clips); });
    return out.length ? out : null;
}
// Prévia no fundo: com nada urgente andando e sem tocar, o próximo vídeo só do painel (sem prévia ainda) já ganha a
// prévia leve — um por vez e com prioridade baixa no Python (sempre sobra vaga para o que for para a timeline).
// Ao soltá-lo na timeline ela já está pronta ou adiantada, em vez de começar do zero.
function veMidiaFundo() {
    if (typeof VE === 'undefined' || !window.pywebview) return;
    if (!document.body.classList.contains('ve-focus') || document.hidden) return;   // preparo por trás só com o Editor na tela
    if (VEPJF.fundo != null) {   // outro projeto aberto no meio, mídia apagada ou já pronta: libera
        const f = VE.media && VE.media[VEPJF.fundo];
        if (!f || f.removido || f.url) VEPJF.fundo = null;
    }
    if (!VE.ready || VEPJF.fundo != null || VEPJF.ativos.size || VEPJF.fila.length || VE.playing) return;
    const api = window.pywebview && window.pywebview.api;
    const m = (VE.media || []).find(x => x && x.kind === 'video' && x.id && x.path && x.leve && !x.url && !x.removido
        && !x.erro && !x._fundoFeito && !veMediaOffline(x));
    if (!m || !api || !api.ve_preparar_midia) return;
    VEPJF.fundo = m.id;
    m._fundoFeito = true;
    api.ve_preparar_midia(m.path, m.id, false, false, true);
}
setInterval(veMidiaFundo, 4000);   // parou de tocar ou terminou a fila sem evento novo

function veMidiaPriorizar(m) {
    if (!m) return;
    // só com os dados (vídeo do painel): agora que vai ser usado, pede a prévia leve na frente da fila (fazendo no
    // fundo: o Python junta os dois pedidos numa conversão só e a passa na frente)
    if (m.leve && !m.url && !VEPJF.ativos.has(m.id) && !VEPJF.fila.includes(m.id)) { veMidiaPreparar(m, true); return; }
    if (m._urgente) return;
    m._urgente = true;
    const i = VEPJF.fila.indexOf(m.id);
    if (i > 0) { VEPJF.fila.splice(i, 1); VEPJF.fila.unshift(m.id); }
    const api = window.pywebview && window.pywebview.api;
    if (i < 0 && m.path && api && api.ve_priorizar_midia) api.ve_priorizar_midia(m.path);
}

// .mp4/.mov sem imagem (só som): a mídia vira áudio no mesmo lugar (mesmo id: os clipes ficam onde estão e passam a
// tocar como áudio na trilha A deles)
async function veMidiaParaAudio(m) {
    const api = window.pywebview && window.pywebview.api;
    if (!m || !api || !api.video_cutter_add_audio || m._paraAudio) return false;
    m._paraAudio = true;
    try {
        const r = await api.video_cutter_add_audio(m.path);
        if (!r || !r.success) { m.erro = (r && r.error) || veT('Não foi possível ler o áudio'); return false; }
        Object.assign(m, { kind: 'audio', dur: r.dur, peaks: r.peaks || [], url: r.url, quadros: r.quadros });
        delete m.erro; delete m.info; delete m.thumbs; delete m.proxy; delete m.pct;
        veAudioRegistrar(m.id, r.url, r.quadros);
        VE.clips.forEach(c => { if (veMid(c) === m.id && c.x === 'v') delete c.x; });
        veCacheInvalidate(); veRelayout(); veApplyAudioGain(); veRefresh();
        if (typeof vePjRender === 'function') vePjRender();
        return true;
    } finally { delete m._paraAudio; }
}

// Eventos da preparação de um vídeo do projeto (Functions/video_cutter.py: preparar_midia)
function veOnMidia(ev) {
    if (ev.geracao != null && VE._projetoGeracao != null && ev.geracao !== VE._projetoGeracao) return;
    const m = VE.media[ev.id];
    if (ev.path && (!m || ev.path !== m.path)) return;
    if (typeof veAtvEvento === 'function') veAtvEvento(ev);   // bolinha de atividade do cabeçalho (editor-atividade.js)
    // a vaga libera quando o vídeo já foi lido (info): as conversões pesadas têm fila própria no Python
    const livre = ev.stage === 'info' || ev.stage === 'video' || ev.stage === 'done' || ev.stage === 'error';
    if (livre && VEPJF.ativos.delete(ev.id)) veMidiaProxima();
    if (VEPJF.fundo === ev.id && (ev.stage === 'video' || ev.stage === 'done' || ev.stage === 'error')) VEPJF.fundo = null;
    setTimeout(veMidiaFundo, 0);
    if (!m || m.kind !== 'video') return;
    if (ev.stage === 'info') {
        m.info = ev;
        m.dur = ev.duration;
        if (ev.leve) m.leve = true; else delete m.leve;
        if (m.id === 0) {
            VE.info = ev;
            VE.srcDur = ev.duration;
            VE.fps = typeof veFpsTimeline === 'function' ? veFpsTimeline(ev) : (ev.fps_timeline || ev.fps || VE.fps || 30);
            m.name = m.nome || ev.file_name || m.name;
            delete m.offline; delete m.missing; delete m.lost; delete m.erro;
            if (!ev.file_name) ev.file_name = vePjNome(m);
            veMeta();
            if (ev.has_audio) veAudioFonte();
        }
        if (m._insertQueue) veVideoQueueTick(m._insertQueue);
        if (m._insertPending) {
            const drop = m._insertDrop || null;
            delete m._insertPending;
            delete m._insertDrop;
            vePjColocar([m.id], drop);
        }
    } else if (ev.stage === 'proxy') {
        m.pct = ev.pct;
    } else if (ev.stage === 'audio') {
        m.peaks = ev.peaks || [];
        veAudioRegistrar(m.id, ev.url, ev.quadros);
        if (m.id === 0) VE.peaks = m.peaks;
    } else if (ev.stage === 'video') {
        m.url = ev.url;
        m.proxy = ev.proxy;
        m.pct = 100;
        if (m.comp && typeof veCompUrlPronta === 'function') veCompUrlPronta(m);   // Comp: volta a tocar pelo arquivo
        if (m.id === 0) {
            veLoading(null);
            $ve('ve-export-btn').disabled = false;
            $ve('ve-proxy-badge').hidden = !ev.proxy;
        }
        if (typeof VESRC !== 'undefined' && VESRC.id === m.id) veSrcLoad();
        if (VE.clips.some(c => veMid(c) === m.id)) veSyncPlayer(true);
    } else if (ev.stage === 'thumbs') {
        m.thumbs = (ev.thumbs || []).sort((a, b) => a.t - b.t).map(tb => {
            const img = new Image();
            img.crossOrigin = 'anonymous';   // desenhada no monitor enquanto a prévia não fica pronta: sem isso "contamina" o canvas e o WebGL (Luz e Cor) recusa
            img.onload = veDraw;
            img.src = tb.url;
            return { t: tb.t, url: tb.url, img };
        });
        if (m.id === 0) VE.thumbs = m.thumbs;
    } else if (ev.stage === 'so_audio') {
        veMidiaParaAudio(m);
    } else if (ev.stage === 'error') {
        // falha passageira (disco ocupado, pasta de cache recriada, ffmpeg interrompido): tenta de novo sozinho, até 2
        // vezes, antes de mostrar o erro. Arquivo que não existe / sem vídeo não adianta repetir.
        const definitivo = /não encontrado|sem vídeo|duração inválida|não foi possível analisar/i.test(ev.error || '');
        if (m.id && !definitivo && (m._tentativas || 0) < 2) {
            m._tentativas = (m._tentativas || 0) + 1;
            setTimeout(() => { if (!m.removido && !m.url) veMidiaPreparar(m, veMidiaNaTimeline(m.id)); }, 3000 * m._tentativas);
            vePjRenderLogo();
            return;
        }
        m.erro = ev.error || 'erro';
        if (m.id === 0) { m.offline = true; veLoading(null); $ve('ve-export-btn').disabled = true; }
        if (m._insertQueue) {
            const q = m._insertQueue;
            q.ids = q.ids.filter(id => id !== m.id);
            delete m._insertQueue;
            setTimeout(() => veVideoQueueTick(q), 0);
        }
        veToast(`${vePjNome(m)}: ${m.erro}`);
    }
    vePjRenderLogo();
}
window.veOnMidia = veOnMidia;

// Avisos das mídias em preparo chegam várias vezes por segundo (3 mídias de uma vez, cada uma com progresso,
// miniaturas, áudio...): refazer o painel Projeto inteiro e a timeline a cada um fazia o painel piscar e tomava a CPU.
// Junta tudo e redesenha no máximo a cada 0,4 s.
let VEPJ_RENDER_T = null;
function vePjRenderLogo() {
    if (VEPJ_RENDER_T) return;
    VEPJ_RENDER_T = setTimeout(() => {
        VEPJ_RENDER_T = null;
        vePjRender();
        veDraw();
        veDrawMonitorSoon();
    }, 400);
}

// ─────────────────────────── Source monitor (duplo clique no Project) ───────────────────────────
const VESRC = { id: null, video: null, inPt: null, outPt: null };

function veSrcOpen(id, clipe = null) {
    const m = VE.media[id];
    if (!m || (m.kind !== 'video' && m.kind !== 'audio')) return;
    if (veMediaOffline(m)) { vePjRelink(id); return; }
    let md = $ve('ve-source');
    if (!md) {
        md = document.createElement('div');
        md.className = 've-modal';
        md.id = 've-source';
        md.hidden = true;
        md.innerHTML = `<div class="ve-modal-box ve-src-box" tabindex="0">
            <div class="ve-modal-head ve-src-head"><div><span id="ve-src-title">Source</span><small id="ve-src-sub"></small></div><button class="ve-icon-btn" data-src="fechar" title="Fechar (Esc)"><svg class="i"><use href="#i-x"/></svg></button></div>
            <div class="ve-modal-body ve-src-body">
                <div class="ve-src-screen"><video id="ve-src-video" preload="auto" playsinline></video><canvas id="ve-src-onda" title="Clique para levar a agulha até aqui"></canvas><div class="ve-src-wait" id="ve-src-wait">Preparando prévia...</div></div>
                <div class="ve-src-range"><span id="ve-src-cur">0:00.00</span><input type="range" id="ve-src-seek" min="0" max="1000" value="0"><span id="ve-src-dur">0:00.00</span></div>
                <div class="ve-src-marks"><span>In <b class="ve-src-mark" id="ve-src-in">--:--</b></span><span>Out <b class="ve-src-mark" id="ve-src-out">--:--</b></span><span id="ve-src-len"></span></div>
            </div>
            <div class="ve-modal-foot ve-src-actions">
                <button class="ve-btn ve-btn-sm ve-src-play" data-src="play" id="ve-src-play" title="Reproduzir/Pausar (Espaço)">▶</button>
                <button class="ve-btn ve-btn-sm" data-src="in">{ In</button>
                <button class="ve-btn ve-btn-sm" data-src="out">Out }</button>
                <button class="ve-btn ve-btn-sm ve-btn-ghost" data-src="limpar">Limpar</button>
                <span class="ve-top-spacer"></span>
                <span class="ve-src-arrastes" title="Arraste para a timeline">
                    <button class="ve-src-drag" draggable="true" data-parte="av" title="Arrastar imagem e áudio"><svg class="i"><use href="#i-film"/></svg><svg class="i"><use href="#i-volume"/></svg></button>
                    <button class="ve-src-drag" draggable="true" data-parte="v" title="Arrastar só a imagem"><svg class="i"><use href="#i-film"/></svg></button>
                    <button class="ve-src-drag" draggable="true" data-parte="a" title="Arrastar só o áudio"><svg class="i"><use href="#i-volume"/></svg></button>
                </span>
                <button class="ve-btn ve-btn-sm ve-btn-primary" data-src="insert">Inserir</button>
            </div>
        </div>`;
        $ve('ve').appendChild(md);
        VESRC.video = md.querySelector('#ve-src-video');
        // janela solta: arrasta pelo título, redimensiona pelo canto e não fecha ao clicar fora (dá para mexer atrás)
        md.classList.add('ve-src-solta');
        veSrcJanela(md.querySelector('.ve-src-box'));
        md.addEventListener('click', veSrcClick);
        md.addEventListener('keydown', veSrcKey);
        md.querySelector('#ve-src-seek').addEventListener('input', e => {
            if (VESRC.video.duration) VESRC.video.currentTime = (+e.target.value / 1000) * VESRC.video.duration;
        });
        // imagem e áudio / só a imagem / só o áudio (como os ícones embaixo do monitor Source do Premiere)
        md.querySelectorAll('.ve-src-drag').forEach(b => b.addEventListener('dragstart', e => {
            const p = { ...veSrcPayload(), parte: b.dataset.parte };
            VE._srcDrag = p;
            e.dataTransfer.setData('text/x-ve-source', JSON.stringify(p));
            e.dataTransfer.effectAllowed = 'copy';
        }));
        md.querySelectorAll('.ve-src-drag').forEach(b => b.addEventListener('dragend', () => { VE._srcDrag = null; veDropGhostClear(); }));
        VESRC.video.addEventListener('timeupdate', veSrcRender);
        VESRC.video.addEventListener('loadedmetadata', veSrcRender);
        VESRC.video.addEventListener('play', veSrcRender);
        VESRC.video.addEventListener('pause', veSrcRender);
        VESRC.video.addEventListener('ended', veSrcRender);
        VESRC.video.addEventListener('click', veSrcTogglePlay);
        // forma de onda (áudio): clique leva a agulha; arrastar percorre
        const onda = md.querySelector('#ve-src-onda');
        const irPara = e => {
            const r = onda.getBoundingClientRect(), dur = veSrcDur();
            if (dur) VESRC.video.currentTime = Math.max(0, Math.min(dur, (e.clientX - r.left) / r.width * dur));
            veSrcRender();
        };
        onda.addEventListener('pointerdown', e => {
            irPara(e); onda.setPointerCapture(e.pointerId);
            const mover = ev => irPara(ev), soltar = () => { onda.removeEventListener('pointermove', mover); onda.removeEventListener('pointerup', soltar); };
            onda.addEventListener('pointermove', mover); onda.addEventListener('pointerup', soltar);
        });
        new ResizeObserver(() => veSrcRender()).observe(onda);
        // clicou fora da janela (timeline, monitor...): o teclado volta para a timeline (Espaço toca a timeline)
        md.ownerDocument.addEventListener('pointerdown', e => {
            const box = md.querySelector('.ve-src-box'), ativo = md.ownerDocument.activeElement;
            if (box && !box.contains(e.target) && ativo && box.contains(ativo)) ativo.blur();
        }, true);
    }
    // Os botões desta janela têm atalhos próprios; não devolvem o foco à timeline no mouseup.
    md.onmouseup = e => e.stopPropagation();
    veStop();
    VESRC.video.pause();
    VESRC.video.removeAttribute('src');
    VESRC.video.load();
    md.classList.toggle('ve-src-audio', m.kind === 'audio');
    VESRC.id = id;
    // Na timeline, os limites são só uma referência: assistir nunca muda o corte nem as marcas da mídia.
    VESRC.trecho = clipe ? { s: clipe.s, e: clipe.e } : null;
    VESRC.inPt = clipe ? clipe.s : (m.srcIn ?? null);
    VESRC.outPt = clipe ? clipe.e : (m.srcOut ?? null);
    VESRC.buscar = clipe ? clipe.s : 0;
    VESRC.video.onloadedmetadata = veSrcPosicionar;
    const acoes = md.querySelector('.ve-src-actions');
    if (!acoes.querySelector('[data-src="inicio"]')) {
        const inicio = document.createElement('button'), corte = document.createElement('button');
        inicio.className = corte.className = 've-btn ve-btn-sm';
        inicio.dataset.src = 'inicio'; inicio.textContent = veT('Início do arquivo');
        corte.dataset.src = 'corte'; corte.textContent = veT('Início do corte');
        acoes.insertBefore(inicio, acoes.querySelector('.ve-top-spacer'));
        acoes.insertBefore(corte, acoes.querySelector('.ve-top-spacer'));
    }
    acoes.querySelectorAll('[data-src="in"], [data-src="out"], [data-src="limpar"], [data-src="insert"], .ve-src-arrastes')
        .forEach(el => { el.style.display = clipe ? 'none' : ''; });
    acoes.querySelectorAll('[data-src="inicio"], [data-src="corte"]')
        .forEach(el => { el.style.display = clipe ? '' : 'none'; });
    md.querySelector('#ve-src-seek').title = clipe ? veT('A área colorida é o corte usado na timeline. Arraste para assistir ao arquivo inteiro.') : '';
    md.querySelector('#ve-src-title').textContent = vePjNome(m);
    const sub = md.querySelector('#ve-src-sub');
    if (sub) sub.textContent = [m.info?.width && m.info?.height ? `${m.info.width}×${m.info.height}` : '', veShort((m.info && m.info.duration) || m.dur || 0)].filter(Boolean).join(' · ');
    if (sub && clipe) sub.textContent = veT('Trecho usado na timeline') + ' · ' + sub.textContent;
    md.hidden = false;
    veSrcEncaixar(md.querySelector('.ve-src-box'));
    veSrcLoad();
    veSrcPosicionar();
    md.querySelector('.ve-src-box').focus();
}

function veSrcPosicionar() {
    const v = VESRC.video;
    if (!v || VESRC.buscar == null || v.readyState < 1) return;
    v.currentTime = Math.max(0, Math.min(veSrcDur(), VESRC.buscar));
    VESRC.buscar = null;
    veSrcRender();
}

// posição e tamanho da janela Source: lembrados entre aberturas (só conveniência; sem localStorage, abre no meio)
function veSrcGeo(g) {
    try {
        if (g) localStorage.setItem('ve-src-geo', JSON.stringify(g));
        else return JSON.parse(localStorage.getItem('ve-src-geo') || 'null');
    } catch (_) { return null; }
}

function veSrcEncaixar(box) {
    const area = $ve('ve').getBoundingClientRect(), g = veSrcGeo() || {};
    const w = Math.min(area.width - 16, Math.max(360, g.w || Math.min(900, area.width * 0.6)));
    const h = Math.min(area.height - 16, Math.max(280, g.h || Math.min(640, area.height * 0.7)));
    const x = g.x != null ? g.x : (area.width - w) / 2, y = g.y != null ? g.y : (area.height - h) / 2;
    Object.assign(box.style, {
        width: w + 'px', height: h + 'px',
        left: Math.max(0, Math.min(x, area.width - w)) + 'px', top: Math.max(0, Math.min(y, area.height - 40)) + 'px',
    });
}

function veSrcJanela(box) {
    const salvar = () => veSrcGeo({ x: box.offsetLeft, y: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight });
    box.querySelector('.ve-src-head').addEventListener('pointerdown', e => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        const area = $ve('ve').getBoundingClientRect(), x0 = e.clientX - box.offsetLeft, y0 = e.clientY - box.offsetTop;
        const mover = ev => {
            box.style.left = Math.max(40 - box.offsetWidth, Math.min(area.width - 40, ev.clientX - x0)) + 'px';
            box.style.top = Math.max(0, Math.min(area.height - 40, ev.clientY - y0)) + 'px';
        };
        const soltar = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); salvar(); };
        addEventListener('pointermove', mover);
        addEventListener('pointerup', soltar);
    });
    // redimensionar: o canto do CSS (resize: both); guarda ao terminar
    let t = 0;
    new ResizeObserver(() => { if (!box.closest('[hidden]')) { clearTimeout(t); t = setTimeout(salvar, 300); } }).observe(box);
}

function veSrcUrl(m) {
    if (!m) return null;
    if (m.kind === 'audio') return m.urlOrig;
    // A prévia parcial tem preto fora dos trechos usados; o Source espera a completa que já vem no fundo.
    return /\.parcial\./i.test(m.url || '') ? null : m.url;
}

function veSrcLoad() {
    const m = VE.media[VESRC.id], v = VESRC.video, wait = $ve('ve-src-wait');
    if (!m || !v) return;
    if (m.kind === 'audio') {
        // o m.url do áudio é o .pcm cru do motor da timeline (o <video> não toca): o Source pede a URL do arquivo
        // original (WAV/MP3...) ao Sound Kanivete, uma vez por mídia
        if (!m.urlOrig) {
            wait.hidden = false;
            const api = window.pywebview && window.pywebview.api;
            if (api && api.sk_info && !m._urlPedida) {
                m._urlPedida = true;
                api.sk_info(m.path).then(r => {
                    m._urlPedida = false;
                    if (r && r.success) { m.urlOrig = r.url; if (VESRC.id === m.id) veSrcLoad(); }
                    else veToast(`${vePjNome(m)}: ${(r && r.error) || 'não deu para tocar'}`);
                }).catch(() => { m._urlPedida = false; });
            }
            veSrcRender();
            return;
        }
        wait.hidden = true;
        if (v.getAttribute('src') !== m.urlOrig) { v.src = m.urlOrig; v.load(); }
        veSrcRender();
        return;
    }
    const url = veSrcUrl(m);
    wait.hidden = !!url;
    wait.textContent = veT(m.url && !url ? 'Preparando prévia do arquivo completo...' : 'Preparando prévia...');
    if (url && v.getAttribute('src') !== url) { v.src = url; v.load(); }
    if (!m.url && m.id && m.kind === 'video') veVideoPrepararSePrecisa(m);
    veSrcRender();
}

// Forma de onda do áudio no Source: o trecho In→Out aceso, o resto apagado, a agulha em branco
function veSrcOnda() {
    const md = $ve('ve-source'), cv = md && md.querySelector('#ve-src-onda'), m = VE.media[VESRC.id];
    if (!cv || !m || m.kind !== 'audio') return;
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d'), pk = m.peaks || [], dur = veSrcDur(), p = veSrcPayload();
    ctx.fillStyle = '#0b0b0d'; ctx.fillRect(0, 0, W, H);
    const xa = dur ? p.srcIn / dur * W : 0, xb = dur ? p.srcOut / dur * W : W, meio = H / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(xa, 0, Math.max(1, xb - xa), H);
    for (let x = 0; x < W; x++) {
        const a = pk.length ? pk[Math.min(pk.length - 1, Math.floor(x / W * pk.length))] || 0 : 0;
        const h = Math.max(1, a * (H * 0.92));
        ctx.fillStyle = x >= xa && x <= xb ? '#4ade80' : '#2b4a36';
        ctx.fillRect(x, meio - h / 2, 1, h);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, meio, W, 1);
    const xp = dur ? (VESRC.video.currentTime || 0) / dur * W : 0;
    ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(xp), 0, Math.max(1, Math.round(dpr)), H);
}

function veSrcClose() {
    const md = $ve('ve-source');
    if (!md) return;
    VESRC.video?.pause();
    VESRC.buscar = null;
    md.hidden = true;
}

function veSrcDur() {
    const m = VE.media[VESRC.id];
    return (m && (m.info && m.info.duration || m.dur)) || (VESRC.id === 0 ? VE.srcDur : 0) || VESRC.video.duration || 0;
}

function veSrcPayload() {
    const dur = veSrcDur(), a = VESRC.inPt ?? 0, b = VESRC.outPt ?? dur;
    return { id: VESRC.id, srcIn: Math.max(0, Math.min(dur, a)), srcOut: Math.max(0, Math.min(dur, b)) };
}

function veSrcDrop(p, drop) {
    const m = VE.media[p.id];
    if (!m || (m.kind !== 'video' && m.kind !== 'audio')) return;
    const antes = VE.clips.length;
    vePjColocar([m.id], { ...(drop || {}), srcIn: p.srcIn, srcOut: p.srcOut, parte: p.parte });
    if (drop || VE.clips.length > antes) veSrcClose();   // arrastou para a timeline: o Source fecha sozinho
}

function veSrcTogglePlay() {
    if (!VESRC.video) return;
    if (VESRC.video.paused) VESRC.video.play().catch(() => {});
    else VESRC.video.pause();
    veSrcRender();
}

function veSrcClick(e) {
    const b = e.target.closest('[data-src]');
    if (!b) { if (e.target.id === 've-source') veSrcClose(); return; }
    const m = VE.media[VESRC.id], t = VESRC.video.currentTime || 0;
    if (VESRC.trecho && ['in', 'out', 'limpar', 'insert'].includes(b.dataset.src)) return;
    if (b.dataset.src === 'inicio' || b.dataset.src === 'corte') {
        VESRC.buscar = b.dataset.src === 'inicio' ? 0 : (VESRC.trecho?.s ?? 0);
        veSrcPosicionar();
    }
    else if (b.dataset.src === 'fechar') veSrcClose();
    else if (b.dataset.src === 'play') veSrcTogglePlay();
    else if (b.dataset.src === 'in') { VESRC.inPt = t; if (VESRC.outPt != null && VESRC.outPt <= t) VESRC.outPt = null; }
    else if (b.dataset.src === 'out') { VESRC.outPt = t; if (VESRC.inPt != null && VESRC.inPt >= t) VESRC.inPt = null; }
    else if (b.dataset.src === 'limpar') { VESRC.inPt = VESRC.outPt = null; }
    else if (b.dataset.src === 'insert') veSrcDrop(veSrcPayload(), null);
    if (m && !VESRC.trecho) { m.srcIn = VESRC.inPt; m.srcOut = VESRC.outPt; }
    veSrcRender();
}

function veSrcKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); veSrcClose(); return; }
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); veSrcTogglePlay(); return; }
    if (e.key.toLowerCase() === 'i') { e.preventDefault(); e.stopPropagation(); veSrcClick({ target: { closest: () => ({ dataset: { src: 'in' } }) } }); return; }
    if (e.key.toLowerCase() === 'o') { e.preventDefault(); e.stopPropagation(); veSrcClick({ target: { closest: () => ({ dataset: { src: 'out' } }) } }); }
}

// ─────────────────────────── fantasma de drop na timeline ───────────────────────────
function veDropGhostClear() {
    if (!VE.dropGhost) return;
    VE.dropGhost = null;
    veDraw();
}

function veDropGhostLer(dt, tipo, fallback) {
    try {
        const s = dt && dt.getData && dt.getData(tipo);
        return s ? JSON.parse(s) : fallback;
    } catch (e) { return fallback; }
}

function veDropGhostMidias(keys) {
    const ids = [];
    (keys || []).forEach(k => {
        if (String(k).startsWith('m:')) ids.push(+String(k).slice(2));
        else if (String(k).startsWith('b:')) {
            const d = vePjDescendentes(String(k).slice(2));
            vePjMidia().filter(m => d.has(m.pasta)).forEach(m => ids.push(m.id));
        }
    });
    return [...new Set(ids)].map(id => VE.media[id]).filter(m => m && !m.removido && ['video', 'audio', 'image', 'ajuste', 'cor'].includes(m.kind));
}

function veDropGhostItem(m, src) {
    let dur = VE_IMG_DUR, parte = src && src.parte || '';
    if (m.kind === 'video') {
        const mdur = (m.id === 0 ? VE.srcDur : m.info?.duration) || m.dur || 0;
        const a = Number.isFinite(src && src.srcIn) ? src.srcIn : 0;
        const b = Number.isFinite(src && src.srcOut) ? src.srcOut : mdur;
        dur = Math.max(veFrame(), Math.min(mdur || b, b) - Math.max(0, a));
    } else if (m.kind === 'audio') dur = Math.max(veFrame(), m.dur || m.info?.duration || 1);
    const temSom = m.kind === 'audio' || (m.kind === 'video' && (m.id === 0 ? !!(VE.info && VE.info.has_audio) : !!(m.info && m.info.has_audio)));
    return { m: m.id, kind: m.kind, nome: vePjNome(m), dur, parte, temSom, cor: m.cor || '' };
}

function veDropGhostItens(e) {
    const tipos = [...(e.dataTransfer?.types || [])];
    if (tipos.includes('text/x-ve-source')) {
        const p = veDropGhostLer(e.dataTransfer, 'text/x-ve-source', VE._srcDrag);
        const m = p && VE.media[p.id];
        return m ? [veDropGhostItem(m, p)] : [];
    }
    if (!tipos.includes('text/x-ve-projeto')) return [];
    const keys = veDropGhostLer(e.dataTransfer, 'text/x-ve-projeto', VE._pjDrag || []);
    return veDropGhostMidias(keys).slice(0, 12).map(m => veDropGhostItem(m, null));
}

function veDropGhostUpdate(e) {
    if (!VE.ready) return veDropGhostClear();
    const wrapEl = $ve('ve-tl-wrap'), wrap = wrapEl.getBoundingClientRect();
    const x = e.clientX - wrap.left, y = e.clientY - wrap.top;
    const row = veRowAt(y), itens = veDropGhostItens(e);
    if (!row || row.kind === 'l' || !itens.length) return veDropGhostClear();
    VE.dropGhost = {
        t: veSnapFrame(Math.max(0, VE.view + x / VE.pps)),
        tr: veTrackIndex(row),
        rowKind: row.kind,
        itens,
    };
    veDraw();
}

function veTimelineDropGhost(ctx, rows, X, W) {
    const g = VE.dropGhost;
    if (!g || !g.itens || !g.itens.length) return;
    const rowOf = id => rows.find(r => r.id === id);
    let st = g.t;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, VE_RULER, W, veCanvasHeight() - VE_RULER); ctx.clip();
    const linhaX = Math.round(X(g.t)) + 0.5;
    ctx.strokeStyle = 'rgba(235,238,245,.70)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(linhaX, VE_RULER); ctx.lineTo(linhaX, veCanvasHeight()); ctx.stroke();
    const bloco = (row, x1, x2, cor, txt, audio) => {
        if (!row) return;
        const y = row.y + 4, h = row.h - 8, w = Math.max(6, x2 - x1 - 2), x = x1 + 1;
        if (x + w < -2 || x > W + 2 || h < 8) return;
        ctx.save();
        ctx.globalAlpha = .74;
        veRoundRect(ctx, x, y, w, h, 4);
        ctx.fillStyle = audio ? 'rgba(67,197,143,.28)' : veAcc(.28);
        ctx.fill();
        ctx.strokeStyle = cor || (audio ? '#43c58f' : veAcc());
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        veRoundRect(ctx, x, y, w, h, 4); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = cor || (audio ? '#43c58f' : veAcc());
        ctx.fillRect(x, y, w, Math.min(12, h));
        if (w > 42 && h > 18) {
            ctx.fillStyle = audio ? '#d8ffe9' : '#fff0df';
            ctx.font = '600 10.5px Segoe UI';
            ctx.fillText(txt, x + 7, y + Math.min(h - 5, 24));
        }
        ctx.restore();
    };
    g.itens.forEach((it, idx) => {
        const len = Math.max(veFrame(), it.dur || 1), x1 = X(st), x2 = X(st + len), tr = Math.max(0, g.tr || 0);
        const label = `${idx ? '' : veShort(st) + ' · '}${it.nome || veT('Mídia')} · ${veShort(len)}`;
        const video = it.kind !== 'audio' && it.parte !== 'a';
        const audio = (it.kind === 'audio' || (it.kind === 'video' && it.temSom && it.parte !== 'v'));
        if (video) bloco(rowOf('V' + (tr + 1)), x1, x2, it.cor, label, false);
        if (audio) bloco(rowOf('A' + (tr + 1)), x1, x2, it.cor, label, true);
        st += len;
    });
    ctx.restore();
}

function veSrcRender() {
    const md = $ve('ve-source');
    if (!md || md.hidden || !VESRC.video) return;
    const dur = veSrcDur(), cur = VESRC.video.currentTime || 0;
    const p = veSrcPayload();
    const pct = v => dur ? Math.max(0, Math.min(100, v / dur * 100)) : 0;
    md.querySelector('#ve-src-cur').textContent = veShort(cur);
    md.querySelector('#ve-src-dur').textContent = veShort(dur);
    const seek = md.querySelector('#ve-src-seek');
    seek.value = dur ? Math.round(cur / dur * 1000) : 0;
    const a = pct(p.srcIn), b = pct(p.srcOut);
    seek.style.background = `linear-gradient(to right, #3b3b3b 0%, #3b3b3b ${a}%, var(--ve-accent) ${a}%, var(--ve-accent) ${b}%, #3b3b3b ${b}%, #3b3b3b 100%)`;
    md.querySelector('#ve-src-in').textContent = VESRC.inPt == null ? '--:--' : veShort(VESRC.inPt);
    md.querySelector('#ve-src-out').textContent = VESRC.outPt == null ? '--:--' : veShort(VESRC.outPt);
    md.querySelector('#ve-src-len').textContent = p.srcOut > p.srcIn ? `Trecho ${veShort(p.srcOut - p.srcIn)}` : '';
    if (VESRC.trecho) {
        const dentro = cur >= p.srcIn && cur < p.srcOut;
        md.querySelector('#ve-src-len').textContent = veT(dentro ? 'Dentro do corte' : 'Fora do corte') + ' · ' + veT('Usado') + ' ' + veShort(p.srcOut - p.srcIn);
    }
    const play = md.querySelector('#ve-src-play');
    if (play) play.textContent = VESRC.video.paused ? '▶' : '❚❚';
    const m = VE.media[VESRC.id], wait = md.querySelector('#ve-src-wait');
    const info = m?.info || (VESRC.id === 0 ? VE.info : null), sub = md.querySelector('#ve-src-sub');
    if (sub) sub.textContent = [VESRC.trecho ? veT('Trecho usado na timeline') : '',
        info?.width && info?.height ? info.width + '×' + info.height : '', veShort(dur)].filter(Boolean).join(' · ');
    if (wait) wait.hidden = !!veSrcUrl(m);
    if (m && m.kind === 'audio') veSrcOnda();
}

// Arquivos do Windows soltos em cima do painel: vão para o projeto (na pasta sob o cursor), não para a timeline
function vePjSoltouAqui(drop) {
    const box = $ve('ve-pj');
    const doc = drop && drop.doc || document;
    if (!box || !drop || box.ownerDocument !== doc) return null;
    const r = box.getBoundingClientRect();
    if (!r.width || drop.x < r.left || drop.x > r.right || drop.y < r.top || drop.y > r.bottom) return null;
    const el = doc.elementFromPoint(drop.x, drop.y), row = el && el.closest('[data-k]');
    return { pasta: row && row.dataset.k.startsWith('b:') ? row.dataset.k.slice(2) : row && row.dataset.k.startsWith('m:') ? (VE.media[+row.dataset.k.slice(2)] || {}).pasta || null : vePjPastaVista() };
}

document.addEventListener('DOMContentLoaded', vePjInit);

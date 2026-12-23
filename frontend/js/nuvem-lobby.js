// ─────────────────────────── Nuvem nos Recentes dos lobbys (Photo, Vetor, Slider) ───────────────────────────
// Pedido do Pailer (23/12/2026): sem seção separada. Cada card dos Recentes ganha uma nuvenzinha em marca d'água no
// canto direito inferior: acesa = igual à nuvem, pulsando = enviando, amarela = nuvem mais nova ou mudou aqui,
// apagada = ainda não está na nuvem. Os projetos que só existem na nuvem (salvos em outro aparelho) entram na mesma
// lista de Recentes; clique = baixa e abre. No título, "Subir N para a nuvem" põe na fila os que faltam.
// Python: Functions/nuvem_projetos.py (nuvem_estado_locais / nuvem_subir_varios / nuvem_listar / nuvem_baixar /
// nuvem_miniaturas em main.py). Nova ferramenta: chamar nuvemRecentes({...}) depois de desenhar os Recentes.
const NL = { cache: {}, pedindo: {}, VALIDADE: 30000 };

(function () {
    if (document.getElementById('nl-css')) return;
    const st = document.createElement('style'); st.id = 'nl-css';
    st.textContent = `.ie-recente.nl-card,.nl-card .ie-recente-mini{position:relative}
.nl-nuvem{position:absolute;right:7px;bottom:7px;width:15px;height:15px;color:#fff;opacity:.28;pointer-events:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7));transition:opacity .2s}
.nl-nuvem svg{width:100%;height:100%;display:block}
.nl-texto>.nl-nuvem{right:10px;bottom:auto;top:50%;transform:translateY(-50%)}
.nl-nuvem.ok{color:var(--primary);opacity:.9}
.nl-nuvem.novo,.nl-nuvem.mudou{color:#e8b44a;opacity:.9}
.nl-nuvem.so{opacity:.85}
.nl-nuvem.enviando{opacity:.8;animation:nl-pulso 1.1s ease-in-out infinite}
@keyframes nl-pulso{50%{opacity:.25}}
.nl-tit{display:flex;align-items:center;gap:8px}
.nl-subir{margin-left:auto;display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border:1px solid var(--line-2,rgba(255,255,255,.14));border-radius:4px;background:transparent;color:var(--text-2,#aaa);font:inherit;font-size:11px;font-weight:500;text-transform:none;letter-spacing:0;cursor:pointer}
.nl-subir:hover:not(:disabled){border-color:var(--primary);color:var(--text,#eee)}
.nl-subir:disabled{cursor:default;opacity:.8}
.nl-subir svg{width:13px;height:13px}`;
    document.head.appendChild(st);
})();

const NL_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/></svg>';
const NL_DICA = { ok: 'Sincronizado com a nuvem', enviando: 'Enviando para a nuvem...', mudou: 'Mudou aqui: sobe no próximo envio',
    novo: 'A nuvem tem versão mais nova (outro aparelho)', so: 'Só na nuvem: clique para baixar e abrir', '': 'Ainda não está na nuvem' };

function nlEsc(t) { return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function nlApi() { return window.pywebview && window.pywebview.api; }
function nlK(p) { return String(p || '').replace(/\//g, '\\').toLowerCase(); }

// lista da nuvem com cache curto (o lobby redesenha várias vezes; o Drive não precisa ser perguntado a cada vez)
async function nlBuscar(ferramenta, forcar) {
    const c = NL.cache[ferramenta];
    if (!forcar && c && Date.now() - c.t < NL.VALIDADE) return c.r;
    if (NL.pedindo[ferramenta]) return NL.pedindo[ferramenta];
    NL.pedindo[ferramenta] = (async () => {
        let r;
        try { r = await nlApi().nuvem_listar(ferramenta); } catch (e) { r = { success: false, error: String(e) }; }
        NL.cache[ferramenta] = { t: Date.now(), r };
        return r;
    })();
    try { return await NL.pedindo[ferramenta]; } finally { NL.pedindo[ferramenta] = null; }
}

function nlMarcar(btn, est, texto) {
    btn.classList.add('nl-card'); if (texto) btn.classList.add('nl-texto');
    const alvo = (!texto && btn.querySelector('.ie-recente-mini')) || btn;
    let s = alvo.querySelector(':scope > .nl-nuvem');
    if (!s) { s = document.createElement('span'); s.innerHTML = NL_SVG; alvo.appendChild(s); }
    s.className = 'nl-nuvem ' + est;
    if (btn.dataset.nlTit === undefined) btn.dataset.nlTit = btn.title || '';
    btn.title = (btn.dataset.nlTit ? btn.dataset.nlTit + '\n' : '') + (NL_DICA[est] || '');
}

// cfg: { ferramenta, ext, cont (elemento dos Recentes), lista (todos os caminhos), chave(btn) -> caminho,
//        texto (cards só com nome: Vetor/Slider), grade() -> onde entram os cards da nuvem, abrir(path), toast(msg) }
async function nuvemRecentes(cfg) {
    const api = nlApi(), cont = cfg.cont;
    if (!cont || !api || !api.nuvem_estado_locais) return;
    document.querySelectorAll('.nl-sec').forEach(e => e.remove());   // seção separada antiga
    cont._nlCfg = cfg; const vez = cont._nlVez = (cont._nlVez || 0) + 1;
    nlCliques(cont);
    let est;
    try { est = await api.nuvem_estado_locais(cfg.lista); } catch (e) { return; }
    if (vez !== cont._nlVez || !est || !est.conectado) return;
    nlPintar(cont, est);
    const r = await nlBuscar(cfg.ferramenta);
    if (vez !== cont._nlVez || !r || !r.success) return;
    const porLocal = {};
    r.itens.forEach(it => { if (it.local) porLocal[nlK(it.local)] = it; });
    cont._nlNovos = porLocal;
    nlPintar(cont, est);
    // os da nuvem que não estão nos Recentes (só na nuvem, ou já baixados no espelho) entram na mesma lista
    const temCard = new Set([...cont.querySelectorAll('.ie-recente:not(.nl-so)')].map(b => nlK(cfg.chave(b))));
    const so = r.itens.filter(it => !it.local || !temCard.has(nlK(it.local))).slice(0, 24);
    cont.querySelectorAll('.nl-so').forEach(e => e.remove());
    if (!so.length) return;
    let grade = cfg.grade();
    if (!grade) {   // aparelho sem Recentes (ex.: notebook novo): monta título e grade
        cont.innerHTML = `<div class="ie-recentes-tit">Recentes</div>` + (cfg.texto ? '' : '<div class="ie-recentes-grade"></div>');
        grade = cfg.grade();
        nlPintar(cont, est);
    }
    const tira = new RegExp(cfg.ext.replace('.', '\\.') + '$', 'i');
    so.forEach(it => {
        const b = document.createElement('button');
        b.className = 'ie-recente nl-so'; b.dataset.nlId = it.id;
        b.title = `${it.name}\n${[it.cliente, it.aparelho].filter(Boolean).join(' · ')}`;
        const nome = nlEsc(it.name.replace(tira, ''));
        b.innerHTML = cfg.texto ? nome : `<span class="ie-recente-mini">${typeof ieIco === 'function' ? ieIco('type') : ''}</span><span class="ie-recente-nome">${nome}</span>`;
        grade.appendChild(b); nlMarcar(b, it.local ? (it.atualizado ? 'ok' : 'novo') : 'so', cfg.texto);
    });
    if (!cfg.texto && api.nuvem_miniaturas) {
        const m = await api.nuvem_miniaturas(so.map(it => ({ id: it.id, md5Checksum: it.md5Checksum, thumbnailLink: it.thumbnailLink || '', local: it.local || '' }))).catch(() => null);
        if (m && vez === cont._nlVez) cont.querySelectorAll('.nl-so').forEach(b => {
            const u = m[b.dataset.nlId], mini = b.querySelector('.ie-recente-mini');
            if (u && mini) { const s = mini.querySelector('.nl-nuvem'); mini.innerHTML = `<img src="${u}" alt="">`; if (s) mini.appendChild(s); }
        });
    }
}

// nuvenzinhas nos cards locais + botão "Subir N para a nuvem" no título
function nlPintar(cont, est) {
    const cfg = cont._nlCfg, novos = cont._nlNovos || {};
    cont.querySelectorAll('.ie-recente:not(.nl-so)').forEach(b => {
        const p = cfg.chave(b); if (!p || !(p in est.estados)) return;
        let e = est.estados[p];
        const it = novos[nlK(p)];
        if (e === 'ok' && it && !it.atualizado) e = 'novo';
        nlMarcar(b, e, cfg.texto);
    });
    const un = {}; Object.entries(est.estados).forEach(([p, e]) => { un[nlK(p)] = e; });   // mesmo arquivo com / e \
    const v = Object.values(un), faltam = v.filter(x => x === '' || x === 'mudou').length, indo = v.filter(x => x === 'enviando').length;
    const tit = cont.querySelector('.ie-recentes-tit'); if (!tit) return;
    tit.classList.add('nl-tit');
    let bt = tit.querySelector('.nl-subir');
    if (!faltam && !indo) { if (bt) bt.remove(); return; }
    if (!bt) { bt = document.createElement('button'); bt.className = 'nl-subir'; bt.dataset.nl = 'subir'; tit.appendChild(bt); }
    bt.disabled = !!indo;
    bt.innerHTML = NL_SVG + (indo ? ` Enviando para a nuvem... (${indo})` : ` Subir ${faltam} para a nuvem`);
    bt.title = indo ? (est.erro ? 'Último erro: ' + est.erro : (est.enviando ? 'Agora: ' + est.enviando : '')) : 'Envia para o Drive os Recentes que ainda não estão na nuvem';
    if (indo) nlVigiar(cont);
}

// enquanto houver envio na fila, atualiza as nuvenzinhas a cada 3 s
function nlVigiar(cont) {
    if (cont._nlVigia) return;
    cont._nlVigia = setInterval(async () => {
        const cfg = cont._nlCfg;
        if (!cont.isConnected || !cfg) { clearInterval(cont._nlVigia); cont._nlVigia = null; return; }
        let est; try { est = await nlApi().nuvem_estado_locais(cfg.lista); } catch (e) { return; }
        if (!est) return;
        nlPintar(cont, est);
        if (!Object.values(est.estados).includes('enviando')) { clearInterval(cont._nlVigia); cont._nlVigia = null; delete NL.cache[cfg.ferramenta]; }
    }, 3000);
}

function nlCliques(cont) {
    if (cont._nlOk) return; cont._nlOk = true;
    cont.addEventListener('click', async ev => {
        const cfg = cont._nlCfg, api = nlApi(), toast = cfg.toast || console.log;
        const s = ev.target.closest('[data-nl="subir"]');
        if (s) {
            ev.stopPropagation(); if (s.disabled) return;
            s.disabled = true;
            const r = await api.nuvem_subir_varios(cfg.lista).catch(e => ({ success: false, error: String(e) }));
            if (!r || !r.success) { toast('Não subiu: ' + ((r && r.error) || '')); s.disabled = false; return; }
            toast(`${r.enfileirados} projeto(s) na fila da nuvem.`);
            nlPintar(cont, await api.nuvem_estado_locais(cfg.lista));
            return;
        }
        const b = ev.target.closest('.nl-so[data-nl-id]'); if (!b) return;
        ev.stopPropagation(); if (b.disabled) return;
        b.disabled = true; b.style.opacity = '.6';
        let rr;
        try { rr = await api.nuvem_baixar(b.dataset.nlId); } catch (e) { rr = { success: false, error: String(e) }; }
        b.disabled = false; b.style.opacity = '';
        if (!rr || !rr.success) { toast('Não baixou: ' + ((rr && rr.error) || '')); return; }
        if (rr.conflito) toast('Este aparelho tinha mudanças não enviadas: a versão da nuvem abriu como cópia ao lado.');
        delete NL.cache[cfg.ferramenta];
        await cfg.abrir(rr.path);
    }, true);
}

// ganchos nos lobbys de cada ferramenta (as funções de desenho são globais: embrulhadas uma vez)
document.addEventListener('DOMContentLoaded', () => {
    if (typeof ieRecentesRender === 'function') {
        const orig = ieRecentesRender;
        ieRecentesRender = function () {
            const r = orig.apply(this, arguments);
            const box = document.getElementById('ie-recentes');
            nuvemRecentes({ ferramenta: 'photo', ext: '.iknv', cont: box, lista: ieRecentes(), chave: b => b.dataset.p,
                grade: () => box && box.querySelector('.ie-recentes-grade'), abrir: p => ieAbrirArquivo(p), toast: m => ieToast(m) });
            return r;
        };
        if (document.getElementById('ie-recentes')) ieRecentesRender();
    }
    if (typeof vkRecentesUi === 'function') {
        const orig = vkRecentesUi;
        vkRecentesUi = function () {
            const r = orig.apply(this, arguments);
            const el = document.getElementById('vk-recentes');
            let l = []; try { l = JSON.parse(localStorage.getItem('vk-recentes') || '[]'); } catch (e) { /* sem storage */ }
            nuvemRecentes({ ferramenta: 'vetor', ext: '.aknv', cont: el, lista: l, chave: b => b.dataset.c,
                grade: () => el && el.querySelector('.ie-recentes-grade'),
                abrir: p => vkCmdUi('abrir', { caminho: p }), toast: m => vkToast(m) });
            return r;
        };
    }
    if (typeof sdLobby === 'function') {
        const orig = sdLobby;
        sdLobby = function () {
            const r = orig.apply(this, arguments);
            const el = document.querySelector('#sd-inicio .kl-lista');
            nuvemRecentes({ ferramenta: 'slider', ext: '.dknv', cont: el, lista: sdRecentes(),
                chave: b => (b.dataset.sdl || '').startsWith('arq:') ? b.dataset.sdl.slice(4) : '',
                grade: () => el && el.querySelector('.ie-recentes-grade'), toast: m => sdToast(m),
                abrir: async p => { if (await sdPodeDescartar()) { const r2 = await sdUi('abrir', { caminho: p }); if (r2 && !r2.cancelado) { sdRelatorio(r2); sdMostrarEditor(); } } } });
            return r;
        };
    }
});

// ─────────────────────────── "Na nuvem" nos lobbys (Photo, Vetor, Slider) ───────────────────────────
// Seção embaixo dos Recentes com os projetos do Drive da conta Google conectada (KANIVETE Uploads/<Ferramenta>/...),
// para abrir em outro aparelho o que foi salvo neste. Cada item mostra o estado: "Sincronizado" (igual aqui),
// "Nuvem mais nova" (outro aparelho salvou depois) ou "Só na nuvem" (ainda não baixado). Clique = baixa e abre.
// Python: Functions/nuvem_projetos.py (nuvem_status / nuvem_listar / nuvem_baixar em main.py).
// Nova ferramenta com nuvem: chamar nuvemLobby(caixaDoLobby, { ferramenta, ext, abrir, toast }) depois de desenhar o lobby.
const NL = { cache: {}, pedindo: {}, VALIDADE: 30000 };

(function () {
    if (document.getElementById('nl-css')) return;
    const st = document.createElement('style'); st.id = 'nl-css';
    st.textContent = `.nl-sec{margin-top:14px}
.nl-sec .ie-recentes-tit{display:flex;align-items:center;gap:6px}.nl-sec>.nl-nota{padding-bottom:2px}
.nl-sec .ie-recentes-tit svg{width:14px;height:14px;color:var(--primary)}
.nl-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}
.nl-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;padding:8px 10px;border:1px solid var(--line-2,rgba(255,255,255,.1));border-radius:6px;background:var(--bg-0,rgba(0,0,0,.2));color:var(--text,#eee);font:inherit;text-align:left;cursor:pointer}
.nl-item:hover{border-color:var(--kl-cor,var(--primary))}
.nl-item:disabled{opacity:.6;cursor:default}
.nl-item b{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.nl-item small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-2,#999);font-size:11px}
.nl-est{font-size:11px;color:var(--text-2,#999)}
.nl-est.ok{color:var(--primary)}.nl-est.novo{color:#e8b44a}
.nl-nota{color:var(--text-2,#999);font-size:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}`;
    document.head.appendChild(st);
})();

const NL_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/></svg>';

function nlEsc(t) { return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function nlData(iso) { try { return new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' }); } catch (e) { return ''; } }
function nlApi() { return window.pywebview && window.pywebview.api; }

// lista com cache curto (o lobby redesenha várias vezes; o Drive não precisa ser perguntado a cada vez)
async function nlBuscar(ferramenta, forcar) {
    const c = NL.cache[ferramenta];
    if (!forcar && c && Date.now() - c.t < NL.VALIDADE) return c.r;
    if (NL.pedindo[ferramenta]) return NL.pedindo[ferramenta];
    const api = nlApi();
    NL.pedindo[ferramenta] = (async () => {
        let r;
        try {
            const s = await api.nuvem_status();
            r = s && s.conectado ? await api.nuvem_listar(ferramenta) : { success: true, desconectado: true, itens: [] };
        } catch (e) { r = { success: false, error: String(e) }; }
        NL.cache[ferramenta] = { t: Date.now(), r };
        return r;
    })();
    try { return await NL.pedindo[ferramenta]; } finally { NL.pedindo[ferramenta] = null; }
}

function nlHtml(r, cfg) {
    const tit = `<div class="ie-recentes-tit">${NL_SVG} Na nuvem</div>`;
    if (!r) return tit + '<div class="nl-nota">Carregando...</div>';
    if (!r.success) return tit + `<div class="nl-nota">Não deu para listar a nuvem: ${nlEsc(r.error || '')} <button class="ie-btn" data-nl="recarregar">Tentar de novo</button></div>`;
    if (r.desconectado) return tit + '<div class="nl-nota">Entre com o Google para ver aqui os projetos salvos em outros aparelhos. <button class="ie-btn" data-nl="entrar">Entrar com Google</button></div>';
    if (!r.itens.length) return tit + `<div class="nl-nota">Nenhum projeto na nuvem ainda. Salve um projeto ${nlEsc(cfg.ext)} e ele sobe sozinho.</div>`;
    const tira = new RegExp(cfg.ext.replace('.', '\\.') + '$', 'i');
    return tit + '<div class="nl-grade">' + r.itens.slice(0, 24).map(it => {
        const est = it.local ? (it.atualizado ? ['ok', 'Sincronizado'] : ['novo', 'Nuvem mais nova']) : ['', 'Só na nuvem'];
        const det = [it.cliente, nlData(it.modifiedTime), it.aparelho].filter(Boolean).join(' · ');
        return `<button class="nl-item" data-nl-id="${nlEsc(it.id)}" title="${nlEsc(it.name)}"><b>${nlEsc(it.name.replace(tira, ''))}</b>
            <small>${nlEsc(det)}</small><span class="nl-est ${est[0]}">${est[1]}</span></button>`;
    }).join('') + '</div>';
}

// desenha (ou atualiza) a seção dentro da caixa do lobby, logo depois dos Recentes
function nuvemLobby(caixa, cfg) {
    const api = nlApi();
    if (!caixa || !api || !api.nuvem_status) return;
    let sec = caixa.querySelector(':scope > .nl-sec');
    if (!sec) {
        sec = document.createElement('div'); sec.className = 'ie-recentes nl-sec';   // mesma moldura dos Recentes
        const rec = caixa.querySelector(':scope > .ie-recentes:not(.nl-sec)');
        if (rec) rec.after(sec); else caixa.appendChild(sec);
    }
    sec._cfg = cfg;
    const c = NL.cache[cfg.ferramenta];
    sec.innerHTML = nlHtml(c && c.r, cfg);
    if (!sec._ok) {
        sec._ok = true;
        sec.addEventListener('click', async ev => {
            const k = sec._cfg, toast = k.toast || console.log;
            const a = ev.target.closest('[data-nl]');
            if (a && a.dataset.nl === 'entrar') { api.nuvem_entrar(); nlAguardarLogin(sec); return; }
            if (a && a.dataset.nl === 'recarregar') { sec.innerHTML = nlHtml(null, k); sec.innerHTML = nlHtml(await nlBuscar(k.ferramenta, true), k); return; }
            const b = ev.target.closest('[data-nl-id]'); if (!b || b.disabled) return;
            b.disabled = true; const est = b.querySelector('.nl-est'); if (est) est.textContent = 'Baixando...';
            let rr;
            try { rr = await api.nuvem_baixar(b.dataset.nlId); } catch (e) { rr = { success: false, error: String(e) }; }
            b.disabled = false;
            if (!rr || !rr.success) { toast('Não baixou: ' + ((rr && rr.error) || '')); if (est) est.textContent = 'Tentar de novo'; return; }
            if (rr.conflito) toast('Este aparelho tinha mudanças não enviadas: a versão da nuvem abriu como cópia ao lado.');
            delete NL.cache[k.ferramenta];
            await k.abrir(rr.path);
        });
    }
    nlBuscar(cfg.ferramenta).then(r => { if (sec.isConnected) sec.innerHTML = nlHtml(r, sec._cfg); });
}

// depois do "Entrar com Google": confere a cada 2 s (até 3 min) e redesenha quando a conta conectar
function nlAguardarLogin(sec) {
    const api = nlApi(), t0 = Date.now();
    const passo = async () => {
        let s = null; try { s = await api.nuvem_status(); } catch (e) { /* tenta de novo */ }
        if (s && s.conectado) { NL.cache = {}; if (sec.isConnected) sec.innerHTML = nlHtml(await nlBuscar(sec._cfg.ferramenta, true), sec._cfg); return; }
        if (Date.now() - t0 < 180000 && !(s && s.erro)) setTimeout(passo, 2000);
    };
    setTimeout(passo, 2000);
}

// ganchos nos lobbys de cada ferramenta (as funções de desenho são globais: embrulhadas uma vez)
document.addEventListener('DOMContentLoaded', () => {
    if (typeof ieRecentesRender === 'function') {
        const orig = ieRecentesRender;
        ieRecentesRender = function () {
            const r = orig.apply(this, arguments);
            const box = document.querySelector('#ie-inicio .ie-inicio-box');
            nuvemLobby(box, { ferramenta: 'photo', ext: '.iknv', abrir: p => ieAbrirArquivo(p), toast: m => ieToast(m) });
            return r;
        };
        if (document.querySelector('#ie-inicio .ie-recentes')) ieRecentesRender();
    }
    if (typeof vkRecentesUi === 'function') {
        const orig = vkRecentesUi;
        vkRecentesUi = function () {
            const r = orig.apply(this, arguments);
            const rec = document.getElementById('vk-recentes');
            nuvemLobby(rec && rec.parentElement, { ferramenta: 'vetor', ext: '.aknv', abrir: p => vkCmdUi('abrir', { caminho: p }), toast: m => vkToast(m) });
            return r;
        };
    }
    if (typeof sdLobby === 'function') {
        const orig = sdLobby;
        sdLobby = function () {
            const r = orig.apply(this, arguments);
            const box = document.querySelector('#sd-inicio .ie-inicio-box');
            nuvemLobby(box, { ferramenta: 'slider', ext: '.dknv', toast: m => sdToast(m),
                abrir: async p => { if (await sdPodeDescartar()) { const r2 = await sdUi('abrir', { caminho: p }); if (r2 && !r2.cancelado) { sdRelatorio(r2); sdMostrarEditor(); } } } });
            return r;
        };
    }
});

// =========================================================
// Início: conta Google no canto direito de cima (como no Creative Cloud). Logado: foto + nome; clique abre o menu
// com o e-mail e "Sair". Deslogado: botão "Entrar". Login e dados em Functions/nuvem_projetos.py (perfil/entrar/sair).
// =========================================================
const HC = { timer: null, menu: false, ultimo: '' };

function hcApi() { return window.pywebview && window.pywebview.api; }
function hcEsc(t) { return String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function hcIniciais(nome) { return (String(nome || '?').trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('') || '?').toUpperCase(); }

function hcAvatar(p, cls) {
    return p.foto ? `<img class="${cls}" src="${p.foto}" alt="" draggable="false">`
                  : `<span class="${cls} hc-ini">${hcEsc(hcIniciais(p.nome))}</span>`;
}

function hcDesenhar(p, st) {
    const el = document.getElementById('home-conta');
    if (!el) return;
    let html;
    if (p && p.conectado) {
        html = `<button class="hc-btn hc-logado" title="${hcEsc(p.email)}">${hcAvatar(p, 'hc-foto')}<span class="hc-nome">${hcEsc(p.nome)}</span></button>
            <div class="hc-menu" ${HC.menu ? '' : 'hidden'}>
                <div class="hc-menu-topo">${hcAvatar(p, 'hc-foto-g')}<div><b>${hcEsc(p.nome)}</b><small>${hcEsc(p.email)}</small></div></div>
                <button class="hc-item" data-a="sair">Sair da conta</button>
            </div>`;
    } else if (st && st.entrando) {
        html = `<button class="hc-btn hc-entrar" data-a="cancelar" title="Clique para cancelar">Entrando… conclua no navegador</button>`;
    } else {
        html = `<button class="hc-btn hc-entrar" data-a="entrar">Entrar com Google</button>`;
    }
    if (st && st.erro && st.mensagem && !(p && p.conectado)) html += `<div class="hc-aviso">${hcEsc(st.mensagem)}</div>`;
    if (html === HC.ultimo) return;
    HC.ultimo = html;
    el.innerHTML = html;
}

async function hcAtualizar(forcar) {
    const api = hcApi();
    if (!api || !api.nuvem_perfil) return;
    try {
        const st = await api.nuvem_status();
        const p = st.conectado ? await api.nuvem_perfil(!!forcar) : { conectado: false };
        hcDesenhar(p, st);
        clearTimeout(HC.timer);
        HC.timer = setTimeout(() => hcAtualizar(false), st.entrando ? 1500 : 20000);
    } catch (e) { console.warn('[home-conta]', e); }
}

document.addEventListener('click', async ev => {
    const el = document.getElementById('home-conta');
    if (!el) return;
    const dentro = el.contains(ev.target);
    if (!dentro) { if (HC.menu) { HC.menu = false; el.querySelector('.hc-menu')?.setAttribute('hidden', ''); } return; }
    const api = hcApi();
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (ev.target.closest('.hc-logado')) {
        HC.menu = !HC.menu;
        el.querySelector('.hc-menu')?.toggleAttribute('hidden', !HC.menu);
    } else if (a === 'entrar' && api) {
        await api.nuvem_entrar(); hcAtualizar(false);
    } else if (a === 'cancelar' && api) {
        await api.nuvem_cancelar(); hcAtualizar(false);
    } else if (a === 'sair' && api) {
        HC.menu = false; await api.nuvem_sair(); hcAtualizar(false);
    }
});

window.addEventListener('pywebviewready', () => hcAtualizar(false));
if (hcApi()) hcAtualizar(false);

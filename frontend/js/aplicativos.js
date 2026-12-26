// Aplicativos (suíte KANIVETE, etapa 1): catálogo dos apps protagonistas com Instalar / Abrir / ⋯ (desinstalar,
// verificar atualizações). Nesta etapa "instalar" só mostra/esconde o app no menu e na Início (nada é baixado);
// quem não tem registro fica com TODOS instalados, para não quebrar ninguém. Ferramentas soltas não entram aqui.
const APPS_KANIVETE = [
    { id: 'video-cutter', nome: 'Vídeo Kanivete', sigla: 'Vd', cls: 'al-vd', desc: 'Edite vídeos com timeline, legendas, cor, motion e exportação rápida.' },
    { id: 'kanivete-encoder', nome: 'Kanivete Encoder', sigla: 'Ke', cls: 'al-ke', desc: 'Fila de render, andamento das exportações e monitor da máquina.' },
    { id: 'editor-imagem', nome: 'Photo Kanivete', sigla: 'Pk', cls: 'al-pk', desc: 'Crie artes, fotos e composições em camadas.' },
    { id: 'vetor-kanivete', nome: 'Vetor Kanivete', sigla: 'Vk', cls: 'al-vk', desc: 'Ilustrações, logos e vetores com precisão.' },
    { id: 'sound-kanivete', nome: 'Sound Kanivete', sigla: 'Sk', cls: 'al-sk', desc: 'Edite áudio em faixas, limpe ruído e exporte no volume certo.' },
    { id: 'lux-kanivete', nome: 'Lux Kanivete', sigla: 'Lk', cls: 'al-lk', desc: 'Produto em 3D: embalagens, luzes, materiais e render fotorrealista.', abrir: () => luxAbrir() },
    { id: 'slider-kanivete', nome: 'Slider Kanivete', sigla: 'Sd', cls: 'al-sd', desc: 'Apresentações e documentos com camadas, vídeo e modo apresentação.' },
    { id: 'ata-kanivete', nome: 'Ata Kanivete', sigla: 'At', cls: 'al-at', desc: 'Grave a reunião e a Kani escreve a ata.' },
    { id: 'kaniboard', nome: 'KaniBoard', sigla: 'Kb', cls: 'al-kb', desc: 'Quadro infinito com notas, setas, caneta, imagens e frames.' },
];
const _APPS_CHAVE = 'kanivete.apps.removidos';   // cópia local; quem manda é o Python (apps_suite.json)
const APPS = { removidos: new Set(), pacotes: {}, carregados: new Set(), ocupado: new Set() };
const _appsApi = () => window.pywebview && window.pywebview.api;

function appsRemovidos() { return APPS.removidos; }
function appInstalado(id) { return !APPS.removidos.has(id) && (!APPS.pronto || !_appsPrecisaPacote(id) || !!APPS.pacotes[id]); }
// App com pacote próprio (frontend/apps/<id>) só funciona se o pacote estiver presente (embutido ou baixado).
const APPS_EMPACOTADOS = ['kaniboard'];
function _appsPrecisaPacote(id) { return APPS_EMPACOTADOS.includes(id); }

function _appsCarregarArquivo(tag, url) {
    return new Promise((ok, erro) => {
        const el = document.createElement(tag);
        if (tag === 'link') { el.rel = 'stylesheet'; el.href = url; } else { el.src = url; el.async = false; }
        el.onload = ok; el.onerror = () => erro(new Error('não carregou ' + url));
        document.head.appendChild(el);
    });
}
// Carrega css/js do pacote (uma vez por sessão). Trocar de versão pede reiniciar o app.
async function appCarregar(id) {
    const p = APPS.pacotes[id];
    if (!p || APPS.carregados.has(id) || APPS.removidos.has(id)) return;
    APPS.carregados.add(id);
    const url = async (nome, tipo) => {      // embutido: servido com o frontend; baixado: texto pelo Python → blob
        if (p.origem !== 'baixado') return `apps/${id}/${nome}?v=${encodeURIComponent(p.versao)}`;
        const r = await _appsApi().apps_ler(id, nome);
        if (!r || !r.success) throw new Error((r && r.error) || 'não li ' + nome);
        return URL.createObjectURL(new Blob([r.texto], { type: tipo }));
    };
    for (const c of p.css) url(c, 'text/css').then(u => _appsCarregarArquivo('link', u)).catch(console.error);
    for (const j of p.js) await _appsCarregarArquivo('script', await url(j, 'text/javascript'));
    const ativa = document.documentElement.dataset.ferramenta;
    if (ativa === id && id === 'kaniboard' && typeof kbAoTrocar === 'function') kbAoTrocar(id);
}
async function appsSincronizar() {
    const a = _appsApi();
    if (!a || !a.apps_estado) return;
    try {
        const r = await a.apps_estado();
        APPS.removidos = new Set(r.removidos || []);
        APPS.pacotes = r.apps || {};
        APPS.pronto = true;
        const antigo = JSON.parse(localStorage.getItem(_APPS_CHAVE) || '[]');   // etapa 1 gravava só no navegador
        if (antigo.length && !(r.removidos || []).length && a.apps_desinstalar) {
            for (const id of antigo) { APPS.removidos.add(id); await a.apps_desinstalar(id); }
        }
        localStorage.removeItem(_APPS_CHAVE);
    } catch (e) { console.error('apps_estado', e); }
    appsAplicarVisibilidade(); appsRender();
    for (const id of Object.keys(APPS.pacotes)) appCarregar(id).catch(console.error);
}

// Esconde do menu lateral e da Início o que não está instalado.
function appsAplicarVisibilidade() {
    const fora = appsRemovidos();
    APPS_KANIVETE.forEach(a => {
        const some = fora.has(a.id);
        document.querySelectorAll(`.menu-item[data-tool="${a.id}"]`).forEach(el => { el.hidden = some; });
        document.querySelectorAll('#page-home .home-card').forEach(el => {
            const oc = el.getAttribute('onclick') || '';
            if (oc.includes(`'${a.id}'`) || (a.id === 'lux-kanivete' && oc.includes('luxAbrir'))) el.hidden = some;
        });
    });
    document.querySelectorAll('#page-home .home-cat').forEach(sec => {
        const cards = sec.querySelectorAll('.home-card');
        sec.hidden = cards.length > 0 && [...cards].every(c => c.hidden);
    });
}

function appAbrir(id) {
    const a = APPS_KANIVETE.find(x => x.id === id);
    if (a && a.abrir) a.abrir(); else switchTool(id);
}
async function appInstalar(id) {
    const a = _appsApi(), app = APPS_KANIVETE.find(x => x.id === id);
    if (!a || APPS.ocupado.has(id)) return;
    APPS.ocupado.add(id); appsRender();
    let r;
    try { r = await a.apps_instalar(id); } catch (e) { r = { success: false, error: String(e) }; }
    APPS.ocupado.delete(id);
    if (r && r.success) {
        await appsSincronizar();
        if (typeof toast === 'function') toast(`${app ? app.nome : 'Aplicativo'} instalado.`);
    } else {
        appsRender();
        if (typeof toast === 'function') toast((r && r.error) || 'Não consegui instalar.', 'erro');
    }
}
async function appDesinstalar(id) {
    const a = _appsApi(), app = APPS_KANIVETE.find(x => x.id === id);
    if (!a || !confirm(`Desinstalar o ${app ? app.nome : 'aplicativo'}? Seus projetos continuam salvos.`)) return;
    if (document.documentElement.dataset.ferramenta === id) switchTool('aplicativos');
    await a.apps_desinstalar(id);
    await appsSincronizar();
}
function appVerificarAtualizacao() {
    if (typeof _buscarAtualizacao === 'function') _buscarAtualizacao(true);
}

function _appsFecharMenus() { document.querySelectorAll('.app-card-menu').forEach(m => m.hidden = true); }
function appMenu(ev, id) {
    ev.stopPropagation();
    const m = document.getElementById(`app-menu-${id}`);
    const abrir = m.hidden; _appsFecharMenus(); m.hidden = !abrir;
}
document.addEventListener('click', _appsFecharMenus);

function appsRender() {
    const box = document.getElementById('apps-grid');
    if (!box) return;
    box.innerHTML = APPS_KANIVETE.map(a => {
        const ok = appInstalado(a.id);
        const menu = ok
            ? `<button onclick="appVerificarAtualizacao()">Verificar atualizações</button><button onclick="appDesinstalar('${a.id}')">Desinstalar</button>`
            : `<button onclick="appInstalar('${a.id}')">Instalar</button>`;
        return `<div class="app-card">
            <div class="app-card-top"><span class="app-logo ${a.cls} app-card-logo">${a.sigla}</span><b>${a.nome}</b>
                <button class="app-card-mais" title="Mais opções" onclick="appMenu(event,'${a.id}')">•••</button>
                <div class="app-card-menu" id="app-menu-${a.id}" hidden>${menu}</div></div>
            <p>${a.desc}</p>
            <div class="app-card-acao">${APPS.ocupado.has(a.id)
                ? `<button class="app-card-btn" disabled>Baixando…</button>`
                : ok
                ? `<button class="app-card-btn" onclick="appAbrir('${a.id}')">Abrir</button>`
                : `<button class="app-card-btn" onclick="appInstalar('${a.id}')">Instalar</button>`}</div>
        </div>`;
    }).join('');
}

// Ferramentas soltas: montadas a partir do menu lateral (fonte única de nome, ícone e grupo), descrição do cartão da
// Início quando houver. Apps e itens especiais ficam de fora.
function ferramentasRender() {
    const box = document.getElementById('ferr-grupos');
    if (!box) return;
    const fora = new Set(['home', 'aplicativos', 'ferramentas', ...APPS_KANIVETE.map(a => a.id)]);
    const desc = {};
    document.querySelectorAll('#page-home .home-card').forEach(c => {
        const m = (c.getAttribute('onclick') || '').match(/switchTool\('([^']+)'\)/);
        if (m && c.querySelector('small')) desc[m[1]] = c.querySelector('small').textContent.trim();
    });
    const grupos = []; let atual = null;
    document.querySelectorAll('.sidebar .menu > *').forEach(el => {
        if (el.classList.contains('menu-group')) { atual = { nome: el.textContent.trim(), itens: [] }; grupos.push(atual); return; }
        const id = el.dataset && el.dataset.tool;
        if (!atual || !id || fora.has(id)) return;
        const ico = el.querySelector('.icon');
        atual.itens.push({ id, nome: el.querySelector('.label').textContent.trim(), ico: ico ? ico.innerHTML : '',
            desc: desc[id] || el.title || '' });
    });
    box.innerHTML = grupos.filter(g => g.itens.length).map(g => `<h4>${g.nome}</h4><div class="apps-grid">${g.itens.map(t => `
        <div class="app-card">
            <div class="app-card-top"><span class="ferr-ico">${t.ico}</span><b>${t.nome}</b></div>
            <p>${t.desc}</p>
            <div class="app-card-acao"><button class="app-card-btn" onclick="switchTool('${t.id}')">Abrir</button></div>
        </div>`).join('')}</div>`).join('');
}

document.addEventListener('DOMContentLoaded', () => { appsAplicarVisibilidade(); appsRender(); ferramentasRender(); });
window.addEventListener('pywebviewready', appsSincronizar);
if (_appsApi()) appsSincronizar();

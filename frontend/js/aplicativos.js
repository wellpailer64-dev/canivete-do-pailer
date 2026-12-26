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
const _APPS_CHAVE = 'kanivete.apps.removidos';

function appsRemovidos() {
    try { return new Set(JSON.parse(localStorage.getItem(_APPS_CHAVE) || '[]')); } catch (e) { return new Set(); }
}
function appInstalado(id) { return !appsRemovidos().has(id); }
function _appsGravar(set) { localStorage.setItem(_APPS_CHAVE, JSON.stringify([...set])); }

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
function appInstalar(id) {
    const s = appsRemovidos(); s.delete(id); _appsGravar(s);
    appsAplicarVisibilidade(); appsRender();
    const a = APPS_KANIVETE.find(x => x.id === id);
    if (typeof toast === 'function') toast(`${a ? a.nome : 'Aplicativo'} instalado.`);
}
function appDesinstalar(id) {
    const a = APPS_KANIVETE.find(x => x.id === id);
    if (!confirm(`Desinstalar o ${a ? a.nome : 'aplicativo'}? Seus projetos continuam salvos.`)) return;
    const s = appsRemovidos(); s.add(id); _appsGravar(s);
    appsAplicarVisibilidade(); appsRender();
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
            <div class="app-card-acao">${ok
                ? `<button class="app-card-btn" onclick="appAbrir('${a.id}')">Abrir</button>`
                : `<button class="app-card-btn" onclick="appInstalar('${a.id}')">Instalar</button>`}</div>
        </div>`;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => { appsAplicarVisibilidade(); appsRender(); });

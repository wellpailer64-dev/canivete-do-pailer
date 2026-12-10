// =========================
// App JavaScript - Canivete do Pailer
// =========================

// ── Modo agente: borda na cor de quem está executando uma ação identificada ──
// Fina e esfumaçada, das bordas para dentro, em todas as janelas (as soltas também: window.open é anotado aqui).
// Não pega clique (pointer-events: none). Enquanto acesa, confere a cada 2 s se surgiu janela nova.
const _janelasSoltas = new Set();
(() => {
    const abrir = window.open;
    window.open = function (...a) {
        const w = abrir.apply(window, a);
        if (w) _janelasSoltas.add(w);
        return w;
    };
})();
let _agenteBordaOn = false, _agenteBordaTimer = null;
function _agenteBordaAplicar() {
    const estado = agenteBorda.estado || {};
    if (_agenteBordaOn && Date.now() >= estado.fim) {
        _agenteBordaOn = false;
        clearInterval(_agenteBordaTimer);
        _agenteBordaTimer = null;
    }
    const docs = [document];
    _janelasSoltas.forEach(w => { if (w.closed) { _janelasSoltas.delete(w); return; } try { if (w.document) docs.push(w.document); } catch (e) { } });
    docs.forEach(d => {
        let el = d.getElementById('agente-borda');
        if (!el) {
            if (!_agenteBordaOn || !(d.body || d.documentElement)) return;
            el = d.createElement('div');
            el.id = 'agente-borda';
            el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;opacity:0;transition:opacity .5s;';
            (d.body || d.documentElement).appendChild(el);
            el.getBoundingClientRect();   // entra com a transição
        }
        if (estado.cor) {
            const rgb = estado.cor.slice(1).match(/../g).map(parte => parseInt(parte, 16)).join(',');
            el.style.boxShadow = `inset 0 0 18px 2px rgba(${rgb},.5),inset 0 0 0 1px rgba(${rgb},.45)`;
            el.dataset.agente = estado.agente;
        }
        el.style.opacity = _agenteBordaOn ? '1' : '0';
    });
}
function agenteBorda(on, agente) {
    if (!agente || typeof kvAgenteInfo !== 'function') return;
    const info = kvAgenteInfo(agente);
    if (info.chave === 'agente') return;
    if (!on && agenteBorda.estado && agenteBorda.estado.agente !== info.chave) return;
    agenteBorda.estado = { agente: info.chave, cor: info.cor, fim: Date.now() + 6000 };
    _agenteBordaOn = !!on;
    _agenteBordaAplicar();
    clearInterval(_agenteBordaTimer);
    _agenteBordaTimer = _agenteBordaOn ? setInterval(_agenteBordaAplicar, 500) : null;
}

// ── Estado global ──────────────────────────────────────────────────────────
const selectedPaths = {};   // caminho selecionado por ferramenta
const selectedTypes = {};   // 'file' ou 'folder' por ferramenta
let scraperLogBuffer = [];
let scraperLastAnalyzedUrl = null;

// ─────────────────────────── UI genérica das ferramentas ───────────────────────────

const _rodando = {};  // ferramenta -> true enquanto processa

function _el(id) { return document.getElementById(id); }

// Ícone do sprite SVG do index.html
function ico(nome, extra = '') { return `<svg class="i ${extra}"><use href="#i-${nome}"/></svg>`; }

function toast(msg, tipo = 'info', ms = 4500) {
    const box = _el('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = `toast ${tipo}`;
    const icone = ico(tipo === 'ok' ? 'check' : tipo === 'erro' ? 'alert' : 'info');
    t.innerHTML = `${icone}<span>${_escHtml(msg)}</span>`;
    box.appendChild(t);
    setTimeout(() => { t.classList.add('saindo'); setTimeout(() => t.remove(), 300); }, ms);
}

function _nomeCurto(caminho) {
    return String(caminho || '').split(/[\\/]/).filter(Boolean).pop() || caminho;
}

function setSelecao(tool, caminho, tipo) {
    selectedPaths[tool] = caminho;
    selectedTypes[tool] = tipo;
    const el = _el(`${tool}-selected`);
    if (!el) return;
    if (!caminho) { el.innerHTML = ''; return; }
    el.title = caminho;
    el.innerHTML = ico(tipo === 'folder' ? 'folder' : 'file') + `<span class="sel-nome">${_escHtml(caminho)}</span>` +
        `<button class="sel-x" title="Limpar" onclick="setSelecao('${tool}', null)">${ico('x')}</button>`;
    const wrap = _el(`btn-organizar-${tool}-wrap`);
    if (wrap) wrap.style.display = 'block';
}

function uiIniciar(tool, status = 'Preparando...') {
    _rodando[tool] = true;
    const card = _el(`progress-${tool}`);
    if (card) {
        card.hidden = false;
        card.classList.remove('ok', 'erro', 'indeterminado');
    }
    if (_el(`progress-fill-${tool}`)) _el(`progress-fill-${tool}`).style.width = '0%';
    if (_el(`progress-text-${tool}`)) _el(`progress-text-${tool}`).textContent = '0%';
    if (_el(`status-${tool}`)) _el(`status-${tool}`).textContent = status;
    if (_el(`result-${tool}`)) _el(`result-${tool}`).hidden = true;
    if (_el(`log-${tool}`)) _el(`log-${tool}`).textContent = '';
    const btn = _el(`btn-${tool}`);
    if (btn) {
        btn.dataset.label = btn.dataset.label || btn.innerHTML;
        btn.disabled = true;
        btn.classList.add('rodando');
        btn.style.setProperty('--p', '0%');
        btn.innerHTML = ico('loader', 'spin') + '<span>Processando…</span>';
    }
    document.querySelector(`.menu-item[data-tool="${tool}"]`)?.classList.add('rodando');
    playExecute();
}

function _logLinha(tool, msg) {
    const log = _el(`log-${tool}`);
    if (!log) return;
    log.textContent += msg + '\n';
    if (log.textContent.length > 60000) log.textContent = log.textContent.slice(-40000);
    log.scrollTop = log.scrollHeight;
}

function uiAtualizar(tool, data) {
    const card = _el(`progress-${tool}`);
    if (data.percent !== undefined && data.percent !== null) {
        const p = Number(data.percent);
        if (card) card.classList.toggle('indeterminado', p < 0);
        if (p >= 0) {
            const v = Math.min(100, p);
            _el(`progress-fill-${tool}`).style.width = v + '%';
            _el(`progress-text-${tool}`).textContent = Math.round(v) + '%';
            const btn = _el(`btn-${tool}`);
            if (btn) {
                btn.style.setProperty('--p', v + '%');
                const span = btn.querySelector('span');
                if (span && btn.classList.contains('rodando')) span.textContent = `Processando… ${Math.round(v)}%`;
            }
        } else if (_el(`progress-text-${tool}`)) {
            _el(`progress-text-${tool}`).textContent = '';
        }
    }
    if (data.status && _el(`status-${tool}`)) _el(`status-${tool}`).textContent = data.status;
    if (data.log) {
        _logLinha(tool, data.log);
        if (!data.status && _el(`status-${tool}`)) _el(`status-${tool}`).textContent = String(data.log).trim();
    }
    if (data.complete) uiConcluir(tool, data);
}

function uiConcluir(tool, data) {
    _rodando[tool] = false;
    const card = _el(`progress-${tool}`);
    const erro = data.error;
    if (card) {
        card.classList.remove('indeterminado');
        card.classList.add(erro ? 'erro' : 'ok');
    }
    if (!erro && _el(`progress-fill-${tool}`)) {
        _el(`progress-fill-${tool}`).style.width = '100%';
        _el(`progress-text-${tool}`).textContent = '100%';
    }
    if (_el(`status-${tool}`)) _el(`status-${tool}`).textContent = erro ? 'Falhou' : 'Concluído';
    const btn = _el(`btn-${tool}`);
    if (btn) {
        btn.disabled = false;
        btn.classList.remove('rodando');
        btn.style.removeProperty('--p');
        if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    }
    document.querySelector(`.menu-item[data-tool="${tool}"]`)?.classList.remove('rodando');

    const texto = erro || data.resumo || 'Concluído!';
    const rb = _el(`result-${tool}`);
    if (rb) {
        rb.className = `result-banner ${erro ? 'erro' : 'ok'}`;
        rb.innerHTML = `<span class="rb-icon">${ico(erro ? 'alert' : 'check')}</span><span class="rb-text">${_escHtml(texto)}</span>`;
        rb.hidden = false;
    }
    if (erro) {
        _logLinha(tool, '❌ ' + erro);
        const det = _el(`logwrap-${tool}`);
        if (det) det.open = true;
    } else {
        playConcluido();
    }
    // Só avisa por toast se o usuário está em outra ferramenta
    if (!_el(`page-${tool}`)?.classList.contains('active')) {
        const nome = document.querySelector(`.menu-item[data-tool="${tool}"] .label`)?.textContent || tool;
        toast(`${nome}: ${texto}`, erro ? 'erro' : 'ok', 7000);
    }
}

function _exigirSelecao(tool, msg = 'Escolha uma pasta ou arquivo primeiro (ou arraste aqui).') {
    if (_rodando[tool]) return null;
    const p = selectedPaths[tool];
    if (!p) {
        toast(msg, 'erro');
        const dz = document.querySelector(`.dropzone[data-tool="${tool}"]`);
        if (dz) { dz.classList.add('drag-over'); setTimeout(() => dz.classList.remove('drag-over'), 700); }
        return null;
    }
    return p;
}

// ── Busca no menu ──
function filtrarMenu(q) {
    const termo = String(q || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    let grupo = null, visiveisNoGrupo = 0;
    const fecharGrupo = () => { if (grupo) grupo.classList.toggle('oculto', visiveisNoGrupo === 0); };
    document.querySelectorAll('.menu > *').forEach(el => {
        if (el.classList.contains('menu-group')) {
            fecharGrupo();
            grupo = el; visiveisNoGrupo = 0;
            return;
        }
        const txt = el.textContent.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        const ok = !termo || txt.includes(termo);
        el.classList.toggle('oculto', !ok);
        if (ok && grupo) visiveisNoGrupo++;
    });
    fecharGrupo();
}

function menuBuscaTecla(e) {
    if (e.key === 'Escape') { e.target.value = ''; filtrarMenu(''); e.target.blur(); }
    if (e.key === 'Enter') {
        const primeiro = document.querySelector('.menu-item:not(.oculto)');
        if (primeiro) { switchTool(primeiro.dataset.tool); e.target.value = ''; filtrarMenu(''); e.target.blur(); }
    }
}

// ── Menu recolhível (lembra a escolha) ──
function _lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

function toggleNav(forcar) {
    const mini = typeof forcar === 'boolean' ? forcar : !document.body.classList.contains('nav-mini');
    document.body.classList.toggle('nav-mini', mini);
    _lsSet('navMini', mini ? '1' : '0');
    const t = document.querySelector('.nav-toggle');
    if (t) t.title = mini ? 'Expandir menu' : 'Recolher menu';
    navAutoAgendar();
    navLarguraMudou();
}

// o editor de vídeo recalcula a timeline quando a largura muda
function navLarguraMudou(ms = 240) {
    if (typeof veDraw === 'function') setTimeout(() => { try { veDraw(); } catch (e) {} }, ms);
}

// ── Menu automático: dentro de uma ferramenta (fora do Início) o menu recolhe para só ícones depois de
// 4 s sem o mouse em cima; passar o mouse abre por cima do conteúdo (nav-peek), sem reorganizar a tela.
// Com o menu recolhido pelo botão (nav-mini) fica como o usuário deixou.
// 3 s depois de recolher, some de vez (nav-oculto): fica só o logo ao lado das abas; clicar nele volta.
const NAV_AUTO_MS = 4000, NAV_OCULTO_MS = 3000;
let _navT = 0;
// botão do mouse apertado (desenhando, arrastando): o menu não recolhe nem some agora — a área de trabalho mudaria de
// largura no meio do traço e a imagem deslizaria embaixo do mouse; espera soltar
let _navApertado = false;
document.addEventListener('pointerdown', () => { _navApertado = true; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { _navApertado = false; }, true);
function _navNaFerramenta() { return !_el('page-home')?.classList.contains('active'); }
function _navEmUso() {
    const sb = document.querySelector('.sidebar');
    return !!sb && (sb.matches(':hover') || sb.contains(document.activeElement) && document.activeElement.matches('input'));
}
function navAutoAgendar() {
    clearTimeout(_navT);
    const b = document.body;
    if (b.classList.contains('nav-mini') || !_navNaFerramenta()) {
        if (b.classList.contains('nav-auto')) { b.classList.remove('nav-auto', 'nav-peek', 'nav-oculto'); navLarguraMudou(700); }
        return;
    }
    if (b.classList.contains('nav-oculto')) return;
    const espera = b.classList.contains('nav-auto') ? 500 : NAV_AUTO_MS;   // já recolhido: fecha logo ao sair
    _navT = setTimeout(function recolher() {
        if (_navApertado) { _navT = setTimeout(recolher, 400); return; }
        if (_navEmUso() || b.classList.contains('nav-mini') || !_navNaFerramenta()) return;
        const antes = b.classList.contains('nav-auto'), peek = b.classList.contains('nav-peek');
        b.classList.add('nav-auto');
        b.classList.remove('nav-peek');
        if (!antes) navLarguraMudou();
        if (!antes || peek) navSom('recolhe', antes ? 0.6 : 1);
        _navT = setTimeout(navOcultar, NAV_OCULTO_MS);
    }, espera);
}
function navOcultar() {
    const b = document.body;
    if (_navApertado) { _navT = setTimeout(navOcultar, 400); return; }
    if (_navEmUso() || !b.classList.contains('nav-auto') || b.classList.contains('nav-peek')) return;
    b.classList.add('nav-oculto');
    navSom('guarda');
    navLarguraMudou(800);
}
function navMostrar() {
    document.body.classList.remove('nav-oculto');
    navSom('saca');
    navLarguraMudou(800);
    navAutoAgendar();
}
function navAutoAbrir() {
    clearTimeout(_navT);
    const b = document.body;
    if (!b.classList.contains('nav-auto') || b.classList.contains('nav-oculto') || b.classList.contains('nav-peek')) return;
    b.classList.add('nav-peek');
    navSom('abre');
}

document.addEventListener('DOMContentLoaded', () => {
    if (_lsGet('navMini') === '1') toggleNav(true);
    const sb = document.querySelector('.sidebar');
    sb.addEventListener('mouseenter', navAutoAbrir);
    sb.addEventListener('mouseleave', navAutoAgendar);
    sb.addEventListener('focusout', () => setTimeout(navAutoAgendar, 0));
    // depois de voltar pelo logo o mouse já está dentro da barra: descer para os ícones abre o menu
    sb.querySelector('.menu').addEventListener('mouseenter', navAutoAbrir);
    // escondido: o logo traz a barra de volta (em vez de ir para o Início)
    sb.querySelector('.brand').addEventListener('click', e => {
        if (!document.body.classList.contains('nav-oculto')) return;
        e.stopPropagation();
        navMostrar();
    }, true);
    // No modo compacto o nome aparece como dica
    document.querySelectorAll('.menu-item').forEach(b => { b.title = b.querySelector('.label')?.textContent || ''; });
    renderRecentes();
});

// F11: tela cheia (sem barra de título)
document.addEventListener('keydown', e => {
    if (e.key !== 'F11') return;
    e.preventDefault();
    appTelaCheia(!window._appTelaCheia);
});
// tela cheia da janela (sem barra de título), para qualquer ferramenta; só alterna se o estado mudar
function appTelaCheia(on) {
    on = !!on;
    if (on === !!window._appTelaCheia) return;
    window._appTelaCheia = on;
    window.pywebview?.api?.toggle_fullscreen?.();
}

// Ctrl+K: buscar ferramenta (no editor de vídeo o Ctrl+K é "dividir")
document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
    if (_el('page-video-cutter')?.classList.contains('active')) return;
    e.preventDefault();
    if (document.body.classList.contains('nav-mini')) toggleNav(false);
    if (document.body.classList.contains('nav-oculto')) navMostrar();
    navAutoAbrir();
    _el('menu-search')?.focus();
});

// ── Fundo animado: toca na Home e nas ferramentas comuns; o editor de vídeo fica full-screen limpo. ──
function homeBgSync() {
    const v = _el('home-bg');
    if (!v) return;
    // Falha do decodificador pode deixar a janela inteira preta: libera o vídeo e mantém a interface.
    if (!v._aoErroFundo) {
        v._aoErroFundo = () => {
            v._fundoFalhou = true;
            v.pause();
            v.classList.remove('pronto');
            v.removeAttribute('src');
            v.load();
        };
        v.addEventListener('error', v._aoErroFundo);
    }
    if (v.error && !v._fundoFalhou) v._aoErroFundo();
    const ativa = document.querySelector('.tool-page.active');
    const lobby = _el('ve-start'), naLobby = !!lobby && !lobby.hidden && ativa?.id === 'page-video-cutter';   // lobby do editor usa o mesmo fundo
    const usarFundo = ativa && !ativa.classList.contains('ve-page');   // os lobbys têm o fundo deles (lobby.js): este não toca por baixo
    const tocar = usarFundo && !v._fundoFalhou && v.hasAttribute('src') && !document.hidden
        && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (tocar) v.play().catch(() => {}); else v.pause();
    // vídeo do card de entrada do editor: só toca com o lobby à vista
    const lv = _el('ve-start-bg');
    if (lv) {
        if (!lv._ok) { lv._ok = true; lv.addEventListener('playing', () => lv.classList.add('pronto'), { once: true }); }
        if (ativa && ativa.id === 'page-video-cutter' && naLobby && !document.hidden) lv.play().catch(() => {}); else lv.pause();
    }
}
document.addEventListener('visibilitychange', homeBgSync);
document.addEventListener('DOMContentLoaded', () => {
    const v = _el('home-bg');
    if (!v) return;
    v.addEventListener('playing', () => v.classList.add('pronto'), { once: true });   // entra suave, sem piscar preto
    // sem animação (acessibilidade do Windows): fica o primeiro quadro parado
    v.addEventListener('loadeddata', () => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) v.classList.add('pronto'); }, { once: true });
    homeBgSync();
});

// ── Recentes ──
function _recentes() {
    try { return JSON.parse(_lsGet('recentes') || '[]').filter(t => _el(`page-${t}`) && document.querySelector(`.menu-item[data-tool="${t}"]`)); } catch (e) { return []; }
}
function _registrarRecente(tool) {
    if (!tool || tool === 'home') return;
    const lista = [tool, ..._recentes().filter(t => t !== tool)].slice(0, 5);
    _lsSet('recentes', JSON.stringify(lista));
}
function _menuInfo(tool) {
    const m = document.querySelector(`.menu-item[data-tool="${tool}"]`);
    return { icone: m?.querySelector('.icon')?.innerHTML || '', nome: m?.querySelector('.label')?.textContent || tool };
}
function renderRecentes() {
    const box = _el('home-recent'), wrap = _el('home-recent-wrap');
    if (!box || !wrap) return;
    const lista = _recentes();
    wrap.hidden = !lista.length;
    box.innerHTML = lista.map(t => {
        const { icone, nome } = _menuInfo(t);
        return `<button class="recent-btn" onclick="switchTool('${t}')">${icone}${_escHtml(nome)}</button>`;
    }).join('');
}

// ── Home: solta qualquer coisa e sugere a ferramenta certa ──
const EXT_AUDIO = /\.(mp3|wav|flac|m4a|aac|ogg|opus|wma|aiff?)$/i;
const EXT_IMAGEM = /\.(jpe?g|png|webp|gif|heic|heif|avif|tiff?|bmp|ico|cr2|cr3|nef|arw|dng|raw|orf|rw2|psd|psb)$/i;
const HOME_SUGESTOES = {
    video: ['video-cutter', 'compressor-video', 'video-converter', 'melhorar-audio', 'converter-audio', 'transcrever-audio'],
    audio: ['video-cutter', 'melhorar-audio', 'converter-audio', 'transcrever-audio', 'omnivoice'],
    imagem: ['editor-imagem', 'converter-imagem', 'compressor-imagem', 'remover-fundo', 'favicon'],
    pdf: ['compressor-imagem'],
    pasta: ['compressor-video', 'video-converter', 'converter-imagem', 'compressor-imagem', 'remover-fundo',
            'organizador-imagens', 'organizador-videos', 'melhorar-audio', 'converter-audio', 'transcrever-audio', 'omnivoice'],
};
let _homeItens = null;

function _tipoItem(item) {
    if (item.pasta) return 'pasta';
    if (EXT_VIDEO.test(item.path)) return 'video';
    if (EXT_AUDIO.test(item.path)) return 'audio';
    if (EXT_IMAGEM.test(item.path)) return 'imagem';
    if (/\.pdf$/i.test(item.path)) return 'pdf';
    return null;
}

function homeSugerir(itens) {
    const box = _el('home-suggest');
    if (!box || !itens?.length) return;
    const tipo = _tipoItem(itens[0]);
    const ferramentas = HOME_SUGESTOES[tipo] || [];
    _homeItens = itens;
    const nome = _nomeCurto(itens[0].path) + (itens.length > 1 ? ` +${itens.length - 1}` : '');
    box.innerHTML =
        `<div class="home-suggest-title">${ico(itens[0].pasta ? 'folder' : 'file')}<b>${_escHtml(nome)}</b></div>` +
        (ferramentas.length
            ? '<div class="home-suggest-list">' + ferramentas.map(t => {
                const { icone, nome } = _menuInfo(t);
                return `<button class="suggest-btn" onclick="homeUsar('${t}')">${icone}${_escHtml(nome)}</button>`;
            }).join('') + '</div>'
            : '<div class="dz-sub">Nenhuma ferramenta abre este tipo de arquivo.</div>');
    box.hidden = false;
}

function homeUsar(tool) {
    const itens = _homeItens;
    switchTool(tool);
    if (itens) _entregarItens(tool, itens);
}

function homeEscolher(tipo) {
    const api = window.pywebview?.api;
    if (!api) return;
    const pedido = tipo === 'folder' ? api.select_folder('home') : api.select_file('home');
    pedido.then(r => { if (r?.success) homeSugerir([{ path: r.path, pasta: tipo === 'folder' }]); });
}


// ── Abas no topo: cada ferramenta aberta vira uma aba; o ponto laranja mostra processo em andamento ──
const appTabs = [];

function _abaRodando(tool) {
    return !!document.querySelector(`.menu-item[data-tool="${tool}"].rodando`);
}

function renderTabs() {
    const bar = _el('tabbar');
    if (!bar) return;
    const ativa = document.querySelector('.tool-page.active')?.id.replace('page-', '') || 'home';
    const home = `<button class="tab tab-home${ativa === 'home' ? ' active' : ''}" role="tab" title="Início" onclick="switchTool('home')">` +
        `<span class="tab-ico">${ico('home')}</span></button>`;
    bar.innerHTML = home + appTabs.map(t => {
        const { icone, nome } = _menuInfo(t);
        let extra = '';
        if (t === 'video-cutter' && typeof VE !== 'undefined' && VE.ready) {
            const proj = VE.projectPath ? VE.projectPath.split(/[\\/]/).pop().replace(/\.(vknv|vcnvt)$/i, '') : '';
            extra = (proj ? ` · ${_escHtml(proj)}` : '') + (VE.dirty ? ' •' : '');
        }
        const rodando = _abaRodando(t);
        return `<div class="tab${t === ativa ? ' active' : ''}${rodando ? ' rodando' : ''}" role="tab" data-tab="${t}" ` +
            `title="${_escHtml(nome)}${rodando ? ' — em andamento' : ''}" onclick="switchTool('${t}')" onauxclick="if(event.button===1)fecharAba('${t}',event)">` +
            `<span class="tab-ico">${icone}</span><span class="tab-nome">${_escHtml(nome)}${extra ? `<span class="tab-extra">${extra}</span>` : ''}</span>` +
            (rodando ? '<span class="tab-dot"></span>' : '') +
            `<button class="tab-x" title="Fechar aba" onclick="fecharAba('${t}', event)">${ico('x')}</button></div>`;
    }).join('');
    bar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function _abrirAba(tool) {
    if (tool && tool !== 'home' && !appTabs.includes(tool) && _el(`page-${tool}`)) appTabs.push(tool);
    renderTabs();
}

// Documento aberto por API/MCP/CLI (sem switchTool) também ganha a aba do programa, sem roubar a tela.
// Só reage a documento NOVO: fechar a aba com o documento ainda carregado não a reabre sozinha.
const _abaDocsVistos = new WeakSet(), _abaPathsVistos = new Set();
function _abaDocsAbertos() {
    const out = [];
    try { if (typeof IE !== 'undefined' && IE.docs) for (const d of IE.docs) out.push(['editor-imagem', d]); } catch (e) {}
    try { if (typeof VK !== 'undefined' && VK.doc) out.push(['vetor-kanivete', VK.doc]); } catch (e) {}
    try { if (typeof SD !== 'undefined' && SD.doc) out.push(['slider-kanivete', SD.doc]); } catch (e) {}
    try { if (typeof VE !== 'undefined' && VE.projectPath) out.push(['video-cutter', 'vd:' + VE.projectPath]); } catch (e) {}
    return out;
}
function appSincronizarAbas() {
    let mudou = false;
    for (const [tool, d] of _abaDocsAbertos()) {
        const visto = typeof d === 'string' ? _abaPathsVistos.has(d) : _abaDocsVistos.has(d);
        if (visto) continue;
        if (typeof d === 'string') _abaPathsVistos.add(d); else _abaDocsVistos.add(d);
        if (!appTabs.includes(tool) && _el(`page-${tool}`)) { appTabs.push(tool); mudou = true; }
    }
    if (mudou) renderTabs();
}
window.appSincronizarAbas = appSincronizarAbas;
setInterval(appSincronizarAbas, 1000);

// Confirmação dentro do app. botoes: [{rotulo, valor, tipo: 'primario'|'perigo'|'secundario'}]
function appConfirm({ titulo, texto, botoes }) {
    return new Promise(resolve => {
        const box = _el('app-confirm');
        _el('app-confirm-titulo').textContent = titulo;
        _el('app-confirm-texto').textContent = texto || '';
        const area = _el('app-confirm-botoes');
        area.innerHTML = '';
        const fechar = v => { box.hidden = true; document.removeEventListener('keydown', tecla, true); resolve(v); };
        botoes.forEach(b => {
            const el = document.createElement('button');
            el.className = b.tipo === 'primario' ? 'btn-primary' : b.tipo === 'perigo' ? 'btn-perigo' : 'btn-secondary';
            el.textContent = b.rotulo;
            el.onclick = () => fechar(b.valor);
            area.appendChild(el);
        });
        const tecla = e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(null); }
            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); area.lastElementChild?.click(); }
        };
        document.addEventListener('keydown', tecla, true);
        box.hidden = false;
        area.lastElementChild?.focus();
    });
}

// Ctrl+Q (Arquivo → Sair no editor): fecha o app. Projeto do editor com alterações: salvar antes, como ao fechar a aba
let _saindo = false;
async function appSair() {
    if (_saindo) return;
    if (typeof VEAP !== 'undefined' && (VEAP.abrindo || VEAP.trocando || VEAP.fechando || VE._salvandoProjeto)) return;
    _saindo = true;
    try {
        if (typeof VE !== 'undefined' && VE.ready) {
            const fila = typeof VEFILA !== 'undefined' ? VEFILA : null;
            const preparando = fila && fila.preparando, naFila = fila && fila.itens.some(x => x.estado === 'espera');
            const enviando = fila && fila.itens.some(x => x.drive && ['conferindo', 'enviando'].includes(x.drive.fase));
            if (VE.exportRunning || preparando || (fila && fila.rodando) || enviando) {
                const r = await appConfirm({ titulo: enviando && !VE.exportRunning && !preparando ? 'Envio ao Drive em andamento' : 'Render em andamento',
                    texto: enviando && !VE.exportRunning && !preparando ? 'Sair agora interrompe o envio para o Google Drive.'
                        : `Sair agora interrompe ${preparando ? 'a preparação do render (Comps e camadas de motion)' : 'a exportação'}${naFila ? ' e a fila de render' : ''}. O render roda dentro do Kanivete: minimize em vez de fechar.`,
                    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Sair mesmo assim', valor: 1, tipo: 'perigo' }] });
                if (!r) return;
            }
            if (VE.dirty && !VE.quickEdit) {
                const r = await appConfirm({
                    titulo: 'Salvar o projeto antes de sair?',
                    texto: 'Há alterações no Vídeo Kanivete que ainda não foram salvas.',
                    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Não salvar', valor: 'descartar', tipo: 'perigo' }, { rotulo: 'Salvar', valor: 'salvar', tipo: 'primario' }],
                });
                if (!r) return;
                if (r === 'salvar' && !(await veSaveProject())) return;
            }
        }
        if (typeof veApConfirmarFecharTudo === 'function' && !(await veApConfirmarFecharTudo())) return;
        window.pywebview.api.sair_app();
    } finally { _saindo = false; }
}
window.appSair = appSair;
// fora do editor (lá o Ctrl+Q é o comando "Sair", que dá para trocar em Atalhos do teclado)
document.addEventListener('keydown', e => {
    if (e.code !== 'KeyQ' || !e.ctrlKey || e.shiftKey || e.altKey || e.repeat) return;
    if (typeof veIsActive === 'function' && veIsActive()) return;
    e.preventDefault();
    appSair();
}, true);

// rapido (Ctrl+W): sem a pergunta "Fechar?"; só pergunta se há algo para salvar (Editor com alteração)
async function fecharAba(tool, ev, rapido) {
    ev?.stopPropagation();
    const { nome } = _menuInfo(tool);
    const rodando = _abaRodando(tool);
    if (tool === 'video-cutter' && typeof VE !== 'undefined' && VE.ready) {
        if (typeof veApBloqueado === 'function' && veApBloqueado()) return;
        if (VE.exportRunning) {
            await appConfirm({ titulo: 'Exportação em andamento', texto: 'Aguarde a exportação terminar (ou cancele-a) antes de fechar o editor.', botoes: [{ rotulo: 'Ok', valor: 1, tipo: 'primario' }] });
            return;
        }
        if (VE.dirty) {
            const r = await appConfirm({
                titulo: 'Salvar o projeto antes de fechar?',
                texto: 'Há alterações no Vídeo Kanivete que ainda não foram salvas.',
                botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Não salvar', valor: 'descartar', tipo: 'perigo' }, { rotulo: 'Salvar', valor: 'salvar', tipo: 'primario' }],
            });
            if (!r) return;
            if (r === 'salvar' && !(await veSaveProject())) return;
        } else if (!rapido) {
            const r = await appConfirm({ titulo: 'Fechar o Vídeo Kanivete?', texto: 'O projeto aberto será fechado.', botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Fechar', valor: 1, tipo: 'primario' }] });
            if (!r) return;
        }
        if (typeof veApConfirmarFecharTudo === 'function' && !(await veApConfirmarFecharTudo())) return;
        veCloseProject();
    } else if (!rapido) {
        const r = await appConfirm({
            titulo: `Fechar ${nome}?`,
            texto: rodando ? 'Há um processo em andamento nesta ferramenta. Ele continua rodando mesmo com a aba fechada; reabra pelo menu para acompanhar.'
                           : 'Você pode reabrir pelo menu quando quiser.',
            botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Fechar', valor: 1, tipo: 'primario' }],
        });
        if (!r) return;
    }
    const i = appTabs.indexOf(tool);
    if (i >= 0) appTabs.splice(i, 1);
    const ativa = document.querySelector('.tool-page.active')?.id === `page-${tool}`;
    if (ativa) switchTool(appTabs[i] || appTabs[i - 1] || 'home');
    else renderTabs();
}

document.addEventListener('DOMContentLoaded', () => {
    renderTabs();
    // processos que começam/terminam (bolinha no menu) atualizam as abas
    const menu = document.querySelector('.menu');
    if (menu) new MutationObserver(renderTabs).observe(menu, { subtree: true, attributes: true, attributeFilter: ['class'] });
});

// Ctrl+W: fecha a ferramenta aberta e vai para a próxima aba (a última fechada volta para a Home). No Photo Kanivete
// com documento aberto, o Ctrl+W é dele (fecha o documento, como no Photoshop); sem documento, fecha a ferramenta.
document.addEventListener('keydown', e => {
    if (e.code !== 'KeyW' || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.repeat) return;
    const tool = (document.querySelector('.tool-page.active')?.id || '').replace(/^page-/, '');
    if (!tool || tool === 'home') return;
    if (tool === 'editor-imagem' && typeof IE !== 'undefined' && (IE.docs || []).length) return;
    e.preventDefault();
    e.stopPropagation();
    fecharAba(tool, null, true);
}, true);

// ── Arrastar e soltar (o Python entrega os caminhos reais em onArquivosSoltos) ──
const EXT_VIDEO = /\.(mp4|mov|mxf|mkv|avi|webm|flv|f4v|wmv|asf|m4v|ts|mts|m2ts|3gp|ogv|mpg|mpeg|m2v|r3d|braw|ari|arx)$/i;
let _ultimoDropArquivos = { sig: '', t: 0 };

function _itensDoDropNativo(e) {
    const files = Array.from(e?.dataTransfer?.files || []);
    return files.map(f => {
        const path = f.pywebviewFullPath || f.path || f.mozFullPath || f.webkitRelativePath || '';
        return path ? { path, pasta: false } : null;
    }).filter(Boolean);
}

function receberDropExterno(e) {
    const itens = _itensDoDropNativo(e);
    if (!itens.length) return false;
    if (typeof veGuardarDrop === 'function') veGuardarDrop(e);
    onArquivosSoltos(itens);
    return true;
}

function onArquivosSoltos(itens) {
    document.body.classList.remove('arrastando');
    const sig = (itens || []).map(i => `${i.pasta ? 'd' : 'f'}:${i.path}`).join('|');
    const agora = Date.now();
    if (sig && sig === _ultimoDropArquivos.sig && agora - _ultimoDropArquivos.t < 700) return;
    _ultimoDropArquivos = { sig, t: agora };
    const pagina = document.querySelector('.tool-page.active');
    const tool = pagina?.id.replace('page-', '');
    if (!tool || !itens?.length) return;
    const proj = itens.find(i => !i.pasta && /\.(vknv|vcnvt)$/i.test(i.path));
    if (proj && tool !== 'video-cutter') { switchTool('video-cutter'); setTimeout(() => veOpenProject(proj.path), 60); return; }
    const projImg = itens.find(i => !i.pasta && /\.iknv$/i.test(i.path));
    if (projImg && tool !== 'editor-imagem') { abrirProjetoExterno(projImg.path); return; }
    const projSom = itens.find(i => !i.pasta && /\.sknv$/i.test(i.path));
    if (projSom && tool !== 'sound-kanivete') { abrirProjetoExterno(projSom.path); return; }
    const projVet = itens.find(i => !i.pasta && /\.aknv$/i.test(i.path));
    if (projVet && tool !== 'vetor-kanivete') { abrirProjetoExterno(projVet.path); return; }
    if (tool === 'home') return homeSugerir(itens);
    if (tool === 'kanivete-encoder' && typeof keSoltar === 'function') return keSoltar(itens);   // Ke: arquivos entram na fila
    _entregarItens(tool, itens);
}

// Projeto aberto por fora (duplo clique no Explorer ou outra cópia do app): cada extensão no seu editor
// .vknv (e o antigo .vcnvt) = editor de vídeo; .iknv = editor de imagem; .aknv = Vetor Kanivete
function abrirProjetoExterno(path) {
    if (/\.dknv$/i.test(path || '')) {   // Slider Kanivete (slider.js)
        switchTool('slider-kanivete');
        setTimeout(() => sdCmd('abrir', { caminho: path }).then(() => SDK_UI.editor()).catch(e => toast(e.message, 'erro')), 80);
        return;
    }
    if (/\.lknv$/i.test(path || '')) {   // Lux Kanivete (lux.js)
        setTimeout(() => luxAbrirArquivo(path).catch(e => toast(e.message, 'erro')), 60);
        return;
    }
    if (/\.sknv$/i.test(path || '')) {
        switchTool('sound-kanivete');
        setTimeout(() => skAbrir(path).catch(e => toast(e.message, 'erro')), 80);
        return;
    }
    if (/\.aknv$/i.test(path || '')) {
        switchTool('vetor-kanivete');
        setTimeout(() => vkCmd('abrir', { caminho: path }, 'ui').catch(e => vkToast(e.message)), 60);
        return;
    }
    if (/\.iknv$/i.test(path || '')) {
        switchTool('editor-imagem');
        setTimeout(() => ieAbrirArquivo(path), 60);
        return;
    }
    veOpenProjectExternal(path);
}

// Entrega arquivos/pastas (arrastados ou escolhidos na Home) para uma ferramenta
function _entregarItens(tool, itens) {
    const pagina = _el(`page-${tool}`);
    if (!pagina) return;
    const item = itens[0];

    if (tool === 'video-cutter') {
        veDropFiles(itens);   // vídeo abre o projeto; imagens viram camadas na timeline
        return;
    }
    if (tool === 'sound-kanivete') {   // áudios soltos na timeline do Sound Kanivete; .sknv abre o projeto
        const proj = itens.find(i => /\.sknv$/i.test(i.path));
        if (proj) return skAbrir(proj.path).catch(e => toast(e.message, 'erro'));
        return skImportar(itens.filter(i => !i.pasta).map(i => i.path));
    }
    if (tool === 'audio-cutter') {
        if (item.pasta) return toast('Solte um arquivo de áudio.', 'erro');
        return loadAudioCutterPath(item.path);
    }
    const aceita = pagina.dataset.drop;  // 'ambos' | 'arquivo' | 'pasta'
    if (!aceita) return toast('Esta ferramenta não recebe arquivos arrastados.', 'info');
    if (aceita === 'pasta' && !item.pasta) return toast('Aqui é preciso soltar uma pasta.', 'erro');
    if (aceita === 'arquivo' && item.pasta) return toast('Aqui é preciso soltar um arquivo.', 'erro');
    if (itens.length > 1 && !item.pasta) toast('Vários arquivos soltos: usando o primeiro. Para vários, solte a pasta.', 'info');
    setSelecao(tool, item.path, item.pasta ? 'folder' : 'file');
}

(function _instalarArrastar() {
    let profundidade = 0;
    document.addEventListener('dragenter', e => {
        if (e.dataTransfer?.types?.includes('Files')) { profundidade++; document.body.classList.add('arrastando'); }
    });
    document.addEventListener('dragleave', () => {
        if (--profundidade <= 0) { profundidade = 0; document.body.classList.remove('arrastando'); }
    });
    // Sem isso o navegador interno tenta abrir o arquivo. O caminho real vem do backend do pywebview.
    document.addEventListener('dragover', e => {
        if (e.dataTransfer?.types?.includes('Files')) e.dataTransfer.dropEffect = 'copy';
        e.preventDefault();
    });
    document.addEventListener('drop', e => {
        e.preventDefault();
        profundidade = 0;
        document.body.classList.remove('arrastando');
        receberDropExterno(e); // só age quando o WebView expõe caminho real; caso contrário o Python entrega.
    });
})();

function atualizarOpcoesDownloader() {
    const mp3 = document.querySelector('input[name="vd-format"]:checked').value === 'mp3';
    _el('vd-qualidade-row').style.display = mp3 ? 'none' : '';
}

// Helper para tocar som
function playClick() {
    const audio = document.getElementById('audio-click');
    if (audio) { audio.currentTime = 0; audio.play().catch(e => console.log("Audio play blocked", e)); }
}

// Som etéreo ao abrir uma ferramenta: acorde aberto (Ré com 9ª) que floresce de baixo para cima, sobe um
// pouquinho de afinação e se abre no filtro, com cauda longa de reverb. Sintetizado aqui (sem arquivo), bem
// baixo; desliga junto com Exibir → Sons da interface (VECLQ.on, editor.js)
const ETEREO = { ctx: null, ir: null, ult: 0 };
function playEtereo() {
    if (typeof VECLQ !== 'undefined' && !VECLQ.on) return;
    const agora = performance.now();
    if (agora - ETEREO.ult < 900) return;   // trocar de ferramenta rápido não empilha
    ETEREO.ult = agora;
    try {
        if (!ETEREO.ctx) ETEREO.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const ac = ETEREO.ctx, t0 = ac.currentTime + 0.02, sr = ac.sampleRate;
        if (ac.state === 'suspended') ac.resume();
        if (!ETEREO.ir) {   // reverb: ruído estéreo com queda exponencial (3 s)
            const n = Math.round(sr * 3), b = ac.createBuffer(2, n, sr);
            for (let c = 0; c < 2; c++) {
                const d = b.getChannelData(c);
                for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
            }
            ETEREO.ir = b;
        }
        const mestre = ac.createGain(), seco = ac.createGain(), molhado = ac.createGain(), rev = ac.createConvolver();
        const lp = ac.createBiquadFilter();
        mestre.gain.value = 0.075;
        seco.gain.value = 0.45; molhado.gain.value = 0.9;
        rev.buffer = ETEREO.ir;
        lp.type = 'lowpass'; lp.Q.value = 0.4;
        lp.frequency.setValueAtTime(500, t0);
        lp.frequency.exponentialRampToValueAtTime(5200, t0 + 0.7);
        lp.frequency.exponentialRampToValueAtTime(1600, t0 + 2.6);
        lp.connect(seco).connect(mestre);
        lp.connect(rev).connect(molhado).connect(mestre);
        mestre.connect(ac.destination);
        // Ré, Lá, Dó#, Mi, Fá# (+ Ré grave): cada nota entra um pouco depois da outra
        [[146.83, 0.5, 0], [293.66, 0.8, 0.02], [440.0, 0.7, 0.07], [554.37, 0.55, 0.12], [659.25, 0.5, 0.17], [739.99, 0.4, 0.23], [1174.66, 0.18, 0.3]]
            .forEach(([f, v, atraso], k) => {
                const ini = t0 + atraso, fim = ini + 2.8;
                const g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
                g.gain.setValueAtTime(0.0001, ini);
                g.gain.exponentialRampToValueAtTime(v * 0.22, ini + 0.45);
                g.gain.exponentialRampToValueAtTime(0.0001, fim);
                if (pan) { pan.pan.value = (k % 2 ? 1 : -1) * Math.min(0.6, k * 0.12); g.connect(pan).connect(lp); } else g.connect(lp);
                [-5, 5].forEach(cents => {   // duas senoides levemente desafinadas: o "coro" que deixa o som largo
                    const o = ac.createOscillator();
                    o.type = 'sine';
                    o.frequency.setValueAtTime(f * Math.pow(2, -40 / 1200), ini);   // sobe 40 cents ao entrar
                    o.frequency.exponentialRampToValueAtTime(f, ini + 0.5);
                    o.detune.value = cents;
                    o.connect(g);
                    o.start(ini); o.stop(fim + 0.05);
                });
            });
        setTimeout(() => { try { mestre.disconnect(); } catch (e) {} }, 6500);
    } catch (e) { /* sem áudio: segue em silêncio */ }
}

// Sons da barra lateral, sintetizados (ruído filtrado = sopro/deslize; parciais inarmônicas = metal):
// 'recolhe' 1ª contração (dobra), 'abre' hover (sopro curto), 'guarda' 2ª contração (lâmina entra e trava,
// casado com o clip de .45 s), 'saca' volta pelo logo (lâmina sai e brilha). Desliga com Sons da interface.
const NAVSOM = { ctx: null, ruido: null, ult: {} };
function navSom(tipo, vol = 1) {
    if (typeof VECLQ !== 'undefined' && !VECLQ.on) return;
    const agora = performance.now();
    if (NAVSOM.ult[tipo] && agora - NAVSOM.ult[tipo] < 350) return;
    NAVSOM.ult[tipo] = agora;
    try {
        if (!NAVSOM.ctx) NAVSOM.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const ac = NAVSOM.ctx, t0 = ac.currentTime + 0.01, sr = ac.sampleRate;
        if (ac.state === 'suspended') ac.resume();
        if (!NAVSOM.ruido) {
            const b = ac.createBuffer(1, sr, sr), d = b.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            NAVSOM.ruido = b;
        }
        const mestre = ac.createGain();
        mestre.gain.value = 3.6 * vol;
        mestre.connect(ac.destination);
        const saida = pan => {
            if (!ac.createStereoPanner) return mestre;
            const p = ac.createStereoPanner(); p.pan.value = pan; p.connect(mestre); return p;
        };
        // sopro/deslize: ruído num passa-faixa que varre f0 → f1
        const deslize = (ini, dur, f0, f1, q, v, pan = -0.3) => {
            const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
            s.buffer = NAVSOM.ruido;
            bp.type = 'bandpass'; bp.Q.value = q;
            bp.frequency.setValueAtTime(f0, ini);
            bp.frequency.exponentialRampToValueAtTime(f1, ini + dur);
            g.gain.setValueAtTime(0.0001, ini);
            g.gain.exponentialRampToValueAtTime(v, ini + dur * 0.35);
            g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
            s.connect(bp).connect(g).connect(saida(pan));
            s.start(ini, Math.random() * 0.5); s.stop(ini + dur + 0.02);
        };
        // estalo: rajada curtíssima de ruído (trava, clique)
        const estalo = (ini, freq, v, dur = 0.012) => {
            const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
            s.buffer = NAVSOM.ruido;
            f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
            g.gain.setValueAtTime(v, ini);
            g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
            s.connect(f).connect(g).connect(saida(-0.2));
            s.start(ini, Math.random() * 0.5); s.stop(ini + dur + 0.01);
        };
        // metal: parciais inarmônicas (barra/lâmina) com queda exponencial
        const metal = (ini, f, v, queda, pan = 0.2) => {
            [[1, 1], [2.76, 0.5], [5.4, 0.28], [8.93, 0.14]].forEach(([m, a]) => {
                const o = ac.createOscillator(), g = ac.createGain();
                o.type = 'sine'; o.frequency.value = f * m;
                g.gain.setValueAtTime(0.0001, ini);
                g.gain.exponentialRampToValueAtTime(v * a, ini + 0.004);
                g.gain.exponentialRampToValueAtTime(0.0001, ini + queda / Math.sqrt(m));
                o.connect(g).connect(saida(pan));
                o.start(ini); o.stop(ini + queda + 0.05);
            });
        };
        let fim = 0.6;
        if (tipo === 'recolhe') {          // menu dobra para os ícones
            deslize(t0, 0.22, 1800, 520, 1.1, 0.05);
            estalo(t0 + 0.2, 900, 0.035, 0.02);
        } else if (tipo === 'abre') {      // hover: sopro leve que abre
            deslize(t0, 0.15, 650, 1700, 1.0, 0.035, 0.3);
        } else if (tipo === 'guarda') {    // lâmina desliza para dentro e trava
            deslize(t0, 0.42, 4200, 900, 3.2, 0.045, 0.25);
            estalo(t0 + 0.43, 2600, 0.07);
            metal(t0 + 0.43, 1250, 0.016, 0.14);
            estalo(t0 + 0.72, 700, 0.03, 0.025);   // a tela se acomoda na lateral
            fim = 1.0;
        } else if (tipo === 'saca') {      // trava solta e a lâmina sai brilhando
            estalo(t0, 2400, 0.06);
            deslize(t0 + 0.02, 0.34, 900, 5600, 4.0, 0.04, -0.25);
            metal(t0 + 0.26, 2350, 0.02, 0.7, 0.35);
            fim = 1.2;
        }
        setTimeout(() => { try { mestre.disconnect(); } catch (e) {} }, fim * 1000 + 300);
    } catch (e) { /* sem áudio: segue em silêncio */ }
}

// App das baterias de teste (APPDATA em Kanivete/Testes ou CANIVETE_TESTE=1, ve_agente_porta().teste): no lugar do
// som de concluído, só o toque curto do Ke — uma bateria com dezenas de exportações virava uma falação
let _appTeste = null;
async function _ehAppTeste() {
    if (_appTeste === null) {
        try {
            const api = window.pywebview && window.pywebview.api;
            _appTeste = !!(api && api.ve_agente_porta && ((await api.ve_agente_porta()) || {}).teste);
        } catch (e) { _appTeste = false; }
    }
    return _appTeste;
}

async function playConcluido() {
    if (await _ehAppTeste()) { if (typeof veKeSom === 'function') veKeSom('ok'); return; }
    const audio = document.getElementById('audio-concluido');
    if (audio) { audio.currentTime = 0; audio.play().catch(e => console.log("Audio play blocked", e)); }
}

function playExecute() {
    const audio = document.getElementById('audio-execute');
    if (audio) { audio.currentTime = 0; audio.play().catch(e => console.log("Audio play blocked", e)); }
}

// FAQ Toggle
console.log("App JS carregando...");

// Global error handler
window.onerror = function(msg, url, line, col, error) {
    console.error("ERRO:", msg);
    return false;
};

// Menu navigation via onclick in HTML

// Função para trocar de ferramenta
// Bolinhas da barra de título própria (main.py: janela_cmd)
function janelaCmd(acao) { try { window.pywebview.api.janela_cmd(acao); } catch (e) { /* sem API */ } }
// a barra da página só aparece quando a do Windows saiu (se falhar, fica a nativa)
window.addEventListener('pywebviewready', () => {
    window.pywebview.api.janela_propria().then(ok => document.documentElement.classList.toggle('barra-propria', !!ok)).catch(() => {});
});

// Cor de destaque da ferramenta aberta (a do logo; html[data-ferramenta] no app.css) para desenhos em canvas:
// veAcc() = '#rrggbb', veAcc(.3) = rgba com essa opacidade. Lida uma vez por troca de ferramenta.
let _veAcc = null;
function veAcc(a) {
    if (!_veAcc) {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
        const m = /^#([0-9a-f]{6})$/i.exec(v), n = m ? parseInt(m[1], 16) : 0xD4814A;
        _veAcc = { hex: '#' + n.toString(16).padStart(6, '0'), rgb: `${n >> 16 & 255},${n >> 8 & 255},${n & 255}` };
    }
    return a == null ? _veAcc.hex : `rgba(${_veAcc.rgb},${a})`;
}

function switchTool(toolId) {
    console.log("Switching to:", toolId);
    document.documentElement.dataset.ferramenta = toolId;
    _veAcc = null;
    const ativaAntes = document.querySelector('.menu-item.active')?.dataset.tool;
    if (toolId !== 'home' && toolId !== ativaAntes) playEtereo();
    
    // Atualiza menu
    document.querySelectorAll('.menu-item').forEach(item => {
        item.classList.remove('active');
        if (item.dataset.tool === toolId) {
            item.classList.add('active');
        }
    });

    // Atualiza páginas
    document.querySelectorAll('.tool-page').forEach(page => {
        page.classList.remove('active');
    });

    const page = document.getElementById(`page-${toolId}`);
    if (page) {
        page.classList.add('active');
    } else {
        // Se não existir página, mostra placeholder
        const placeholder = document.getElementById('page-placeholder');
        if (placeholder) placeholder.classList.add('active');
    }

    // Atualiza título
    const toolTitle = document.getElementById('tool-title');
    const menuItem = document.querySelector(`.menu-item[data-tool="${toolId}"]`);
    if (toolTitle && menuItem) {
        const label = menuItem.querySelector('.label');
        if (label) toolTitle.textContent = label.textContent;
    }

    _registrarRecente(toolId);
    _abrirAba(toolId);
    if (typeof luxAoTrocar === 'function') luxAoTrocar(toolId);   // Lux: pausa ao sair da aba, volta ao entrar
    if (typeof keAoTrocar === 'function') keAoTrocar(toolId);     // Ke: a janela da fila mora na aba dele
    if (typeof sdAoTrocar === 'function') sdAoTrocar(toolId);     // Slider: lobby/editor ao entrar, pausa os vídeos ao sair
    if (typeof ataAoTrocar === 'function') ataAoTrocar(toolId);   // Ata: lista e estado do Meet só com a aba aberta
    if (typeof qrAoTrocar === 'function') qrAoTrocar(toolId);     // QR Code: monta a página ao entrar
    if (typeof kbAoTrocar === 'function') kbAoTrocar(toolId);     // KaniBoard: lobby/quadro ao entrar, salva ao sair
    if (typeof klAplicar === 'function') { setTimeout(klAplicar, 0); setTimeout(klAplicar, 400); }   // lobbys padronizados (lobby.js)
    navAutoAgendar();
    homeBgSync();
    if (toolId === 'home') renderRecentes();

    // Refresh states specific to tools
    if (toolId === 'web-scraper') {
        if (typeof checkCerebroStatus === 'function') checkCerebroStatus();
    }
    if (toolId === 'omnivoice') {
        loadOmniVoiceStatus(true);
        syncOmniVoiceLabels();
    }
}

// =========================
// Controles de Janela (Removidos - gerenciados pelo SO)
// =========================


// =========================
// Funções de Backend (chamadas para Python)
// =========================

// Selecionar pasta
function selectFolder(tool) {
    window.pywebview.api.select_folder(tool).then(result => {
        if (!result.success) return;
        if (tool === 'video-downloader') {
            selectedPaths[tool] = result.path;
            _el('video-downloader-selected').textContent = result.path;
            return;
        }
        setSelecao(tool, result.path, 'folder');
    });
}

// Selecionar arquivo
function selectFile(tool) {
    window.pywebview.api.select_file(tool).then(result => {
        if (result.success) setSelecao(tool, result.path, 'file');
    });
}

// Selecionar imagem
function selectImage(tool) {
    window.pywebview.api.select_image(tool).then(result => {
        if (result.success) setSelecao(tool, result.path, 'file');
    });
}


// =========================
// Converter Áudio
// =========================

function runConverterAudio() {
    const path = _exigirSelecao('converter-audio');
    if (!path) return;
    const format = document.querySelector('input[name="audio-format"]:checked').value;
    uiIniciar('converter-audio');
    window.pywebview.api.converter_audio(path, format);
}

// Callback para atualizar progresso do conversor de áudio
function updateConverterAudioProgress(data) {
    uiAtualizar('converter-audio', data);
}


// =========================
// Melhorar Áudio
// =========================

function runMelhorarAudio() {
    const path = _exigirSelecao('melhorar-audio');
    if (!path) return;
    maFechar();
    uiIniciar('melhorar-audio');
    _el('ma-parar').hidden = false;
    _el('ma-parar').disabled = false;
    window.pywebview.api.melhorar_audio(path);
}

function maParar() {
    _el('ma-parar').disabled = true;
    _el('status-melhorar-audio').textContent = 'Parando...';
    window.pywebview.api.melhorar_audio_cancelar();
}

function updateMelhorarAudioProgress(data) {
    if (data.complete) _el('ma-parar').hidden = true;
    if (data.complete && data.error === 'Cancelado') data = { ...data, error: 'Cancelado — nada foi alterado' };
    uiAtualizar('melhorar-audio', data);
    if (data.complete && !data.error && (data.previas || []).length) maMostrar(data.previas);
}

// Player antes/depois: os dois tocam juntos e a chave só troca qual está mudo — a troca é no mesmo ponto, sem pulo
const MA = { lista: [], atual: null, timer: 0 };
const _maMel = () => _el('ma-a-mel'), _maOrig = () => _el('ma-a-orig');
const _maTempo = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function maMostrar(previas) {
    MA.lista = previas;
    const sel = _el('ma-arq');
    sel.innerHTML = previas.map((p, i) => `<option value="${i}">${_escHtml(p.nome)}</option>`).join('');
    sel.hidden = previas.length < 2;
    _el('ma-player').hidden = false;
    maEscolher(0);
}

function maEscolher(i) {
    maPausar();
    MA.atual = MA.lista[+i] || null;
    if (!MA.atual) return;
    const mel = _maMel(), orig = _maOrig();
    mel.src = MA.atual.mel;
    orig.src = MA.atual.orig;
    mel.onloadedmetadata = () => { _el('ma-total').textContent = _maTempo(mel.duration); };
    mel.onended = () => { maPausar(); mel.currentTime = orig.currentTime = 0; maTick(); };
    maEfeito(_el('ma-efeito').checked);
    maTick();
}

function maEfeito(on) {
    const a = _maMel(), b = _maOrig();
    a.muted = !on;
    b.muted = on;
    _el('ma-efeito-txt').textContent = on ? 'Melhorado' : 'Original';
    _el('ma-player').classList.toggle('orig', !on);
    if (Math.abs(a.currentTime - b.currentTime) > 0.04) b.currentTime = a.currentTime;
}

function maPlay() {
    const a = _maMel(), b = _maOrig();
    if (!MA.atual) return;
    if (!a.paused) { maPausar(); return; }
    b.currentTime = a.currentTime;
    Promise.all([a.play(), b.play()]).catch(() => {});
    _el('ma-play').innerHTML = ico('pause');
    clearInterval(MA.timer);
    MA.timer = setInterval(maTick, 120);
}

function maPausar() {
    const a = _maMel(), b = _maOrig();
    if (a) a.pause();
    if (b) b.pause();
    clearInterval(MA.timer);
    if (_el('ma-play')) _el('ma-play').innerHTML = ico('play');
}

function maTick() {
    const a = _maMel(), b = _maOrig();
    _el('ma-tempo').textContent = _maTempo(a.currentTime);
    if (a.duration) _el('ma-barra').value = Math.round(a.currentTime / a.duration * 1000);
    // os dois relógios se afastam um pouco com o tempo: realinha o que está mudo
    if (!a.paused && Math.abs(a.currentTime - b.currentTime) > 0.06) b.currentTime = a.currentTime;
}

function maBuscar(v) {
    const a = _maMel();
    if (!a.duration) return;
    a.currentTime = _maOrig().currentTime = v / 1000 * a.duration;
    maTick();
}

function maAbrirPasta() {
    if (MA.atual) window.pywebview.api.reveal_file(MA.atual.arquivo);
}

function maFechar() {
    maPausar();
    MA.lista = []; MA.atual = null;
    if (_el('ma-player')) _el('ma-player').hidden = true;
    [_maMel(), _maOrig()].forEach(x => { if (x) x.removeAttribute('src'); });
}

// espaço toca/pausa quando o player está na tela
document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !MA.atual || !_el('page-melhorar-audio')?.classList.contains('active')) return;
    if (e.target.closest('input:not([type=range]):not([type=checkbox]), textarea, select, button')) return;
    e.preventDefault();
    maPlay();
});


// =========================
// Cortar Audio
// =========================

const audioCutterState = {
    path: null,
    previewUrl: null,
    previewFallbackUrl: null,
    originalDuration: 0,
    duration: 0,
    peaks: [],
    cuts: [],
    cutPoints: [],
    layers: [],
    activeLayerId: 'main',
    mainLocked: false,
    mainOffset: 0,
    history: [],
    playhead: 0,
    zoom: 1,
    viewStart: 0,
    timelineTool: 'select',
    dragMode: null,
    dragLayerId: null,
    dragStartX: 0,
    dragStartOffset: 0,
    dragStartView: 0,
    playheadSelected: false,
    dragging: false,
    isPlaying: false
};

function formatAudioTime(seconds) {
    seconds = Math.max(0, Number(seconds) || 0);
    const min = Math.floor(seconds / 60);
    const sec = seconds - min * 60;
    return `${String(min).padStart(2, '0')}:${sec.toFixed(2).padStart(5, '0')}`;
}

function clampAudioTime(value) {
    const duration = getAudioTimelineDuration();
    return Math.min(Math.max(Number(value) || 0, 0), duration);
}

function getAudioTimelineDuration() {
    const mainEnd = (audioCutterState.mainOffset || 0) + getLayerEditedDuration('main');
    const layerEnd = audioCutterState.layers.reduce((max, layer) => {
        return Math.max(max, (Number(layer.offset) || 0) + getLayerEditedDuration(layer.id));
    }, 0);
    return Math.max(0, mainEnd, layerEnd);
}

function clampAudioView() {
    const duration = getAudioTimelineDuration();
    audioCutterState.zoom = Math.min(32, Math.max(1, Number(audioCutterState.zoom) || 1));
    const visibleDuration = duration / audioCutterState.zoom;
    const maxStart = Math.max(0, duration - visibleDuration);
    audioCutterState.viewStart = Math.min(Math.max(Number(audioCutterState.viewStart) || 0, 0), maxStart);
}

function getAudioVisibleDuration() {
    clampAudioView();
    return getAudioTimelineDuration() / (audioCutterState.zoom || 1);
}

function ensureAudioPlayheadVisible() {
    const visibleDuration = getAudioVisibleDuration();
    const margin = visibleDuration * 0.08;
    if (audioCutterState.playhead < audioCutterState.viewStart + margin) {
        audioCutterState.viewStart = audioCutterState.playhead - margin;
    } else if (audioCutterState.playhead > audioCutterState.viewStart + visibleDuration - margin) {
        audioCutterState.viewStart = audioCutterState.playhead - visibleDuration + margin;
    }
    clampAudioView();
}

function timeFromCanvasEvent(event) {
    const canvas = event.target.closest('.track-waveform') || document.getElementById('audio-waveform');
    if (!canvas) return audioCutterState.playhead;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    return audioCutterState.viewStart + (x / rect.width) * getAudioVisibleDuration();
}

function normalizeAudioCuts(cuts) {
    const duration = audioCutterState.originalDuration || 0;
    return normalizeAudioCutsForDuration(cuts, duration);
}

function normalizeAudioCutsForDuration(cuts, duration) {
    const sane = (cuts || [])
        .map(cut => ({
            start: Math.max(0, Math.min(Number(cut.start) || 0, duration)),
            end: Math.max(0, Math.min(Number(cut.end) || 0, duration))
        }))
        .filter(cut => cut.end - cut.start >= 0.03)
        .sort((a, b) => a.start - b.start);

    const merged = [];
    sane.forEach(cut => {
        if (!merged.length || cut.start > merged[merged.length - 1].end + 0.01) {
            merged.push({ start: cut.start, end: cut.end });
        } else {
            merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, cut.end);
        }
    });
    return merged;
}

function getAudioKeptSegments() {
    return getAudioKeptSegmentsForLayer('main');
}

function getLayerById(layerId) {
    return layerId === 'main' ? null : audioCutterState.layers.find(layer => layer.id === layerId);
}

function getLayerOffset(layerId) {
    const layer = getLayerById(layerId);
    return layerId === 'main' ? (audioCutterState.mainOffset || 0) : (layer?.offset || 0);
}

function getLayerOriginalDuration(layerId) {
    const layer = getLayerById(layerId);
    return layerId === 'main' ? (audioCutterState.originalDuration || 0) : (layer?.duration || 0);
}

function getLayerEditedDuration(layerId) {
    const layer = getLayerById(layerId);
    return layerId === 'main' ? (audioCutterState.duration || 0) : (layer?.editedDuration ?? layer?.duration ?? 0);
}

function getLayerCuts(layerId) {
    const layer = getLayerById(layerId);
    return layerId === 'main' ? audioCutterState.cuts : (layer?.cuts || []);
}

function setLayerCuts(layerId, cuts) {
    if (layerId === 'main') {
        audioCutterState.cuts = cuts;
    } else {
        const layer = getLayerById(layerId);
        if (layer) layer.cuts = cuts;
    }
}

function getLayerCutPoints(layerId) {
    const layer = getLayerById(layerId);
    return layerId === 'main' ? audioCutterState.cutPoints : (layer?.cutPoints || []);
}

function setLayerCutPoints(layerId, points) {
    if (layerId === 'main') {
        audioCutterState.cutPoints = points;
    } else {
        const layer = getLayerById(layerId);
        if (layer) layer.cutPoints = points;
    }
}

function getAudioKeptSegmentsForLayer(layerId) {
    const duration = getLayerOriginalDuration(layerId);
    const cuts = normalizeAudioCutsForDuration(getLayerCuts(layerId), duration);
    const segments = [];
    let cursor = 0;
    cuts.forEach(cut => {
        if (cut.start > cursor) {
            segments.push({ start: cursor, end: cut.start });
        }
        cursor = Math.max(cursor, cut.end);
    });
    if (cursor < duration) {
        segments.push({ start: cursor, end: duration });
    }
    return segments.filter(segment => segment.end - segment.start >= 0.03);
}

function recalcAudioEditedDuration() {
    audioCutterState.cuts = normalizeAudioCuts(audioCutterState.cuts);
    audioCutterState.duration = getAudioKeptSegments()
        .reduce((total, segment) => total + (segment.end - segment.start), 0);
    audioCutterState.playhead = clampAudioTime(audioCutterState.playhead);
}

function recalcLayerEditedDuration(layerId) {
    if (layerId === 'main') {
        recalcAudioEditedDuration();
        return;
    }
    const layer = getLayerById(layerId);
    if (!layer) return;
    layer.cuts = normalizeAudioCutsForDuration(layer.cuts || [], layer.duration || 0);
    layer.editedDuration = getAudioKeptSegmentsForLayer(layerId)
        .reduce((total, segment) => total + (segment.end - segment.start), 0);
}

function editedToOriginalTime(editedTime) {
    return editedToOriginalTimeForLayer('main', editedTime);
}

function editedToOriginalTimeForLayer(layerId, editedTime) {
    let remaining = clampAudioTime(editedTime);
    if (layerId !== 'main') {
        remaining = Math.min(Math.max(Number(editedTime) || 0, 0), getLayerEditedDuration(layerId));
    }
    const segments = getAudioKeptSegmentsForLayer(layerId);
    for (const segment of segments) {
        const len = segment.end - segment.start;
        if (remaining <= len) {
            return segment.start + remaining;
        }
        remaining -= len;
    }
    return segments.length ? segments[segments.length - 1].end : 0;
}

function originalToEditedTime(originalTime) {
    return originalToEditedTimeForLayer('main', originalTime);
}

function originalToEditedTimeForLayer(layerId, originalTime) {
    const t = Math.max(0, Number(originalTime) || 0);
    let edited = 0;
    for (const segment of getAudioKeptSegmentsForLayer(layerId)) {
        if (t <= segment.start) return edited;
        if (t <= segment.end) return edited + (t - segment.start);
        edited += segment.end - segment.start;
    }
    return getLayerEditedDuration(layerId);
}

function setAudioPlayhead(time, syncPlayer = true) {
    audioCutterState.playhead = clampAudioTime(time);
    ensureAudioPlayheadVisible();
    if (syncPlayer) {
        const player = document.getElementById('audio-cutter-player');
        if (player) {
            const mainLocalTime = audioCutterState.playhead - (audioCutterState.mainOffset || 0);
            player.currentTime = editedToOriginalTime(Math.max(0, Math.min(audioCutterState.duration, mainLocalTime)));
        }
    }
    updateAudioTimelineReadout();
    drawAudioWaveform();
}

function updateAudioTimelineReadout() {
    const readout = document.getElementById('audio-timeline-readout');
    const label = document.getElementById('audio-playhead-label');
    const zoomText = audioCutterState.zoom > 1 ? ` | Zoom ${audioCutterState.zoom.toFixed(1)}x` : '';
    const text = `${formatAudioTime(audioCutterState.playhead)} / ${formatAudioTime(getAudioTimelineDuration())}${zoomText}`;
    if (readout) readout.textContent = text;
    if (label) label.textContent = formatAudioTime(audioCutterState.playhead);
}

function updateAudioTransportButton() {
    const btn = document.getElementById('btn-audio-play');
    if (btn) {
        btn.textContent = audioCutterState.isPlaying ? 'Pause' : 'Play';
    }
}

function setAudioTimelineTool(tool) {
    audioCutterState.timelineTool = tool === 'hand' ? 'hand' : 'select';
    const timeline = document.getElementById('audio-tracks-timeline');
    if (timeline) {
        timeline.classList.toggle('hand-tool', audioCutterState.timelineTool === 'hand');
    }
    document.getElementById('btn-tool-select')?.classList.toggle('active', audioCutterState.timelineTool === 'select');
    document.getElementById('btn-tool-hand')?.classList.toggle('active', audioCutterState.timelineTool === 'hand');
}

function toggleAudioEditsPopover() {
    const popover = document.getElementById('audio-edits-popover');
    if (!popover) return;
    popover.style.display = popover.style.display === 'none' || !popover.style.display ? 'block' : 'none';
}

function openAudioExportPopup() {
    if (!audioCutterState.path) {
        showMessage('audio-cutter', 'Carregue a faixa principal antes de exportar.', 'error');
        return;
    }
    const modal = document.getElementById('audio-export-modal');
    if (modal) modal.style.display = 'flex';
}

function closeAudioExportPopup() {
    const modal = document.getElementById('audio-export-modal');
    if (modal) modal.style.display = 'none';
}

function dbToGain(db) {
    return Math.pow(10, (Number(db) || 0) / 20);
}

function getAudioLayerElement(layer) {
    let audio = document.getElementById(`audio-layer-${layer.id}`);
    if (!audio) {
        audio = document.createElement('audio');
        audio.id = `audio-layer-${layer.id}`;
        audio.preload = 'auto';
        audio.style.display = 'none';
        document.body.appendChild(audio);
    }
    return audio;
}

function syncAudioLayerElement(layer) {
    const audio = getAudioLayerElement(layer);
    if (audio.src.indexOf(layer.previewUrl || '') === -1) {
        audio.src = layer.previewUrl;
        audio.load();
    }
    audio.volume = Math.min(1, Math.max(0, dbToGain(layer.volumeDb)));
    return audio;
}

function renderAudioLayersList() {
    const timeline = document.getElementById('audio-tracks-timeline');
    const playheadLabel = document.getElementById('audio-playhead-label');
    if (!timeline) return;

    const mainActive = audioCutterState.activeLayerId === 'main' ? ' active' : '';
    const mainLocked = audioCutterState.mainLocked ? ' locked' : '';
    const mainLockText = audioCutterState.mainLocked ? 'Lock' : 'Livre';
    const mainRow = `
        <div class="audio-track-row${mainActive}${mainLocked}" data-layer-id="main">
            <div class="audio-track-panel">
                <div class="audio-track-name">Principal</div>
                <div class="audio-track-meta">0 dB | ${mainLockText} | ${formatAudioTime(audioCutterState.mainOffset || 0)}</div>
                <button type="button" onclick="selectAudioLayer('main')">Editar</button>
                <button type="button" onclick="toggleAudioLayerLock('main')">${mainLockText}</button>
            </div>
            <canvas id="audio-waveform" class="track-waveform" data-layer-id="main" width="1200" height="180"></canvas>
        </div>
    `;

    const extraRows = audioCutterState.layers.map(layer => {
        const active = audioCutterState.activeLayerId === layer.id ? ' active' : '';
        const lockedClass = layer.locked ? ' locked' : '';
        const lockText = layer.locked ? 'Lock' : 'Livre';
        return `
            <div class="audio-track-row${active}${lockedClass}" data-layer-id="${layer.id}">
                <div class="audio-track-panel">
                    <div class="audio-track-name" title="${layer.name}">${layer.name}</div>
                    <div class="audio-track-meta">${layer.volumeDb} dB | ${lockText} | ${formatAudioTime(layer.offset || 0)}</div>
                    <input type="range" min="-36" max="12" step="1" value="${layer.volumeDb}" oninput="setAudioLayerVolume('${layer.id}', this.value)">
                    <button type="button" onclick="toggleAudioLayerLock('${layer.id}')">${lockText}</button>
                    <button type="button" onclick="removeAudioLayer('${layer.id}')">Remover</button>
                </div>
                <canvas id="waveform-${layer.id}" class="track-waveform" data-layer-id="${layer.id}" width="1200" height="120"></canvas>
            </div>
        `;
    }).join('');

    timeline.innerHTML = mainRow + extraRows;
    if (playheadLabel) timeline.appendChild(playheadLabel);
    drawAudioWaveform();
}

function getAudioWaveformData(layerId) {
    if (layerId === 'main') {
        return {
            peaks: audioCutterState.peaks,
            duration: audioCutterState.originalDuration,
            offset: audioCutterState.mainOffset || 0,
            color: '#D4814A',
            cutPoints: audioCutterState.cutPoints,
            layerId: 'main'
        };
    }
    const idx = audioCutterState.layers.findIndex(layer => layer.id === layerId);
    const layer = audioCutterState.layers[idx];
    return {
        peaks: layer?.peaks || [],
        duration: layer?.duration || audioCutterState.duration,
        offset: layer?.offset || 0,
        color: ['#38BDF8', '#A78BFA', '#22C55E', '#F472B6'][Math.max(0, idx) % 4],
        cutPoints: layer?.cutPoints || [],
        layerId
    };
}

function drawSingleAudioWaveform(canvas) {
    if (!canvas) return;
    clampAudioView();
    const layerId = canvas.dataset.layerId || 'main';
    const data = getAudioWaveformData(layerId);
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(300, Math.floor(canvas.clientWidth || 900));
    const height = Math.max(88, Math.floor(canvas.clientHeight || 112));
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, width, height);

    const mid = height / 2;
    const peaks = data.peaks;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(width, mid);
    ctx.stroke();

    if (peaks.length) {
        ctx.fillStyle = data.color;
        const columns = Math.min(width, 1200);
        const barWidth = width / columns;
        for (let i = 0; i < columns; i++) {
            const editedTime = audioCutterState.viewStart + (i / Math.max(1, columns - 1)) * getAudioVisibleDuration();
            const localTime = editedTime - (data.offset || 0);
            if (localTime < 0 || localTime > getLayerEditedDuration(layerId)) {
                continue;
            }
            const sourceTime = editedToOriginalTimeForLayer(layerId, localTime);
            const peakIndex = Math.min(
                peaks.length - 1,
                Math.max(0, Math.floor((sourceTime / Math.max(0.001, data.duration || 1)) * peaks.length))
            );
            const peak = peaks[peakIndex] || 0;
            const h = Math.max(1, peak * (height * 0.82));
            const x = i * barWidth;
            ctx.fillRect(x, mid - h / 2, Math.max(1, barWidth - 1), h);
        }
    } else {
        ctx.fillStyle = '#AAAAAA';
        ctx.fillText('Carregando waveform...', 18, 30);
    }

    const visibleDuration = getAudioVisibleDuration() || 1;
    if (data.cutPoints?.length) {
        data.cutPoints.forEach(point => {
            const x = (((point + (data.offset || 0)) - audioCutterState.viewStart) / visibleDuration) * width;
            if (x < 0 || x > width) return;
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        });
    }

    const playheadX = ((audioCutterState.playhead - audioCutterState.viewStart) / visibleDuration) * width;
    ctx.strokeStyle = audioCutterState.playheadSelected ? '#38BDF8' : '#D1D5DB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();
    ctx.fillStyle = audioCutterState.playheadSelected ? '#38BDF8' : '#D1D5DB';
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX - 7, 10);
    ctx.lineTo(playheadX + 7, 10);
    ctx.closePath();
    ctx.fill();
}

function drawAudioWaveform() {
    document.querySelectorAll('.track-waveform').forEach(canvas => drawSingleAudioWaveform(canvas));
}

async function loadAudioWaveform(url) {
    if (!audioCutterState.peaks.length) {
        drawAudioWaveform();
    }
    try {
        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        const channel = audioBuffer.getChannelData(0);
        const samples = 900;
        const blockSize = Math.max(1, Math.floor(channel.length / samples));
        const peaks = [];
        for (let i = 0; i < samples; i++) {
            let sum = 0;
            const start = i * blockSize;
            const end = Math.min(channel.length, start + blockSize);
            for (let j = start; j < end; j++) {
                sum += Math.abs(channel[j]);
            }
            peaks.push(Math.min(1, sum / Math.max(1, end - start) * 2.6));
        }
        audioCutterState.peaks = peaks;
        if (audioCtx.close) audioCtx.close();
    } catch (err) {
        showMessage('audio-cutter', 'Nao foi possivel desenhar a waveform, mas o corte ainda pode ser feito pelos tempos.', 'error');
    }
    drawAudioWaveform();
}

function selectAudioCutterFile() {
    window.pywebview.api.select_file('audio-cutter').then(result => {
        if (result.success) loadAudioCutterPath(result.path);
    });
}

function loadAudioCutterPath(path) {
    const result = { path };
    {
        playExecute();
        const selected = document.getElementById('audio-cutter-selected');
        if (selected) {
            selected.textContent = `Preparando preview: ${result.path}`;
            selected.style.color = '#F59E0B';
        }
        document.getElementById('log-audio-cutter').textContent = '';

        window.pywebview.api.audio_cutter_prepare(result.path).then(preview => {
            if (!preview.success) {
                showMessage('audio-cutter', preview.error || 'Nao foi possivel preparar o audio.', 'error');
                if (selected) selected.style.color = '#EF4444';
                return;
            }

            selectedPaths['audio-cutter'] = preview.path;
            selectedTypes['audio-cutter'] = 'file';
            audioCutterState.path = preview.path;
            audioCutterState.previewUrl = preview.preview_url;
            audioCutterState.previewFallbackUrl = preview.preview_fallback_url || null;
            audioCutterState.originalDuration = Number(preview.duration) || 0;
            audioCutterState.duration = audioCutterState.originalDuration;
            audioCutterState.peaks = Array.isArray(preview.peaks) ? preview.peaks : [];
            audioCutterState.cuts = [];
            audioCutterState.cutPoints = [];
            audioCutterState.layers.forEach(layer => {
                const el = document.getElementById(`audio-layer-${layer.id}`);
                if (el) el.remove();
            });
            audioCutterState.layers = [];
            audioCutterState.activeLayerId = 'main';
            audioCutterState.mainLocked = false;
            audioCutterState.mainOffset = 0;
            audioCutterState.history = [];
            audioCutterState.playhead = 0;
            audioCutterState.zoom = 1;
            audioCutterState.viewStart = 0;
            audioCutterState.isPlaying = false;

            if (selected) {
                selected.textContent = `Arquivo: ${preview.file_name} | Duracao: ${formatAudioTime(audioCutterState.duration)}`;
                selected.style.color = '#10B981';
            }

            const editor = document.getElementById('audio-editor');
            if (editor) editor.style.display = 'block';
            const player = document.getElementById('audio-cutter-player');
            if (player) {
                player.pause();
                player.preload = 'auto';
                player.src = preview.preview_url;
                player.load();
            }
            document.getElementById('btn-audio-cutter').disabled = true;
            renderAudioLayersList();
            renderAudioCutsList();
            updateAudioTimelineReadout();
            updateAudioTransportButton();
            drawAudioWaveform();
            if (!audioCutterState.peaks.length) {
                loadAudioWaveform(preview.preview_url);
            }
            showMessage('audio-cutter', 'Áudio carregado. Use a agulha para editar a timeline.', 'success');
        });
    }
}

function addAudioLayer() {
    if (!audioCutterState.path) {
        showMessage('audio-cutter', 'Carregue a faixa principal primeiro.', 'error');
        return;
    }

    window.pywebview.api.select_file('audio-cutter-layer').then(result => {
        if (!result.success) {
            showMessage('audio-cutter', result.error || 'Erro ao selecionar faixa', 'error');
            return;
        }

        showMessage('audio-cutter', `Preparando faixa extra: ${result.path}`, 'success');
        window.pywebview.api.audio_cutter_prepare(result.path).then(preview => {
            if (!preview.success) {
                showMessage('audio-cutter', preview.error || 'Nao foi possivel preparar a faixa extra.', 'error');
                return;
            }

            const layer = {
                id: `layer-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                path: preview.path,
                name: preview.file_name,
                previewUrl: preview.preview_url,
                fallbackUrl: preview.preview_fallback_url || '',
                duration: Number(preview.duration) || 0,
                editedDuration: Number(preview.duration) || 0,
                peaks: Array.isArray(preview.peaks) ? preview.peaks : [],
                cuts: [],
                cutPoints: [],
                offset: audioCutterState.playhead || 0,
                volumeDb: -12,
                locked: true
            };
            audioCutterState.layers.push(layer);
            syncAudioLayerElement(layer);
            renderAudioLayersList();
            document.getElementById('btn-audio-cutter').disabled = false;
            showMessage('audio-cutter', `Faixa adicionada: ${layer.name}`, 'success');
        });
    });
}

function selectAudioLayer(layerId) {
    audioCutterState.activeLayerId = layerId;
    renderAudioLayersList();
}

function setAudioLayerVolume(layerId, value) {
    const layer = audioCutterState.layers.find(item => item.id === layerId);
    if (!layer) return;
    layer.volumeDb = Math.max(-36, Math.min(12, Number(value) || 0));
    const audio = syncAudioLayerElement(layer);
    audio.volume = Math.min(1, Math.max(0, dbToGain(layer.volumeDb)));
    renderAudioLayersList();
}

function toggleAudioLayerLock(layerId) {
    if (layerId === 'main') {
        audioCutterState.mainLocked = !audioCutterState.mainLocked;
        renderAudioLayersList();
        return;
    }
    const layer = audioCutterState.layers.find(item => item.id === layerId);
    if (!layer) return;
    layer.locked = !layer.locked;
    renderAudioLayersList();
}

function removeAudioLayer(layerId) {
    const idx = audioCutterState.layers.findIndex(item => item.id === layerId);
    if (idx < 0) return;
    const [layer] = audioCutterState.layers.splice(idx, 1);
    const audio = document.getElementById(`audio-layer-${layer.id}`);
    if (audio) audio.remove();
    if (audioCutterState.activeLayerId === layerId) {
        audioCutterState.activeLayerId = 'main';
    }
    renderAudioLayersList();
    document.getElementById('btn-audio-cutter').disabled = !hasAudioEdits();
}

function saveAudioHistory() {
    audioCutterState.history.push({
        cuts: audioCutterState.cuts.map(cut => ({ ...cut })),
        cutPoints: [...audioCutterState.cutPoints],
        layers: audioCutterState.layers.map(layer => ({
            id: layer.id,
            cuts: (layer.cuts || []).map(cut => ({ ...cut })),
            cutPoints: [...(layer.cutPoints || [])],
            editedDuration: layer.editedDuration ?? layer.duration
        })),
        playhead: audioCutterState.playhead
    });
    if (audioCutterState.history.length > 50) {
        audioCutterState.history.shift();
    }
}

function bladeAudioAtPlayhead() {
    if (!audioCutterState.path) {
        showMessage('audio-cutter', 'Selecione um audio primeiro.', 'error');
        return;
    }
    const layerId = audioCutterState.activeLayerId;
    if (isAudioLayerLocked(layerId)) {
        showMessage('audio-cutter', layerId === 'main' ? 'A faixa principal esta bloqueada.' : 'Essa camada esta bloqueada.', 'error');
        return;
    }
    const offset = getLayerOffset(layerId);
    const editedDuration = getLayerEditedDuration(layerId);
    const point = Math.min(Math.max(audioCutterState.playhead - offset, 0), editedDuration || 0);
    if (point <= 0 || point >= editedDuration) {
        return;
    }
    const points = getLayerCutPoints(layerId);
    if (points.some(existing => Math.abs(existing - point) < 0.03)) {
        return;
    }
    setLayerCutPoints(layerId, [...points, point].sort((a, b) => a - b));
    renderAudioCutsList();
    drawAudioWaveform();
}

function editedRangeToOriginalCuts(startEdited, endEdited, layerId = 'main') {
    const start = Math.min(startEdited, endEdited);
    const end = Math.max(startEdited, endEdited);
    if (end - start < 0.03) return [];

    const result = [];
    let editedCursor = 0;
    for (const segment of getAudioKeptSegmentsForLayer(layerId)) {
        const segLen = segment.end - segment.start;
        const segEditedStart = editedCursor;
        const segEditedEnd = editedCursor + segLen;
        const overlapStart = Math.max(start, segEditedStart);
        const overlapEnd = Math.min(end, segEditedEnd);
        if (overlapEnd - overlapStart >= 0.03) {
            result.push({
                start: segment.start + (overlapStart - segEditedStart),
                end: segment.start + (overlapEnd - segEditedStart)
            });
        }
        editedCursor = segEditedEnd;
    }
    return result;
}

function applyAudioRippleDelete(startEdited, endEdited) {
    const start = Math.min(startEdited, endEdited);
    const end = Math.max(startEdited, endEdited);
    const removedLen = end - start;
    if (!audioCutterState.path || removedLen < 0.03) return;
    const layerId = audioCutterState.activeLayerId;
    if (isAudioLayerLocked(layerId)) {
        showMessage('audio-cutter', layerId === 'main' ? 'A faixa principal esta bloqueada.' : 'Essa camada esta bloqueada.', 'error');
        return;
    }

    const newCuts = editedRangeToOriginalCuts(start, end, layerId);
    if (!newCuts.length) return;

    saveAudioHistory();
    const originalDuration = getLayerOriginalDuration(layerId);
    setLayerCuts(layerId, normalizeAudioCutsForDuration([...getLayerCuts(layerId), ...newCuts], originalDuration));
    const newPoints = getLayerCutPoints(layerId)
        .filter(point => point < start || point > end)
        .map(point => point > end ? point - removedLen : point);
    if (!newPoints.some(point => Math.abs(point - start) < 0.03) && start > 0) {
        newPoints.push(start);
    }
    setLayerCutPoints(layerId, newPoints.sort((a, b) => a - b));
    recalcLayerEditedDuration(layerId);
    setAudioPlayhead(start + getLayerOffset(layerId));
    renderAudioCutsList();
    renderAudioLayersList();
    document.getElementById('btn-audio-cutter').disabled = !hasAudioEdits();
    showMessage('audio-cutter', `Corte aplicado: ${formatAudioTime(start)} - ${formatAudioTime(end)}`, 'success');
}

function rippleDeleteAudioLeft() {
    const layerId = audioCutterState.activeLayerId;
    const playhead = Math.min(Math.max(audioCutterState.playhead - getLayerOffset(layerId), 0), getLayerEditedDuration(layerId) || 0);
    const previous = [...getLayerCutPoints(layerId)].reverse().find(point => point < playhead - 0.03);
    applyAudioRippleDelete(previous ?? 0, playhead);
}

function rippleDeleteAudioRight() {
    const layerId = audioCutterState.activeLayerId;
    const playhead = Math.min(Math.max(audioCutterState.playhead - getLayerOffset(layerId), 0), getLayerEditedDuration(layerId) || 0);
    const next = getLayerCutPoints(layerId).find(point => point > playhead + 0.03);
    applyAudioRippleDelete(playhead, next ?? getLayerEditedDuration(layerId));
}

function undoAudioEdit() {
    const last = audioCutterState.history.pop();
    if (!last) return;
    audioCutterState.cuts = last.cuts;
    audioCutterState.cutPoints = last.cutPoints;
    (last.layers || []).forEach(saved => {
        const layer = getLayerById(saved.id);
        if (layer) {
            layer.cuts = saved.cuts || [];
            layer.cutPoints = saved.cutPoints || [];
            layer.editedDuration = saved.editedDuration ?? layer.duration;
        }
    });
    recalcAudioEditedDuration();
    setAudioPlayhead(last.playhead);
    renderAudioCutsList();
    renderAudioLayersList();
    document.getElementById('btn-audio-cutter').disabled = !hasAudioEdits();
}

function clearAudioCuts() {
    const player = document.getElementById('audio-cutter-player');
    if (player) player.pause();
    audioCutterState.isPlaying = false;
    updateAudioTransportButton();
    saveAudioHistory();
    audioCutterState.cuts = [];
    audioCutterState.cutPoints = [];
    audioCutterState.layers.forEach(layer => {
        layer.cuts = [];
        layer.cutPoints = [];
        layer.editedDuration = layer.duration;
    });
    audioCutterState.activeLayerId = 'main';
    audioCutterState.duration = audioCutterState.originalDuration || 0;
    audioCutterState.playhead = 0;
    audioCutterState.zoom = 1;
    audioCutterState.viewStart = 0;
    renderAudioCutsList();
    renderAudioLayersList();
    setAudioPlayhead(0);
    document.getElementById('btn-audio-cutter').disabled = audioCutterState.layers.length === 0;
}

function renderAudioCutsList() {
    const list = document.getElementById('audio-cuts-list');
    if (!list) return;
    const rows = [];
    audioCutterState.cuts.forEach((cut, index) => {
        rows.push(`<div class="audio-cut-item"><span>Principal ${index + 1}. ${formatAudioTime(cut.start)} - ${formatAudioTime(cut.end)}</span></div>`);
    });
    audioCutterState.layers.forEach(layer => {
        (layer.cuts || []).forEach((cut, index) => {
            rows.push(`<div class="audio-cut-item"><span>${layer.name} ${index + 1}. ${formatAudioTime(cut.start)} - ${formatAudioTime(cut.end)}</span></div>`);
        });
    });
    if (!rows.length) {
        list.innerHTML = '<div class="selected-info">Nenhuma edicao aplicada ainda.</div>';
        return;
    }
    list.innerHTML = rows.join('');
}

function hasAudioEdits() {
    return audioCutterState.cuts.length > 0
        || audioCutterState.layers.length > 0
        || audioCutterState.layers.some(layer => (layer.cuts || []).length > 0);
}

async function toggleAudioTimelinePlayback() {
    const player = document.getElementById('audio-cutter-player');
    if (!player || !audioCutterState.path) {
        showMessage('audio-cutter', 'Selecione um audio primeiro.', 'error');
        return;
    }

    if (audioCutterState.isPlaying) {
        player.pause();
        return;
    }

    if (audioCutterState.playhead >= audioCutterState.duration - 0.03) {
        setAudioPlayhead(0);
    }

    if (!player.src && audioCutterState.previewUrl) {
        player.src = audioCutterState.previewUrl;
        player.load();
    }

    const mainLocalTime = Math.max(0, Math.min(audioCutterState.duration, audioCutterState.playhead - (audioCutterState.mainOffset || 0)));
    player.currentTime = editedToOriginalTime(mainLocalTime);
    audioCutterState.layers.forEach(layer => {
        const audio = syncAudioLayerElement(layer);
        audio.currentTime = Math.min(Math.max(0, audioCutterState.playhead - (layer.offset || 0)), Math.max(0, layer.duration - 0.02));
    });
    try {
        const playResult = player.play();
        if (playResult && typeof playResult.then === 'function') {
            await playResult;
        }
        audioCutterState.layers.forEach(layer => {
            const audio = syncAudioLayerElement(layer);
            audio.play().catch(() => {});
        });
        audioCutterState.isPlaying = true;
        updateAudioTransportButton();
    } catch (err) {
        if (audioCutterState.previewFallbackUrl && player.src.indexOf(audioCutterState.previewFallbackUrl) === -1) {
            player.src = audioCutterState.previewFallbackUrl;
            player.load();
            player.currentTime = editedToOriginalTime(mainLocalTime);
            try {
                const fallbackPlay = player.play();
                if (fallbackPlay && typeof fallbackPlay.then === 'function') {
                    await fallbackPlay;
                }
                audioCutterState.isPlaying = true;
                updateAudioTransportButton();
                return;
            } catch (fallbackErr) {
                err = fallbackErr;
            }
        }
        audioCutterState.isPlaying = false;
        updateAudioTransportButton();
        showMessage('audio-cutter', `Nao consegui iniciar o playback: ${err.message || err}`, 'error');
    }
}

function exportAudioCuts() {
    if (!audioCutterState.path) {
        showMessage('audio-cutter', 'Carregue a faixa principal antes de salvar.', 'error');
        return;
    }
    if (!hasAudioEdits()) {
        showMessage('audio-cutter', 'Adicione pelo menos um corte ou uma faixa extra antes de salvar.', 'error');
        return;
    }
    const format = document.querySelector('input[name="audio-cutter-format"]:checked').value;
    const extraTracks = audioCutterState.layers.map(layer => ({
        path: layer.path,
        name: layer.name,
        volumeDb: layer.volumeDb,
        locked: layer.locked,
        offset: layer.offset || 0,
        cuts: layer.cuts || []
    }));
    playExecute();
    document.getElementById('btn-audio-cutter').disabled = true;
    document.getElementById('progress-audio-cutter').style.display = 'flex';
    document.getElementById('progress-fill-audio-cutter').style.width = '35%';
    document.getElementById('progress-text-audio-cutter').textContent = 'Processando...';
    showMessage('audio-cutter', 'Exportando audio editado...', 'success');
    window.pywebview.api.audio_cutter_export(audioCutterState.path, audioCutterState.cuts, format, extraTracks, audioCutterState.mainOffset || 0);
}

function updateAudioCutterProgress(data) {
    if (data.log) {
        showMessage('audio-cutter', data.log, 'success');
    }
    if (data.error) {
        document.getElementById('progress-audio-cutter').style.display = 'none';
        document.getElementById('btn-audio-cutter').disabled = audioCutterState.cuts.length === 0;
        showMessage('audio-cutter', data.error, 'error');
    }
    if (data.complete) {
        document.getElementById('progress-fill-audio-cutter').style.width = '100%';
        document.getElementById('progress-text-audio-cutter').textContent = 'Concluido';
        document.getElementById('btn-audio-cutter').disabled = false;
        playConcluido();
        showMessage('audio-cutter', `Audio salvo: ${data.output_path}`, 'success');
    }
}

function syncAudioPlaybackPosition() {
    const player = document.getElementById('audio-cutter-player');
    if (!player || !audioCutterState.path || !audioCutterState.isPlaying) return;

    const segments = getAudioKeptSegments();
    const original = player.currentTime;
    const currentSegment = segments.find(segment => original >= segment.start - 0.02 && original <= segment.end + 0.02);
    if (!currentSegment) {
        const next = segments.find(segment => segment.start > original);
        if (next) {
            player.currentTime = next.start;
            setAudioPlayhead(originalToEditedTime(next.start) + (audioCutterState.mainOffset || 0), false);
            syncBackgroundLayersToPlayhead();
        } else {
            player.pause();
            pauseBackgroundLayers();
            audioCutterState.isPlaying = false;
            updateAudioTransportButton();
            setAudioPlayhead((audioCutterState.mainOffset || 0) + audioCutterState.duration, false);
        }
        return;
    }

    if (original >= currentSegment.end - 0.02) {
        const next = segments.find(segment => segment.start > currentSegment.end + 0.01);
        if (next) {
            player.currentTime = next.start;
            setAudioPlayhead(originalToEditedTime(next.start) + (audioCutterState.mainOffset || 0), false);
            syncBackgroundLayersToPlayhead();
        }
    } else {
        setAudioPlayhead(originalToEditedTime(original) + (audioCutterState.mainOffset || 0), false);
        syncBackgroundLayersToPlayhead(0.35);
    }
}

function pauseBackgroundLayers() {
    audioCutterState.layers.forEach(layer => {
        const audio = document.getElementById(`audio-layer-${layer.id}`);
        if (audio) audio.pause();
    });
}

function syncBackgroundLayersToPlayhead(threshold = 0.05) {
    audioCutterState.layers.forEach(layer => {
        const audio = syncAudioLayerElement(layer);
        const target = Math.min(Math.max(0, audioCutterState.playhead - (layer.offset || 0)), Math.max(0, layer.duration - 0.02));
        if (Math.abs(audio.currentTime - target) > threshold) {
            audio.currentTime = target;
        }
    });
}

function zoomAudioWaveform(event) {
    if (!event.altKey || !audioCutterState.duration) return;
    event.preventDefault();

    const canvas = event.target.closest('.track-waveform') || document.getElementById('audio-waveform');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xRatio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    const anchorTime = audioCutterState.viewStart + xRatio * getAudioVisibleDuration();
    const factor = event.deltaY < 0 ? 1.22 : 1 / 1.22;

    audioCutterState.zoom = Math.min(32, Math.max(1, audioCutterState.zoom * factor));
    const nextVisibleDuration = getAudioVisibleDuration();
    audioCutterState.viewStart = anchorTime - xRatio * nextVisibleDuration;
    clampAudioView();
    updateAudioTimelineReadout();
    drawAudioWaveform();
}

function getLayerAtEvent(event) {
    const row = event.target.closest('.audio-track-row');
    return row?.dataset?.layerId || 'main';
}

function getCanvasDeltaTime(event) {
    const canvas = event.target.closest('.track-waveform') || document.getElementById('audio-waveform');
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    return ((event.clientX - audioCutterState.dragStartX) / Math.max(1, rect.width)) * getAudioVisibleDuration();
}

function isPointerOnPlayhead(event) {
    const canvas = event.target.closest('.track-waveform') || document.getElementById('audio-waveform');
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    const visibleDuration = getAudioVisibleDuration() || 1;
    const x = ((audioCutterState.playhead - audioCutterState.viewStart) / visibleDuration) * rect.width;
    return Math.abs((event.clientX - rect.left) - x) <= 10;
}

function isAudioLayerLocked(layerId) {
    if (layerId === 'main') return audioCutterState.mainLocked;
    return !!audioCutterState.layers.find(layer => layer.id === layerId)?.locked;
}

function setLayerOffset(layerId, offset) {
    const safeOffset = Math.max(0, Number(offset) || 0);
    if (layerId === 'main') {
        audioCutterState.mainOffset = safeOffset;
    } else {
        const layer = audioCutterState.layers.find(item => item.id === layerId);
        if (layer) layer.offset = safeOffset;
    }
    updateAudioTimelineReadout();
    renderAudioLayersList();
}

document.addEventListener('DOMContentLoaded', () => {
    const timeline = document.getElementById('audio-tracks-timeline');
    const player = document.getElementById('audio-cutter-player');

    if (timeline) {
        timeline.addEventListener('wheel', event => {
            if (event.target.closest('.track-waveform')) {
                zoomAudioWaveform(event);
            }
        }, { passive: false });
        timeline.addEventListener('mousedown', event => {
            if (!event.target.closest('.track-waveform')) return;
            if (!audioCutterState.duration) return;
            audioCutterState.dragStartX = event.clientX;

            if (isPointerOnPlayhead(event)) {
                audioCutterState.playheadSelected = true;
                audioCutterState.dragMode = 'playhead';
                setAudioPlayhead(timeFromCanvasEvent(event));
                drawAudioWaveform();
                return;
            }

            if (audioCutterState.playheadSelected) {
                audioCutterState.dragMode = 'playhead';
                setAudioPlayhead(timeFromCanvasEvent(event));
                return;
            }

            if (audioCutterState.timelineTool === 'hand') {
                audioCutterState.dragMode = 'pan';
                audioCutterState.dragStartView = audioCutterState.viewStart;
                timeline.classList.add('dragging-view');
                return;
            }

            const layerId = getLayerAtEvent(event);
            audioCutterState.activeLayerId = layerId;
            renderAudioLayersList();
            if (isAudioLayerLocked(layerId)) {
                setAudioPlayhead(timeFromCanvasEvent(event));
                return;
            }
            audioCutterState.dragMode = 'layer';
            audioCutterState.dragLayerId = layerId;
            audioCutterState.dragStartOffset = layerId === 'main'
                ? (audioCutterState.mainOffset || 0)
                : (audioCutterState.layers.find(layer => layer.id === layerId)?.offset || 0);
            event.target.closest('.audio-track-row')?.classList.add('dragging');
        });
        timeline.addEventListener('mousemove', event => {
            if (!event.target.closest('.track-waveform')) return;
            if (audioCutterState.dragMode === 'pan') {
                const delta = getCanvasDeltaTime(event);
                audioCutterState.viewStart = audioCutterState.dragStartView - delta;
                clampAudioView();
                updateAudioTimelineReadout();
                drawAudioWaveform();
                return;
            }
            if (audioCutterState.dragMode === 'playhead') {
                setAudioPlayhead(timeFromCanvasEvent(event));
                return;
            }
            if (audioCutterState.dragMode === 'layer') {
                const delta = getCanvasDeltaTime(event);
                setLayerOffset(audioCutterState.dragLayerId, audioCutterState.dragStartOffset + delta);
            }
        });
        window.addEventListener('mouseup', () => {
            if (!audioCutterState.dragMode) return;
            document.querySelectorAll('.audio-track-row.dragging').forEach(row => row.classList.remove('dragging'));
            timeline.classList.remove('dragging-view');
            audioCutterState.dragMode = null;
            audioCutterState.dragLayerId = null;
        });
    }

    if (player) {
        player.addEventListener('timeupdate', syncAudioPlaybackPosition);
        player.addEventListener('play', () => {
            audioCutterState.isPlaying = true;
            updateAudioTransportButton();
        });
        player.addEventListener('pause', () => {
            audioCutterState.isPlaying = false;
            pauseBackgroundLayers();
            updateAudioTransportButton();
        });
        player.addEventListener('ended', () => {
            audioCutterState.isPlaying = false;
            pauseBackgroundLayers();
            updateAudioTransportButton();
            setAudioPlayhead(getAudioTimelineDuration(), false);
        });
    }

    document.addEventListener('mousedown', event => {
        if (!document.getElementById('page-audio-cutter')?.classList.contains('active')) return;
        if (event.target.closest('#audio-tracks-timeline')) return;
        if (!event.target.closest('#audio-edits-popover') && !event.target.closest('.rail-tool')) {
            const popover = document.getElementById('audio-edits-popover');
            if (popover) popover.style.display = 'none';
        }
        if (!audioCutterState.playheadSelected) return;
        audioCutterState.playheadSelected = false;
        drawAudioWaveform();
    });

    document.addEventListener('keydown', event => {
        if (!document.getElementById('page-audio-cutter')?.classList.contains('active')) return;
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement?.tagName)) return;
        const key = event.key.toLowerCase();
        if (key === ' ') {
            event.preventDefault();
            toggleAudioTimelinePlayback();
        } else if (key === 'v') {
            event.preventDefault();
            setAudioTimelineTool('select');
        } else if (key === 'm') {
            event.preventDefault();
            setAudioTimelineTool('hand');
        } else if (key === 'e') {
            event.preventDefault();
            bladeAudioAtPlayhead();
        } else if (key === 'q') {
            event.preventDefault();
            rippleDeleteAudioLeft();
        } else if (key === 'w') {
            event.preventDefault();
            rippleDeleteAudioRight();
        }
    });

    window.addEventListener('resize', drawAudioWaveform);
    setAudioTimelineTool('select');
});

// =========================
// Converter Imagem
// =========================

function runConverterImagem() {
    const path = _exigirSelecao('converter-imagem');
    if (!path) return;
    const format = document.querySelector('input[name="img-format"]:checked').value;
    uiIniciar('converter-imagem');
    window.pywebview.api.converter_imagem(path, format);
}

// Callback para atualizar progresso do conversor de imagem
function updateConverterImagemProgress(data) {
    uiAtualizar('converter-imagem', data);
}


// =========================
// Favicon Generator
// =========================

function runFaviconGenerator() {
    const imagePath = _exigirSelecao('favicon', 'Escolha a imagem do logo primeiro.');
    if (!imagePath) return;
    uiIniciar('favicon');
    window.pywebview.api.favicon_generator(imagePath, _el('favicon-site-name').value, _el('favicon-theme-color').value);
}


function updateFaviconProgress(data) {
    uiAtualizar('favicon', data);
}


// =========================
// Compressor de Imagem
// =========================


function runCompressorImagem() {
    const path = _exigirSelecao('compressor-imagem');
    if (!path) return;
    uiIniciar('compressor-imagem');
    window.pywebview.api.compressor_imagem(path, _el('compressor-img-fullhd')?.checked || false);
}


function updateCompressorImagemProgress(data) {
    uiAtualizar('compressor-imagem', data);
}


// =========================
// Compressor de Vídeo
// =========================

function updateCompressorVideoProgress(data) {
    uiAtualizar('compressor-video', data);
}


function runCompressorVideo() {
    const path = _exigirSelecao('compressor-video');
    if (!path) return;
    const gpu = document.querySelector('input[name="video-gpu"]:checked').value;
    const mode = document.querySelector('input[name="video-mode"]:checked').value;
    const qualidade = document.querySelector('input[name="video-qualidade"]:checked').value;
    const sub = !!(_el('video-subpastas') || {}).checked;
    if (mode === 'dest' && !window._compressorDestino) { escolherDestinoCompressor(); return; }
    uiIniciar('compressor-video', 'Analisando vídeo(s)...');
    window.pywebview.api.compressor_video(path, mode, gpu, qualidade, mode === 'dest' ? window._compressorDestino : '', sub);
}

async function escolherDestinoCompressor() {
    const r = await window.pywebview.api.select_folder('compressor-video-destino');
    const lbl = _el('compressor-video-destino');
    if (r && r.success) {
        window._compressorDestino = r.path;
        if (lbl) { lbl.textContent = r.path.split(/[\\/]/).filter(Boolean).pop() || r.path; lbl.title = r.path; }
    } else if (!window._compressorDestino) {
        const c = document.querySelector('input[name="video-mode"][value="copy"]');
        if (c) c.checked = true;
    }
}


// =========================
// Video Converter
// =========================

function runVideoConverter() {
    const path = _exigirSelecao('video-converter');
    if (!path) return;
    const format = document.querySelector('input[name="video-format"]:checked').value;
    uiIniciar('video-converter');
    window.pywebview.api.video_converter(path, format);
}


function updateVideoConverterProgress(data) {
    uiAtualizar('video-converter', data);
}


// =========================
// Video Downloader
// =========================

function getVideoInfo() {
    const url = _el('video-url').value.trim();
    if (!url) return toast('Cole o link do vídeo primeiro.', 'erro');
    const card = _el('video-info');
    card.style.display = 'flex';
    _el('video-title').textContent = 'Verificando...';
    _el('video-thumbnail').style.display = 'none';
    ['video-duration', 'video-provider', 'video-size'].forEach(id => _el(id).textContent = '');

    window.pywebview.api.video_downloader_info(url).then(result => {
        if (!result.success) {
            card.style.display = 'none';
            return toast(result.error || 'Não foi possível ler o link.', 'erro', 8000);
        }
        const info = result.info;
        const thumbEl = _el('video-thumbnail');
        _el('video-title').textContent = info.title || 'Sem título';
        thumbEl.style.display = 'block';
        thumbEl.onerror = function () {
            if (info.thumbnail_url && this.src !== info.thumbnail_url) this.src = info.thumbnail_url;
            else this.style.display = 'none';
        };
        thumbEl.src = info.thumbnail || info.thumbnail_url || '';
        const d = Number(info.duration) || 0;
        const h = Math.floor(d / 3600), m = Math.floor(d % 3600 / 60), s = d % 60;
        _el('video-duration').textContent = d ? (h ? `${h}:${String(m).padStart(2, '0')}` : m) + `:${String(s).padStart(2, '0')}` : '';
        _el('video-provider').textContent = info.provider || '';
        _el('video-size').textContent = info.filesize_mb > 0 ? `~${info.filesize_mb} MB` : '';
    }).catch(err => {
        card.style.display = 'none';
        toast('Erro: ' + err, 'erro');
    });
}


function runVideoDownloader() {
    if (_rodando['video-downloader']) return;
    const url = _el('video-url').value.trim();
    if (!url) return toast('Cole o link do vídeo primeiro.', 'erro');
    const formato = document.querySelector('input[name="vd-format"]:checked').value;
    const qualidade = document.querySelector('input[name="vd-qualidade"]:checked').value;
    uiIniciar('video-downloader', 'Conectando...');
    window.pywebview.api.video_downloader(url, selectedPaths['video-downloader'] || '', formato, qualidade);
}


function updateVideoDownloaderProgress(data) {
    uiAtualizar('video-downloader', data);
}


// =========================
// Web Scraper
// =========================

function selectScraperDestino() {
    window.pywebview.api.select_folder('scraper').then(result => {
        if (result.success) {
            document.getElementById('scraper-destino').value = result.path;
        }
    });
}

function runWebScraperAnalyze() {
    const url = _el('scraper-url').value.trim();
    if (!url) return toast('Digite o endereço da página.', 'erro');
    _el('scraper-result-box').style.display = 'none';
    toast('Analisando a página...', 'info', 2500);
    window.pywebview.api.web_scraper_analyze(url).then(result => {
        if (!result || !result.success) {
            return toast((result && result.error) || 'Falha ao analisar a página', 'erro', 8000);
        }
        scraperLastAnalyzedUrl = url;
        _el('scraper-result-box').style.display = 'flex';
        _el('scraper-count-images').innerHTML = `${ico('image')}<b>${result.qtd_imagens || 0}</b> imagens`;
        _el('scraper-count-videos').innerHTML = `${ico('film')}<b>${result.qtd_videos || 0}</b> vídeos`;
    }).catch(err => toast('Erro ao analisar: ' + err, 'erro'));
}


function runWebScraperDownload() {
    if (_rodando['web-scraper']) return;
    const url = _el('scraper-url').value.trim();
    const destino = _el('scraper-destino').value || '';
    const mode = document.querySelector('input[name="scraper-download-mode"]:checked').value;
    if (!url) return toast('Digite o endereço da página.', 'erro');
    if (!scraperLastAnalyzedUrl || scraperLastAnalyzedUrl !== url) return toast('Clique em Analisar antes de baixar.', 'erro');
    if (!destino) return toast('Escolha a pasta onde salvar.', 'erro');
    uiIniciar('web-scraper', 'Baixando...');
    window.pywebview.api.web_scraper_download(url, mode, destino);
}


function updateWebScraperProgress(data) {
    uiAtualizar('web-scraper', data);
}


// =========================
// Transcrever Áudio
// =========================

function runTranscreverAudio() {
    const path = _exigirSelecao('transcrever-audio');
    if (!path) return;
    const model = document.querySelector('input[name="whisper-model"]:checked').value;
    uiIniciar('transcrever-audio', 'Carregando modelo...');
    window.pywebview.api.transcrever_audio(path, model, _el('whisper-language').value);
}


let _transcricaoPastaOrigem = '';

function updateTranscreverAudioProgress(data) {
    uiAtualizar('transcrever-audio', data);
    if (data.complete && !data.error && data.texto && data.texto.trim()) {
        _transcricaoPastaOrigem = data.pasta_origem || '';
        abrirModalTranscricao(data.texto);
    }
}


function abrirModalTranscricao(texto) {
    document.getElementById('transcricao-modal-texto').value = texto;
    document.getElementById('modal-transcricao').style.display = 'flex';
}

function fecharModalTranscricao(event) {
    if (event && event.target !== document.getElementById('modal-transcricao')) return;
    document.getElementById('modal-transcricao').style.display = 'none';
}

function copiarTranscricao() {
    const texto = document.getElementById('transcricao-modal-texto').value;
    navigator.clipboard.writeText(texto).then(() => {
        const btn = document.querySelector('.transcricao-modal-footer .btn-secondary');
        const orig = btn.innerHTML;
        btn.innerHTML = ico('check') + 'Copiado';
        setTimeout(() => { btn.innerHTML = orig; }, 1500);
    });
}

function salvarTranscricaoTxt() {
    const texto = document.getElementById('transcricao-modal-texto').value;
    window.pywebview.api.transcrever_salvar_txt(texto, _transcricaoPastaOrigem);
}

// =========================
// OmniVoice / Geração de Voz
// =========================

let _omnivoiceStatusLoaded = false;
let _omnivoiceVoices = [];
let _omnivoiceOutputPath = '';
let _omnivoiceOutputFolder = '';
let _omnivoiceHistory = [];
let _omnivoicePendingRun = null;

function _voiceNameById(id) {
    return _omnivoiceVoices.find(v => v.id === id)?.name || '';
}

function _omnivoiceRunLabel(meta) {
    const options = meta?.options || {};
    const step = options.num_step ?? _el('omnivoice-num-step')?.value ?? 32;
    const speed = Number(options.speed ?? _el('omnivoice-speed')?.value ?? 1).toFixed(2);
    const guidance = Number(options.guidance_scale ?? _el('omnivoice-guidance')?.value ?? 2).toFixed(1);
    return `Passes ${step} · ${speed}x · Expr. ${guidance}`;
}

function _omnivoiceTextPreview(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > 82 ? clean.slice(0, 82) + '...' : clean;
}

function renderOmniVoiceHistory() {
    const box = _el('omnivoice-history');
    if (!box) return;
    if (!_omnivoiceHistory.length) {
        box.innerHTML = '<div class="ov-empty">As sínteses desta sessão aparecem aqui.</div>';
        return;
    }
    box.innerHTML = _omnivoiceHistory.map(item => `
        <div class="ov-history-item" data-id="${_escHtml(item.id)}">
            <div class="ov-history-meta">
                <b>${_escHtml(item.voice || 'Voz')}</b>
                <span>${_escHtml(item.time)} · ${_escHtml(item.settings)}</span>
                <small>${_escHtml(item.preview || item.filename || '')}</small>
            </div>
            <audio controls preload="metadata" src="${_escHtml(item.output_url)}"></audio>
            <div class="ov-history-actions">
                <button class="btn-secondary" onclick="saveOmniVoiceHistory('${_escHtml(item.id)}')" title="Baixar WAV">${ico('download')}</button>
                <button class="btn-danger" onclick="removeOmniVoiceHistory('${_escHtml(item.id)}')" title="Excluir do histórico">${ico('trash')}</button>
            </div>
        </div>
    `).join('');
}

function addOmniVoiceHistory(data) {
    const meta = _omnivoicePendingRun || {};
    const item = {
        id: 'ovh-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        voice: meta.voice || _voiceNameById(_el('omnivoice-voice-select')?.value || ''),
        settings: _omnivoiceRunLabel(meta),
        preview: _omnivoiceTextPreview(meta.text || _el('omnivoice-text')?.value || ''),
        filename: _nomeCurto(data.output_path || ''),
        output_path: data.output_path || '',
        output_url: data.output_url || '',
    };
    _omnivoiceHistory.unshift(item);
    _omnivoiceHistory = _omnivoiceHistory.slice(0, 30);
    renderOmniVoiceHistory();
}

function removeOmniVoiceHistory(id) {
    _omnivoiceHistory = _omnivoiceHistory.filter(item => item.id !== id);
    renderOmniVoiceHistory();
}

function clearOmniVoiceHistory() {
    _omnivoiceHistory = [];
    renderOmniVoiceHistory();
}

function saveOmniVoiceHistory(id) {
    const item = _omnivoiceHistory.find(h => h.id === id);
    if (!item?.output_path) return toast('Não encontrei esse áudio para salvar.', 'erro');
    window.pywebview.api.omnivoice_save_output(item.output_path).then(result => {
        if (!result || result.cancelled) return;
        if (!result.success) return toast(result.error || 'Não consegui salvar o áudio.', 'erro');
        toast(`Áudio salvo: ${result.name || 'arquivo WAV'}`, 'ok');
    });
}

function syncOmniVoiceLabels() {
    const step = _el('omnivoice-num-step');
    const speed = _el('omnivoice-speed');
    const guidance = _el('omnivoice-guidance');
    if (_el('omnivoice-num-step-label')) _el('omnivoice-num-step-label').textContent = String(step?.value || '32');
    if (_el('omnivoice-speed-label')) _el('omnivoice-speed-label').textContent = Number(speed?.value || 1).toFixed(2) + 'x';
    if (_el('omnivoice-guidance-label')) _el('omnivoice-guidance-label').textContent = Number(guidance?.value || 2).toFixed(1);
}

function renderOmniVoiceStatus(data) {
    if (!data) return;
    const engine = data.engine_ready ? 'Motor pronto' : 'Motor ausente';
    const model = data.model_installed ? 'Baixado' : data.model_available ? 'Detectado fora' : 'Não baixado';
    if (_el('omnivoice-engine-status')) _el('omnivoice-engine-status').textContent = engine;
    if (_el('omnivoice-model-status')) _el('omnivoice-model-status').textContent = model;
    const detail = _el('omnivoice-status-detail');
    if (detail) {
        if (!data.engine_ready) {
            detail.innerHTML = '<span class="txt-err">OmniVoice não está instalado nesta build.</span>';
        } else if (data.model_installed) {
            detail.innerHTML = '<span class="txt-ok">Modelo organizado na pasta do Kanivete.</span>';
        } else if (data.external_model_cache) {
            detail.innerHTML = 'Modelo encontrado em outro projeto. O botão abaixo importa para o Kanivete.';
        } else {
            detail.innerHTML = 'Baixe o modelo apenas quando for usar esta ferramenta.';
        }
    }
    const btn = _el('btn-omnivoice-download');
    if (btn) {
        btn.disabled = _rodando.omnivoice || !data.engine_ready || data.model_installed;
        btn.innerHTML = data.external_model_cache && !data.model_installed
            ? ico('download') + 'Importar modelo'
            : ico('download') + 'Baixar modelo';
    }
}

function renderOmniVoiceVoices(voices) {
    _omnivoiceVoices = Array.isArray(voices) ? voices : [];
    const select = _el('omnivoice-voice-select');
    const box = _el('omnivoice-voices');
    let selectedId = '';
    if (select) {
        const current = select.value;
        select.innerHTML = _omnivoiceVoices.length
            ? _omnivoiceVoices.map(v => `<option value="${_escHtml(v.id)}">${_escHtml(v.name)}</option>`).join('')
            : '<option value="">Nenhuma voz salva</option>';
        if (_omnivoiceVoices.some(v => v.id === current)) select.value = current;
        selectedId = select.value || '';
    }
    if (!box) return;
    if (!_omnivoiceVoices.length) {
        box.innerHTML = '<div class="ov-empty">Salve uma voz a partir de um áudio de referência.</div>';
        return;
    }
    box.innerHTML = _omnivoiceVoices.map(v => {
        const text = v.ref_text || '';
        const preview = text.length > 120 ? text.slice(0, 120) + '...' : text;
        const active = v.id === selectedId ? ' ativo' : '';
        return `<div class="ov-voice${active}" data-id="${_escHtml(v.id)}" onclick="selectOmniVoiceVoice('${_escHtml(v.id)}')">
            <div class="ov-voice-main">
                <b>${_escHtml(v.name)}</b>
                <small>${_escHtml(preview || 'Sem texto de amostra')}</small>
            </div>
            <div class="ov-voice-actions">
                <button class="btn-secondary" onclick="editOmniVoiceVoice('${_escHtml(v.id)}')" title="Editar">${ico('gear')}</button>
                <button class="btn-danger" onclick="deleteOmniVoiceVoice('${_escHtml(v.id)}')" title="Excluir">${ico('trash')}</button>
            </div>
        </div>`;
    }).join('');
}

function selectOmniVoiceVoice(id) {
    const select = _el('omnivoice-voice-select');
    if (select && id) select.value = id;
    document.querySelectorAll('.ov-voice').forEach(card => {
        card.classList.toggle('ativo', card.dataset.id === id);
    });
}

function loadOmniVoiceStatus(force = false) {
    if (_omnivoiceStatusLoaded && !force) return;
    _omnivoiceStatusLoaded = true;
    window.pywebview?.api?.omnivoice_status().then(data => {
        if (!data?.success) return toast(data?.error || 'Não consegui verificar o OmniVoice.', 'erro');
        renderOmniVoiceStatus(data);
        renderOmniVoiceVoices(data.voices || []);
    }).catch(() => toast('Não consegui verificar o OmniVoice.', 'erro'));
}

function downloadOmniVoiceModel() {
    if (_rodando.omnivoice) return;
    uiIniciar('omnivoice', 'Preparando OmniVoice...');
    window.pywebview.api.omnivoice_download();
}

function createOmniVoiceVoice() {
    if (_rodando.omnivoice) return;
    const path = _exigirSelecao('omnivoice', 'Escolha um áudio de referência primeiro.');
    if (!path) return;
    const name = (_el('omnivoice-name')?.value || '').trim();
    const refText = (_el('omnivoice-ref-text')?.value || '').trim();
    if (!name) return toast('Dê um nome para a voz.', 'erro');
    uiIniciar('omnivoice', 'Salvando voz...');
    window.pywebview.api.omnivoice_create_voice(name, path, refText, {
        reference_treatment: Boolean(_el('omnivoice-ref-treatment')?.checked),
    });
}

function editOmniVoiceVoice(id) {
    const voice = _omnivoiceVoices.find(v => v.id === id);
    if (!voice || _rodando.omnivoice) return;
    _el('omnivoice-edit-id').value = voice.id;
    _el('omnivoice-edit-name').value = voice.name || '';
    _el('omnivoice-edit-ref-text').value = voice.ref_text || '';
    _el('modal-omnivoice-voice').style.display = 'flex';
    setTimeout(() => _el('omnivoice-edit-name')?.focus(), 30);
}

function closeOmniVoiceEdit(event) {
    if (event && event.target !== _el('modal-omnivoice-voice')) return;
    _el('modal-omnivoice-voice').style.display = 'none';
}

function saveOmniVoiceEdit() {
    const id = _el('omnivoice-edit-id')?.value || '';
    const name = (_el('omnivoice-edit-name')?.value || '').trim();
    const refText = (_el('omnivoice-edit-ref-text')?.value || '').trim();
    if (!id) return;
    if (!name || !refText) return toast('Nome e texto da amostra não podem ficar vazios.', 'erro');
    closeOmniVoiceEdit();
    uiIniciar('omnivoice', 'Atualizando voz...');
    window.pywebview.api.omnivoice_update_voice(id, name, refText);
}

async function deleteOmniVoiceVoice(id) {
    const name = _voiceNameById(id) || 'esta voz';
    const ok = await appConfirm({
        titulo: `Excluir ${name}?`,
        texto: 'A voz salva e a amostra de referência serão removidas do Kanivete.',
        botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 1, tipo: 'perigo' }],
    });
    if (!ok) return;
    window.pywebview.api.omnivoice_delete_voice(id).then(data => {
        if (!data?.success) return toast(data?.error || 'Não consegui excluir a voz.', 'erro');
        renderOmniVoiceVoices(data.voices || []);
        toast('Voz excluída.', 'ok');
    });
}

function _omnivoiceOptions() {
    return {
        language: 'pt',
        num_step: Number(_el('omnivoice-num-step')?.value || 32),
        speed: Number(_el('omnivoice-speed')?.value || 1),
        guidance_scale: Number(_el('omnivoice-guidance')?.value || 2),
        t_shift: 0.1,
        denoise: Boolean(_el('omnivoice-denoise')?.checked),
        postprocess_output: true,
        normalize_text: Boolean(_el('omnivoice-normalize')?.checked),
        stable_chunks: Boolean(_el('omnivoice-stable')?.checked),
        max_chunk_chars: 220,
        pause_seconds: 0.18,
    };
}

function runOmniVoiceSynthesis() {
    if (_rodando.omnivoice) return;
    const voiceId = _el('omnivoice-voice-select')?.value || '';
    const text = (_el('omnivoice-text')?.value || '').trim();
    if (!voiceId) return toast('Salve ou escolha uma voz primeiro.', 'erro');
    if (!text) return toast('Digite o texto para sintetizar.', 'erro');
    const options = _omnivoiceOptions();
    _omnivoicePendingRun = {
        voice: _voiceNameById(voiceId),
        text,
        options,
    };
    uiIniciar('omnivoice', 'Carregando voz...');
    window.pywebview.api.omnivoice_synthesize(voiceId, text, options);
}

function updateOmniVoiceProgress(data) {
    uiAtualizar('omnivoice', data);
    if (data.voices) renderOmniVoiceVoices(data.voices);
    if (data.complete) {
        _omnivoiceStatusLoaded = false;
        loadOmniVoiceStatus(true);
    }
    if (data.complete && !data.error && data.output_url) {
        _omnivoiceOutputPath = data.output_path || '';
        _omnivoiceOutputFolder = data.output_folder || '';
        const player = _el('omnivoice-player');
        if (player) {
            player.src = data.output_url;
            player.load();
        }
        const out = _el('omnivoice-output');
        if (out) out.hidden = false;
        if (_el('omnivoice-output-name')) _el('omnivoice-output-name').textContent = data.output_path || '';
        addOmniVoiceHistory(data);
    }
    if (data.complete) _omnivoicePendingRun = null;
    if (data.complete && !data.error) {
        _el('omnivoice-name') && (_el('omnivoice-name').value = '');
        _el('omnivoice-ref-text') && (_el('omnivoice-ref-text').value = '');
    }
}

function openOmniVoiceOutputFolder() {
    if (!_omnivoiceOutputFolder && !_omnivoiceOutputPath) return;
    window.pywebview.api.open_folder(_omnivoiceOutputFolder || _omnivoiceOutputPath);
}

// =========================
// Remover Fundo
// =========================

function runRemoverFundo() {
    const path = _exigirSelecao('remover-fundo');
    if (!path) return;
    const modelo = document.querySelector('input[name="rf-modelo"]:checked')?.value || 'isnet';
    uiIniciar('remover-fundo', modelo === 'birefnet-lite' ? 'Preparando BiRefNet Lite...' : 'Carregando modelo de IA...');
    window.pywebview.api.remover_fundo(path, modelo);
}


function updateRemoverFundoProgress(data) {
    uiAtualizar('remover-fundo', data);
    if (data.complete && !data.error && data.resultados && data.resultados.length) {
        abrirModalRF(data.resultados);
    }
}


// =========================
// Modal Remover Fundo
// =========================
let _rfResultados = [];
let _rfIndexAtual = 0;

function abrirModalRF(resultados) {
    _rfResultados = resultados;
    _rfIndexAtual = 0;

    const strip = document.getElementById('rf-thumbs-strip');
    strip.innerHTML = '';
    if (resultados.length > 1) {
        resultados.forEach((r, i) => {
            const img = document.createElement('img');
            img.src = r.resultado_b64;
            img.className = 'rf-thumb' + (i === 0 ? ' active' : '');
            img.title = r.nome;
            img.onclick = () => _rfMostrarItem(i);
            strip.appendChild(img);
        });
        document.getElementById('rf-btn-salvar-todas').style.display = 'inline-flex';
    } else {
        document.getElementById('rf-btn-salvar-todas').style.display = 'none';
    }

    _rfMostrarItem(0);
    document.getElementById('modal-remover-fundo').style.display = 'flex';
}

function _rfMostrarItem(i) {
    _rfIndexAtual = i;
    const r = _rfResultados[i];
    document.getElementById('rf-img-original').src = r.original_b64;
    document.getElementById('rf-img-resultado').src = r.resultado_b64;
    document.getElementById('rf-counter').textContent =
        _rfResultados.length > 1 ? `${i + 1} / ${_rfResultados.length}  —  ${r.nome}` : r.nome;
    document.querySelectorAll('.rf-thumb').forEach((t, idx) => {
        t.classList.toggle('active', idx === i);
    });
}

function fecharModalRF(event) {
    if (event && event.target !== document.getElementById('modal-remover-fundo')) return;
    document.getElementById('modal-remover-fundo').style.display = 'none';
}

async function copiarRFAtual() {
    const r = _rfResultados[_rfIndexAtual];
    const b64 = r.resultado_b64.split(',')[1];
    const bytes = atob(b64);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    const blob = new Blob([arr], { type: 'image/png' });
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        const btn = document.getElementById('rf-btn-copiar');
        const orig = btn.innerHTML;
        btn.innerHTML = ico('check') + 'Copiado';
        setTimeout(() => { btn.innerHTML = orig; }, 1500);
    } catch (e) {
        console.error('Erro ao copiar imagem:', e);
    }
}

async function salvarRFAtual() {
    const result = await window.pywebview.api.select_folder('remover-fundo-save');
    if (!result || !result.success) return;
    const r = await window.pywebview.api.remover_fundo_salvar([_rfIndexAtual], result.path);
    toast(r && r.success ? 'Imagem salva.' : ('Erro ao salvar: ' + (r && r.error)), r && r.success ? 'ok' : 'erro');
}


async function salvarRFTodas() {
    const result = await window.pywebview.api.select_folder('remover-fundo-save');
    if (!result || !result.success) return;
    const r = await window.pywebview.api.remover_fundo_salvar(_rfResultados.map((_, i) => i), result.path);
    toast(r && r.success ? `${r.saved} imagem(ns) salvas.` : ('Erro ao salvar: ' + (r && r.error)), r && r.success ? 'ok' : 'erro');
}


// =========================
// Organizador de Imagens
// =========================

function runOrganizadorImagens() {
    const folderPath = _exigirSelecao('organizador-imagens', 'Escolha (ou arraste) a pasta primeiro.');
    if (!folderPath) return;
    const modo = document.querySelector('input[name="organizador-imagens-modo"]:checked')?.value || 'completa';
    uiIniciar('organizador-imagens');
    window.pywebview.api.organizador_imagens(folderPath, modo);
}


function updateOrganizadorImagensProgress(data) {
    uiAtualizar('organizador-imagens', data);
}


// =========================
// Organizador de Vídeos
// =========================

let _pastaOrganizadorVideos = null;

function _resetOrganizadorVideosProgress() {
    const card = _el('progress-organizador-videos');
    card.hidden = false;
    card.classList.remove('ok', 'erro');
    _el('progress-fill-organizador-videos').style.width = '0%';
    _el('progress-text-organizador-videos').textContent = '0%';
    _el('organizador-videos-fase').textContent = 'Analisando...';
    _el('log-organizador-videos').textContent = '';
}


function runOrganizadorVideosScan() {
    const folderPath = _exigirSelecao('organizador-videos', 'Escolha (ou arraste) a pasta do job primeiro.');
    if (!folderPath) return;
    _pastaOrganizadorVideos = folderPath;
    playExecute();
    _resetOrganizadorVideosProgress();
    window.pywebview.api.escanear_cameras_videos(folderPath);
}


function showCameraPopup(cameras) {
    const lista = _el('cameras-list');
    lista.innerHTML = '';
    if (!cameras || cameras.length === 0) {
        _el('organizador-videos-fase').textContent = 'Nenhuma câmera identificada';
        return toast('Nenhuma câmera identificada na pasta.', 'erro');
    }
    _el('organizador-videos-fase').textContent = `${cameras.length} câmera(s) encontrada(s)`;
    cameras.forEach(cam => {
        const row = document.createElement('div');
        row.className = 'camera-row';
        row.innerHTML = `
            <div class="camera-info">
                <span class="camera-ordem">${String(cam.ordem).padStart(2, '0')}</span>
                <span class="camera-nome">${_escHtml(cam.pai)}</span>
                <span class="camera-stats">${cam.videos}v ${cam.fotos}f ${cam.audios}a</span>
                <span class="camera-data">${_escHtml(cam.data_mais_antiga)}</span>
            </div>
            <input type="text" class="camera-operador" placeholder="Operador (opcional)">`;
        row.querySelector('.camera-operador').dataset.pai = cam.pai;
        lista.appendChild(row);
    });
    _el('modal-cameras').style.display = 'flex';
}


function fecharModalCameras() {
    document.getElementById('modal-cameras').style.display = 'none';
}

function confirmarOrganizacaoVideos() {
    fecharModalCameras();

    const nomeProjeto = document.getElementById('input-nome-projeto').value.trim();

    const operadores = {};
    document.querySelectorAll('.camera-operador').forEach(input => {
        const nome = input.value.trim();
        if (nome) operadores[input.dataset.pai] = nome;
    });

    playExecute();
    _resetOrganizadorVideosProgress();
    window.pywebview.api.organizador_videos(_pastaOrganizadorVideos, operadores, nomeProjeto || null);
}

function updateOrganizadorVideosProgress(data) {
    if (data.percent !== undefined) {
        _el('progress-fill-organizador-videos').style.width = data.percent + '%';
        _el('progress-text-organizador-videos').textContent = Math.round(data.percent) + '%';
    }
    if (data.status) _el('organizador-videos-fase').textContent = data.status;
    if (data.log) _el('log-organizador-videos').textContent = data.log;
    if (data.complete) {
        _el('progress-organizador-videos').classList.add('ok');
        playConcluido();
        toast('Logger Pro: organização concluída!', 'ok');
    }
}


// =========================
// GDrive
// =========================

function checkCerebroStatus() {
    window.pywebview.api.cerebro_exists().then(result => {
        const statusEl = _el('cerebro-status');
        const btnGen = _el('btn-generate-csv');
        if (!statusEl || !btnGen) return;
        statusEl.textContent = result.exists ? 'Regras carregadas: ' + result.path : 'Nenhum arquivo de regras (.md) carregado';
        statusEl.style.color = result.exists ? 'var(--ok)' : '';
        btnGen.disabled = !result.exists;
    });
}

// Carrega estado do cérebro ao inicializar (aguarda pywebview estar pronto)
if (window.pywebview) {
    checkCerebroStatus();
} else {
    window.addEventListener('pywebviewready', checkCerebroStatus);
}

function loadCerebro() {
    window.pywebview.api.cerebro_select_file().then(result => {
        if (result.success) { checkCerebroStatus(); toast('Regras carregadas!', 'ok'); }
        else if (result.error) toast(result.error, 'erro');
    });
}


function removeCerebro() {
    window.pywebview.api.cerebro_remove().then(() => { checkCerebroStatus(); toast('Regras removidas.', 'info'); });
}


function generateCSV() {
    if (_rodando['web-scraper']) return;
    const url = _el('scraper-url').value.trim();
    if (!url) return toast('Digite o endereço da página.', 'erro');
    uiIniciar('web-scraper', 'Gerando CSV com IA local...');
    window.pywebview.api.web_scraper_csv(url);
}


// =========================
// Google Drive
// =========================

let gdriveAnalyzed = false;
let gdriveTotalBytes = 0;

function _gdriveStatus(html) {
    const el = document.getElementById('gdrive-status');
    if (el) el.innerHTML = html;
}

function _escHtml(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

function analyzeGdrive() {
    const url = document.getElementById('gdrive-url').value.trim();
    if (!url) {
        _gdriveStatus('<span class="txt-err">Cole o link do Google Drive ou do Google Fotos primeiro.</span>');
        return;
    }

    playExecute();
    document.getElementById('gdrive-analyze-info').style.display = 'none';
    document.getElementById('btn-gdrive-baixar').disabled = true;
    _gdriveStatus(ico('loader', 'spin') + ' Verificando…');

    window.pywebview.api.gdrive_analyze(url);
}

function updateGdriveAnalyze(data) {
    if (data.log) {
        _gdriveStatus(ico('loader', 'spin') + ' ' + _escHtml(data.log));
    }
    if (data.error) {
        _gdriveStatus('<span class="txt-err">' + _escHtml(data.error) + '</span>');
        if (data.allowDownload) document.getElementById('btn-gdrive-baixar').disabled = false;
    }
    if (data.complete) {
        document.getElementById('gdrive-pasta-nome').textContent = data.folderName;
        document.getElementById('gdrive-tamanho').textContent = data.totalSize;
        document.getElementById('gdrive-arquivos').textContent = data.totalFiles;
        document.getElementById('gdrive-analyze-info').style.display = 'block';
        document.getElementById('btn-gdrive-baixar').disabled = false;
        _gdriveStatus('<span class="txt-ok">' + ico('check') + ' Pronto para baixar</span>');
        playConcluido();
    }
}

function selectGdriveDestino() {
    window.pywebview.api.select_folder('gdrive').then(result => {
        if (result.success) {
            document.getElementById('gdrive-destino').value = result.path;
        }
    });
}

function runGdriveDump() {
    const url = document.getElementById('gdrive-url').value;
    const destino = document.getElementById('gdrive-destino').value;

    if (!url) {
        document.getElementById('gdrive-msg').textContent = 'Cole o link do Google Drive ou do Google Fotos primeiro.';
        document.getElementById('progress-gdrive').style.display = 'block';
        return;
    }
    if (!destino) {
        document.getElementById('gdrive-msg').textContent = 'Escolha a pasta de destino.';
        document.getElementById('progress-gdrive').style.display = 'block';
        return;
    }
    
    playExecute();

    console.log('[GDrive] Starting dump - url:', url, 'destino:', destino);

    // Esconde botões verificar/baixar — não precisamos mais deles durante o download
    document.getElementById('gdrive-action-buttons').style.display = 'none';

    // Mostra seção de progresso
    document.getElementById('progress-gdrive').style.display = 'block';

    // Chama API e trata retorno
    const perfil = (document.getElementById('gdrive-perfil') || {}).value || 'rapida';
    const comprimir = !!(document.getElementById('gdrive-comprimir') || {}).checked;
    window.pywebview.api.gdrive_dump(url, destino, perfil, comprimir).then(result => {
        console.log('[GDrive] gdrive_dump returned:', result);
        if (!result || !result.success) {
            document.getElementById('gdrive-msg').textContent = 'Erro ao iniciar: ' + (result?.error || 'desconhecido');
        }
    }).catch(err => {
        console.error('[GDrive] Erro na chamada:', err);
        document.getElementById('gdrive-msg').textContent = 'Erro: ' + err;
    });
    document.getElementById('progress-fill-gdrive').style.width = '0%';
    document.getElementById('gdrive-arquivo-atual').textContent = '-';
    document.getElementById('gdrive-msg').textContent = 'Iniciando download...';

    // Reseta estado de pausa
    _gdrivePaused = false;
    document.getElementById('gdrive-stat-extra').textContent = '';
    document.getElementById('gdrive-transferring').innerHTML = '';
    _gdriveStatus('');
    const pauseBtn = document.getElementById('btn-gdrive-pause');
    if (pauseBtn) pauseBtn.innerHTML = ico('pause') + 'Pausar';

    // Reseta painel de stats
    document.getElementById('gdrive-stats-panel').style.display = 'none';
    document.getElementById('gdrive-stat-transferido').textContent = '—';
    document.getElementById('gdrive-stat-velocidade').textContent = '—';
    document.getElementById('gdrive-stat-eta').textContent = '—';
    document.getElementById('gdrive-stat-arquivos').textContent = '—';
}

let _gdrivePaused = false;

function toggleGdrivePause() {
    const btn = _el('btn-gdrive-pause');
    _gdrivePaused = !_gdrivePaused;
    if (_gdrivePaused) {
        window.pywebview.api.gdrive_pause();
        btn.innerHTML = ico('play') + 'Retomar';
    } else {
        window.pywebview.api.gdrive_resume();
        btn.innerHTML = ico('pause') + 'Pausar';
    }
}


function cancelGdriveDump() {
    const btn = document.getElementById('btn-gdrive-cancel');
    if (btn) { btn.disabled = true; btn.textContent = 'Cancelando...'; }
    // A UI é finalizada quando o backend emitir complete=true
    window.pywebview.api.gdrive_cancel().catch(() => {
        if (btn) { btn.disabled = false; btn.innerHTML = ico('x') + 'Cancelar'; }
    });
}

function updateGdriveProgress(data) {
    if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (e) { console.error("JSON parse error", e); return; }
    }
    const el = id => document.getElementById(id);

    if (data.log) el('gdrive-msg').textContent = data.log;

    if (data.percent !== undefined && data.percent !== -1) {
        el('progress-fill-gdrive').style.width = data.percent + '%';
        el('progress-text-gdrive').textContent = data.percent + '%';
    }

    if (data.currentFile) el('gdrive-arquivo-atual').textContent = 'Baixando: ' + data.currentFile;

    if (data.done) {
        el('gdrive-stats-panel').style.display = 'block';
        el('gdrive-stat-transferido').textContent = data.done + ' / ' + data.total;
        el('gdrive-stat-velocidade').textContent = data.speed;
        el('gdrive-stat-eta').textContent = data.eta;
        const extras = [];
        if (data.elapsed) extras.push('Decorrido: ' + data.elapsed);
        if (data.checks > 0) extras.push('Já existentes/verificados: ' + data.checks);
        if (data.errors > 0) extras.push('Erros (serão re-tentados): ' + data.errors);
        el('gdrive-stat-extra').textContent = extras.join('   •   ');
    }
    if (Array.isArray(data.transferring)) {
        el('gdrive-transferring').innerHTML = data.transferring.map(f =>
            '<div class="xfer-row">' +
                '<span class="xfer-name" title="' + _escHtml(f.name) + '">' + _escHtml(f.name) + '</span>' +
                '<span class="xfer-bar"><span style="width:' + (f.pct | 0) + '%"></span></span>' +
                '<span class="xfer-pct">' + (f.pct | 0) + '% de ' + _escHtml(f.size) + '</span>' +
            '</div>').join('');
    }
    if (data.message) {
        el('gdrive-msg').textContent = data.message;
        if (data.eta) el('gdrive-stat-eta').textContent = data.eta;
    }
    if (data.filesTotal > 0) {
        const pending = data.filesTotal - data.filesDone;
        el('gdrive-stat-arquivos').textContent =
            data.filesDone + ' baixados / ' + data.filesTotal + ' (' + pending + ' restantes)';
    }

    if (data.complete) {
        el('progress-gdrive').style.display = 'none';
        el('gdrive-action-buttons').style.display = 'flex';
        el('btn-gdrive-baixar').disabled = false;
        el('gdrive-transferring').innerHTML = '';
        const cancelBtn = el('btn-gdrive-cancel');
        if (cancelBtn) { cancelBtn.disabled = false; cancelBtn.innerHTML = ico('x') + 'Cancelar'; }
        // Mantém a última mensagem visível fora da seção de progresso
        const final = data.log || el('gdrive-msg').textContent;
        _gdriveStatus('<span class="' + (data.success ? 'txt-ok' : 'txt-err') + '">' + _escHtml(final) + '</span>');
        if (data.success) playConcluido();
    }
}

// Função para copiar log
// =========================
// Utilitários
// =========================

function showMessage(tool, message, type) {
    _logLinha(tool, `${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'} ${message}`);
    if (type === 'error') toast(message, 'erro');
}

// Função para abrir pasta no Explorer
// =========================
// Inicialização
// =========================

console.log('KANIVETE - Frontend carregado');

// Expor todas as funções para o Python chamar
window.updateConverterAudioProgress = updateConverterAudioProgress;
window.updateAudioCutterProgress = updateAudioCutterProgress;
window.updateConverterImagemProgress = updateConverterImagemProgress;
window.updateFaviconProgress = updateFaviconProgress;
window.updateCompressorImagemProgress = updateCompressorImagemProgress;
window.updateCompressorVideoProgress = updateCompressorVideoProgress;
window.updateVideoConverterProgress = updateVideoConverterProgress;
window.updateVideoDownloaderProgress = updateVideoDownloaderProgress;
window.updateWebScraperProgress = updateWebScraperProgress;
window.updateTranscreverAudioProgress = updateTranscreverAudioProgress;
window.updateOmniVoiceProgress = updateOmniVoiceProgress;
window.updateMelhorarAudioProgress = updateMelhorarAudioProgress;
window.updateRemoverFundoProgress = updateRemoverFundoProgress;
window.updateOrganizadorImagensProgress = updateOrganizadorImagensProgress;
window.updateOrganizadorVideosProgress = updateOrganizadorVideosProgress;
window.showCameraPopup = showCameraPopup;
window.updateGdriveProgress = updateGdriveProgress;
window.updateCompressorVideoProgress = updateCompressorVideoProgress;
window.updateGdriveAnalyze = updateGdriveAnalyze;
window.switchTool = switchTool;
window.playExecute = playExecute;
window.playClick = playClick;
window.playConcluido = playConcluido;
window.selectAudioCutterFile = selectAudioCutterFile;
window.addAudioLayer = addAudioLayer;
window.selectAudioLayer = selectAudioLayer;
window.setAudioLayerVolume = setAudioLayerVolume;
window.toggleAudioLayerLock = toggleAudioLayerLock;
window.removeAudioLayer = removeAudioLayer;
window.setAudioTimelineTool = setAudioTimelineTool;
window.toggleAudioEditsPopover = toggleAudioEditsPopover;
window.openAudioExportPopup = openAudioExportPopup;
window.closeAudioExportPopup = closeAudioExportPopup;
window.toggleAudioTimelinePlayback = toggleAudioTimelinePlayback;
window.bladeAudioAtPlayhead = bladeAudioAtPlayhead;
window.rippleDeleteAudioLeft = rippleDeleteAudioLeft;
window.rippleDeleteAudioRight = rippleDeleteAudioRight;
window.undoAudioEdit = undoAudioEdit;
window.clearAudioCuts = clearAudioCuts;
window.exportAudioCuts = exportAudioCuts;
window.syncOmniVoiceLabels = syncOmniVoiceLabels;
window.selectOmniVoiceVoice = selectOmniVoiceVoice;
window.downloadOmniVoiceModel = downloadOmniVoiceModel;
window.createOmniVoiceVoice = createOmniVoiceVoice;
window.editOmniVoiceVoice = editOmniVoiceVoice;
window.closeOmniVoiceEdit = closeOmniVoiceEdit;
window.saveOmniVoiceEdit = saveOmniVoiceEdit;
window.deleteOmniVoiceVoice = deleteOmniVoiceVoice;
window.runOmniVoiceSynthesis = runOmniVoiceSynthesis;
window.openOmniVoiceOutputFolder = openOmniVoiceOutputFolder;
window.saveOmniVoiceHistory = saveOmniVoiceHistory;
window.removeOmniVoiceHistory = removeOmniVoiceHistory;
window.clearOmniVoiceHistory = clearOmniVoiceHistory;

// =========================
// Atualização automática (GitHub Releases)
// =========================

function _showUpdateBanner(info) {
    if (document.getElementById('app-update-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'app-update-banner';
    bar.className = 'update-banner';
    bar.innerHTML =
        ico('arrow-up') +
        '<span title="você tem ' + _escHtml(info.current) + '">Nova versão <b>' + _escHtml(info.latest) + '</b></span>' +
        '<span id="app-update-status" class="ub-status"></span>' +
        '<button id="app-update-btn" class="btn-primary">Atualizar</button>' +
        '<button id="app-update-close" class="ub-close" title="Depois">' + ico('x') + '</button>';
    document.body.appendChild(bar);
    document.getElementById('app-update-close').onclick = () => bar.remove();
    document.getElementById('app-update-btn').onclick = () => {
        if (!info.frozen) {
            document.getElementById('app-update-status').textContent = 'Rodando pelo código-fonte: use git pull.';
            return;
        }
        const btn = document.getElementById('app-update-btn');
        btn.disabled = true;
        btn.textContent = 'Atualizando...';
        window.pywebview.api.apply_update();
    };
}

function updateAppUpdateProgress(data) {
    const st = document.getElementById('app-update-status');
    if (st && data.message) st.textContent = data.message + (data.percent >= 0 && !data.done ? ' (' + data.percent + '%)' : '');
    if (data.done && !data.success) {
        const btn = document.getElementById('app-update-btn');
        if (btn) { btn.disabled = false; btn.textContent = 'Tentar de novo'; }
    }
}
window.updateAppUpdateProgress = updateAppUpdateProgress;

// Busca de atualização: 4 s depois de abrir; se falhar (internet ainda subindo, antivírus, limite do GitHub) tenta de
// novo em 1, 5 e 20 min; com o app aberto confere a cada 3 h. Clique no número da versão = verificar agora.
// Antes era uma tentativa só, com o erro engolido: quem deixava o app aberto ou abria sem rede nunca via a versão nova.
const _UPD = { tentativa: 0, achou: false, t: null };
function _buscarAtualizacao(manual = false) {
    clearTimeout(_UPD.t);
    const v = _el('app-version'), pe = v && v.closest('.sidebar-foot');
    if (manual && v) v.textContent = 'Verificando atualizações…';
    if (pe) { pe.classList.add('verificando'); pe.classList.remove('falhou'); }
    return window.pywebview.api.check_update().then(info => {
        if (!info) throw new Error('sem resposta');
        if (pe) { pe.classList.remove('verificando'); pe.classList.toggle('falhou', !!info.error); pe.classList.toggle('nova', !!info.available); }
        if (v && info.current) {
            v.textContent = 'v' + info.current + (info.error ? ' · não consegui verificar' : info.available ? ' · nova: v' + info.latest : ' · local e offline');
            if (pe) pe.title = info.error ? 'Não consegui procurar atualização (' + info.error + '). Clique para tentar de novo.'
                : info.available ? 'Versão nova v' + info.latest + ' disponível: clique para ver e atualizar' : 'Clique para procurar uma versão nova agora';
        }
        if (info.error) throw new Error(info.error);
        _UPD.tentativa = 0;
        if (info.available) { _UPD.achou = true; _showUpdateBanner(info); }
        else if (manual && typeof toast === 'function') toast('Você já está na versão mais nova (v' + info.current + ').');
        _UPD.t = setTimeout(() => _buscarAtualizacao(), 3 * 3600e3);
    }).catch(() => {
        if (pe) { pe.classList.remove('verificando'); pe.classList.add('falhou'); }
        const esperas = [60e3, 5 * 60e3, 20 * 60e3, 60 * 60e3];
        _UPD.t = setTimeout(() => _buscarAtualizacao(), esperas[Math.min(_UPD.tentativa++, esperas.length - 1)]);
        if (manual && typeof toast === 'function') toast('Não consegui verificar atualizações agora. Tento de novo sozinho em instantes.', 'aviso');
    });
}
window.addEventListener('pywebviewready', () => {
    setTimeout(() => _buscarAtualizacao(), 4000);
    const pe = _el('app-version') && _el('app-version').closest('.sidebar-foot');
    if (pe) { pe.classList.add('clicavel'); pe.title = 'Clique para procurar uma versão nova agora'; pe.addEventListener('click', () => _buscarAtualizacao(true)); }
});

window.onArquivosSoltos = onArquivosSoltos;
window.setSelecao = setSelecao;

// Splash: depois de sumir (animação splash-dismiss) sai da tela de vez. Antes ficava invisível por cima de tudo, a
// tela inteira, com a barrinha animando para sempre (o navegador seguia compondo essa camada a cada quadro).
(() => {
    const s = document.getElementById('splash-overlay');
    if (!s) return;
    const tirar = () => { s.style.display = 'none'; };
    s.addEventListener('animationend', e => { if (e.animationName === 'splash-dismiss') tirar(); });
    setTimeout(tirar, 6000);   // garantia, se o evento não vier
})();

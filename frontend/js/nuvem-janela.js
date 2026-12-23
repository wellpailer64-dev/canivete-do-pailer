// ─────────────────────────── Projetos na nuvem: janela comum (Vetor e Slider) ───────────────────────────
// Arquivo > Projetos na nuvem...: conta Google, cliente do projeto aberto e a lista do Drive
// (KANIVETE Uploads/<Ferramenta>/<cliente>/<AAAA-MM mês>). Salvar já sobe sozinho; abrir confere a versão da nuvem.
// Python: Functions/nuvem_projetos.py (API nuvem_* em main.py). O Photo tem a dele (imagem-nuvem.js).
// cfg: { ferramenta: 'vetor'|'slider', nome: 'Vetor Kanivete', ext: '.aknv', atual: () => caminho|null,
//        abrir: async caminho => {}, toast: msg => {} }
const NJ = { timer: 0, fim: null };

(function () {
    if (document.getElementById('nj-css')) return;
    const st = document.createElement('style'); st.id = 'nj-css';
    st.textContent = `.nj-fundo{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
.nj-dlg{width:560px;max-width:94vw;max-height:86vh;display:flex;flex-direction:column;background:var(--bg-1,#1b1b1e);color:var(--text,#eee);border:1px solid var(--border-color,rgba(255,255,255,.1));border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,.5);font-size:13px}
.nj-dlg h3{margin:0;padding:14px 16px 10px;font-size:15px}
.nj-corpo{padding:0 16px;overflow:auto;flex:1}
.nj-rod{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--border-color,rgba(255,255,255,.08))}
.nj-rod .nj-fila{flex:1;color:var(--text-2,#999);font-size:12px}
.nj-lin{display:flex;align-items:center;gap:8px;margin:5px 0}.nj-lin>span{flex:1;min-width:0}
.nj-nota{color:var(--text-2,#999);font-size:12px;margin:4px 0}
.nj-tit{font-weight:600;margin:12px 0 4px}
.nj-btn{flex:none;padding:5px 12px;border-radius:6px;border:1px solid var(--border-color,rgba(255,255,255,.14));background:rgba(255,255,255,.05);color:inherit;font:inherit;cursor:pointer}
.nj-btn:hover{border-color:var(--primary)}.nj-btn.prim{background:var(--primary);border-color:var(--primary);color:#fff}
.nj-btn:disabled{opacity:.5;cursor:default}
.nj-inp{flex:1;padding:5px 8px;border-radius:6px;border:1px solid var(--border-color,rgba(255,255,255,.14));background:rgba(0,0,0,.25);color:inherit;font:inherit}`;
    document.head.appendChild(st);
})();

function njEsc(t) { return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function njData(iso) { try { return new Date(iso).toLocaleString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }

async function nuvemJanela(cfg) {
    const api = window.pywebview && window.pywebview.api;
    const toast = cfg.toast || (m => console.log('[nuvem]', m));
    if (!api || !api.nuvem_status) { toast('Atualize o KANIVETE para usar projetos na nuvem'); return; }
    NJ.fim && NJ.fim();
    const fundo = document.createElement('div');
    fundo.className = 'nj-fundo';
    fundo.innerHTML = `<div class="nj-dlg" role="dialog"><h3>Projetos na nuvem · ${njEsc(cfg.nome)}</h3>
        <div class="nj-corpo"><div class="nj-conta"></div><div class="nj-proj"></div><div class="nj-lista"></div></div>
        <div class="nj-rod"><span class="nj-fila"></span><button class="nj-btn" data-r="0">Fechar</button></div></div>`;
    document.body.appendChild(fundo);
    const tecla = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fim(); } };
    const fim = () => { clearInterval(NJ.timer); document.removeEventListener('keydown', tecla, true); fundo.remove(); NJ.fim = null; };
    NJ.fim = fim;
    document.addEventListener('keydown', tecla, true);
    fundo.addEventListener('mousedown', ev => { if (ev.target === fundo) fim(); });
    fundo.querySelector('[data-r="0"]').onclick = fim;
    let antes = null;
    const atualizar = async () => {
        if (!fundo.isConnected) return clearInterval(NJ.timer);
        const s = await api.nuvem_status();
        njConta(fundo, s, cfg, api);
        const env = s.enviando || {};
        fundo.querySelector('.nj-fila').textContent = env.arquivo ? `Enviando ${env.arquivo} ${env.pct || 0}%`
            : s.pendentes ? `${s.pendentes} na fila de envio${env.erro ? ' · ' + env.erro : ''}` : (env.ultimo || '');
        if (s.conectado !== antes) {
            antes = s.conectado;
            njProjeto(fundo, s, cfg, api);
            if (s.conectado) njLista(fundo, cfg, api, fim, toast); else fundo.querySelector('.nj-lista').innerHTML = '';
        }
    };
    clearInterval(NJ.timer);
    NJ.timer = setInterval(atualizar, 1500);
    await atualizar();
}

function njConta(box, s, cfg, api) {
    const el = box.querySelector('.nj-conta');
    const k = JSON.stringify([s.conectado, s.email, s.entrando, s.mensagem, s.erro]);
    if (el.dataset.k === k) return;
    el.dataset.k = k;
    if (s.conectado) {
        el.innerHTML = `<div class="nj-lin"><span>Conta: <b>${njEsc(s.email || 'conectada')}</b></span><button class="nj-btn" data-a="sair">Sair</button></div>
            <div class="nj-nota">Salvar um projeto ${njEsc(cfg.ext)} sobe sozinho para o seu Drive em KANIVETE Uploads › ${njEsc(cfg.nome)} › cliente › mês. Mesma conta em outro aparelho = mesmos projetos.</div><div class="nj-prefs"></div>`;
        nuvemPrefs(el.querySelector('.nj-prefs'), cfg.ferramenta, cfg.nome);
    } else if (s.entrando) {
        el.innerHTML = `<div class="nj-lin"><span>Conclua o login no navegador...</span><button class="nj-btn" data-a="cancelar">Cancelar</button></div>`;
    } else {
        el.innerHTML = `<div class="nj-nota">Entre com a sua conta Google para guardar os projetos no seu Drive e abrir em qualquer aparelho. O KANIVETE só vê os arquivos que ele mesmo criar lá.</div>
            <div class="nj-lin"><span></span><button class="nj-btn prim" data-a="entrar">Entrar com Google</button></div>`;
    }
    if (s.mensagem && !s.entrando) el.insertAdjacentHTML('beforeend', `<div class="nj-nota" style="${s.erro ? 'color:#e66' : ''}">${njEsc(s.mensagem)}</div>`);
    el.querySelector('[data-a="entrar"]')?.addEventListener('click', () => api.nuvem_entrar());
    el.querySelector('[data-a="cancelar"]')?.addEventListener('click', () => api.nuvem_cancelar());
    el.querySelector('[data-a="sair"]')?.addEventListener('click', async () => {
        if (confirm('Desconectar a conta Google? Os projetos continuam no computador e no Drive.')) await api.nuvem_sair();
    });
}

async function njProjeto(box, s, cfg, api) {
    const el = box.querySelector('.nj-proj');
    const p = cfg.atual && cfg.atual();
    const ext = cfg.ext.replace('.', '\\.');
    if (!s.conectado || !p || !new RegExp(ext + '$', 'i').test(p)) {
        el.innerHTML = s.conectado ? `<div class="nj-nota">Salve o projeto aberto como ${njEsc(cfg.ext)} para ele ir para a nuvem.</div>` : '';
        return;
    }
    const r = await api.nuvem_cliente(p, []);
    const nome = p.split(/[\\/]/).pop();
    el.innerHTML = `<div class="nj-tit">Este projeto: ${njEsc(nome)}</div>
        <div class="nj-lin"><span style="flex:none">Cliente</span><input class="nj-inp" list="nj-clientes" value="${njEsc(r.cliente === 'Sem cliente' ? '' : r.cliente)}" placeholder="Sem cliente">
        <datalist id="nj-clientes">${(r.clientes || []).map(c => `<option value="${njEsc(c)}">`).join('')}</datalist><button class="nj-btn" data-a="cli">Salvar e enviar</button></div>`;
    const inp = el.querySelector('.nj-inp');
    inp.addEventListener('keydown', ev => ev.stopPropagation());
    el.querySelector('[data-a="cli"]').onclick = async () => {
        const rr = await api.nuvem_definir_cliente(p, inp.value.trim());
        (cfg.toast || console.log)('Cliente: ' + rr.cliente);
    };
}

async function njLista(box, cfg, api, fim, toast) {
    const el = box.querySelector('.nj-lista');
    el.innerHTML = '<div class="nj-nota">Carregando projetos da nuvem...</div>';
    let r;
    try { r = await api.nuvem_listar(cfg.ferramenta); } catch (e) { r = { success: false, error: String(e) }; }
    if (!r || !r.success) { el.innerHTML = `<div class="nj-nota" style="color:#e66">${njEsc((r && r.error) || 'Não deu para listar')}</div>`; return; }
    if (!r.itens.length) { el.innerHTML = `<div class="nj-nota">Nenhum projeto na nuvem ainda. Salve um projeto ${njEsc(cfg.ext)} e ele aparece aqui.</div>`; return; }
    const grupos = {};
    r.itens.forEach(it => (grupos[it.cliente] = grupos[it.cliente] || []).push(it));
    const tira = new RegExp(cfg.ext.replace('.', '\\.') + '$', 'i');
    el.innerHTML = '<div class="nj-tit">No seu Drive</div><div style="max-height:320px;overflow:auto">' +
        Object.keys(grupos).sort((a, b) => (a === 'Sem cliente') - (b === 'Sem cliente') || a.localeCompare(b)).map(c =>
            `<div class="nj-nota" style="margin-top:8px"><b>${njEsc(c)}</b></div>` + grupos[c].map(it =>
                `<div class="nj-lin"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${njEsc(it.name)}">${njEsc(it.name.replace(tira, ''))}
                 <small style="opacity:.6"> · ${njData(it.modifiedTime)}${it.aparelho ? ' · ' + njEsc(it.aparelho) : ''}${it.local ? (it.atualizado ? ' · neste aparelho' : ' · nuvem mais nova') : ''}</small></span>
                 <button class="nj-btn" data-id="${njEsc(it.id)}">Abrir</button></div>`).join('')).join('') + '</div>';
    el.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
        b.disabled = true; b.textContent = 'Baixando...';
        const rr = await api.nuvem_baixar(b.dataset.id);
        if (!rr || !rr.success) { toast('Não baixou: ' + ((rr && rr.error) || '')); b.disabled = false; b.textContent = 'Abrir'; return; }
        if (rr.conflito) toast('Este aparelho tinha mudanças não enviadas: a versão da nuvem abriu como cópia ao lado.');
        fim();
        await cfg.abrir(rr.path);
    });
}

// Pasta no computador (espelho do Drive) e sincronia automática: comum às janelas do Photo, Vetor e Slider.
// <raiz>/KANIVETE Uploads/<Ferramenta>/<cliente>/<AAAA-MM mês>/<projeto>; raiz geral ou só desta ferramenta.
async function nuvemPrefs(el, ferramenta, nome) {
    const api = window.pywebview && window.pywebview.api;
    if (!el || !api || !api.nuvem_config) return;
    const desenhar = c => {
        const propria = !!c.raizes[ferramenta], sc = c.sinc || {};
        const est = sc.andando ? `Sincronizando${sc.atual ? ': ' + njEsc(sc.atual) : '...'}`
            : sc.quando ? `Última sincronia ${new Date(sc.quando * 1000).toLocaleTimeString()}${sc.baixados ? ` · ${sc.baixados} baixado(s)` : ''}${sc.pendentes_conflito ? ` · ${sc.pendentes_conflito} mudou nos dois aparelhos (decide ao abrir)` : ''}${sc.erro ? ' · ' + njEsc(sc.erro) : ''}` : '';
        el.innerHTML = `<div class="nj-tit">Pasta neste computador</div>
            <div class="nj-lin"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${njEsc(c.pastas[ferramenta])}">${njEsc(c.pastas[ferramenta])}</span>
              <button class="nj-btn" data-p="abrir">Abrir</button></div>
            <div class="nj-lin"><span class="nj-nota" style="margin:0">Raiz geral (todas as ferramentas): ${njEsc(c.raiz || c.padrao + ' (padrão)')}</span>
              <button class="nj-btn" data-p="geral">Mudar</button>${c.raiz ? '<button class="nj-btn" data-p="padrao">Padrão</button>' : ''}</div>
            <div class="nj-lin"><span class="nj-nota" style="margin:0">${propria ? 'Só o ' + njEsc(nome) + ' usa outra raiz' : 'O ' + njEsc(nome) + ' usa a raiz geral'}</span>
              <button class="nj-btn" data-p="propria">${propria ? 'Trocar' : 'Separar'}</button>${propria ? '<button class="nj-btn" data-p="usar-geral">Usar a geral</button>' : ''}</div>
            <div class="nj-lin"><label style="flex:1"><input type="checkbox" data-p="auto" ${c.auto ? 'checked' : ''}> Baixar sozinho tudo o que estiver na nuvem (a cada 10 min)</label>
              <button class="nj-btn" data-p="sinc">Sincronizar agora</button></div>
            <div class="nj-nota">Mesma organização do Drive: cliente › mês › arte. ${est}</div>`;
        const on = (k, f) => el.querySelector(`[data-p="${k}"]`)?.addEventListener(k === 'auto' ? 'change' : 'click', f);
        on('abrir', () => api.nuvem_abrir_pasta(ferramenta));
        on('geral', async () => desenhar(await api.nuvem_escolher_pasta(null)));
        on('padrao', async () => desenhar(await api.nuvem_definir_config({ raiz: '' })));
        on('propria', async () => desenhar(await api.nuvem_escolher_pasta(ferramenta)));
        on('usar-geral', async () => desenhar(await api.nuvem_definir_config({ raizes: { [ferramenta]: '' } })));
        on('auto', async ev => desenhar(await api.nuvem_definir_config({ auto: ev.target.checked })));
        on('sinc', async () => { await api.nuvem_sincronizar(); setTimeout(async () => desenhar(await api.nuvem_config()), 800); });
        if (sc.andando) setTimeout(async () => { if (el.isConnected) desenhar(await api.nuvem_config()); }, 2000);
    };
    desenhar(await api.nuvem_config());
}

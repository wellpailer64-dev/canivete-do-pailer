// ─────────────────────────── Projetos na nuvem (Photo) ───────────────────────────
// Arquivo > Projetos na nuvem...: login Google do KANIVETE (cada pessoa com a sua conta, só os arquivos do app) e a lista
// dos projetos no Drive (KANIVETE Uploads/Photo Kanivete/<cliente>/<AAAA-MM mês>). Salvar um .iknv já sobe sozinho;
// abrir confere a versão da nuvem. Python: Functions/nuvem_projetos.py (API nuvem_* em main.py).

const IE_NUVEM = { timer: 0 };

// nomes dos grupos de Amostras (um por cliente, como no Photoshop): ajudam a reconhecer o cliente pelo caminho do arquivo
function ieNuvemGrupos() {
    try { return (iePref('amostrasLista') || []).filter(x => x && x.g && !/^(básicas|basicas|group \d+|grupo \d+)$/i.test(x.g)).map(x => x.g); } catch (e) { return []; }
}
(function () {   // estilo da janela (linhas com botão no tamanho certo)
    if (document.getElementById('ie-nuvem-css')) return;
    const st = document.createElement('style'); st.id = 'ie-nuvem-css';
    st.textContent = '.ie-nuvem-lin{display:flex;align-items:center;gap:8px;margin:4px 0}.ie-nuvem-lin>span{flex:1;min-width:0}.ie-nuvem-lin>.ie-btn{flex:none}';
    document.head.appendChild(st);
})();

function ieNuvemFmtData(iso) {
    try { return new Date(iso).toLocaleString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
}

async function ieNuvemDialogo() {
    const api = ieApi();
    if (!api || !api.nuvem_status) { ieToast(ieT('Atualize o KANIVETE para usar projetos na nuvem')); return; }
    const box = ieEl('ie-modal');
    box.classList.remove('lado', 'livre');
    box.innerHTML = `<div class="ie-dlg ie-nuvem" style="width:560px"><h3>${ieT('Projetos na nuvem')}</h3>
        <div class="ie-dlg-corpo"><div class="ie-nuvem-conta"></div><div class="ie-nuvem-proj"></div><div class="ie-nuvem-lista"></div></div>
        <div class="ie-dlg-rod"><span class="ie-nuvem-fila ie-prop-nota"></span><div class="ie-op-esp"></div><button class="ie-btn" data-r="0">${ieT('Fechar')}</button></div></div>`;
    box.hidden = false;
    ieDlgArrastavel(box.querySelector('.ie-dlg'), box.querySelector('.ie-dlg > h3'), 'dlg:nuvem');
    const fim = () => { clearInterval(IE_NUVEM.timer); document.removeEventListener('keydown', tecla, true); box.hidden = true; box.innerHTML = ''; };
    const tecla = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fim(); } };
    document.addEventListener('keydown', tecla, true);
    box.querySelector('[data-r="0"]').onclick = fim;
    IE_NUVEM.fim = fim;
    let conectadoAntes = null;
    const atualizar = async () => {
        if (box.hidden) return clearInterval(IE_NUVEM.timer);
        const s = await api.nuvem_status();
        ieNuvemConta(box, s);
        const env = s.enviando || {};
        box.querySelector('.ie-nuvem-fila').textContent = env.arquivo ? `${ieT('Enviando')} ${env.arquivo} ${env.pct || 0}%`
            : s.pendentes ? `${s.pendentes} ${ieT('na fila de envio')}${env.erro ? ' · ' + env.erro : ''}` : (env.ultimo || '');
        if (s.conectado !== conectadoAntes) { conectadoAntes = s.conectado; ieNuvemProjetoAtual(box, s); if (s.conectado) ieNuvemLista(box); else box.querySelector('.ie-nuvem-lista').innerHTML = ''; }
    };
    clearInterval(IE_NUVEM.timer);
    IE_NUVEM.timer = setInterval(atualizar, 1500);
    await atualizar();
}

function ieNuvemConta(box, s) {
    const el = box.querySelector('.ie-nuvem-conta');
    if (!el) return;
    const chave = JSON.stringify([s.conectado, s.email, s.entrando, s.mensagem, s.erro]);
    if (el.dataset.k === chave) return;
    el.dataset.k = chave;
    const msg = s.mensagem ? `<div class="ie-prop-nota" style="${s.erro ? 'color:#e66' : ''}">${ieEsc(s.mensagem)}</div>` : '';
    if (s.conectado) {
        el.innerHTML = `<div class="ie-nuvem-lin"><span>${ieT('Conta')}: <b>${ieEsc(s.email || ieT('conectada'))}</b></span><button class="ie-btn" data-a="sair">${ieT('Sair')}</button></div>
            <div class="ie-prop-nota">${ieT('Salvar um projeto .iknv sobe sozinho para o seu Drive em KANIVETE Uploads › Photo Kanivete › cliente › mês. Mesma conta em outro aparelho = mesmos projetos.')}</div><div class="nj-prefs"></div>`;
        if (typeof nuvemPrefs === 'function') nuvemPrefs(el.querySelector('.nj-prefs'), 'photo', 'Photo Kanivete');
    } else if (s.entrando) {
        el.innerHTML = `<div class="ie-nuvem-lin"><span>${ieT('Conclua o login no navegador...')}</span><button class="ie-btn" data-a="cancelar">${ieT('Cancelar')}</button></div>`;
    } else {
        el.innerHTML = `<div class="ie-prop-nota">${ieT('Entre com a sua conta Google para guardar os projetos no seu Drive e abrir em qualquer aparelho. O KANIVETE só vê os arquivos que ele mesmo criar lá.')}</div>
            <div class="ie-nuvem-lin"><span></span><button class="ie-btn ie-btn-primario" data-a="entrar">${ieT('Entrar com Google')}</button></div>`;
    }
    if (!s.entrando) el.insertAdjacentHTML('beforeend', msg);
    const api = ieApi();
    el.querySelector('[data-a="entrar"]')?.addEventListener('click', () => api.nuvem_entrar());
    el.querySelector('[data-a="cancelar"]')?.addEventListener('click', () => api.nuvem_cancelar());
    el.querySelector('[data-a="sair"]')?.addEventListener('click', async () => {
        if (!confirm(ieT('Desconectar a conta Google? Os projetos continuam no computador e no Drive.'))) return;
        await api.nuvem_sair();
    });
}

async function ieNuvemProjetoAtual(box, s) {
    const el = box.querySelector('.ie-nuvem-proj');
    const doc = IE.doc;
    if (!el) return;
    if (!s.conectado || !doc || !/\.iknv$/i.test(doc.path || '')) { el.innerHTML = ''; return; }
    const api = ieApi();
    const r = await api.nuvem_cliente(doc.path, ieNuvemGrupos());
    const lista = (r.clientes || []).map(c => `<option value="${ieEsc(c)}">`).join('');
    el.innerHTML = `<div class="ie-dlg-tit">${ieT('Este projeto')}: ${ieEsc(doc.nome || '')}</div>
        <div class="ie-nuvem-lin"><span style="flex:none">${ieT('Cliente')}</span><input type="text" list="ie-nuvem-clientes" class="ie-nuvem-cli" value="${ieEsc(r.cliente === 'Sem cliente' ? '' : r.cliente)}" placeholder="${ieT('Sem cliente')}" style="flex:1">
        <datalist id="ie-nuvem-clientes">${lista}</datalist><button class="ie-btn" data-a="cli">${ieT('Salvar e enviar')}</button></div>`;
    const inp = el.querySelector('.ie-nuvem-cli');
    inp.addEventListener('keydown', ev => ev.stopPropagation());
    el.querySelector('[data-a="cli"]').onclick = async () => {
        const rr = await api.nuvem_definir_cliente(doc.path, inp.value.trim());
        ieToast(`${ieT('Cliente')}: ${rr.cliente}`);
    };
}

async function ieNuvemLista(box) {
    const el = box.querySelector('.ie-nuvem-lista');
    if (!el) return;
    el.innerHTML = `<div class="ie-prop-nota">${ieT('Carregando projetos da nuvem...')}</div>`;
    const r = await ieApi().nuvem_listar('photo');
    if (!r || !r.success) { el.innerHTML = `<div class="ie-prop-nota" style="color:#e66">${ieEsc((r && r.error) || ieT('Não deu para listar'))}</div>`; return; }
    if (!r.itens.length) { el.innerHTML = `<div class="ie-prop-nota">${ieT('Nenhum projeto na nuvem ainda. Salve um projeto .iknv e ele aparece aqui.')}</div>`; return; }
    const grupos = {};
    r.itens.forEach(it => (grupos[it.cliente] = grupos[it.cliente] || []).push(it));
    el.innerHTML = `<div class="ie-dlg-tit">${ieT('No seu Drive')}</div><div class="ie-nuvem-itens" style="max-height:320px;overflow:auto">` +
        Object.keys(grupos).sort((a, b) => (a === 'Sem cliente') - (b === 'Sem cliente') || a.localeCompare(b)).map(c =>
            `<div class="ie-prop-nota" style="margin-top:6px"><b>${ieEsc(c)}</b></div>` + grupos[c].map(it =>
                `<div class="ie-nuvem-lin"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${ieEsc(it.name)}">${ieEsc(it.name.replace(/\.iknv$/i, ''))}
                 <small style="opacity:.6"> · ${ieNuvemFmtData(it.modifiedTime)}${it.aparelho ? ' · ' + ieEsc(it.aparelho) : ''}${it.local ? (it.atualizado ? ' · ' + ieT('neste aparelho') : ' · ' + ieT('nuvem mais nova')) : ''}</small></span>
                 <button class="ie-btn" data-id="${ieEsc(it.id)}">${ieT('Abrir')}</button></div>`).join('')).join('') + '</div>';
    el.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
        b.disabled = true; b.textContent = ieT('Baixando...');
        const rr = await ieApi().nuvem_baixar(b.dataset.id);
        if (!rr || !rr.success) { ieToast(`${ieT('Não baixou')}: ${(rr && rr.error) || ''}`); b.disabled = false; b.textContent = ieT('Abrir'); return; }
        if (rr.conflito) ieToast(ieT('Este aparelho tinha mudanças não enviadas: a versão da nuvem abriu como cópia ao lado.'));
        IE_NUVEM.fim && IE_NUVEM.fim();
        await ieAbrirArquivo(rr.path);
    });
}

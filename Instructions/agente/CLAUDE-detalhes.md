# KANIVETE (antes Canivete do Pailer) — notas para o Claude

## Abas de projeto do Vídeo Kanivete (2026-11-25)
- `frontend/js/editor-abas-projeto.js`: só a aba ativa carrega players e cache; as demais mantêm JSON independente e desfazer/refazer. Render, preparação da fila, abertura e salvamento bloqueiam trocas concorrentes. A saída avisa sobre abas alteradas; não há restauração automática da sessão.
- Agentes: `veApLista()`, `await veApAtivar(id)`, `await veApAtivarPorNome(nome)`; abrir arquivo já aberto reutiliza a aba. Guia: `guia-edicao.md`, seção 0.1.
- `main.py:ve_projeto_suspender` cancela preparações; eventos de vídeo carregam caminho e geração para impedir respostas antigas de afetar a nova aba. Regressão: `py -3.13 testes/teste_abas_projeto.py`, app de teste vazio na porta 9333; dois vídeos e áudio reais, desfazer, falha de abertura e bloqueios.

## Abrir projeto e limpar node órfão (2026-11-26)
`kanivete.py projeto "<.vknv>"` e `kanivete.py limpar [ver]` (plugin kanicode, `plugins/kanivete/kanivete.py`). Regras e armadilhas em `ferramentas-repetitivas.md` ("Abrir projeto no Kanivete"). Sucesso = `VE.projectPath` igual; órfão = node playwright sem pai vivo; nunca tocar em node com pai vivo.

## Nome e extensões
- Nome visível: **KANIVETE** (janela, splash, marca, textos, release). Identificadores internos continuam
  `CaniveteDoPailer` (exe, zip do release, `%APPDATA%\CaniveteDoPailer`, mutex, `CANIVETE_*`): o updater instalado nos
  amigos procura esses nomes; trocar exige uma migração planejada.
- Nomes visíveis: **Vídeo Kanivete** (Vd, lilás; antes "Editor Kanivete"), **Photo Kanivete** (Pk, azul), **Vetor
  Kanivete** (Vk, laranja), **Sound Kanivete** (Sk, azul clarinho), **Lux Kanivete** (Lk, magenta), **Kanivete Encoder**
  (Ke, roxo forte), **Slider Kanivete** (Sd, verde-água; `.dknv`), **Ata Kanivete** (At, verde #1FA971; Beta), **KaniBoard** (Kb, amarelo #FFC933). Cores em `.al-*` (`frontend/css/app.css`, `som.css`). A cor de
  destaque do app (`--primary`) vira a da marca na aba aberta (`html[data-ferramenta]`, app.css; canvas: `veAcc()` em app.js);
  laranja só na Home e nas ferramentas sem marca. Nada de `#D4814A` fixo: use `var(--primary)`/`veAcc()`. No código continuam editor de vídeo (`editor*.js`,
  `video-cutter`, "Pocket Editor" nos comentários) e editor de imagem (`imagem-*.js`).
- Home (2026-10-16): banners deslizantes no topo, um por ferramenta, troca a cada 4 s (`frontend/js/home-banners.js`,
  `HB_ITENS` com título/subtítulo/corpo; artes `frontend/img/home/banner-<id>.webp` geradas no Z-Image local por
  `D:/Kanivete/Testes/scripts/gerar_banners.py`); trilho embaixo com ícone, nome e info; "Peça à Kani" fixa embaixo no
  centro; aviso de versão nova em cima do "Pergunte à Kani". Ferramenta nova com marca = item novo em `HB_ITENS` + arte.
- Lobbys padronizados (2026-10-16, `frontend/js/lobby.js`): toda ferramenta com projeto abre num lobby no padrão do Vídeo
  (cartão com arte + logo + Novo/Abrir, seções de modelos/abertos/recentes, Recuperar) sobre o vídeo do Início sem cor
  tingido na cor dela (`KL_LOBBYS`). Photo/Vetor reaproveitam `#ie-inicio`/`#vk-inicio` (mesmos ids); Lux monta `#lux-inicio`
  em lux.js (fechar a cena volta ao lobby, "Continuar" reabre). `video/home-bg.webm` já é sem cor (trocou o vídeo: subir o `?v=`).
  Fundo de cada lobby = `video/lobby-<id>.webm`, o mesmo vídeo já tingido (ffmpeg `format=gbrp,colorchannelmixer=` cinza × cor
  da ferramenta, 12 qps; nada de mix-blend-mode por quadro). Camada do lobby 21: abaixo dos modais (.ie-modal 25) e menus
  (.ie-pop 30) — `testes/teste_lobby_camadas.py`.
- Leveza com o app parado (2026-10-16, `D:/Kanivete/Testes/scripts/varredura.py` e `exp_cpu.py` medem por ferramenta):
  nada de `backdrop-filter` por cima de vídeo, nem animar `width`/`box-shadow` em loop (use transform/opacity); vídeos de
  fundo a 12 qps e pausados quando cobertos ou com o app minimizado; medidores 1×/s sem transição. Home 25% → ~6% de um núcleo.
- Ícone de cada arquivo de projeto = o logo da ferramenta (`identidade/arquivos/<sigla>.ico`, gerado por
  `py -3.13 tools/icones_arquivos.py`; registro por extensão em `Functions/projeto.py` `_TIPOS`). Mudou cor/sigla: rodar de novo.
- Ferramenta separada = aba e página próprias (`#page-<id>` com `ve-page`), sem abrir outra por trás; o `switchTool` chama
  `luxAoTrocar`/`keAoTrocar` para pausar/devolver ao sair da aba. Receita: Lux (tomada `V3`) e Ke (abaixo).
- Projetos: `.vknv` = editor de vídeo (os `.vcnvt` antigos abrem; Ctrl+S grava um `.vknv` ao lado),
  `.iknv` = editor de imagem (zip com documento.json + PNGs; `Functions/editor_imagem.py`). Associação no Windows
  (HKCU) em `Functions/projeto.py`; duplo clique roteado por `abrirProjetoExterno` (frontend/js/app.js).

## Peça de cliente (card do Pandalab): comece aqui
`Instructions/agente/fluxo-peca-cliente.md` (baixar → preset → `tools/peca.py` → salvar e deixar aberto para aprovar; app sempre visível; carrossel com guias e fatias à vista). Fichas: `Instructions/agente/clientes/<cliente>.md`.

## Mapa geral (comece por aqui)
`Instructions/MAPA.md` (ferramentas → arquivos, API, comandos VKN/KNV, testes, guias, pontes, onde ficam dados e
caches); versão do Jr: `Instructions/mapa.json`. A busca `--busca` lê esse índice sem gravar arquivos; se ele ainda
não existir, rode `py -3.13 tools/mapa_geral.py`. Depois de criar ferramenta, comando ou teste, rode esse comando para
regenerar os dois mapas.

## Trabalhar barato (economia de tokens — usar SEMPRE)
- Editar código: `py -3.13 tools/patch.py mudancas.patch` (blocos `@@ arquivo` / `<<<` velho `===` novo `>>>`; confere âncora
  única, tudo ou nada, checa sintaxe e desfaz se quebrar). Nada de heredoc com Python inline para editar.
- Achar onde mexer: `py -3.13 tools/mapa_codigo.py vetor|imagem|editor --busca termo` (comandos/funções:linha) antes de grep/ler arquivo.
- Pasta de cliente (rascunho PDF, áudios, vídeos de tela): `py -3.13 tools/briefing.py "<pasta>"` → briefing.md + folhas
  (fala junto do quadro onde ele aponta); imagens: `tools/imgprep.py` (ampliar/recortar/tapar/folha). Carrossel no app
  aberto do Pailer: `tools/knv.py peca.html --usuario --nome X` (não fecha nada). Guia: plano-cena.md › "Carrossel de cliente".
- Aplicar mudança no app aberto, SEM recarregar (projeto, janelas soltas e Ctrl+Z ficam): `py -3.13 tools/aplicar.py
  frontend/js/x.js [y.css] [--py] [--porta 9222]` — rodar depois de CADA mudança no app do usuário. Troca só as funções
  que MUDARAM; constante que já existe e função envolvida por outro arquivo (`nome = function` num bloco de outro .js, ex.
  veOpenExport pelo Encoder) não mudam (avisa: aí só reabrindo). Trocar uma envolvida apagava o envoltório. `tools/recarregar.py` recarrega a página inteira: só no app
  de teste (recusa com projeto aberto). Python (--py) e main.py: só rodando pelo código ou no próximo build.
- Testes: o Jr roda (`tools/worker/codigo.py` com `testes: ["teste:vetor"]`) e devolve só o que falhou.
- Vetor: `VKN.curto = true` (respostas só com id/caminho), `VKN.revisar()` antes de abrir qualquer imagem, e páginas em
  HTML/CSS com `VKN.cena` / `py -3.13 tools/vk_cena.py pagina.html --marca marca.json --prancheta X [--nova 320x180] --png p.png --revisar`.
  Marcas prontas (kit .aknv com símbolos + marca.json) em `D:\Kanivete\Biblioteca\marcas\`; modelos de página em
  `D:\Kanivete\Biblioteca\modelos\manual\`. Imagem só no fim, em folha de contato reduzida.

## Testar a interface: use o modo agente (não monte teste no navegador)
O app expõe o painel real via Chrome DevTools Protocol, com a API pywebview de verdade:

```
dist\CaniveteDoPailer\CaniveteDoPailer.exe --agente     # CDP em http://127.0.0.1:9222
python main.py --agente                                  # pelo código
```

Conecte por CDP (ex.: Playwright `connect_over_cdp`), rode JS na página (`veSeek`, `VE.clips`...),
clique e tire print. Detalhes e segurança em `Instructions/modo-agente.md`.
Fechar o app aberto do usuário (para trocar o exe ou relançar com `--agente`) exige o ok dele antes.
App de teste (porta 9333) com preferências e temporários próprios, **no disco D** (o C enche e deixa o sistema lento;
testes, cache, modelos e saídas nunca no C): `APPDATA=D:\Kanivete\Testes\appdata TEMP=D:\Kanivete\Testes\tmp
TMP=D:\Kanivete\Testes\tmp LOCALAPPDATA=D:\Kanivete\Testes\localappdata python main.py --agente=9333`; rode os testes
(`testes/*.py`) com o mesmo TEMP/TMP/LOCALAPPDATA (o cache de mídia vai para %LOCALAPPDATA%).
Scripts e prints de teste avulsos em `D:\Kanivete\Testes\scripts`.

Play do Pocket Editor: `python testes/teste_play.py "<projeto.vknv>" [--segundos 20] [--inicio 0]` (app em
`--agente=9333`) mede agulha voltando, buscas, esperas, quadros perdidos e travadas; sai com 1 se passar dos limites.
Rodar antes de release quando mexer em reprodução, áudio ou prévias.

Exportação × prévia: `python testes/teste_export.py [--casos grade,camadas,...] [--4k]` abre o app sozinho (porta 9333),
monta cada caso numa timeline nova com material gerado, exporta e compara quadro a quadro com o monitor (contagem de
quadros, quadro preto só na exportação, diferença de imagem > 10, duração do som); sai com 1 se reprovar e guarda os
pares em `%TEMP%/canivete_teste_export/saida`. Rodar antes de release quando mexer em exportação, camadas, efeitos,
transições, cor ou AutoFrame. Caso novo para bug novo: acrescente em `CASOS` e confira que reprova sem a correção.

Exportar com fila de render (como o Media Encoder), num painel só: `frontend/js/editor-fila.js` — configurações à
esquerda, fila à direita (cada item congela a timeline ao entrar e tem as SUAS configurações: clicar no item carrega no
formulário e o que mudar vale para ele), "Adicionar à fila", "Todas as timelines", ▶ Renderizar fila em ordem enquanto
se edita. Botão Fila no cabeçalho abre o mesmo painel. API `VEFILA_API`. Teste: `py -3.13 testes/teste_fila.py` (porta 9334).

**Kanivete Encoder (Ke) — comece pelo mapa `Instructions/agente/mapa-kanivete-encoder.md`** (caminho do export,
arquivos, armadilhas medidas, resultados, testes, pendências). Janela própria do export feita (`editor-encoder.js`: logo Ke, solta, minimiza, lembra posição).
**Aba própria** (barra lateral › Kanivete Encoder, `keAoTrocar`): a mesma janela encaixa em `#ke-casa` sem abrir o Vídeo;
sem projeto mostra fila/andamento/monitor; sair da aba devolve a janela ao Vídeo (fechada; barrinha se rodando). Pôr na
fila continua no Vídeo (Ctrl+M). Teste: `py -3.13 testes/teste_ke_aba.py` (porta 9333).
**Media Encoder** (2026-10-16, `frontend/js/ke-arquivos.js` + `Functions/ke_arquivos.py`): a fila aceita itens `tipo`
"arquivo" (arrastar na aba do Ke ou "+ Arquivos"; predefinição por item: MP4 H.264 máx/1080p/720p, H.265, ProRes, MP3,
WAV; NVENC quando houver) e "lux" (Render › "→ fila do Ke": `ve3dEstudioVideoSpec` congela todos os quadros; o Blender
roda na vez do item) e "som" (Sound › Exportar › "→ fila do Ke": `skParaKe` congela o projeto e as chamadas do
`sk_exportar`, uma por stem). Mesmo canal `veOnExport`/`_ve_export_stop`: andamento, Parar, Drive e Fran iguais. API `KE_API`.
Teste: `py -3.13 testes/teste_ke_media.py [--sem-lux] [--sem-som]`. Parar (`veFilaParar` → `ke_parar`) encerra também o
Blender (`blender_render.cancelar_video`) e o ffmpeg da mixagem (`sound_kanivete.cancelar_export`), sem deixar arquivo pela
metade (teste `testes/teste_ke_parar.py`). Falta: pastas arrastadas no Ke.
Atalhos: Ctrl+M = pôr na fila + abrir; Ctrl+Shift+M = pôr na fila sem abrir (aviso, som, barrinha); NENHUM começa a
renderizar: o início é sempre o ▶ Renderizar (pedido do Pailer); marcador anterior = Alt+Shift+M. Voz da Fran no fim
(`veKeVoz`: pronto / drive / falhou / drivefalhou, `frontend/audio/ke/*.mp3`, fontes em `D:/Kanivete/Testes/ke_voz`); com
Drive ela fala só no fim do envio. App de teste (APPDATA em kanivete_testes ou CANIVETE_TESTE=1): só sinal curto ok/erro. Janela: "Renderizando agora" com miniatura do quadro (o ffmpeg grava
`ke_quadro.jpg` 1×/s: `video_cutter.saida_miniatura`), velocidade, selo placa/CPU e monitor ao vivo de CPU/RAM/placa
(`Functions/encoder_monitor.py`, API `ve_encoder_estado`). Painel Desempenho no editor (o mesmo monitor, encaixável): `frontend/js/editor-desempenho.js`.
Export otimizado (rodada 1, 2026-10-08: reels reais de 3,6× → 1,26× a duração; bancada em `D:/Kanivete/Testes/encoder`); medições e pendências em `Instructions/agente/plano-kanivete-encoder.md`.
**Modo placa** (rodada 3): a timeline montada inteira na GPU (Vulkan + libplacebo) — `Functions/export_placa.py`, chamado
pelo `exportar_video` com a placa ligada; o que não suporta (`motivo()`) ou falha cai na CPU. Depoimentos de 98 s: 264 s → 96 s.
Testar: `py -3.13 testes/teste_export.py --placa`. Armadilhas (disable_linear, settb, `ot`) no plano §8.
Rodada 4 (plano §11): Chroma Key, Aberração, Desfoque e opacidade de ajuste em shader do libplacebo; o resto desce só
naquela camada (híbrido); sem caber na placa, exporta em blocos. iPhone HLG + Dolby Vision lido como a prévia (`_marca_cor`).
Respeite o seu voto: 892 s → 205 s. Blocos no teste: `CANIVETE_PLACA_BLOCOS=1 CANIVETE_BLOCO_SEG=1 ... --placa`.
**Taxa da timeline CRAVADA** (`video_cutter.taxa_timeline`, `probe()["fps_timeline"]`): nunca a média de vídeo de celular.
Rodada 7 (qualidade, 2026-10-12, plano "Rodada 7"): placa em 10/16 bits por dentro (escuro sem blocos), Brilho em Tela
(claros sem estourar), H.265 10 bits pela placa, "sem áudio" na taxa da timeline. Bancada: `D:/Kanivete/Testes/qualidade`.
Rodada 8 (plano §8.1–8.5): fade de clipe, os 12 modos de mesclagem, desfoque animado, transições de sobreposição e
Chroma Key com Luz e Cor/opacidade agora na placa (shaders do libplacebo; parâmetros por quadro em trechos retos ou textura).
Ondulação na placa (2026-10-15, plano §8.6): shader por onda com margem transparente (`_onda_passos`) em vídeo, imagem/texto
(e a sombra) e camada de ajuste; giro de vídeo e de imagem com onda também na placa (`_giro_passos`); teste
`teste_export.py --casos onda,ondavideo,ondatexto,ondavideo2,ondagiro --placa`.

**Autozoom** (2026-10-18, painel Animação › Autozoom): zooms de ênfase pela fala (blocos/nota da Legenda Premium + ênfase
da voz + rosto YuNet) em camadas de ajuste pink com o efeito "zoom" (curva igual na prévia e no `perspective` da
exportação; placa = shader `export_placa._shader_zoom`, desce só junto de efeito que desce). `frontend/js/editor-autozoom.js`, `Functions/autozoom.py`; guia `Instructions/agente/autozoom.md`;
teste `py -3.13 testes/teste_autozoom.py`.

**Equalizador paramétrico** (2026-10-18): efeito `peq` (clipe e Rack da trilha), painel com curva/pontos/espectro/presets,
biquads iguais na prévia e no ffmpeg — `frontend/js/editor-peq.js`, `Instructions/agente/equalizador.md`.

**Plugins** (2026-10-18): VST3 por carregador PRÓPRIO (`Functions/vst3.py`, ctypes, sem GPL), sempre em processo à parte
(`--vst3 varrer|janela|encaixar|servir|processar`); Janela › Plugins › abre o plugin num PAINEL encaixável; Rack de efeitos da
trilha (Mixer) › Plugins VST3: um processo por espaço, prévia por HTTP local à frente da agulha, exportação `_pre_vst`. Plano (packs Mister Horse/Motion
Bro, formato próprio, OFX) e pendências: `Instructions/agente/plugins.md`. Arquivar plugin (⌫, some do menu/Rack).
**Plugins de imagem OpenFX** (2026-10-19): hospedeiro próprio `Functions/ofx.py` (`--ofx varrer|descrever|render`), bloco
"Plugins OFX" no painel Efeitos (`frontend/js/editor-ofx.js`); etapas 1–2 feitas (listar/arquivar; aplicar com os ajustes
nos Controles de efeito, tipo `ofx:<id>`); prévia e exportação = etapas 3–4. VST3 também em `<raiz_dados>/Plugins VST3`.

**Legendas em 3 modos** (2026-10-18, painel Texto › Legendas): Clássica, Dinâmica (destaque da palavra falada) e
**Premium** — blocos curtos montados como título com duas fontes (dupla), papéis por palavra (ligação/base/destaque),
entrada palavra a palavra, Kani refina o destaque, efeitos sonoros do Soundboard pelo movimento/assunto (`lpSfx`);
margens de segurança no Programa (`veSegToggle`). `frontend/js/editor-legenda-premium.js` (`veLp*`), fontes OFL
em `frontend/fonts/premium` ("KPR Fxx", fontsdir do libass), `_ass_premium` em video_cutter.py. Guia, armadilha das
métricas (win × hhea) e pendências: `Instructions/agente/legenda-criativa.md`. Teste: `teste_export.py --casos premium`.

Mixer de trilhas de áudio (Audio Track Mixer do Premiere): `frontend/js/editor-mixer.js` (aba junto dos Controles de
efeito): pan, M/S (S também no cabeçalho da trilha), fader −∞..+15 dB na escala do Premiere, medidor L/R por trilha e o Mix.
Estado em `VE_TRK.a[k]` {vol, pan, mute, solo} e `VE.master.vol`; som pelo efeito interno `trk` (editor.js `veTrkAfx`,
prévia `veAudioFxProcess`, export `_filtros_afx`); Mix depois do Hard Limiter do Master (`veMasterLim().fim`). Premiere
ida e volta (`premiere.py _mixer_trilha`, `premiere_xml.py`). API `VEMIX_API`. Teste: `py -3.13 testes/teste_mixer.py`.
Rack de efeitos por trilha (5 espaços, na SOMA da trilha) e os 53 efeitos de áudio do Premiere (`editor-afx-pr.js`,
`Functions/efeitos_pr.py`, valores 0..1 do Premiere = ida e volta sem perda; 20 com som calibrado no Premiere).
**Ponte com o Premiere instalado (plugin UXP "Kanivete Ponte", `tools/ponte_premiere.py`): `Instructions/agente/ponte-premiere.md`**
— testes SÓ na cópia em D:\Kanivete\Testes (o projeto ativo do Premiere é o do Pailer).

Timeline como a do Premiere (2026-10-11): ímã, seleção vinculada, marcador e chave inglesa (Configurações da timeline) no
topo da coluna das trilhas; **alvo de trilha** (rótulo V1/A1 azul = alvo; clique tira, Shift+clique todas do tipo; `semAlvo`
em `VE_TRK`): Ctrl+K corta só as trilhas-alvo (Ctrl+Shift+K todas), ↑/↓ e Q/W usam os cortes delas, colar vai para a
trilha-alvo mais baixa, Alt+D seleciona o clipe na agulha. **Caneta** (P sem clipe selecionado; com clipe, P abre a Posição
como no After): linha de opacidade (`c.k.op`) e de VOLUME (`c.k.vol` em dB, linear em dB: prévia `veAudioVk`, exportação
`_expr_vol_kf`) no clipe — `frontend/js/editor-caneta.js`. Menu de efeitos do Mixer em categorias do Premiere com
submenu (`VE_MIX_CATS`). Teste: `py -3.13 testes/teste_timeline_pr.py` (porta 9337).
**Remix de música** (Remix tool do Premiere): ferramenta Remix (Shift+R) — arrastar a ponta direita da música estica/encurta
a música inteira (começo e final de verdade, saltos entre compassos parecidos): `frontend/js/editor-remix.js` +
`Functions/remix.py` (librosa); guia em `Instructions/sound-kanivete.md` › Pendências › REMIX. Teste: `testes/teste_remix.py`.

**Painel Pessoas** (rostos do projeto, 2026-10-14): `frontend/js/editor-pessoas.js` + `Functions/busca_rosto.py` (YuNet +
SFace 37 MB, Apache-2.0). Analisa em segundo plano SÓ quadros-chave, ffmpeg em prioridade ociosa com 1 thread, 1 núcleo do
OpenCV, folga entre quadros, nada na placa; PAUSA no play/export/preparo/Comp/motion (`ve_ps_pausar`). Agrupa em perfis (foto
de frente, nome no projeto `VE.pessoas = [{nome, c}]`), abrir o perfil = todas as cenas; "Quem é?" por foto ou quadro do
monitor. Índice por arquivo em `<cache>/Canivete Render Cache/rostos/`. API `VEPS_API` (`buscar(caminho)` para o agente).
Bancada: `D:/Kanivete/Testes/rosto` (mesma pessoa 0,43–0,89; outras ≤ 0,30); testes `D:/Kanivete/Testes/scripts/teste_pessoas*.py`.
Usar SEMPRE antes de pôr GC: confirmar que o rosto da cena é da pessoa do nome.

**MOGRT** (2026-10-20, etapas 1–2): `.mogrt` do After vira Comp editável — `Functions/mogrt.py` (lê o .aep com py-aep, MIT:
camadas, quadros-chave com a Bézier do After, mãe, fosco, Comp ao contrário espelhada) + `frontend/js/editor-mogrt.js`
(monta; Gráficos essenciais por faixa via variação da Comp; plano rápido: mãe parada/fosco retangular viram transformar e
Cortar animado, `_corte_animado` no ffmpeg). Guia e pendências: `Instructions/agente/mogrt.md`. Teste:
`teste_export.py --casos mogrt` (usa `D:/Kanivete/Testes/mogrt/lower.mogrt`).

**Estabilizador** (Warp Stabilizer, 2026-10-23): efeito Distorcer › Estabilizador; o vigia troca o clipe por uma cópia
estabilizada oculta (`frontend/js/editor-estab.js` + `Functions/estabilizador.py`, L1 + zoom exato; 3–5× menos tremor que o
vidstab com menos corte); teste `py -3.13 testes/teste_estab.py`. Guia, medidas e pendências (rolling shutter, fundo sem pessoas) (e a lista de prioridades para ficar profissional: bateria de
projetos reais, tracker, MOGRT, rampas de velocidade, multicâmera): `Instructions/agente/plano-estabilizador.md`.

**Rastreador de movimento** (Tracker do After, 2026-10-23): botão direito no clipe › Rastrear movimento…; caixa no monitor,
◀◀/▶▶, "Aplicar a" Nulo/clipe (quadros-chave); erro < 0,5 px. `frontend/js/editor-rastro.js` + `Functions/rastreador.py`;
guia e pendências (planar/corner pin, subpixel no export) `Instructions/agente/rastreador.md`; teste `py -3.13 testes/teste_rastro.py`.

**Trocar o quadro da timeline sem nada sair do lugar** (2026-10-24): Configurações da sequência › "Adaptar o conteúdo ao
novo tamanho" (`veSeqReescalar`, editor.js) e render 2K/4K maior que a timeline Full HD (`veExportNoQuadro`: reescala só
no preparo e volta). Guia `Instructions/editor-video.md` › Configurações da sequência; teste `py -3.13 testes/teste_seq_escala.py`.

Atributos de vários clipes (como no Premiere): `frontend/js/editor-atributos.js` — botão direito → "Remover atributos…"
(efeitos de vídeo/áudio, movimento, opacidade, mesclagem, volume, transições, com caixinhas; vale para a seleção) e ajuste
em grupo (mexer num efeito com vários selecionados leva o valor ao mesmo efeito de todos). Teste: `testes/teste_atributos.py`.

Teste de 4K (estresse: material pesado, camadas, 10-bit, export, memória): plano e resultados em
`Instructions/agente/teste-4k.md` — rodada 1 feita (2026-10-01), pendências no fim do arquivo.

## Slider Kanivete (Sd, verde-água) — apresentações 16:9
PowerPoint moderno para as palestras do cliente: `Instructions/slider-kanivete.md` (modelo, API, exportar, armadilhas,
pendências). `frontend/js/slider.js` (núcleo + comandos `SDK.cmd`), `slider-ui.js` (interface), `slider-show.js`
(apresentação), `css/slider.css`, `Functions/slider_kanivete.py` (.dknv, PDF/PNG/MP4/PPTX editável, importar PPTX).
Agente: `SDK.cmd('modelo', {tema})`, `SDK.cena(html, {novo: true})` por slide; ler BARATO com `SDK.texto()` → `SDK.revisar()` →
`SDK.folha({caminho})` (ou `py -3.13 tools/sd.py texto|revisar|folha|cmd|lote|cena|js`, no app aberto, não fecha nada);
`SDK.lote([...])` = um Ctrl+Z. Gráficos (`slider-grafico.js`, 14 modelos, CSV, PPTX nativo), paletas de cliente iguais às do
Photo/Photoshop (`slider-cores.js`, .ase), animações/transições com prévia na mesa. Janela sem margem (padding 10 px como o Photo).
PowerPoint com animações/transições/vídeo automático (`Functions/slider_pptx.py`, ida e volta), PDF pesquisável/leve, importar
PDF em camadas, MP4 com animação e vídeo dentro, Kani criando a palestra (`slider_kani.py`, `slider-kani.js`).
**Apresentação para qualquer aparelho** (2026-10-17): Exportar › `.html` único com o reprodutor (`frontend/slider-player/player.html`,
`slider-html.js`, `Functions/slider_html.py`; mídias e fontes dentro, celular com toque); guia › "Apresentação para qualquer aparelho".
Testes: `py -3.13 testes/teste_slider.py`, `teste_slider_html.py`, `teste_slider_extra.py` (atalhos com teclado de verdade) e `teste_slider_arquivos.py
[--kani]` (arquivos abertos no LibreOffice de `D:/Kanivete/Testes/libreoffice`) — porta 9333.

## Ata Kanivete (At, verde; Beta) — reunião do Google Meet vira ATA
Chrome à parte (perfil próprio, login uma vez) com a captura injetada por CDP (`frontend/ata/captura.js`: microfone e
áudios recebidos em Opus, ~10 MB/h; legendas e participantes) → Parakeet (VAD de reunião, trechos ≤ 12 s) → vozes
separadas no sherpa-onnx (limiar 0,5; renomear = juntar) → Kani escreve a ATA (em blocos se for longa) → PDF (PyMuPDF
Story). `Functions/ata_kanivete.py`, `frontend/js/ata.js`, `css/ata.css`, API `ATA_API`. O Meet NÃO manda áudio por pessoa.
Guia, medições, armadilhas e pendências (falta teste em call real com várias pessoas): `Instructions/agente/ata-kanivete.md`.

## Plugins pessoais (Pandalab)
**KaniCode é software INDEPENDENTE** (2026-10-28, repo privado github.com/wellpailer64-dev/KaniCode; pasta `D:\Kanivete\Plugins\kanicode`,
fora deste git e sem `kanivete.json`): ele comanda o KANIVETE pelo plugin `kanicode/plugins/kanivete` (`kanivete.py estado|apis|js|abrir|mapa|guia`).
Plugins do KaniCode = `kanicode.json` (Configurações › Plugins; lobo Plugins no cérebro).
Ferramentas só do Pailer em `D:\Kanivete\Plugins\<id>\kanivete.json` (junção para `DESENVOLVIMENTOS EM PYTHON\PLUGGINS KANIVETE`,
repositório próprio github.com/wellpailer64-dev/Pluggins-Kanivete; segredos no `.gitignore` de lá), fora do git do app (carregador `Functions/plugins_pessoais.py`,
`frontend/js/plugins-pessoais.js`; guia `Instructions/agente/plugins.md` › Plugins pessoais). **Pandalab**: demandas do
Laboratório Panda → `py -3.13 D:\Kanivete\Plugins\pandalab\panda.py demandas --status abertas` / `demanda <id8>` /
`baixar <id8>` (pasta certa do cliente pelo `mapa_clientes.json`); volta: `status <id> --status in_progress --sim`, `comentar <id> --descricao ".." --sim`, entrega: `entregar <id> [--pasta P] --sim` (Drive + entrega + fecha o card, como o site; Site/LP, IDV e card com áudio só pelo site). Entrega sem card: criar o card (`criar "Título" --cliente X --tipo carrossel --sim`) e entregar, liberado pelo Pailer; outras mudanças em card real: confirmar com ele; teste = card "[TESTE] …" cliente PandaLab.
Segurança do sistema Pandalab (tabelas abertas sem login): `01 - PANDA LAB/00 - Sistema Pandalab/SEGURANCA-PLANO.md`.
**KaniBrowser** (`D:\Kanivete\Plugins\kanibrowser`): Chrome do Kanivete por canal privado (pipe, sem porta), logins
guardados; `kb.py imagens|baixar --demanda ID8|texto|foto` vai PRIMEIRO ao navegador embutido do KaniCode (painel 🌐,
ao vivo, brilho verde-limão enquanto a Kani mexe); KANIVETE em modo agente só sem o KaniCode aberto. Postar/enviar/clicar em site de
terceiros só com o ok do Pailer.

## Tela da 1ª instalação
`first_run.py` abre `frontend/instalar.html` (+ `js/instalar.js`) numa janela do pywebview: o carrossel da Home
(`home-banners.js`), barra na identidade do KANIVETE e música opcional (`frontend/audio/instalador/musica.ogg`; sem o arquivo,
o botão some). `DOWNLOADS` em ordem de tamanho (`mb`): leves primeiro, Whisper Medium por último; CLIP/Flan sem os formatos
que o app não usa (`ignore`). Sem pywebview, cai na janela antiga em Tk. Prévia sem baixar: `py -3.13 first_run.py --demo [--cdp 9340]`.

## Lux Kanivete (Lk, magenta) — produto em 3D
Ferramenta própria, independente do Editor (aba e página próprias como o Photo; barra lateral › 3D e Home; do Editor,
duplo clique numa cena 3D da timeline abre a mesma tela por cima, com a cena da timeline): embalagens (pote/bastão,
perfil em `frontend/embalagens.json`), luzes como no Blender (softbox/spot/ponto/sol, Estúdio 3 pontos), materiais do
Principled (`frontend/materiais.json`), 📷 Render fotorrealista no Blender (`Functions/blender_estudio.py`: foto
Rápido/Full HD/2K/4K e vídeo prévia/final em Cycles, cache por hash) e projeto **.lknv** (`Functions/lux_projeto.py`: zip
com a cena e os recursos copiados para dentro). Layout no padrão do Blender (`frontend/js/lux-ui.js`: menus, ferramentas,
Cena, Propriedades em abas; Shift+A adiciona); entrada `frontend/js/lux.js`; o motor é a Cena 3D do Editor
(`editor-3d*.js`), mas a cena da Lux mora numa **casa própria** (`LUXC` em lux.js: cena, agulha, tamanho, Ctrl+Z e
rascunho em localStorage) e o motor lê tudo pela tomada **`V3`** (editor-3d.js: `V3.t/w/h/fps/hist()/ir()/clipe()`,
`V3.casa` = LUXC ou null = timeline). Nunca `VE.playhead`/`vePushHistory` direto na tela/painéis 3D. "Enviar ao Editor"
copia a cena para a timeline. Teste: `py -3.13 testes/teste_lux_casa.py` (porta 9333). Guia e pendências: `Instructions/agente/cena-3d-editor.md`
(fim) e `Instructions/agente/mockup-profissional.md` §5 (mockup profissional e passes). APIs: `VE3DAPI.modelo({embalagem})`,
`.embalagem`, `.luz`, `.estudio3pontos`, `.estudio({qualidade})`, `.estudioVideo({qualidade: previa|final})`, `LUX_API`.
Render na RTX 3050: foto Full HD ~45 s; vídeo prévia ~3 s/quadro, final ~5,6 s/quadro.
Missão em andamento que usa a Lux: identidade visual pocket — plano e etapas em `Instructions/agente/plano-identidade-pocket.md`.

## Editar vídeo pelo app (agente)
Guia interno para IAs (acesso, leitura de mídia, receita, estilo do cliente, calibração): `Instructions/agente/guia-edicao.md`.
**Antes de montar vídeo com fala e B-roll: `Instructions/agente/tecnicas-de-montagem.md`** (J/L-cut, tipos de corte e
transição e quando usar, storytelling, o que mostrar de B-roll, tempo de tela, checklist).
Atualize a seção CALIBRACAO dele a cada feedback do usuário sobre uma edição.
Composição, motion, cor e contraste (curvas, tempos, área segura do 9:16, receitas com camadas de ajuste e o plano
de evolução do AutoFrame): `Instructions/agente/direcao-de-arte.md`.

## Importar Premiere (.prproj)
`Functions/premiere.py` converte só LENDO (gzip + XML de objetos por ObjectID; ticks 254016000000/s) para o formato
do .vknv; abre sem caminho (Ctrl+S grava um .vknv ao lado). Vêm cortes, trilhas, vínculos, velocidade, Motion/Opacidade
(com quadros-chave), transições (Cross Dissolve, Pop, Constant Power), sequências aninhadas e Ultra Key → Chroma Key
(aproximado); o resto vai para o relatório. Teste: `python testes/teste_premiere.py "<projeto.prproj>"`
(use uma CÓPIA do projeto do usuário, ex. `D:\Kanivete\Testes\premiere\`).
Mapa do formato, mapeamento, limitações e pendências: `Instructions/importar-premiere.md`.
Volta para o Premiere: XML do FCP7 (`Functions/premiere_xml.py`, Arquivo › Exportar para o Premiere; teste
`testes/teste_premiere_xml.py`).
**AJUSTE PREMIERE** (próxima rodada: clipes trocados/fora do tempo, camadas de ajuste, transições de sobreposição,
textos): plano em `Instructions/agente/ajuste-premiere.md`.

## Motion (recursos do After Effects no Editor)
Máscaras (ferramentas Máscara/Caneta), fosco de trilha, camada mãe + Nulo, desfoque de movimento, cronômetro em qualquer
parâmetro de efeito/máscara/forma, aparar caminho/tracejado/estrela, curvas Passar e voltar/Elástico/Quicar, efeitos Brilho,
Granulação, Rampa, Preenchimento, Contorno, Desfoque direcional/radial, Eco, Ondulação (Wave Warp, `editor-onda.js`: sem camada desenhada). Exporta como "camada desenhada" (ProRes 4444
pelo desenhista da prévia). **Antes de qualquer motion: `Instructions/agente/mapa-habilidades-motion.md`** (técnicas destravadas
peça a peça — confete, letra por letra, chevrons, recorte que preserva amarelo; anotar as novas ao terminar). Guia, API `VEMO_API`, armadilhas e pendências: `Instructions/agente/plano-motion.md`.
Testes: `py -3.13 testes/teste_motion.py` e `py -3.13 testes/teste_export.py --casos motion,fxmotion,curvas --folha`.

## Motion em HTML → timeline nativa (2026-10-26)
Escrever a cena em HTML/CSS animado e o Kanivete reproduz com as ferramentas dele (texto, forma, cor, imagem, quadros-chave
com a Bézier do CSS, máscaras de overflow/clip-path): `py -3.13 tools/motion_html.py cena.html [--comparar]` (laço de
comparação com o HTML, piso da compressão). Guia, tabela do que vira o quê e pendências: `Instructions/agente/motion-html.md`;
teste `py -3.13 testes/teste_motion_html.py` (porta 9333).

## Pincel Roto (Roto Brush do After Effects)
Recorte de pessoa/objeto no vídeo pintando num quadro-base (verde soma, Alt tira) que propaga para os dois lados; correção
= novo quadro-base; Refinar borda nos Controles de efeito. SAM 2.1 de vídeo em ONNX fp16 (2026-10-18: Small 1024 "alta"
0,28 s/quadro, Tiny 512 "rápida" 0,07; Apache-2.0, 1º uso), DirectML. Tela em janela por cima do editor desfocado;
**Freeze** (pintar só faz o quadro-base; ❄/F segue; "Seguir sozinho" opcional; o render automático NÃO dispara o Freeze:
`veRotoOcupado`), ✨ Selecionar assunto (BEN2 do Remover fundo como partida). Borda: Descontaminar (Blur-Fusion; prévia
`c_` com source-atop), Nitidez, Proteger rosto (YuNet + 5 pontos). `frontend/js/editor-roto.js` + `Functions/pincel_roto.py`; exporta como ProRes 4444 com alfa.
Guia, medições e pendências: `Instructions/agente/pincel-roto.md`. Teste: `py -3.13 testes/teste_roto.py [--dur 15]`.

## Comp (estilo After Effects)
Plano, modelo e limitações em `Instructions/agente/plano-comp.md`; código em `frontend/js/editor-comp.js`.
Plano completo (Fases 1–3 + Propriedades essenciais por faixa).
**Comp que só organiza + Agrupar cenas** (2026-10-20, `editor-comp-passa.js`): ao terminar QUALQUER motion, rodar
`veCompAgruparCenas()` em cada timeline (uma Comp por cena; mesclagem/ajuste de dentro continuam valendo: resultado
idêntico). Botão direito no cabeçalho da faixa: adicionar/excluir/excluir vazias (`editor-trilhas.js`; teste
`py -3.13 testes/teste_trilhas.py`, porta 9333). Conferir
monitor antes×depois SEMPRE com `vePrSegEm` desligado (o trecho pré-renderizado engana). Guia: plano-comp.md;
teste `py -3.13 testes/teste_comp_cenas.py` (porta 9333, reels BF).

## Render 3D no Blender
Objetos 3D do Vetor renderizados fotorrealistas (Cycles, GPU) com rótulo mapeado: comando `render_blender`, guia
`Instructions/vetor-kanivete.md` §13; Blender 4.5 LTS baixado sob demanda. Teste: `python testes/teste_blender.py`.

## Ponte Vetor ↔ Photo
Objeto inteligente vetorial no Photo (Arquivo › Enviar ao Photo; editar no Vetor e Ctrl+S devolve) e vínculo vivo do
.iknv no Vetor: `frontend/js/ponte-vetor-photo.js`, guia `Instructions/vetor-kanivete.md` §12. Teste: `python
testes/teste_ponte.py` (rodar antes de release quando mexer na ponte, no objeto inteligente ou no renderizador do Vetor).

## Cena 3D no Editor (estilo After Effects)
Tela própria (duplo clique na faixa, como a Comp): `frontend/js/editor-3d-tela.js` (orbitar grava na câmera, vista livre, setas W/E/R).
Modelos .glb/.obj e primitivas com câmera, luz, sombra e quadros-chave (◆), prévia ao vivo em three.js e ProRes 4444
para a exportação: `frontend/js/editor-3d.js` + `Functions/cena3d.py`; API `VE3DAPI`. Guia e pendências:
`Instructions/agente/cena-3d-editor.md`. Foco (desfoque por profundidade), estúdio infinito, neblina e objetos 3D do
Vetor (Objeto › "3D: Animar no Editor", `enviar_editor_3d`). Modelos de banco: .glb/.gltf/.obj(+.mtl e texturas ao lado)
direto; .fbx/.blend/.dae/.stl/.ply/.3mf convertidos no Blender; soltar no editor; aparência por parte (cor, acabamento,
imagem/rótulo); edição na tela 3D (Delete, Ctrl+D, H, F, Q, ímã, renomear). **Camadas em profundidade** (2026-10-14):
botão direito → "Camadas → Cena 3D" vira placas (`editor-3d-placas.js`); arrastar objeto, Alt+rodinha/[ ] e mapa de
profundidade sem mudar o tamanho na tela (`editor-3d-mexer.js`); para o agente `VE3DAPI.naTela/colocar/folha`. Leve: um
motor WebGL só, ≤ 4 cenas montadas, objetos reaproveitados, arquivo da exportação só com o app parado (guia § Leveza;
receita de colagem no mapa de motion §4). Testes: `py -3.13 testes/teste_3d_placas.py`, `python testes/teste_export.py --casos 3d,3dfoco,placas`,
`python testes/teste_vetor_editor3d.py` e `py -3.13 testes/teste_3d_modelos.py`.

## Editor de Imagem (estilo Photoshop)
Guia, arquivos e limitações em `Instructions/editor-imagem.md`; código em `frontend/js/imagem-*.js` e
`Functions/editor_imagem.py` (salvar PSD de ida e volta: só troca o que mudou; grava num temporário, relê e só troca o arquivo se cada camada conferir — `testes/teste_psd_refs.py`). Texto, forma, objeto inteligente e preenchimento
criados no Photo vão para o PSD editáveis (moldes do Photoshop em `Functions/psd_texto_modelo.py` e `psd_so_modelo.py`; forma =
cor sólida + máscara vetorial; incorporados sempre na versão 7; `testes/teste_psd_{texto,forma,so,pre}.py`, `--photoshop` confere lá). Teste: `python testes/teste_imagem.py`
(rodar antes de release quando mexer no editor de imagem, em `psd_tools` ou no `media_server`). Ferramentas com mouse de
verdade (app em `--agente=9333`): `testes/teste_caneta.py` (Caneta, demarcadores, recuperação, laço magnético) e
`testes/teste_guias.py` (guias, encaixe, fatias, carrossel), `testes/teste_dissolver.py` (Filtro > Dissolver/Liquify), `testes/teste_galeria.py` (Galeria de filtros), `testes/teste_cameraraw.py` (Camera Raw).
Gerar imagem com IA (Z-Image-Turbo 6B Q4_K; com referência, FLUX.2 klein — ambos no stable-diffusion.cpp Vulkan, sob demanda; `KNV.gerar`): seção no mesmo guia.
**Diagramar (carrossel, feed, story): `KNV.cena` — HTML/CSS vira camadas; `py -3.13 tools/knv.py peca.html --formato feed` (carrossel: `<section class="slide">`, `--exportar pasta`)**;
**antes de diagramar carrossel/flyer/story, ler `Instructions/agente/direcao-carrossel.md`**; referências do Pinterest:
`tools/refs.py` (Kani dá nota a cada uma) e técnicas já aprendidas em `D:\Kanivete\Biblioteca\tecnicas\tecnicas.json` (hierarquia, herói, ponte, catálogo de técnicas; o revisor confere com `KNV.revisarDirecao`);
guia `Instructions/agente/plano-cena.md` (seção "Fluxo barato": biblioteca `D:\Kanivete\Biblioteca` com recursos/modelos/amostras, `data-cor`, `recurso:`, `--ver`, `--comparar`, `--variacoes`, `KNV.etapa`). Fazer arte pelo app (API `window.KNV`, receitas em etapas .iknv, `rodar.py`, `KNV.mapa()`/`KNV.revisar()`, técnicas):
`Instructions/agente/design-photo-kanivete.md`.

## Sound Kanivete (áudio multipista)
Timeline de áudio, fades, LUFS, projeto `.sknv`, API `window.SKN`: `Instructions/sound-kanivete.md`; código `frontend/js/som.js` (núcleo),
`som-motor.js` (reprodução em trechos), `som-paineis.js` (painéis), `som-plugins.js` (plugins VST3 na faixa: prévia pela
faixa congelada `congelar_faixa`, a mesma da exportação), `som-gravar.js` (microfone, autosave), `som-dock.js` (painéis móveis), `som-espectro.js` (espectro, reparo, separar), `som-tts.js` (Texto para Voz,
Conversa, banco de vozes), `som-texto.js` (editar pelo texto, stems, ID3, modelos) +
`Functions/sound_kanivete.py`, `sk_gravar.py`. Teste: `python testes/teste_som.py`.

## Kani (assistente de conversa)
Chat local tipo ChatGPT (Qwen3.5 4B Q5_K_M; bancada de modelos e escolha em `Instructions/agente/kani-motor.md`): bolinha na Home + IA › Kani na barra lateral, gaveta à direita de qualquer ferramenta
(`frontend/js/kani.js`, `css/kani.css`, `Functions/kani.py`). Motor: Ollama com qwen3.5:4b (ou 9b/qwen3:8b) se houver; senão llama.cpp Vulkan
+ Qwen3.5-4B-Q5_K_M.gguf (~3,1 GB) baixados sob demanda em `modelos_ia/kani`. Ajuda do app: `frontend/ajuda/kani_kb.json`
(trechos dos guias, busca BM25) — regenerar com `py -3.13 tools/kani_kb.py` ao mudar guias/ferramentas.
**Ajuda escrita para o usuário** em `frontend/ajuda/kani_fatos.md` (vem na frente dos guias, pesa 1,6×; inclui "o que o app
ainda NÃO faz"): ferramenta nova ou mudança visível → acrescentar lá. O gerador tira dos guias seções de programador
(API, pendências, armadilhas, planos) e caminhos de arquivo; busca só com nota ≥ 5 (sem trecho aleatório). Contas o app
faz (`kani.contas`) e entrega prontas; data de hoje e versão no prompt; `_ollama_tem` guardado 20 s (sem Ollama o Windows
levava 1,5 s por mensagem). Bateria: `py -3.13 testes/teste_kani_respostas.py` (porta 9333; rodar ao mexer no prompt/ajuda). Nome em
`kani.NOME`. Avatar `frontend/identidade/kani.webp` (original `D:/Kanivete/Biblioteca/marcas/kani/kani_oficial.png`, inteira com cantos arredondados como o logo). Ouvir: voz Fran
(OmniVoice 12 passos + `kani.PRONUNCIA` para nomes do app e siglas) mantida carregada enquanto o chat está aberto (`omnivoice_tool.manter_carregado`/`descarregar`,
runner `serve`), ~3 s por leitura. Teste: `py -3.13 testes/teste_kani.py` (porta 9334).
**Kani cria no chat** (2026-10-12): imagem (Z-Image), efeito sonoro (EzAudio), narração (Fran) e vinheta (narração + jingle
do Soundboard + impacto, mixada no ffmpeg) — `Functions/kani_criar.py` (detectar por verbo + tipo; a Kani escreve o
prompt/texto e sai da placa), cartão com progresso, prévia, Baixar/Abrir/Mostrar na pasta (`kaniCriacao` em kani.js);
arquivos em `modelos_ia/kani/criacoes`. Faixa "Peça à Kani" na Home (`kaniHome`).
**Kani fora da Home + contexto da tela** (2026-10-16, `frontend/js/kani-tela.js`): bolinha flutuante arrastável (posição
em localStorage `kani-flutua-pos`; clique abre a gaveta). A cada mensagem vai um RESUMO EM TEXTO do que está aberto
(`KANI_TELA['<página>']`: Photo, Vídeo, Vetor, Sound, Slider; genérico nas outras), lido só ao enviar, no fim do prompt
(`kani._sistema(…, tela)`; cache intacto): 1ª palavra 2,8 s com × 2,5 s sem. Pergunta sobre o que está aberto não vai
para o modo em etapas. Chip "👁 Vendo…" no pé da gaveta liga/desliga (`kani-ver-tela`). Ferramenta nova: um leitor em `KANI_TELA`.
Gerador que falta (imagem/efeito): `kani_criar.FaltaModelo` → o cartão mostra "Baixar o gerador (X GB)" (`kani_baixar_modelo`,
`kaniModeloProgresso`) e refaz o pedido sozinho ao terminar; no modo em etapas, botão "Refazer o pedido".
**Mãos da Kani** (2026-10-13): flyer montado AO VIVO no Photo a partir de uma ficha da Kani (trilho paralelo, não mexe
nas ferramentas do Claude) — `Functions/kani_maos.py`, `frontend/js/kani-maos.js`; guia `Instructions/agente/kani-maos.md`;
teste `py -3.13 testes/teste_kani_maos.py`.
**Kani em etapas (agente)**: `Functions/kani_agente.py` — planeja, usa uma ferramenta por passo (JSON travado), revisa e
entrega; pedidos compostos ou botão 🧠. Biblioteca de músicas (pasta local analisada + Openverse): `Functions/musicas.py`,
`frontend/js/musicas.js` (barra lateral › Músicas); a vinheta usa música da biblioteca pelo clima. Guia: `kani-motor.md`.

## Remover fundo (recorte)
GPU automática (onnxruntime-directml), pessoa → BiRefNet matting / objeto → BEN2 (YuNet decide), uma sessão por vez na
placa; medições, qualidade e pendências (cena em duas passadas ainda não publicada) em `Instructions/agente/remover-fundo.md`.

## Logotipo (marca)
**Antes de desenhar logo: `Instructions/agente/direcao-logotipo.md`** (princípios Haviv/Rand, construção de desenhista de
letra: extremos, sem joelho, G2, miolo por deslocamento). `tools/logotipo.py` (fonte livre + peça em Bézier; `gota_bez`,
`deslocar`) e `tools/contorno.py` (pente de curvatura: joelho/salto/extremo) antes de qualquer olhada. Prancha de
direções em P&B + reduções + ícone para o Pailer escolher.

## Carrossel com direção de arte
Roteiro JSON → `tools/esqueleto.py --montar` (10 layouts, 6 estilos, arte-final, auto-ajuste, revisor de direção);
Jr: `tools/roteiro_local.py --etapas [--hibrido]`; mapa: `tools/direcao_mapa.py`. Guia e pendências:
`Instructions/agente/direcao-carrossel.md`. Briefing de carrossel: responder como diretor de arte no formato de `Instructions/agente/diretor-de-arte.md`.

## Vetor Kanivete (estilo Illustrator, para gráfica)
Estudo de caso, modelo, API, fechamento e pendências: `Instructions/vetor-kanivete.md`; código `frontend/js/vetor-*.js` +
`Functions/vetor_*.py`. Abre PDF/AI/SVG/PPTX, salva `.aknv`, exporta PDF/X-4 e X-1a (curvas, CMYK pelo ICC, sangria,
marcas, verificação relendo o PDF). **API primeiro**: tudo é `vkCmd`/`window.VKN.cmd` (interface, Claude e Worker iguais);
ler o documento com `VKN.mapa()`, conferir com `VKN.fechamento()`. Worker: `"app": "vetor"`. Teste: `python testes/teste_vetor.py`
(rodar antes de release quando mexer no Vetor).
Traçado de imagem v2 (Image Trace: VTracer + limpeza por IA + fundo + cores da marca, já solto em curvas): `Functions/vetor_tracar.py`,
`frontend/js/vetor-tracar.js`, tabela §1 do guia.
Sinalização em série (placas 001…200 no mesmo arquivo): `serie_pranchetas` (Objeto › Pranchetas: Série numerada…), marcas
de corte do guia do cliente (`marcas_dist/comp/esp`) e erro `sem_glifo` (fonte embutida sem os algarismos): §14 e §4 do guia.
Pranchetas (ordem 4 por linha/vertical, duplicar, Alt+arrastar, alças), Novo documento com modelos e Criar fonte (.otf de
glifos em pranchetas): §14 do guia; `testes/teste_pranchetas.py`, `testes/teste_fonte.py`.
Illustrator ida e volta (.ai NATIVO montado no Illustrator instalado; volta com pranchetas/camadas/texto de área): §15,
`Functions/ponte_illustrator.py`, `testes/teste_illustrator.py`.
Painéis móveis do Vetor (mecanismo do Photo): §16, `frontend/js/vetor-dock.js`, `testes/teste_vetor_paineis.py`.

## Reel falado e conferência (2026-11-01)
Regras: `metodo-edicao-video.md`. Conferência geral: `tools/agente/conferir_edicao.py`.
`tools/agente/reel_fala.py` (roteiro JSON vira projeto), `tools/agente/checar_cortes.py` (lê a onda no início e no fim de cada corte; onda na borda reprova), `tools/agente/onda_voz.py` (vale da voz em energia cheia + agudos, usado pelo gerador e pela conferência), `tools/agente/quadros_monitor.py` (folha do monitor), `tools/agente/exportar_conferencia.py` (exporta e mede), `D:/Kanivete/Plugins/kanibrowser/epidemic.py` (trilhas). Método em `guia-edicao.md`, seção REEL FALADO. Ficha: `clientes/gordinhos.md`.

## Build local
- `build.bat` apaga `dist/` inteiro, onde ficam os modelos do usuário (`modelos_ia/`, `models/`, ~8 GB).
  Gere em outra pasta (`--distpath dist_novo --workpath build_novo`) e copie só `CaniveteDoPailer.exe`,
  `_internal/`, `version.txt` e `LEIA-ME.txt` para `dist/CaniveteDoPailer/`.
- Push na `main` dispara o release automático (GitHub Actions + updater dos amigos).

## Gerar efeito sonoro por texto (IA local)
Caixa "Gerar efeito (IA)" no topo do Soundboard (`frontend/js/editor-sfx-gerar.js`) → `Functions/gerador_sfx.py`: EzAudio XL
(MIT) + encoder flan-t5-xl (Apache 2.0) convertidos para ONNX 16 bits, rodando no onnxruntime-DirectML (sem torch, sem login).
Modelo (~4 GB) baixado no 1º uso do release `sfx-v1` (pré-lançamento; manifesto com SHA-256; os .pesos grandes em pedaços de 200 MB, juntados no download — upload de arquivo grande cai na conexão do Pailer).
Texto do leitor no PROCESSADOR, gerador/decodificador na placa (recriar sessão DirectML com outra aberta derruba o
processo). 50 passos (padrão; o Pailer achou "muito melhor" que 25) ≈ 35 s por 10 s numa RTX 3050, pico +4,7 GB.
A Kani reescreve o pedido POR BAIXO (`melhorar_pedido`, `SISTEMA_PEDIDO`) no formato que o EzAudio gera melhor
(boas práticas do artigo: legenda descritiva em inglês estilo AudioCaps, ordem dos eventos, sem jargão, sem fala/música,
objetos nunca "groan"), sem fugir do pedido; Ollama (think false, keep_alive 0) ou llama.cpp da Kani (parado depois),
sempre saindo da placa antes da geração. Conversão: `D:\Kanivete\Testes\sfx\ez`
(exportar.py, enxugar.py, consertar.py). Teste: `py -3.13 testes/teste_sfx.py [pasta]`.

## Soundboard (pack de sons do editor)
- Não vai no build: o painel baixa `soundboard-vN.zip` do release `soundboard-vN` (pré-release, para não virar
  o "latest" do updater) e instala em `<app>/soundboard/`. Só sons CC0 (Kenney, Freesound filtrado por CC0).
- **Pack v5** (2026-10-18, 287 sons/16 categorias, 10 MB; v3 = + 22 whooshes suaves curtos para a Legenda Premium; v4/v5 = 17 sub
  drops e 16 sons de UI digital SINTETIZADOS por `D:/Kanivete/Testes/sfx_pack/sintetizar_subdrops.py` e `sintetizar_v2.py`, sem licença de terceiros):
  `tools/fatiar_sfx.py` (corta no mínimo de silêncio, nomeia, anota a origem no manifesto) e `tools/pack_sfx.py`
  (Opus 128k/96k mono, volume nivelado; `--zip N` monta o release). Mestres WAV e manifesto em `D:/Kanivete/Testes/sfx_pack`
  (sons de marca/jogo/filme/biblioteca paga ficam marcados "licenca" e fora do pack). Pack novo: suba `VERSAO` em
  `Functions/soundboard.py`, publique `soundboard-vN.zip` no release `soundboard-vN` (pré-release); o app oferece "Atualizar".
  O v1 (Kenney/Freesound) era montado por `tools/montar_soundboard.py`.

## Segredos
- `Functions/_credenciais.py` (client secret do Google Drive) fica fora do git; no CI vem do secret
  `GDRIVE_CLIENT_SECRET`. Nunca exibir nem commitar o valor.
- Chave de API do Drive (`API_KEY` no mesmo `_credenciais.py`; secret `GDRIVE_API_KEY`; projeto canivete-do-pailer, restrita à
  Google Drive API): link PÚBLICO baixa sem login (`Functions/drive_publico.py`, sem a tela "O Google não verificou este app");
  link privado continua no login (rclone, escopo drive). Atualizador: tenta de novo se falhar, plano B pelo site do GitHub,
  log em `logs/atualizacao.log`; clicar na versão = verificar agora.

## ffmpeg
- O ffmpeg baixado é recente (7+): `-filter_complex_script` não existe mais; use `-/filter_complex`
  (ver `_opcao_filtro_script` em `Functions/video_cutter.py`).
- Versão FIXA: série estável **n8.1** do BtbN (`first_run.py`, campo `versao` + `modelos_ia/ffmpeg.exe.versao`; quem
  tem outra baixa de novo uma vez). Não voltar para a diária ("master") nem subir para a 9.0 sem conferir o driver
  NVIDIA mínimo do NVENC (`grep -a "610.00" ffmpeg.exe`): a diária de 2026-09 e a 9.0 exigem 610+ e quem tinha driver
  mais antigo perdeu a placa. A 8.1 tem Vulkan, libplacebo, overlay/scale_vulkan, h264_vulkan e NVENC.

## Canivete Worker (assistente local)
Antes de olhar imagem: `tools/medir_ref.py` (mede a referência: textos, formas, paleta → rascunho HTML), `knv.py --revisar`
/ `tools/revisor.py` (regras dos feedbacks do usuário: corte seco, contraste, sombra dura, avatar), `tools/olho.py`
(visão local Gemma 4 E4B: ler/revisar/comparar — pista, não verdade). Fluxo em `Instructions/agente/design-photo-kanivete.md`
("Fluxo barato v2"). Cada feedback novo do usuário vira regra no revisor (`KNV.revisarPeca` em imagem-api.js + revisor.py).
Planos de economia de tokens, ponte Vetor ↔ Photo e nível de campanha: `Instructions/agente/plano-economia-ponte-vetor-photo.md`.
Operações repetitivas no Photo Kanivete: escrever um contrato e delegar ao Qwen3 8B local (`py -3.13 tools/worker/worker.py contrato.json`),
que volta numa linha JSON. Contrato, condições de sucesso e ferramentas: `Instructions/agente/worker.md`.
Infraestrutura braçal (achar no código, troca mecânica, rodar teste, diagnosticar traceback): Code/Debug Worker
`py -3.13 tools/worker/codigo.py contrato.json` (ferramentas fechadas); eu reviso só o diff. Mesmo guia.

## Ajuste barato de vídeo (2026-11-02)
`tools/agente/trocar_midia.py` troca mídia por outra versão, medindo o tempo pelo áudio. `tools/agente/fechar_emenda.py` tira voz repetida usando um respiro existente. `tools/agente/abrir_teste.py` valida o arquivo antes de subir/conectar ao app de teste e confirma caminho completo/clipes; `--reabrir` relê uma aba salva, sem descartar alterações. Erro interrompe a etapa: não exportar o projeto anterior. `conferir_edicao.py --render` reprova render ausente, vazio ou ilegível; o cache distingue versões do render. Regressão isolada: `testes/teste_abertura_agente.py`. Também reprova voz repetida, legenda encostada na borda e brasão sobre tarja. Ordem em `metodo-edicao-video.md`.

## KaniBoard (Kb, amarelo) — quadro branco infinito (2026-11-07)
Notas, formas, texto, setas que grudam, caneta/marca-texto/borracha, imagens e GIFs, frames com apresentação; lobby com
modelos (prévia real) e grade dos quadros com prévia (`thumb.png`). `Functions/kaniboard.py` (`kb_*`), `frontend/apps/kaniboard/kaniboard*.js`,
`apps/kaniboard/kaniboard.css`, API `KBO_API`. Prefixo `kbo-` porque o plugin KaniBrowser usa `.kb-*` e `window.KB_API`.
Guia: `Instructions/agente/kaniboard.md`. Testes avulsos: `D:/Kanivete/Testes/scripts/kb_teste.py` e `kb_teste2.py`.

## Porta do modo agente nos scripts (2026-11-04)
`tools/porta_agente.py`: scripts não usam mais 9222/9333 fixo; `porta(9222)` (app do Pailer) e `porta(9333)` (app de teste) leem o `agente.json` (o do APPDATA atual e o de `D:\Kanivete\Testesppdata`) e devolvem a porta viva. Nunca cruza os apps (faixa 9222-9231 = Pailer; fora dela = teste). `--porta` explícito continua valendo. Conferir: `py -3.13 tools/porta_agente.py 9333`. Script novo: copiar a linha de import do topo de `tools/aplicar.py` e usar `_porta_agente(9333)`.

## Cor automática por escopos (2026-11-06)
`tools/agente/cor_auto.py`: mede quadros (luma p0,5/p99,5, pixel estourado/esmagado, média Cb/Cr dos neutros, pele pelo YuNet com matiz/saturação/luz) e busca, por descida coordenada, os valores do efeito `lc` (temp, tint, exp, hi, wh, sh, bl e, se houver rosto, HSL secundário na pele: qs/qr) que põem tudo nas faixas, sem sair da grade do cliente mais que o preciso. Cada tentativa usa a mesma LUT do app: `tools/agente/lc_lut.js` roda `frontend/js/editor-lc.js` no node (processo aberto, uma linha JSON por pedido). `reel_fala.py` chama `ajustar()` por fonte (cache em `<trabalho>/cor/`) e põe uma camada de cor por trecho de fonte visível. ~20 s por fonte.

## Perfil comum: app de trabalho do Claude e app do Pailer (2026-11-07)
- `tools/agente/abrir_teste.py` liga `CANIVETE_PERFIL_COMUM=1`: a cópia 9333 usa a pasta de prévias e os limites de cache das preferências REAIS do Pailer (`Functions/perfil_comum.py`, `video_cutter._cache_cfg`), e cada projeto aberto/salvo vai para `%USERPROFILE%/AppData/Roaming/CaniveteDoPailer/recentes_comuns.json`; o app do Pailer junta essa lista aos recentes em `prefs_load`. Rascunhos em `D:\Kanivete\Testes` não entram. Testes automáticos (sem a variável) seguem isolados.
- Uma cópia só: `_abrir_em_outra_copia` vale também para `python main.py`; só `--agente=PORTA` abre outra.

## Assets editáveis: `comp_html.py` (2026-11-11)
`tools/agente/comp_html.py cena.html --nome N --fonte PASTA [--alvo X.mov] [--porta 9222] [--so-plano]`: monta o HTML (`tools/motion_html.py`, montador em `tools/motion_html/montador.js`) numa timeline provisória, vira Comp (`veCompDeClipes`), volta à timeline aberta, põe a Comp na trilha livre acima do alvo, desativa o alvo, apaga a provisória. Não salva. `--fonte` recebe `plano.json`, `assets/` e o HTML. `motion_html.fontes_reais()` troca apelido de `@font-face` pelo nome instalado. `render_html.py` grava `<render>.fonte.json` (29 fichas retroativas; 16 `.mov` antigos sem gerador). Limites: sombra/filtro SVG/`backdrop-filter` não passam; prévia leve mostra retângulo preto atrás de transparência. Passo a passo: `metodo-edicao-video.md` › Fluxo de um asset.

## Guardas da página e da prévia (2026-11-07)
- `testes/teste_scripts_globais.py` (sem app, roda no release.yml antes do build): reprova `const/let/class` global repetido entre os scripts do index.html — o 2º arquivo não carrega (o Encoder sumiu assim, `VEKE`).
- Aviso na tela "Parte do KANIVETE não carregou" (script inline no topo do index.html; lista em `window.__scriptsFalhos`).
- `testes/teste_previa_assinaturas.py` (app de teste, porta 9341): cada controle que muda a imagem (olho da trilha, clipe desativado, opacidade, efeito, olho das legendas, tamanho) troca `vePrImpressao` (trecho renderizado) e `veCacheSig` (quadro da RAM). Controle novo que mexe na imagem → caso novo em `CONTROLES`.

## roto_refinar.py — refino automático do Pincel Roto (2026-11-12)
`tools/agente/roto_refinar.py --clip NOME [--aplicar] [--passo 6] [--max-bases 4] [--limiar 0.01] [--tirar] [--qual alta] [--folha x.jpg]`.
Segunda opinião = BEN2 (mesmo de "Selecionar assunto") no quadro do cache (`quadros/q_N.jpg`), comparado com o alfa final (`a/a_N.png`) em 540 px.
Falta = BEN2 dentro de uma faixa de 5% em volta do recorte, fora dele e fora das outras pessoas (outros clipes com Roto na mesma mídia);
pedaço cujo BEN2 continua para longe da faixa (moto, placa) é descartado. Ponto verde no miolo de cada pedaço (máx. 4 por quadro),
piores quadros afastados viram quadros-base. Caso Carlinhos: topo da cabeça e orelhas 1,4–3,6% → 0,0–0,3% numa rodada.

## MCP de vídeo: ver, medir e desfazer (lote 12)
Tira de quadros (`kanivete_tira_quadros`), `consultar_timeline`, `analisar_mix`, pontos de restauração + lote `transacional`, e `kanivete_imagem_do_dia_video` (MagnetUS, `tools/agente/imagem_dia_video.py`, modelo em `D:/Kanivete/Biblioteca/modelos/magnetus_imagem_dia_video/`). Detalhe e cuidados: `Instructions/agente/roadmap-mcp-video.md` (seção "Lote 12"). Testes: `D:/Kanivete/Plugins/kanicode/tests/test_mcp_kanivete.py` e `testes/teste_imagem_dia_video.py`.

## Vigia do WebView2 (`Functions/vigia_webview.py`, 2026-11-16)
Causa do dia: um `msedgewebview2` do app foi a 14 GB (25 MB/s, app parado), a RAM livre caiu a 0,7 GB e o PC todo travou; a página nem respondia ao CDP e a causa não foi reproduzida (tira_quadros, troca de sequência, abrir V1 e reproduzir: memória estável). Por isso o app agora se vigia sozinho.
- Thread do Python mede a árvore msedgewebview2 a cada 3 s. Incidente (≥5 GB, ≥12 MB/s por 20 s acima de 2,5 GB, ou RAM livre <1,5 GB): linha JSON em `%APPDATA%/CaniveteDoPailer/vigia_webview.log` com processos (tipo, MB, CPU), pedidos de mídia dos últimos 60 s (`media_server.estatisticas()`) e a pilha de cada thread do Python. **Incidente novo: ler esse log primeiro, não reinvestigar do zero.**
- Contenção (≥9 GB ou RAM livre <1,5 GB com WebView grande): pede `veAutosave(true,true)` (5 s de prazo), mata o renderer/gpu mais pesado; se continuar 20 s depois, mata a árvore toda. Teste: `KANIVETE_VIGIA_ALTO_MB=700 KANIVETE_VIGIA_CRITICO_MB=1300` no app de teste. `KANIVETE_VIGIA=0` desliga.
- Pista nova (15:55): no app de teste o processo **principal** do WebView foi a 3,5 GB (+50 MB/s, sem pedido de mídia) logo após `veOpenTimeline` da V1 com um cliente playwright preso à página ocupada, e caiu para 150 MB no instante em que matei o cliente; não reproduziu depois. Por isso o incidente lista `clientes_cdp` e, se o gordo for o processo principal, a contenção mata o cliente playwright antes de mexer no WebView.
- `media_server`: pedido `Range: bytes=N-` (sem fim) devolve no máximo 64 MB (206); o player pede o resto sozinho.
- `testes/teste_play.py` exige `VE.clips.length > 0`: se o app de teste ficou numa sequência vazia (`veOpenTimeline('seq_dago_v3c')` volta à V1) ele expira em 60 s sem ser defeito do player. `travadas` oscila de 0 a 8 com o PC carregado (quadros de 100-107 ms, no limite).

### Tela preta após perda da placa (17/11/2026, aba 132)
- Evidência no app 9222: cache de 2152 MB com teto efetivo de 4096 MB; `VELC.gl.gl.isContextLost() === true`; player com `PIPELINE_ERROR_DECODE` (código 3). No vigia, o processo gráfico chegou a 3908 MB. A preferência de RAM sobrescrevia o teto de segurança de 1,5 GB, e os núcleos continuavam usando shaders/texturas inválidos depois da perda do contexto.
- `vePrAplicarRam` e as opções respeitam `VE_CACHE_MAX_BYTES`, inclusive preferências antigas. `veGpuObservar` trata perda/restauração nos quatro núcleos (Luz e Cor, Básico 3D, Chroma e sobreposições), libera o cache, impede guardar quadros durante a perda e recria os recursos depois da restauração. `veDeckRecuperar` recarrega erro de decodificação na posição atual; limita a uma tentativa por fonte a cada 30 s e não repete erro de formato.
- Conferência: `py -3.13 testes/teste_recuperacao_gpu.py` (6 casos, Chromium isolado, perda real por `WEBGL_lose_context`, comparação de pixels após restaurar, cache e player); `py -3.13 testes/teste_lc_hsl.py` (7 casos, incluindo prévia × FFmpeg). Sintaxe dos cinco JS conferida. Recuperação aplicada sem recarregar o app do Pailer: imagem voltou, player sem erro, contexto válido; snapshot, agulha, sequência e dirty preservados.
- Limite: os testes reproduzem a perda do contexto, não a falha física do driver. Não provocar perda de contexto nem esgotar memória na instância de trabalho; o teste isolado não abre nem altera projetos.

### Formas e faixas que somem após piscar (17/11/2026, aba 132)
- No projeto aberto, as duas formas continuavam visíveis na timeline, com referência de mídia, tamanho e posição corretos. Seus canvases guardados tinham alfa 0 em todos os pontos conferidos; desenhar os mesmos dados num canvas novo produzia alfa 255. A recuperação anterior cobria WebGL, mas não a perda dos pixels do Canvas 2D, cujo contexto restaurado volta vazio.
- `veGrCanvas` observa `contextlost` e `contextrestored`; `veGrRecuperar` descarta o cache de gráficos e a textura do giz, limpa os quadros compostos e pede redesenho. Não altera clipes, sequência, histórico, agulha ou dirty. Não cancelar o evento de perda do Canvas 2D: sua restauração automática deve continuar habilitada.
- `testes/teste_recuperacao_gpu.py` agora tem 10 casos: os quatro novos simulam a perda dos pixels e os eventos do Canvas 2D em formas, cor sólida/PNG, pincel/base, giz e aparar caminho. Os quatro falhavam antes da correção; todos passaram depois. Os seis anteriores continuam cobrindo WebGL real, cache e player. A simulação 2D não reproduz falha física do driver.
- Aplicado sem recarregar o app 9222. As duas faixas voltaram, alfa 255; monitor antes/depois conferido em `D:/Kanivete/Testes/recuperacao_gpu/faixas_antes.png` e `faixas_depois.png`. Snapshot, dirty, sequência e agulha idênticos antes/depois.

### Desfoque radial no export da placa (17/11/2026, abas 132/135)
- Fila do projeto Brasativa/Dagô recusava `blur_radial` em `novo_22_abraco_calcadao.mp4`, com motivo genérico "vídeo com efeito fora do Luz e Cor". Não era falta de memória nem falha do NVENC. Plano capturado em `D:/Kanivete/Testes/export_gpu_132/plano_original.json`.
- `Functions/export_placa.py`: `_lc_ok` admite o efeito; `_passos_lc` usa `_shader_blur_radial`. Duas passadas gaussianas numa textura separada, mistura radial com raio/suavidade/centro da prévia. Intensidade zero não gera passada. Misturas com filtros híbridos mantêm o mesmo filtro de CPU daquela camada, sem derrubar a timeline inteira.
- `testes/teste_export.py --placa --casos desfoqueradial,desfoqueradialajuste --folha`: ambos passaram na placa, 62 quadros e verificação por região, médias máximas 1,7 e 3,5. O primeiro teste usa fundo estático para não confundir quadro vizinho da fonte com diferença do efeito. Tolerâncias preservadas.
- `D:/Kanivete/Testes/export_gpu_132/teste_trecho_real.py`: recorta o trecho do efeito a partir do plano congelado, conserva as quatro camadas sobrepostas e renderiza sem acessar o app; barra de progresso do KaniCode. Resultado `placa=true`, 2,9 s, 1920×1080/30. PNG do resultado conferido, com as duas faixas visíveis. Som não faz parte deste teste e o vídeo completo não foi exportado.
- Backend aplicado ao app 9222 via `vk_recarregar('Functions.export_placa')`: um módulo recarregado, sem erros. Snapshot, dirty, sequência e agulha preservados. App de teste usado pelos casos foi fechado pelo próprio teste.

### Identidade e borda de atividade (17/11/2026, aba 132)
- A borda antiga seguia qualquer TCP estabelecido em CDP, inclusive o cliente persistente de diagnóstico; a cor era laranja fixa. `veAgAviso`, `veAgente` e parte do log tinham Claude fixo, e o vídeo recebia `kvAgenteAtual` só depois de executar.
- `main.py` não inicia mais o vigia TCP da borda. `agenteBorda(on, agente)` exige autor conhecido e expira; chamadas antigas com só booleano não acendem. `kvComAgente(agente, fn, {atividade})` delimita a identidade; avisos e cursor usam Claude laranja, ChatGPT/Codex branco, DeepSeek/Pickle azul. Leituras não geram pulso. Autor desconhecido é Agente, sem cor de outro modelo.
- MCP: `_js_identificado` envolve comandos com identidade declarada antes da execução e limpeza em finally. `veAgente` recebe o autor explicitamente; fallback para frontend antigo também restaura o contexto. A identidade visual não altera a autorização. Código Python novo exige nova conexão dos servidores já em execução; não reiniciar o Kanivete para isso.
- `testes/teste_identidade_agente.py`: 11 casos no Chromium isolado, incluindo JS real do MCP executado contra frontend e histórico simulado. A interface foi aplicada na instância 9222 sem recarregar: snapshot, dirty, sequência e agulha preservados; borda branca conferida pela API e apagada após ociosidade com CDP ainda conectado. Prévia visual em localhost 9394 pelo KaniBrowser.

## Receitas de efeitos de referência (2026-11-16)
Colagem de papel rasgado (`tools/agente/rasgo_papel.py`, `receita_rasgo.py`), tarja de cidade, tela dividida, transição com logo e número de capítulo
(`Instructions/agente/exemplos/receitas/*.html`, montadas por `tools/motion_html.py`). Guia e pegadinhas: `Instructions/agente/receitas-efeitos-referencia.md`.


## falas_midia.py (tools/agente)
Fala de arquivo bruto (depoimento, entrevista) com tempo por palavra, para escolher frase e cortar no vale (`onda_voz.py`). `py -3.13 tools/agente/falas_midia.py arq.mp4 [outro] [--de s --ate s] [--json]`. Reconhecedor das legendas (`legendas.transcrever_wav`); cache em `D:/Kanivete/cache/falas` (chave tamanho+data). Testado no depoimento 047 do HDI.
# Instância única também em modo agente (18/11/2026)

`main.py --agente` e `Runapp.bat --agente` não pulam a instância única. PID registrado e vivo
vale mesmo sem resposta do CDP ou com modo agente desligado; falha de comunicação bloqueia outra janela.
Portas de teste exigem APPDATA em D:/Kanivete/Testes, com mutex separado por perfil.
Código: `Functions/instancia_unica.py`, `_abrir_em_outra_copia` no main e CLI do KaniCode
`plugins/kanivete/kanivete.py`. Teste sem abrir apps: `py -3.13 testes/teste_instancia_unica.py`.
Executável compilado antigo mantém o comportamento antigo até próxima compilação; não reiniciar nem fechar
o app do usuário para aplicar esta correção. Guia: `Instructions/modo-agente.md`.


## Pessoa repetida em contagem (pessoas_repetidas.py)
`py -3.13 tools/agente/pessoas_repetidas.py projeto.vknv [--timeline N] [--todos] [--json]`: rostos SFace (busca_rosto) de 3 quadros por número da contagem; ignora rosto que aparece em 3+ mídias (instrutor); REPROVADO quando todas as pessoas de dois números batem; OLHAR quando só um rosto bate ou mesma mídia seguida (grupo), com folha.jpg de pares em %TEMP%/pessoas_repetidas. Cache por trecho; 61 itens ~3 min na 1ª vez, <1 s depois. Integrado ao conferir_edicao.

## Estabilidade e multiagente (2026-11-20)
- **Sem janela de CMD:** `Functions/sem_janela.py` (instalado no topo do `main.py`) soma `CREATE_NO_WINDOW` em todo `subprocess.Popen`. `Runapp_oculto.vbs` abre o app sem nem piscar o console.
- **Vigia** (`Functions/vigia_webview.py`): `gpu-process` ≥ 2500 MB e crescendo é recriado sozinho (só ele); `_laco_saude` detecta página sem resposta (~45 s, CPU parada) e recarrega (máx. 3 vezes/10 min). `KANIVETE_VIGIA_SAUDE=0` desliga.
- **2 agentes no app:** `mcp_kanivete.py` usa trava de arquivo entre processos (`%TEMP%/kanivete_mcp/app_<porta>.lock`) por chamada.
- **2 agentes no navegador:** `kb.py` manda a sessão (`KANICODE_REGISTRO`); `kanibrowser.definir_sessao` dá a cada agente a sua aba da Kani. Vale após reiniciar o KaniCode.

## Legenda: caixa e erros mecânicos (legenda_caixa.py)
Regra universal: maiúscula só em começo de frase/fala nova; nomes sempre. `py -3.13 tools/agente/legenda_caixa.py in.srt out.srt --nomes "A,B" --expressoes "Evento X" [--trocas json]`: caixa, bloco duplicado, palavra repetida, nomes quebrados entre blocos; lista falas sobrepostas para conferir no áudio.

## Escolha de take e grade musical (escolher_take.py)
Estudo do Teaser ExpoCatadores (2026-11-24, `Instructions/agente/estudo-teaser-expocatadores.md`): nenhuma métrica de imagem acerta o trecho que o Pailer escolhe (45% x 44% ao acaso); a ferramenta só filtra defeito e mostra o bruto inteiro. `take BRUTO` (tira + JSON com candidatos e faixas de defeito; altura medida no 1º quadro por causa da rotação do iPhone) e `grade MUSICA --inicio S` (pontos de semicolcheia com força do ataque, `--tudo` lista a grade inteira). Regras: `metodo-edicao-video.md` › Escolha do take; `ritmo-cortes-audio.md` › Montagem musical.

## Entrada unica de reels (reel.py)
Upload: `py -3.13 tools/agente/reel.py subir render.mp4 --pasta ID [--simular]`. Usa a conexão Google Drive do KaniCode e cria arquivo novo (repetir pode duplicar). Exige arquivo não vazio e ID de destino; confirma ID, nome, tamanho e pasta antes de devolver link. Não muda compartilhamento. Simulação valida localmente sem rede; testes isolados não comprovam upload real. WhatsApp ainda pendente.
Comandos: tools/agente/reel.py resumo|abrir|montar|conferir arquivo. Resumo de disco com IDs e contagens; abrir delega ao app de teste 9333; montar reaproveita reel_fala.py; conferir usa conferir_edicao.py --sem-ouvir (opcional --ouvir). Logs completos em D:/Kanivete/Testes/reel, saida limitada a 15 linhas e codigo de erro preservado. Validado: sintaxe, resumo, propagacao de erro e cinco testes isolados do upload; montagem e abertura no app ainda nao verificadas nesta etapa.

## Acelerar fala mantendo o tom (2026-11-26)
- Clipe: `c.v` = velocidade (1,12 = 112%; dura menos) e `c.tom` (ausente/true = mantém o tom; `false` = fita, voz fica aguda). Painel Controles de efeito → Velocidade: número em %, caixa "Manter o tom do áudio" (marcada por padrão), ferramenta R na borda do clipe.
- Exportação (`Functions/video_cutter._filtro_velocidade`): com tom → `rubberband=tempo=V:pitch=1:formant=preserved:transients=smooth` (0,5x a 4x, se o ffmpeg tiver o filtro) senão `atempo`. Prévia: grãos de 40 ms (`editor-audio.js`).
- Reel de depoimento longo (pedido da Isadora, TMB): 1,10x a 1,15x passa sem ser notado. Fora do Kanivete: `ffmpeg -filter_complex "[0:v]setpts=PTS/1.12[v];[0:a]rubberband=tempo=1.12:pitch=1:formant=preserved[a]"`.

## Piscada da janela inteira e vigia WebView (2026-11-28)
- Distinguir monitor preto de janela inteira: consultar `vigia_webview.log` no perfil registrado e os PIDs do WebView filho do app. Crescimento isolado da GPU não prova falta de RAM.
- `Functions/vigia_webview.py`: crescimento pede alívio do cache, sem encerrar a GPU. Contenção destrutiva fica para limite crítico ou RAM do sistema acabando. Recarga pontual preserva threads, callbacks e estado de saúde.
- Regressão isolada: `py -3.13 testes/teste_vigia_piscadas.py` (7 casos, sem acessar processos do usuário); complementar com `py -3.13 testes/teste_recuperacao_gpu.py`. Teste aprovado não substitui acompanhar recorrência durante edição real.

## polir_legendas.py (projeto montado fora do reel_fala)
`py -3.13 tools/agente/polir_legendas.py projeto.vknv [--aplicar]`: maiúscula depois de . ? !, fecha buraco de legenda ≤ 1,5 s,
sobe a legenda sobre GC/texto (estilo.py 32, igual ao app) e iguala a voz entre cortes (ganho + limiter). Edita a sequência ativa;
backup `.antes_polir.vknv`. Builder próprio (podcast, entrevista) roda isto antes do conferir_edicao. O app também sobe a legenda
sobre mídia "GC ..." (veLegEhGC). conferir_edicao não conta sigla solta (MCTI.) como legenda em maiúsculas.

## normalizar_volume, esticar_corte, folha_quadros (29/11)
- `tools/agente/normalizar_volume.py video [--so-medir]`: fora de -14/-16 LUFS normaliza só o áudio (loudnorm 2 passadas, vídeo copiado, troca no lugar). `exportar_conferencia.py` chama sozinho (`--sem-normalizar` só mede).
- `tools/agente/esticar_corte.py projeto TEMPO_FIM DELTA [--aplicar]`: conserto do "sílaba órfã"/palavra comida do checar_cortes, com ripple.
- `tools/agente/folha_quadros.py pasta saida.jpg`: quadros de vários vídeos numa imagem (PIL).
- Harness: `vigia_licoes.py` (KaniCode) avisa "[Harness · caminho]" na 1ª falha de arquivo inexistente, com onde ele existe.

## Photo: dois agentes ao mesmo tempo e limpeza de abas
`const A = KNV.como('aba321')` = a API presa ao documento do dono: fila única (nada se mistura nos awaits), reativa o documento do dono antes de cada chamada e marca de quem é cada doc novo. Chamada solta de `KNV.*` continua valendo (dono nulo).
`KNV.novo/abrir` fecham só as abas ULTRAPASSADAS do próprio dono (criadas pela API); nunca a de outro agente nem a que o Pailer abriu. Aba com alteração é arquivada em `D:\Kanivete\Photo\Arquivadas\*.iknv` antes de fechar (se não arquivar, fica). Limpeza sozinha a cada 5 min para aba do agente parada há 30 min. `KNV.abas()` lista com dono; `KNV.limparAbas({minutos, dono})` força. Teste: `testes/teste_photo_dois_agentes.py` (app na 9333).

## Luz e Cor: Textura, realces locais, LUT .cube, Sat × Luz
- `tex` (Textura), `hrec` (Recuperar realces), `sabr` (Abrir sombras): estágios locais na luma depois da LUT, ordem realces/sombras → Clareza → Textura (`VE_LC_FS_LOC` em editor-lc.js; `_lc_estagios` em video_cutter.py; `_shader_lc(..., extra=v)` em export_placa.py). Máscara dos realces limitada a ±0,06 do pixel (sem halo).
- Look: `v.cl` = LUT .cube importada ({nome, n, h, d}), `lutm` = intensidade; entra na LUT 3D do efeito (passo 10), então exporta sem código novo. Curva de matiz `sl` (Sat × Luz).
- Teste: `testes/teste_lc_local.py` (prévia WebGL × ffmpeg, headless) e `teste_lc_hsl.py`. Premiere ignora estes campos.

### Luz e Cor: Máscara (Power Window)
Seção "Máscara" do Luz e Cor: `mk` (0 nada, 1 círculo, 2 retângulo), `mkx/mky` centro %, `mkw/mkh` tamanho %, `mkf` suavidade, `mki` inverter. Limita TODA a correção do efeito (`veLcMascara`, shader VE_LC_FS_FIM mistura com o original). Exportação CPU: PNG da máscara por geq (`video_cutter._mascara_lc`) + maskedmerge; placa recusa (`motivo` = "máscara do Luz e Cor") e vai pela CPU. `mkr` rotação da janela. Rastreamento (Tracker do DaVinci): botões ◀◀ ◀| ■ |▶ ▶▶ e Limpar, eixos Pan/Tilt/Zoom/Rotação; usa `ve_rastrear` (Functions/rastreador.py) com job `lcmk*` (veOnRastro repassa a `veLcOnRastro`); dados em `v.mkt = {ref, pts:[[t fonte,x,y,esc,giro,conf]], e}`; prévia `veLcMascaraEm`; exportação `veLcMascaraAnim` → `mask.anim` → vídeo FFV1 da máscara (`_mascara_lc_video`). Teste: `testes/teste_lc_local.py` (casos 20–27).

### Luz e Cor: Nós (seriais, como no DaVinci)
Cada efeito `lc` do clipe é um nó; aplicados em série na ordem de `c.fx` (prévia e exportação já encadeiam). Faixa `#ve-lc-nos` no topo do painel: 01 → 02 →…, clique edita (`VELC.node`), duplo clique ou Ctrl+D liga/desliga, "+ Nó" ou Alt+S insere depois do atual (`veLcNoNovo`), "Apagar nó". `veLcFx(c)` devolve o nó atual; `veLcNos(c)` todos. Teste: caso 28–29 de `teste_lc_local.py`.

### Luz e Cor: Qualificador do nó (DaVinci Qualifier)
Seção "Qualificador HSL": faixa `qh/qw/qf/qs0/qs1/ql0/ql1`; `qn` = a faixa vira matte que limita TODA a correção do nó (× janela), tirada da entrada do nó. Acabamento: `qcb/qcw` (limpar preto/branco = níveis), `qb` (desfoque, fração 0,02·lado), `qni` inverter. Matte = LUT 3D cinza (`veLcQualLut`, exporta `o.qk`) → prévia VE_LC_FS_KEY + blur; ffmpeg `_lc_qual_params` (lut3d → extractplanes → lut → gblur → maskedmerge); placa recusa. "⌖ Pegar cor"/"⌖ +" (`veLcGotas`, amostra a entrada do nó), "Destacar" (`VELC.destacar`, só prévia, só o nó em edição), atalho "Pele". Teste: casos 30–32.

### Luz e Cor: Gerenciamento de cor (DaVinci Color Space Transform)
Primeira seção do painel. `cin` entrada (0 Rec.709, 1 S-Log3, 2 V-Log, 3 C-Log3, 4 LogC3, 5 Apple Log, 6 F-Log2, 7 N-Log; `VE_LC_CST`), `ctm` tom (0 nenhum, 1 simples por canal, 2 DaVinci pelo maior canal, padrão), `cout` saída (Gamma 2.4, sRGB, OETF 709), `cexp` exposição de entrada. `veLcCst`: log → linear → matriz de gamut (calculada das primárias, D65) → fora do gamut puxa para o cinza → tom → gama. Roda no começo de `veLcBuildLut` (LUT 65), então exportação ffmpeg/placa sem código novo; Premiere ignora. Teste: cinza 18% de cada log → 0,489; casos 33–34.

### Luz e Cor: Rodas HDR (zonas, como no DaVinci)
Seção "Rodas HDR (zonas)": Escuro, Sombra, Luz, Realce, cada uma com exposição (EV), temperatura, tint e saturação (`hz{d,s,l,h}{e,t,g,s}`), e `hzf` (suavidade). Zonas por EV do pixel em relação ao cinza 18% (`VE_LC_HDR_ZONAS`); Escuro/Sombra pesam tudo abaixo, Luz/Realce tudo acima. Conta em luz linear em `veLcHdr`, passo 8b de `veLcBuildLut` (depois das rodas): exporta pela mesma LUT. Teste `test_rodas_hdr_por_zona` (caso 35). Premiere ignora.

### Escopos: CIE, 2×2, zoom e avisos (DaVinci)
`frontend/js/editor-scopes.js`: modos em `VE_SC_MODOS` (onda, parade, vetor, histo, cie, quad). CIE 1931 xy com triângulo Rec.709 e D65 (`veScXy`, `veScCie`); 2×2 = parade, onda, vetorscópio e histograma (`veScQuad`); botão 2× amplia o vetorscópio (`VESC.zoom`, salvo em `ve-sc-zoom`); onda/parade/2×2 mostram % de estouro e preto (`veScClip`). Teste `testes/teste_scopes.py`.

### Luz e Cor: copiar grade e antes/depois (DaVinci)
`frontend/js/editor-lc.js`, faixa de nós: Copiar grade (`veLcCopiarGrade`, todos os nós lc do clipe em `VELC.grade`), Colar (`veLcColarGrade`: troca só os nós lc dos selecionados, ids novos, demais efeitos ficam), Do anterior / `=` (`veLcDoAnterior`, clipe anterior da mesma faixa). Antes|Depois / Alt+W = divisão (`VELC.cmp=1`, `cmpX`, Alt+arrastar no monitor); Original / Shift+D = sem correção (`cmp=2`). Só prévia (veLcDraw), entra na assinatura do cache (`veCacheSig`). Teste em `testes/teste_lc_local.py`.

### Luz e Cor: contorno da janela no monitor e fidelidade em vídeo log
`editor-lc.js` (fim, `veLcMk*`): com o painel Luz e Cor aberto e o nó com máscara, o monitor desenha a forma (linha cheia, tracejado = início da suavidade, alças laterais = largura/altura, bolinha = giro com Shift de 15°, dentro = mover), chamada em `veTfDesenhar` (editor-transform.js). Vale em camada de ajuste e com rastreamento.
Fidelidade (S-Log3 Sony 4K 10-bit full range, 2026-12-10): prévia × export erro médio 1,5/255 (era 8,3, esverdeado). Correções: proxy com `out_range=tv` + marca de cor (`gerar_proxy`, `_gerar_proxy_parcial`; proxy antigo em faixa cheia é refeito em `_proxy_integro`); quadro do original (`main.ve_quadro_original`) em PNG via rgb48 com a matriz da fonte; clipe com Luz e Cor exporta em `rgba64le` até a LUT (+~30% de tempo). Conferir cor SEMPRE contra a conta BT.709 exata do YUV cru (`D:/Kanivete/Testes/scripts/lcq_cmp2.py`): o atalho 10→8 bits do ffmpeg (7 e 8.1) erra ~1 ponto e o log multiplica por ~3.

## Pin de marionete (Puppet Pin) — frontend/js/editor-pin.js
Efeito `mo_pin` (soDesenho, exporta como camada desenhada). Ferramenta `pin` no grupo da Máscara: clique põe pino,
arrastar grava ◆ na agulha (sempre animado, interp. 'ease'), Alt+clique apaga; com a Seleção arrasta pinos.
Repouso em `f.v.pins`, posição em params ocultos `p<N>x/y` (até 12) → `c.k['fx.<id>.p<N>x']`; timeline mostra uma
faixa "Pin N" (x+y) via `vePinGrupo` em `veMoGrupo`. Loop (`f.v.loop`, `loopKf`): ciclo se o fim volta ao começo,
senão vai-e-volta (`vePinLoopT`, chamado em `veFxValues`). Deformação MLS rígido em malha WebGL (`vePinDeformar`).
API: `VEPIN_API.pino(ref,x,y) / mover(ref,j,x,y) / apagar / loop / lista`.

## Rastreio planar e Fixar cantos (corner pin)
- Efeito `cpin` (Perspectiva › Fixar cantos, `frontend/js/editor-cpin.js`; exportação `video_cutter._cpin_filtro/_cpin_animado`): 4 cantos em % da mídia, animáveis; "Editar cantos no monitor" = 4 alças. API: `VECP_API.aplicar(i, cantos)`, `.canto`, `.cantos(i)`.
- Rastreador › modo "Planar (4 cantos)" (`editor-rastro.js` + `Functions/rastreador.rastrear_planar`): referência deformada para a pose estimada + LK do resíduo (sem deriva). Aplicar a um clipe = Fixar cantos com quadros-chave. "Dedos por cima" (`VERT_API.dedos(alvo, lim, suave)`) = cópia do clipe rastreado acima, Luma Key + fosco de trilha alfa do alvo. API: `VERT_API.abrir(i)`, `.modo('planar')`, `.cantos(q)`, `.rastrear(1)`, `.aplicar(iAlvo)`.
- Opções do planar: "Tela com reflexo" (modo `planar:reflexo`) e "Ajustar às bordas" (`:bordas`, `_ajustar_bordas`: encaixa os lados na borda nítida, sentido da borda fixo do 1º quadro; 0,42 px no celular real). Não usar em superfície sem borda nítida (piora no sintético).
- Testes: `testes/teste_planar.py [--app]` (gabarito sintético: 0,04 px médio; vídeo real D:/Kanivete/Testes/tmp/palm.mp4 + gabarito por bordas D:/Kanivete/Testes/scripts/palm_gab_bordas.py), `testes/teste_cpin.py` (prévia × OpenCV × exportação).

## Projetos na nuvem (login Google + Drive) — Functions/nuvem_projetos.py
Photo, Vetor e Slider › Arquivo › Projetos na nuvem... (Photo: `frontend/js/imagem-nuvem.js`; Vetor/Slider: janela comum `frontend/js/nuvem-janela.js`, `nuvemJanela(cfg)`; ganchos `apos_salvar`/`antes_de_abrir` em vk_/sd_salvar e abrir). Login próprio (escopo `drive.file`), fila de envio ao salvar .iknv, conferência ao abrir, conflito vira cópia, cliente por grupos de Amostras/caminho. Drive: `KANIVETE Uploads/<Photo|Vetor|Slider> Kanivete/<cliente>/<AAAA-MM Mês>` (.iknv, .aknv, .dknv). CLI: `py -3.13 -m Functions.nuvem_projetos status|listar|enviar ARQ|baixar ID|cliente ARQ`. Teste: `D:/Kanivete/Testes/scripts/nuvem_teste.py` (APPDATA de teste já logado). Detalhes e pendências: KaniCode/docs/AUTONOMIA_NOTEBOOK.md.
Conta na Home (canto direito de cima): `frontend/js/home-conta.js` + `perfil()` (nome/foto via Drive `about.user`, cache 1 dia em `%APPDATA%/CaniveteDoPailer/nuvem/perfil.json`); deslogado mostra "Entrar com Google".
Ícone de nuvem (`hcNuvemIcones`, mesmo arquivo): no menu lateral e nos chips do Início para Photo, Vetor e Slider; aceso em `--primary` com conta conectada, apagado deslogado. App novo com nuvem: acrescentar em `HC_NUVEM_APPS`/`HC_NUVEM_CHIPS`.
Nuvem nos Recentes dos lobbys (`frontend/js/nuvem-lobby.js`, `nuvemRecentes({ferramenta, ext, cont, lista, chave, texto, grade, abrir, toast})`, sem seção separada desde 23/12): embrulha `ieRecentesRender`, `vkRecentesUi` e `sdLobby`; nuvenzinha em marca d'água no canto inferior direito de cada card (`nuvem_estado_locais`: ok acesa / enviando pulsa / mudou ou nuvem mais nova amarela / apagada = fora da nuvem); os que só existem na nuvem entram na lista como `.nl-so` (miniatura do Drive por `nuvem_miniaturas`, que vem do `contentHints.thumbnail` enviado junto); clique = `nuvem_baixar` + abrir; botão "Subir N para a nuvem" no título (`nuvem_subir_varios`). Subir todos os Recentes do Photo por fora do app: `D:/Kanivete/Testes/scripts/nuvem_subir_recentes.py`.
Miniaturas dos Recentes iguais nas três ferramentas: Photo, Vetor e Slider desenham cards `.ie-recentes-grade` com `.ie-recente-mini`; `klMiniaturas(cont, chave)` (`lobby.js`) busca por `ie_miniaturas`, que lê o cache `ie_miniaturas` ou a `previa.png` do zip (.iknv/.aknv/.dknv). O Vetor grava `previa.png` ao salvar (`vkPrevia()`, 1ª prancheta, `vk_salvar(doc, path, previa)`) e o cache ao abrir (`vkMiniaturaGravar`); .aknv antigo ganha miniatura na 1ª vez que abre.

## Suíte: aplicativos instaláveis
Página Aplicativos (`frontend/js/aplicativos.js`, `#page-aplicativos`): 9 apps protagonistas em cards (Instalar/Abrir/⋯).
App empacotado = pasta `frontend/apps/<id>/` com `app.json` (versao, css, js), carregado sob demanda (não vai no index.html).
`Functions/apps_suite.py`: estado (embutido em frontend/apps ou baixado em `<app>/apps/<id>`, este tem prioridade),
instalar (release latest: `apps.json` + `app-<id>.zip`, confere sha256/tamanho), desinstalar (marca em
`%APPDATA%/CaniveteDoPailer/apps_suite.json` e apaga a baixada; embutido nunca). Baixado é lido por `apps_ler` → blob
(a página é http do frontend). CI: `tools/empacotar_apps.py dist_apps`. Já empacotado: KaniBoard (`APPS_EMPACOTADOS`).
Modelos de IA nunca no pacote. Próximo app: mover arquivos, criar app.json, tirar do index.html, somar em APPS_EMPACOTADOS.

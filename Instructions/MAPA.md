# MAPA DO KANIVETE

> Gerado por `py -3.13 tools/mapa_geral.py` (lê o código; rode de novo depois de criar ferramenta, comando ou teste).
> Busca rápida: `py -3.13 tools/mapa_geral.py --busca <termo>`. Versão para o Jr/Worker: `Instructions/mapa.json`.
> Para achar uma função dentro de uma área: `py -3.13 tools/mapa_codigo.py vetor|imagem|editor --busca termo`.

## 1. Como o app funciona (arquitetura)
- **Janela**: `main.py` abre o pywebview (WebView2) com `frontend/index.html`. Toda a interface é HTML/CSS/JS em
  `frontend/` (um `<script>` por arquivo, carregados juntos; cada ferramenta é uma `div.tool-page` mostrada por
  `switchTool(id)` em `app.js`).
- **Ponte JS → Python**: `window.pywebview.api.<metodo>(...)` chama a classe `Api` do `main.py` (seção 5), que importa
  o módulo de `Functions/` só na hora do uso (abrir o app custa ~45 ms de Python). Progresso volta por `_js("funcao", ...)`.
- **Mídia**: `Functions/media_server.py` serve arquivos locais para o `<video>/<img>` (porta local).
- **Modelos de IA**: baixados sob demanda em `modelos_ia/` (ao lado do exe). Carregados só quando usados e soltos da
  memória quando ficam parados (`Functions/memoria.py`: 5 min; os da placa de vídeo, 3 min).
- **Uma instância só**: `Functions/instancia_unica.py`; abrir um arquivo com o app aberto manda para o que está aberto.
- **Atualização**: push na `main` → GitHub Actions gera o release → `Functions/updater.py` nos amigos.

## 2. Onde ficam as coisas
| O quê | Onde |
|---|---|
| Código Python das ferramentas | `Functions/*.py` (um módulo por ferramenta/assunto, seção 10) |
| Interface | `frontend/index.html`, `frontend/js/*.js`, `frontend/css/*.css`, `frontend/img`, `frontend/identidade` |
| Modelos de IA, ffmpeg, Blender, exiftool | `modelos_ia/` (dev) ou `dist/CaniveteDoPailer/modelos_ia/` (instalado) |
| Preferências | `%APPDATA%/CaniveteDoPailer` (`ie_prefs`: painéis, espaços de trabalho, estilos) |
| Caches (prévias de vídeo, render, PSD importados, imagens geradas) | `%LOCALAPPDATA%/CaniveteDoPailer/` (render e mídia: limpeza automática 20 GB / 30 dias) |
| Logs | `logs/` ao lado do exe (`erros.log` com teto de 2 MB) |
| Testes e saídas de teste | `testes/*.py` (código) → saídas sempre em `D:/Kanivete/Testes` (nunca no C) |
| Ferramentas de desenvolvimento | `tools/` (seção 8), Worker local em `tools/worker/` |
| Guias por assunto | `Instructions/` (seção 9); regras de trabalho em `CLAUDE.md` |
| Biblioteca de design (marcas, modelos, recursos) | `D:/Kanivete/Biblioteca` |

## 3. Caminhos entre ferramentas (pontes)
| De → Para | Como | Onde |
|---|---|---|
| Photo → Editor | camada/arte animada vira faixa (Animar) | `ponte-kanivete.js` |
| Vetor ↔ Photo | objeto inteligente vetorial no Photo (editar no Vetor, Ctrl+S devolve); vínculo vivo do .iknv no Vetor | `ponte-vetor-photo.js`, `Instructions/vetor-kanivete.md` §12 |
| Vetor → Editor 3D | objeto 3D do Vetor anima na Cena 3D (`enviar_editor_3d`) | `vetor-3d.js`, `editor-3d.js` |
| Vetor → Blender | render fotorrealista com rótulo (`render_blender`) | `vetor-blender.js`, `Functions/blender_render.py` |
| PSD → Editor | PSD/PSB vira Comp com camadas e texto editável | `editor-psd.js`, `Functions/psd_import.py` |
| Premiere ↔ Editor | abre .prproj; volta por XML do FCP7 | `Functions/premiere.py`, `Functions/premiere_xml.py` |
| Vetor ↔ Illustrator | .ai NATIVO montado no Illustrator; volta com pranchetas/camadas/texto | `Functions/ponte_illustrator.py`, `vetor-kanivete.md` §15 |
| Photo ↔ Photoshop | PSD de ida e volta (texto, forma, objeto inteligente, preenchimentos editáveis) | `Functions/editor_imagem.py` |
| Qualquer → IA local | gerar imagem (Z-Image/FLUX klein), preencher, céu, recorte, legendas, voz | seção 5, em cada ferramenta |

**Jr (Worker local, Qwen3 8B)**: recebe um contrato JSON e opera o app pelas mesmas APIs (`VKN.cmd`, `KNV.*`, estado `VE`):
`py -3.13 tools/worker/worker.py contrato.json` (Photo), `"app": "vetor"`/`"editor"` nos outros; código e testes:
`tools/worker/codigo.py`. Ferramentas que ele enxerga: `tools/worker/ferramentas*.json`. Guia: `Instructions/agente/worker.md`.
Para se localizar: este mapa (`mapa.json` é a versão compacta) e `--busca`.

## 4. Testar e operar sem abrir o app à mão
- App de teste: `APPDATA=D:\Kanivete\Testes\appdata TEMP=D:\Kanivete\Testes\tmp TMP=D:\Kanivete\Testes\tmp
  LOCALAPPDATA=D:\Kanivete\Testes\localappdata py -3.13 main.py --agente=9333` → Chrome DevTools em 127.0.0.1:9333
  (Playwright `connect_over_cdp`), rodar JS na página real com a API de verdade.
- Aplicar mudança sem reiniciar: `py -3.13 tools/recarregar.py [--py] [--ferramenta id]` (só `main.py` pede reinício).
- Editar código: `py -3.13 tools/patch.py arquivo.patch` (um `@@ arquivo` por bloco).

## 5. Ferramentas (menu do app) — arquivos, API, testes e guias

### 
#### Aplicativos — `switchTool('aplicativos')`

### Vídeo
#### Vídeo Kanivete — `switchTool('video-cutter')`
- **Interface**: `editor-3d-embalagem.js`, `editor-3d-luzes.js`, `editor-3d-mexer.js`, `editor-3d-placas.js`, `editor-3d-tela.js`, `editor-3d.js`, `editor-abas-projeto.js`, `editor-afx-pr.js`, `editor-atividade.js`, `editor-atributos.js`, `editor-audio.js`, `editor-autoframe-cliente.js`, `editor-autoframe.js`, `editor-autozoom.js`, `editor-caminho.js`, `editor-caneta.js`, `editor-colar-externo.js`, `editor-comandos.js`, `editor-comp-passa.js`, `editor-comp.js`, `editor-copiar.js`, `editor-cpin.js`, `editor-desempenho.js`, `editor-dock.js`, `editor-encoder.js`, `editor-estab.js`, `editor-ferramentas.js`, `editor-fila.js`, `editor-fumaca.js`, `editor-fx.js`, `editor-grafico.js`, `editor-guias.js`, `editor-jcut.js`, `editor-kaniedit.js`, `editor-keyframes.js`, `editor-lacunas.js`, `editor-lc.js`, `editor-legenda-premium.js`, `editor-marcadores.js`, `editor-medidor.js` …
- **Python**: `Functions/video_cutter.py`, `Functions/render_cache.py`, `Functions/autoframe.py`, `Functions/autoframe_modelos.py`, `Functions/transicoes.py`, `Functions/premiere.py`, `Functions/premiere_xml.py`, `Functions/cena3d.py`, `Functions/blender_cena.py`, `Functions/legendas.py`, `Functions/legendas_formatos.py`, `Functions/agente_midia.py`, `Functions/anti_noise.py`, `Functions/soundboard.py`, `Functions/psd_import.py`, `Functions/projeto.py`, `Functions/sincronizar.py`, `Functions/otimizar.py`, `Functions/media_server.py`
- **Automação (agente/Jr)**: estado em VE (VE.clips, VE.media, veSeek...), Cena 3D: window.VE3DAPI; Worker: executor_editor.js
- **API** (`pywebview.api.*`, 147): `audio_cutter_prepare(file_path)`, `audio_cutter_export(file_path, cuts, output_format="mp3", tracks=None, main_offset=0)`, `ve_projeto_suspender()`, `ve_texto_modelos()`, `ve_leg_premium_kani(blocos, titulos=None)`, `ve_leg_premium_enfase(clipes, total, palavras)`, `ve_leg_premium_cor(caminho, opcoes)`, `ve_transcrever(clipes, total, idioma="pt")`, `ve_transcrever_cancelar()`, `ve_salvar_legenda(itens, formato="srt", nome="legendas", pasta="")`, `ve_fontes()`, `ve_preparar_midia(path, mid, urgente=False, leve=False, fundo=False, trechos=None)`, `ve_area_transferencia(projeto="")`, `ve_area_seq()`, `ve_inverter_midia(path, a, b, job)`, `ve_estabilizar(path, a, b, cfg, job)`, `ve_estab_cancelar(job)`, `ve_rastrear(path, t0, t1, caixa, modo, taxa, job)`, `ve_rastro_parar(job)`, `ve_priorizar_midia(path)`, `ve_importar_dialogo()`, `ve_listar_pasta(path)`, `ve_ler_legenda(path)`, `ve_otimizar_fullhd(itens)`, `ve_otimizar_cancelar()`, `ve_copias_antigas(paths)`, `ve_encoder_estado()`, `ve_sincronizar_audio(ref_path, ref_s, ref_e, outro_path, outro_s, outro_e)`, `ve_localizar_lapela(ref_path, ref_s, ref_e, lapelas)`, `ve_salvar_png(dados)`, `ve_salvar_pngs(lote)`, `ve_txa_lista(entradas)`, `anti_noise_preparar(path)`, `ve_respiros(path, ini=0, dur=None, preset="normal", min_pausa=None, sobra=None, sobra_longa=None)`, `ve_peaks_faixa(path, ini, dur, n)`, `ve_sb_estado()`, `ve_sb_baixar()`, `ve_sfx_estado()`, `ve_sfx_baixar()`, `ve_sfx_gerar(texto, segundos=5)`, `ve_sfx_liberar()`, `ve_sb_abrir_pasta()`, `ve_render_listar(base, chave)`, `ve_render_trecho(base, chave, h, job)`, `ve_render_cancelar()`, `ve_comp_render(base, h, job)`, `ve_comp_pausar(pausar=True)`, `ve_ps_analisar(midias, base=None, nomes=None)`, `ve_ps_agrupar(midias, base=None, nomes=None)`, `ve_ps_buscar(ref, midias, base=None, ref_t=None, rosto=0)`, `ve_ps_estado(jid)`, `ve_ps_cancelar(jid)`, `ve_ps_pausar(sim=True)`, `ve_ps_referencia(caminho, t=None)`, `ve_ps_quem(caminho, pessoas, t=None)`, `ve_ps_rostos(itens, base=None)`, `ve_ps_revisar_gc(itens, base=None, nomes=None)`, `ve_ps_mini(caminho, t, base=None, caixa=None, lado=360)`, `ve_medir_volume(caminho)`, `ve_emenda_pontos(arquivo, a, b)`, `ve_emendar(original, trecho, k1, k2)`, `ve_arquivos_faltando(caminhos)`, `ve_drive_enviar(arquivo, link)`, `ve_drive_estado(eid)`, `ve_drive_cancelar(eid)`, `ve_drive_link_ok(link)`, `ve_comp_cancelar()`, `ve_ovt_render(base, h, job)`, `ve_psd_importar(path)`, `ve_mogrt_importar(path)`, `ve_mogrt_exportar(spec, saida="")`, `ve_c3d_inicio(base, h)`, `ve_c3d_lote(sessao, pasta)`, `ve_c3d_cancelar(sessao, pasta)`, `ve_c3d_fim(base, h, sessao, pasta, fps, n, recortar=False)`, `ve_c3d_pasta(base)`, `ve_remix(base, arquivo, alvo)`, `ve_roto_abrir(base, rid, video, a, b, qual=None)`, `ve_roto_estado(rid)`, `ve_roto_saude(rid, reparar=True)`, `ve_roto_base(rid, quadro, pontos, seguir=True)`, `ve_vst3_lista(atualizar=False)`, `ve_ofx_lista(atualizar=False)`, `ve_ofx_params(caminho, pid)`, `ve_vst3_abrir(caminho, cid, nome="")`, `ve_vst3_painel(pid, info, janela, rect, visivel)`, `ve_vst3_slot(sid, info, estado="")`, `ve_vst3_slot_painel(sid, janela, rect, visivel)`, `ve_vst3_slot_fechar_painel(sid)`, `ve_vst3_slot_restaurar(sid, estado)`, `ve_vst3_slot_novidades(prefixo="")`, `ve_vst3_slot_fechar(sid)`, `ve_vst3_painel_estado(pid)`, `ve_vst3_painel_fechar(pid)`, `ve_autozoom_rostos(pedidos)`, `ve_roto_pausar(sim=True)`, `ve_roto_congelar(rid)`, `ve_roto_qualidade(rid, qual, seguir=True)`, `ve_roto_refinar(rid, params)`, `ve_roto_cancelar(rid)`, `ve_roto_video(rid)`, `ve_3d_url(caminho)`, `ve_3d_estudio(spec)`, `ve_3d_estudio_video(spec)`, `ve_3d_estudio_progresso()`, `ve_3d_preparar(caminho, base=None)`, `ve_3d_blender_instalar()`, `ve_render_tocar(base, chave, hashes)`, `ve_render_mover(base, chave_antiga, chave_nova)`, `ve_render_limpar(base, chave=None)`, `ve_render_manutencao(base, max_gb=20, dias=30)`, `ve_render_info(base, chave=None)`, `ve_tamanhos_midia(paths)`, `ve_quadro_original(path, t, largura=2560)`, `ve_win_rect(titulo)`, `ve_win_hit(titulos, excluir=None)`, `ve_win_alpha(titulo, opacidade=1.0)`, `ve_win_prepare(titulo)`, `ve_win_place(titulo, x, y, w, h, maximizada=False)`, `ve_layout_load()`, `ve_layout_save(dados)`, `ve_agente_midia(cmd, args=None)`, `ve_agente_porta()`, `ve_project_save(path, dados, salvar_como=False, formato=None)`, `ve_cache_projeto(caminho="")`, `ve_converter_previas(itens)`, `ve_converter_parar()`, `ve_premiere_ponte(acao, dados=None)`, `ve_project_open(path=None)`, `af_analisar(musica, itens)`, `af_recomendar(musica, paths, dur_alvo=None, inicio_modo="inicio", manual=None)`, `af_planejar(musica, paths, modelo, dur_alvo=None, ordem="inteligente", semente=0, inicio_modo="inicio", manual=None, telas=True, cobrir=None, reserva=None)`, `af_recorte_sujeito(path, t=0.0, eh_video=True)`, `af_escolher(tipo)`, `afm_config()`, `afm_config_salvar(cfg)`, `afm_pasta_saida(base, cliente=None)`, `af_drive(url)`, `af_drive_cancelar()`, `afm_listar()`, `afm_salvar(modelo)`, `afm_apagar(mid)`, `afm_usou(mid, musica_i)`, `afm_escolher(tipo)`, `ve_autosave(chave, nome, dados, rapido=False)`, `ve_autosave_lista()`, `ve_project_thumb(path)`
- **Testes**: `testes/teste_export.py`, `testes/teste_play.py`, `testes/teste_premiere.py`, `testes/teste_premiere_xml.py`, `testes/teste_vetor_editor3d.py`
- **Guias**: `Instructions/editor-video.md`, `Instructions/agente/guia-edicao.md`, `Instructions/agente/plano-comp.md`, `Instructions/agente/cena-3d-editor.md`, `Instructions/agente/direcao-de-arte.md`, `Instructions/importar-premiere.md`, `Instructions/agente/ajuste-premiere.md`, `Instructions/agente/teste-4k.md`, `Instructions/agente/mapa-editor.md`

#### Kanivete Encoder — `switchTool('kanivete-encoder')`

#### Comprimir Vídeo — `switchTool('compressor-video')`
- **Python**: `Functions/compressor_video.py`
- **API** (`pywebview.api.*`, 4): `compressor_imagem(folder_path, force_fullhd=False)`, `compressor_imagem_file(file_path, force_fullhd=False)`, `compressor_video(folder_path, mode="copy", gpu="cpu", qualidade="equilibrada", destino="", subpastas=False)`, `compressor_video_file(file_path, mode="copy", gpu="cpu", qualidade="equilibrada")`

#### Converter Vídeo — `switchTool('video-converter')`
- **Python**: `Functions/videoconverter.py`
- **API** (`pywebview.api.*`, 2): `video_converter(folder_path, output_format)`, `video_converter_file(file_path, output_format)`
- **Guias**: `Instructions/video-converter.md`

#### Baixar Vídeo — `switchTool('video-downloader')`
- **Python**: `Functions/videodownloader.py`
- **API** (`pywebview.api.*`, 8): `video_cutter_prepare(file_path)`, `video_cutter_export(file_path, segments, output_format="mp4", qualidade="medium", resolucao="original", usar_gpu=True, pasta_saida=None, sem_audio=False, camadas=None, audio_segments=None, duracao=None, audio_clipes=None, legendas=None, quadro=None, opcoes=None)`, `video_cutter_audio_fonte()`, `video_cutter_add_audio(path)`, `video_cutter_add_media(path)`, `video_cutter_cancel_export()`, `video_downloader_info(url)`, `video_downloader(url, destino="", formato="mp4", qualidade="compativel")`
- **Guias**: `Instructions/video-downloader.md`

#### Logger Pro — `switchTool('organizador-videos')`
- **Python**: `Functions/organizador_de_videos.py`, `Functions/snapshot_logger.py`
- **API** (`pywebview.api.*`, 2): `escanear_cameras_videos(folder_path)`, `organizador_videos(folder_path, operadores=None, nome_projeto_premiere=None)`

### Áudio
#### Sound Kanivete — `switchTool('sound-kanivete')`
- **Interface**: `som-dock.js`, `som-espectro.js`, `som-gravar.js`, `som-motor.js`, `som-paineis.js`, `som-texto.js`, `som-tts.js`, `som.js`, `som.css`
- **Python**: `Functions/sound_kanivete.py`, `Functions/sk_gravar.py`, `Functions/sk_espectro.py`, `Functions/sk_banco_vozes.py`
- **Automação (agente/Jr)**: window.SKN (som.js): novo, importar, cortar, alterarClipe, exportar, estado...
- **API** (`pywebview.api.*`, 24): `sk_info(path)`, `sk_trecho(arq, k, sr=48000)`, `sk_auto(acao, proj=None, caminho=None, pid=None)`, `sk_gravar(acao, dispositivo=None, caminho=None, sr=48000, canais=1)`, `sk_ir(tamanho=1.2)`, `sk_espectro(arq, t0, t1, cols=1200, rows=256)`, `sk_salvar(proj, caminho)`, `sk_abrir(caminho)`, `sk_congelar(faixa, sr=48000)`, `sk_exportar(proj, caminho, op=None)`, `sk_medir(proj, op=None)`, `sk_processar(arq, efeito, op=None)`, `sk_transcrever(proj, idioma="pt", faixas=None)`, `sk_lufs(arq, de=0, dur=None)`, `sk_silencios(arq, de=0, dur=None, limiar=-40, minimo=0.6)`, `sk_pasta_padrao()`, `sk_vozes()`, `sk_voz_criar(nome, arq, op=None)`, `sk_banco(acao="estado", vid=None)`, `sk_voz_desenhar(instruct, seed=0, texto=None)`, `sk_voz_apagar(voz_id)`, `sk_voz(voz_id, texto, op=None)`, `sk_dialogo(modo, tipos=None, nome="")`, `ke_parar(tipo=None)`
- **Testes**: `testes/teste_som.py`, `testes/teste_som_atalho_ke.py`, `testes/teste_som_inout.py`, `testes/teste_som_voz.py`
- **Guias**: `Instructions/sound-kanivete.md`

#### Converter Áudio — `switchTool('converter-audio')`
- **Python**: `Functions/convertermp3.py`, `Functions/audio_cutter.py`
- **API** (`pywebview.api.*`, 4): `converter_audio(folder_path, output_format)`, `converter_audio_file(file_path, output_format)`, `converter_imagem(folder_path, output_format)`, `converter_imagem_file(file_path, output_format)`

#### Transcrever — `switchTool('transcrever-audio')`
- **Python**: `Functions/transcreveraudio.py`, `Functions/transcrever_cena.py`
- **API** (`pywebview.api.*`, 4): `transcrever_audio(folder_path, model, language)`, `transcrever_audio_file(file_path, model, language)`, `transcrever_salvar_txt(texto, pasta_origem)`, `transcrever_cena(folder_path)`
- **Guias**: `Instructions/transcrever-audio.md`

#### Melhorar Áudio — `switchTool('melhorar-audio')`
- **Python**: `Functions/melhorar_audio.py`, `Functions/melhorar_audio_runner.py`
- **API** (`pywebview.api.*`, 3): `melhorar_audio(caminho)`, `melhorar_audio_midia(caminho, mid)`, `melhorar_audio_cancelar()`
- **Guias**: `Instructions/melhorar-audio.md`

#### Geração de Voz — `switchTool('omnivoice')`
- **Python**: `Functions/omnivoice_tool.py`, `Functions/omnivoice_runner.py`
- **API** (`pywebview.api.*`, 7): `omnivoice_status()`, `omnivoice_download()`, `omnivoice_create_voice(name, audio_path, ref_text="", options=None)`, `omnivoice_update_voice(voice_id, name, ref_text)`, `omnivoice_delete_voice(voice_id)`, `omnivoice_synthesize(voice_id, text, options=None)`, `omnivoice_save_output(path)`

### Imagem
#### Photo Kanivete — `switchTool('editor-imagem')`
- **Interface**: `imagem-ajustes.js`, `imagem-api.js`, `imagem-arquivo.js`, `imagem-arrastar-valor.js`, `imagem-atalhos.js`, `imagem-cameraraw.js`, `imagem-caneta.js`, `imagem-cena.js`, `imagem-cor.js`, `imagem-dissolver.js`, `imagem-diversos.js`, `imagem-dock.js`, `imagem-estilo.js`, `imagem-fatias.js`, `imagem-ferramentas.js`, `imagem-filtros.js`, `imagem-fx.js`, `imagem-galeria.js`, `imagem-gerador.js`, `imagem-guias.js`, `imagem-harmonizar.js`, `imagem-janela.js`, `imagem-nucleo.js`, `imagem-nuvem.js`, `imagem-paineis.js`, `imagem-prancheta.js`, `imagem-recuperar.js`, `imagem-retoque.js`, `imagem-texto.js`, `imagem-wasm.js`, `ponte-kanivete.js`, `imagem.css`
- **Python**: `Functions/editor_imagem.py`, `Functions/gerador_imagem.py`, `Functions/preencher_conteudo.py`, `Functions/ceu.py`, `Functions/recorte_pro.py`, `Functions/ampliar_imagem.py`, `Functions/fontes.py`, `Functions/psd_texto_modelo.py`, `Functions/psd_so_modelo.py`, `Functions/amostras.py`, `Functions/recuperar.py`
- **Automação (agente/Jr)**: window.KNV (imagem-api.js); diagramar: KNV.cena / tools/knv.py; Worker: executor.js
- **API** (`pywebview.api.*`, 37): `ie_curar(regiao, mascara, dx, dy, difusao=0)`, `ie_preencher_ia(regiao, mascara, expandir=None)`, `ie_ceu_mascara(foto, deslocar=0, esmaecer=0)`, `ie_ceu_cor(ceu_png)`, `ie_preencher_conteudo(regiao, mascara, raio=6)`, `ie_instalar_fonte(familia)`, `ie_abrir(path)`, `ie_liberar(doc)`, `ie_mascara_assunto(png_b64, modelo="birefnet-lite")`, `ie_recorte_pro(png_b64)`, `ie_gerador_estado(modelo=None)`, `ie_gerador_baixar(modelo=None)`, `ie_gerar(spec)`, `ie_gerador_cancelar(job)`, `ie_gerador_parar()`, `ie_gerador_remover()`, `ie_fechar(doc)`, `ie_salvar_inicio(doc)`, `ie_salvar(spec)`, `ie_salvar_iknv(spec)`, `ie_exportar(spec)`, `ie_cor_lut(perfil="FOGRA39")`, `ie_cor_converter(lista, sentido="rgb_cmyk", perfil="FOGRA39")`, `ie_cor_perfis()`, `ie_exportar_fatias(spec)`, `ie_dialogo_abrir(multiplos=True)`, `ie_dialogo_salvar(nome, ext="psd", pasta="")`, `ie_colar_windows()`, `ie_miniaturas(paths)`, `ie_miniatura_gravar(path, data_url)`, `ie_baixar_imagem(url)`, `ie_soltar_memoria(tokens)`, `ie_existe(path)`, `ie_prefs(dados=None)`, `ie_amostras(origem="photoshop")`, `ie_amostras_gravar(caminho, lista)`, `ie_fonte_url(arquivo)`
- **Testes**: `testes/teste_barra.py`, `testes/teste_cameraraw.py`, `testes/teste_caneta.py`, `testes/teste_ceu.py`, `testes/teste_conteudo.py`, `testes/teste_corte_alt.py`, `testes/teste_dissolver.py`, `testes/teste_editar.py`, `testes/teste_filtros.py`, `testes/teste_galeria.py`, `testes/teste_generativo.py`, `testes/teste_guias.py`, `testes/teste_imagem.py`, `testes/teste_laco.py`, `testes/teste_pincel.py`, `testes/teste_psd_deg_app.py`, `testes/teste_psd_forma.py`, `testes/teste_psd_pre.py`, `testes/teste_psd_refs.py`, `testes/teste_psd_so.py`, `testes/teste_psd_texto.py`
- **Guias**: `Instructions/editor-imagem.md`, `Instructions/agente/design-photo-kanivete.md`, `Instructions/agente/plano-cena.md`, `Instructions/agente/direcao-carrossel.md`, `Instructions/agente/diretor-de-arte.md`, `Instructions/agente/mapa-imagem.md`

#### Vetor Kanivete — `switchTool('vetor-kanivete')`
- **Interface**: `ponte-vetor-photo.js`, `vetor-3d.js`, `vetor-aparencia.js`, `vetor-api.js`, `vetor-arquivo.js`, `vetor-blender.js`, `vetor-cena.js`, `vetor-construir.js`, `vetor-cores.js`, `vetor-desenho.js`, `vetor-dock.js`, `vetor-ferramentas.js`, `vetor-fonte.js`, `vetor-malha.js`, `vetor-novo.js`, `vetor-nucleo.js`, `vetor-padroes.js`, `vetor-paineis.js`, `vetor-perspectiva.js`, `vetor-pinceis.js`, `vetor-pranchetas.js`, `vetor-producao.js`, `vetor-recuperar.js`, `vetor-reguas.js`, `vetor-revisor.js`, `vetor-saida.js`, `vetor-separacoes.js`, `vetor-simbolos.js`, `vetor-texto.js`, `vetor-tracar.js`, `vetor-transformar.js`, `vetor-vinculos.js`, `vetor.css`
- **Python**: `Functions/vetor_kanivete.py`, `Functions/vetor_importar.py`, `Functions/vetor_exportar.py`, `Functions/vetor_saida.py`, `Functions/vetor_fonte.py`, `Functions/ponte_illustrator.py`, `Functions/blender_render.py`
- **Automação (agente/Jr)**: window.VKN (VKN.cmd(nome, args) = os comandos abaixo; VKN.mapa(), VKN.fechamento(), VKN.cena); Worker: executor_vetor.js
- **API** (`pywebview.api.*`, 45): `vk_baixar_ghostscript()`, `vk_exportar_ai(doc_py, doc_salvar, path, opcoes)`, `vk_illustrator_disponivel()`, `vk_exportar_ai_nativo(doc_py, path, opcoes=None)`, `vk_exportar_eps(doc_py, path, opcoes)`, `vk_fonte_eixos(fam, estilo="Regular")`, `vk_recarregar(prefixo="Functions.")`, `vk_abrir(path)`, `vk_salvar(doc, path, previa=None)`, `vk_texto_geometria(spec)`, `vk_icone(nome, estilo="outline")`, `vk_tracar(arquivo, op=None)`, `vk_vetorizar(arquivo, cores=6, area_min=12, ignorar_fundo=True)`, `vk_blender_estado()`, `vk_blender_instalar()`, `vk_blender_render(cena)`, `vk_ler_texto(caminho)`, `vk_ler_csv(caminho)`, `vk_juntar_pdfs(lista, saida, padrao="x4")`, `vk_ampliar(arquivo, escala=2, tipo="foto")`, `vk_registrar_fontes(lista)`, `vk_autosalvar(doc, meta=None)`, `vk_recuperaveis()`, `vk_recuperar(uid)`, `vk_descartar_recuperacao(uid)`, `vk_bibliotecas_cor()`, `vk_ler_biblioteca(arquivo, cond="FOGRA39")`, `vk_qr(texto, correcao="M")`, `vk_fonte_glifos(fam, estilo="Regular")`, `vk_exportar_fonte(spec)`, `vk_booleana(op, formas)`, `vk_deslocar(formas, dist, junc="miter", miter=4)`, `vk_contornar_traco(formas)`, `vk_regioes(formas)`, `vk_faca(formas, linha)`, `vk_canais_imagem(path, mascara=None, cond="FOGRA39")`, `vk_empacotar(doc, pasta, opcoes=None)`, `vk_cores_tela(lista, cond="FOGRA39")`, `vk_rgb_para_cmyk(lista, cond="FOGRA39")`, `vk_imagem_info(path)`, `vk_vinculos_estado(lista)`, `vk_salvar_png(dados, path)`, `vk_perfis()`, `vk_exportar_pdf(doc, path, opcoes)`, `vk_dialogo(modo, tipos=None, nome="")`
- **Testes**: `testes/teste_blender.py`, `testes/teste_fonte.py`, `testes/teste_illustrator.py`, `testes/teste_ponte.py`, `testes/teste_pranchetas.py`, `testes/teste_vetor.py`, `testes/teste_vetor_paineis.py`
- **Guias**: `Instructions/vetor-kanivete.md`, `Instructions/agente/mapa-vetor.md`, `Instructions/agente/plano-economia-ponte-vetor-photo.md`

#### Converter Imagem — `switchTool('converter-imagem')`
- **Python**: `Functions/converterimagem.py`

#### Comprimir Imagem — `switchTool('compressor-imagem')`
- **Python**: `Functions/compressor_imagem.py`
- **Guias**: `Instructions/compressor-imagem.md`

#### Remover Fundo — `switchTool('remover-fundo')`
- **Python**: `Functions/removerfundo.py`, `Functions/recorte_pro.py`
- **API** (`pywebview.api.*`, 4): `sd_preaquecer_fundo()`, `remover_fundo(folder_path, modelo="isnet")`, `remover_fundo_file(file_path, modelo="isnet")`, `remover_fundo_salvar(indices, pasta_destino)`
- **Guias**: `Instructions/remover-fundo.md`, `Instructions/agente/remover-fundo.md`

#### Organizar Imagens — `switchTool('organizador-imagens')`
- **Python**: `Functions/organizador_de_imagens.py`
- **API** (`pywebview.api.*`, 1): `organizador_imagens(folder_path, modo="completa")`
- **Guias**: `Instructions/organizador-imagens.md`

#### Gerar Favicon — `switchTool('favicon')`
- **Python**: `Functions/faviconconverter.py`
- **API** (`pywebview.api.*`, 1): `favicon_generator(image_path, site_name, theme_color)`
- **Guias**: `Instructions/favicon-generator.md`

### Reuniões
#### Ata Kanivete — `switchTool('ata-kanivete')`

### Códigos
#### QR Code — `switchTool('qr-kanivete')`

### Quadros
#### KaniBoard — `switchTool('kaniboard')`

### Apresentação
#### Slider Kanivete — `switchTool('slider-kanivete')`

### 3D
#### Lux Kanivete — `switchTool('lux-kanivete')`

### Web
#### GDrive Dumper — `switchTool('gdrive-dumper')`
- **Python**: `Functions/gdrive_dumper.py`
- **API** (`pywebview.api.*`, 6): `gdrive_check()`, `gdrive_analyze(url)`, `gdrive_dump(url, destino, perfil="rapida", comprimir=False)`, `gdrive_pause()`, `gdrive_resume()`, `gdrive_cancel()`
- **Guias**: `Instructions/gdrive-dumper.md`

#### Web Scraper — `switchTool('web-scraper')`
- **Python**: `Functions/webscraper.py`, `Functions/cerebro_local.py`
- **API** (`pywebview.api.*`, 9): `web_scraper_analyze(url)`, `web_scraper_download(url, mode, destino)`, `web_scraper(url, tipo, destino)`, `web_scraper_csv(url)`, `cerebro_load()`, `cerebro_save(content)`, `cerebro_exists()`, `cerebro_remove()`, `cerebro_select_file()`
- **Guias**: `Instructions/webscraper.md`, `Instructions/cerebro.md`

### API geral (app, janela, preferências, arquivos) — 130 métodos
`select_folder(tool)`, `select_file(tool, directory=None)`, `select_image(tool)`, `open_folder(path)`, `hardware_estado()`, `hardware_definir_modo(modo)`, `pasta_render(caminho)`, `nuvem_status()`, `nuvem_entrar()`, `nuvem_perfil(forcar=False)`, `nuvem_cancelar()`, `nuvem_sair()`, `nuvem_listar(ferramenta="photo")`, `nuvem_baixar(arquivo_id)`, `nuvem_estado_locais(paths)`, `nuvem_subir_varios(paths)`, `nuvem_miniaturas(itens)`, `nuvem_cliente(path, grupos=None)`, `nuvem_definir_cliente(path, cliente)`, `nuvem_enviar_agora(path)`, `nuvem_config()`, `nuvem_definir_config(dados)`, `nuvem_escolher_pasta(ferramenta=None)`, `nuvem_sincronizar()`, `nuvem_abrir_pasta(ferramenta=None)`, `kani_estado()`, `kani_baixar()`, `kani_enviar(cid, mensagens, ferramenta="", tela="")`, `kani_tela_ok()`, `kani_parar(cid)`, `kani_voz(ligar=True)`, `musicas_listar(filtros=None)`, `musicas_analisar()`, `musicas_trocar_pasta()`, `musicas_openverse(texto="", genero="", duracao="", pagina=1)`, `musicas_openverse_baixar(item)`, `musicas_url(path)`, `kani_agente_precisa(texto)`, `kani_agente(job, pedido, historico=None, anexos=None, recentes=None)`, `kani_maos_resposta(i, res)`, `kani_ditado_iniciar()`, `kani_ditado_nivel()`, `kani_ditado_parar(transcrever=True)`, `kani_abrir_link(url)`, `kani_anexar()`, `kani_agente_avaliar(job, nota)`, `kani_memoria_comando(texto)`, `kani_agente_parar(job)`, `kani_criar_tipo(texto, anterior=None)`, `kani_baixar_modelo(tipo)`, `kani_criar(job, tipo, pedido)`, `kani_criar_url(path)`, `kani_salvar_como(path)`, `kani_falar(texto, chave="")`, `lux_salvar(caminho, dados, previa=None)`, `lux_abrir(caminho)`, `sd_salvar(caminho, doc, previa=None)`, `sd_abrir(caminho)`, `sd_url(caminho)`, `sd_quadro(job, i, data_url)`, `sd_exportar(job, formato, caminho, doc=None, opcoes=None)`, `sd_exportar_pdf_vetor(caminho, pacote)`, `sd_exportar_html(caminho, pacote)`, `sd_gravar_imagem(caminho, data_url)`, `sd_gravar_midia(data_url, nome="colado")`, `sd_remover_fundo(caminho)`, `sd_importar_pptx(caminho)`, `sd_importar_pdf(caminho)`, `sd_kani(acao, dados=None)`, `plugins_pessoais_listar()`, `plugin_pessoal(pid, funcao, args=None)`, `plugin_pessoal_recarregar(pid)`, `apps_estado()`, `apps_instalar(aid)`, `apps_ler(aid, nome)`, `apps_desinstalar(aid)`, `kb_listar()`, `kb_novo(nome="Sem título", doc=None)`, `kb_abrir(bid)`, `kb_salvar(bid, doc, thumb="")`, `kb_renomear(bid, nome)`, `kb_favoritar(bid, fav=True)`, `kb_duplicar(bid)`, `kb_apagar(bid)`, `kb_midia(bid, data_url, nome="colado")`, `kb_midia_arquivo(bid, caminho="")`, `kb_exportar_png(data_url, nome="KaniBoard")`, `qr_previa(p)`, `qr_exportar(p, formato)`, `qr_copiar(p)`, `qr_escolher_logo()`, `ata_listar()`, `ata_abrir(sid)`, `ata_salvar(sid, doc)`, `ata_apagar(sid)`, `ata_importar()`, `ata_buscar(termo)`, `ata_tarefas()`, `ata_marcar_tarefa(sid, i, feito=True)`, `ata_estilos()`, `ata_meet_abrir(link="", auto=False)`, `ata_meet_cmd(acao)`, `ata_meet_estado()`, `ata_cancelar(sid)`, `ata_processar(sid)`, `ata_reescrever(sid)`, `ata_pdf(sid)`, `ata_docx(sid)`, `ata_audio(sid, faixa="mix")`, `ke_presets()`, `ke_arquivo_info(path)`, `ke_escolher_arquivos()`, `ke_arquivo_converter(entrada, preset, pasta_saida=None, usar_gpu=True)`, `reveal_file(path)`, `open_file(path)`, `select_video_file(tool)`, `ls_save(dados)`, `prefs_load()`, `prefs_save(dados)`, `check_update()`, `apply_update()`, `fechar_visto()`, `reiniciar_marcar()`, `sair_app()`, `toggle_fullscreen()`, `janela_cmd(acao)`, `janela_propria()`, `janela_ativar()`, `on_webview_ready(sender, args)`, `on_new_window_request(sender, args)`

## 6. Vetor Kanivete — comandos `VKN.cmd(nome, args)` (158; a interface, o Claude e o Jr usam os mesmos)
- `vetor-3d.js`: `girar_3d` (3D girar), `extrudar_3d` (3D extrudar), `editar_3d` (editar 3D), `mapear_arte` (mapear arte no 3D), `limpar_mapas` (tirar artes mapeadas), `expandir_3d` (expandir 3D)
- `vetor-aparencia.js`: `aparencia` (aparência), `efeito` (efeito), `expandir_aparencia` (expandir aparência)
- `vetor-api.js`: `ajuda` (ajuda), `novo` (novo documento), `documento` (propriedades do documento), `retangulo` (retângulo), `elipse` (elipse), `poligono` (polígono), `estrela` (estrela), `linha` (linha), `caminho` (caminho), `texto` (texto), `imagem` (colocar imagem), `trocar_imagem` (trocar imagem), `alterar` (alterar), `mover` (mover), `posicionar` (posicionar), `redimensionar` (redimensionar), `girar` (girar), `refletir` (refletir), `matriz` (transformar), `alinhar` (alinhar), `distribuir` (distribuir), `organizar` (organizar), `agrupar` (agrupar), `desagrupar` (desagrupar), `mascara` (criar máscara de corte), `soltar_mascara` (soltar máscara), `composto` (criar caminho composto), `pathfinder` (Pathfinder), `deslocar` (deslocar caminho), `contornar_traco` (contornar traço), `contornos` (criar contornos), `duplicar` (duplicar), `apagar` (apagar), `selecionar` (selecionar), `mover_para_camada` (mover para camada), `nova_camada` (nova camada), `camada` (alterar camada), `nova_prancheta` (nova prancheta), `prancheta` (alterar prancheta), `amostra` (nova amostra), `cores_padrao` (cor de preenchimento/traço atual), `mapa` (mapa), `info` (info)
- `vetor-arquivo.js`: `abrir` (abrir), `importar` (colocar arquivo), `salvar` (salvar), `exportar_pdf` (exportar PDF), `empacotar` (empacotar), `exportar_imagem` (exportar imagem), `exportar_svg` (exportar SVG), `converter_cmyk` (converter cores para CMYK), `preto_texto` (textos pretos em 100K), `sobreimprimir_preto` (sobreimprimir preto 100K), `tirar_sobre_branco` (tirar sobreimpressão do branco), `engrossar_tracos` (traços finos → 0,25 pt), `limpar` (limpar pontos soltos e vazios)
- `vetor-blender.js`: `enviar_editor_3d` (objeto 3D → cena 3D do Editor (animar)), `render_blender` (render fotorrealista (Blender))
- `vetor-cena.js`: `cena` (cena (HTML → objetos))
- `vetor-construir.js`: `construtor` (construtor de formas), `pathfinder2` (Pathfinder), `tesoura` (tesoura), `faca` (faca), `juntar` (juntar), `media` (média)
- `vetor-cores.js`: `bibliotecas_cor` (bibliotecas de cor), `cores_biblioteca` (cores da biblioteca), `cor_biblioteca` (cor da biblioteca), `cores_arte` (cores da arte), `recolorir` (recolorir arte)
- `vetor-desenho.js`: `lapis` (lápis), `simplificar` (simplificar caminho), `bolha` (pincel de bolha), `borracha` (borracha), `setor` (setor), `arco` (arco), `qrcode` (QR code), `icone` (ícone), `degrade` (degradê), `mesclar` (mesclar), `mescla` (opções da mesclagem), `expandir_mescla` (expandir mesclagem), `vetorizar` (traçado de imagem), `ampliar_imagem` (ampliar imagem (IA))
- `vetor-ferramentas.js`: `definir_subs` (editar pontos), `mover_prancheta` (mover prancheta)
- `vetor-fonte.js`: `fonte_modelo` (modelo de fonte), `exportar_fonte` (exportar fonte)
- `vetor-malha.js`: `criar_malha` (criar malha), `malha_no` (nó da malha)
- `vetor-padroes.js`: `criar_padrao` (criar padrão), `padrao` (aplicar padrão)
- `vetor-perspectiva.js`: `grade_perspectiva` (grade de perspectiva), `perspectiva_colocar` (colocar na perspectiva), `perspectiva_retangulo` (retângulo em perspectiva), `perspectiva_caixa` (caixa em perspectiva)
- `vetor-pinceis.js`: `criar_pincel` (criar pincel), `pincel` (aplicar pincel), `pinceis` (pincéis), `expandir_pincel` (expandir pincel), `marionete` (distorção de marionete)
- `vetor-pranchetas.js`: `nova_prancheta` (nova prancheta), `organizar_pranchetas` (reorganizar pranchetas), `duplicar_prancheta` (duplicar prancheta), `ordem_prancheta` (ordem da prancheta), `prancheta_caixa` (tamanho da prancheta), `mover_prancheta` (mover prancheta), `serie_pranchetas` (série numerada)
- `vetor-producao.js`: `faca_caixa` (faca de caixa), `pintura_dinamica` (pintura dinâmica)
- `vetor-recuperar.js`: `recuperacao` (recuperação)
- `vetor-reguas.js`: `guia` (guia), `exibir` (exibir)
- `vetor-revisor.js`: `revisar` (revisar (diretor de arte))
- `vetor-saida.js`: `exportar_ai` (salvar como .ai), `exportar_eps` (exportar EPS), `exportar_ativos` (exportar ativos para telas)
- `vetor-separacoes.js`: `separacoes` (visualização de separações), `tinta_em` (tinta no ponto), `exportar_separacoes` (exportar separações)
- `vetor-simbolos.js`: `criar_simbolo` (criar símbolo), `colocar_simbolo` (colocar símbolo), `redefinir_simbolo` (redefinir símbolo), `soltar_simbolo` (soltar símbolo), `simbolos` (símbolos), `mascara_opacidade` (máscara de opacidade), `soltar_mascara_opacidade` (soltar máscara de opacidade), `mala_direta` (mala direta)
- `vetor-texto.js`: `texto_caminho` (texto em caminho), `texto_em_forma` (texto em forma), `encadear` (encadear textos), `desencadear` (remover encadeamento), `estilo_texto` (estilo de texto), `estilos_texto` (estilos de texto), `juntar_textos` (juntar textos), `glifos` (glifos da fonte), `inserir_texto` (inserir texto), `retocar_letra` (retocar letra), `desvio_texto` (contorno de texto), `colunas` (colunas de texto), `fonte_eixos` (eixos da fonte)
- `vetor-tracar.js`: `vetorizar` (traçado de imagem), `selecionar_mesma_cor` (selecionar mesma cor)
- `vetor-transformar.js`: `repetir` (repetir transformação), `transformar_cada` (transformar cada), `distribuir_espaco` (distribuir espaçamento)
- `vetor-vinculos.js`: `vinculos` (vínculos), `revincular` (substituir imagem), `atualizar_vinculo` (atualizar vínculo)

## 7. Photo Kanivete — `window.KNV` (86 métodos; detalhes em `frontend/js/imagem-api.js`)
`novo`, `doc`, `camadas`, `ativar`, `info`, `definirVisibilidade`, `renomear`, `conferir`, `cmd`, `nova`, `colocar`, `transformar`, `girar`, `escalar`, `caixa`, `alinhar`, `encostar`, `caixaGrupo`, `mover`, `moverPara`, `modo`, `ajuste`, `objetoInteligente`, `atenuar`, `colarDentro`, `substituirTexto`, `preenchimentoGenerativo`, `expansaoGenerativa`, `variacaoGenerativa`, `substituirCeu`, `preencherConteudo`, `preenchimento`, `preenchimentoDegrade`, `duplicar`, `removerFundo`, `borrachaMagica`, `gerar`, `selecionar`, `selecionarPoligono`, `preencher`, `forma`, `degrade`, `pincel`, `lote`, `definirPadrao`, `salvar`, `abrir`, `fecharDoc`, `fecharTudo`, `texto`, `ajustarTexto`, `efeito`, `formas`, `revisarPeca`, `revisarGabarito`, `revisarDirecao`, `revisar`, `mapa`, `layoutGuias`, `novaGuia`, `guias`, `limparGuias`, `guiasDaForma`, `fatiasDasGuias`, `ajustar`, `cena`, `cenaFonte`, `exportar`, `marca`, `instalarFonte`, `fontes`, `ver`, `variacoes`, `etapa`, `referencia`, `comparar`, `receita`, `levarParaEditor`, `exportarRapido`, `recursosNovos`, `png`, `cor`, `dialogos`, `automacao`, `dialogo`, `responder`

**Editor — Cena 3D `window.VE3DAPI`** (16): `nova`, `modelo`, `aparencia`, `partes`, `duplicar`, `renomear`, `zerar`, `definir`, `kf`, `doVetor`, `limparKf`, `cena`, `remover`, `info`, `renderizar`, `quadro`

## 8. Ferramentas de desenvolvimento (`tools/`)
- `tools/worker/arquiteto.py` — Arquiteto Local B: opcao local para planejar tarefas do Canivete sem substituir o Claude
- `tools/worker/arquiteto_ui.py` — Interface local do Arquiteto B
- `tools/worker/codigo.py` — Code Worker / Debug Worker: o Qwen3 8B local faz o trabalho braçal de infraestrutura (buscar, ler, trocar trecho,
- `tools/worker/entrevista.py` — Entrevista do assistente local (Canivete Worker): mesmos pedidos para cada modelo do Ollama, mede acerto de
- `tools/worker/worker.py` — Canivete Worker: executa um contrato de tarefa (Task Contract) no Photo Kanivete com um modelo local (Ollama),
- `tools/aplicar.py` — Aplica mudanças no app ABERTO sem recarregar a página (o projeto, as janelas soltas e o Ctrl+Z continuam)
- `tools/atalho_drive.py` — Atalho .url para uma pasta/arquivo do Drive (duplo clique abre direto no navegador)
- `tools/atalho_runapp.py` — Atalho do KANIVETE pelo código (o Runapp sem console): pythonw + main.py, ícone do app e o AppUserModelID do processo
- `tools/briefing.py` — Briefing barato de uma pasta do cliente: lê PDF/imagens/áudios/vídeos e devolve UM resumo em texto + poucas folhas
- `tools/ci_checar_gdrive.py` — CI: confere GDRIVE_CLIENT_SECRET no Google antes do build
- `tools/contorno.py` — Qualidade do contorno de um logo (o "pente de curvatura" do RoboFont/Glyphs, para conferir sem olhar a olho)
- `tools/curriculo.py` — curriculo.py — currículo A4 no Slider, editável (.dknv) e em PDF vetorial legível por robôs de triagem
- `tools/direcao_mapa.py` — Mapa de direção de arte (para o Claude, o Worker e o roteiro_local): layouts, estilos e técnicas em linhas curtas —
- `tools/empacotar_apps.py` — Empacota cada app da suíte (frontend/apps/<id>) em app-<id>.zip + apps.json (sha256, tamanho, versão)
- `tools/esqueleto.py` — Roteiro (JSON curto) → carrossel diagramado (HTML do KNV.cena) pelos ESQUELETOS aprovados. O agente só escreve o
- `tools/fatiar_sfx.py` — fatiar_sfx.py — corta um áudio com vários efeitos sonoros (ex.: vídeo "pacote de 5 whoosh") em um arquivo por efeito,
- `tools/ferramenta_contexto.py` — Ferramenta de contexto — recorte retangular só do corpo da pessoa principal numa pasta de fotos, e escolha das
- `tools/gerar_marca.py` — Gera a marca KANIVETE: letras próprias desenhadas aqui (geometria nossa, sem ler fonte nenhuma), no espírito
- `tools/hw_simular.py` — Abre o app de teste como se fosse outro PC (núcleo de hardware: Functions/hardware.py)
- `tools/icones_arquivos.py` — Gera os ícones dos arquivos de projeto (identidade/arquivos/*.ico): o logo de cada ferramenta como no app
- `tools/imgprep.py` — Prepara imagens para a peça numa linha: cortar, ampliar por IA, recortar o fundo, limpar sobras e tapar buracos
- `tools/kani_kb.py` — Base de ajuda da Kani (assistente do KANIVETE): junta os guias das ferramentas (Instructions/*.md) e o mapa geral
- `tools/ke_fila.py` — Exportar pela fila do Kanivete Encoder no app aberto (modo agente), barato em tokens e sem ficar preso
- `tools/knv.py` — Monta uma peça do Photo Kanivete a partir de HTML/CSS (KNV.cena) no app aberto em modo agente e confere
- `tools/logotipo.py` — Logotipo a partir de uma fonte livre (OFL) com letras redesenhadas: técnica de agência "fonte de base + ajustes"
- `tools/mapa_codigo.py` — Mapa do código (para o agente achar onde mexer sem abrir arquivo grande): comandos registrados, funções de topo e
- `tools/mapa_geral.py` — Mapa geral do KANIVETE — gera Instructions/MAPA.md (pessoas, Claude) e Instructions/mapa.json (Jr / Worker local)
- `tools/medir_ref.py` — Medidor de referência: lê uma imagem de referência (print de carrossel/flyer) SEM o Claude olhar e devolve as medidas
- `tools/mockup3d.py` — Mockup profissional a partir de um produto 3D (pilha dos estúdios, Instructions/agente/mockup-profissional.md)
- `tools/montar_banco_vozes.py` — Monta o pacote do banco de vozes (Functions/sk_banco_vozes.py) — não roda no app; só para gerar o zip do release
- `tools/montar_soundboard.py` — Monta o pack "vanilla" do Soundboard do Pocket Editor (não roda no app; só para gerar o zip do release)
- `tools/motion_html.py` — Motion em HTML → timeline NATIVA do Vídeo Kanivete (camadas de texto, forma, cor e imagem com quadros-chave editáveis)
- `tools/olho.py` — Olho local: um modelo de visão no Ollama (gemma4:e4b) olha as imagens no lugar do Claude e devolve TEXTO curto
- `tools/pack_sfx.py` — pack_sfx.py — converte os mestres WAV do pack novo do Soundboard (montado com tools/fatiar_sfx.py, lista em
- `tools/patch.py` — Aplica trocas de texto descritas num arquivo .patch simples — sem escapar aspas/barras, tudo ou nada, com conferência
- `tools/peca.py` — Peça de cliente no Photo Kanivete, sempre no app do Pailer, à vista. Guia: Instructions/agente/fluxo-peca-cliente.md
- `tools/ponte_premiere.py` — Linha de comando da ponte com o Premiere (o código fica em Functions/ponte_premiere.py, que vai no executável)
- `tools/porta_agente.py` — Porta CDP do KANIVETE aberto, lida do agente.json que o app grava ao abrir (main.py, _agente_registrar)
- `tools/premiere_audio_dados.py` — Gera frontend/dados/premiere_audio.json: os efeitos de áudio do Premiere (catálogo lido pelo plugin Kanivete Ponte)
- `tools/premiere_dialogos.py` — Caixas de diálogo do Premiere (erro, aviso, confirmação): ler e clicar via UI Automation do Windows
- `tools/ps_modelo_deg.py` — Gera no Photoshop camadas de preenchimento de DEGRADÊ (linear 3 cores 30°, radial com transparência): molde do GdFl
- `tools/ps_modelo_forma.py` — Gera no Photoshop um PSD com camadas de forma (retângulo, elipse e um demarcador com furo): molde de vmsk/SoCo
- `tools/ps_modelo_pre.py` — Gera no Photoshop camadas de preenchimento de cor sólida (sem seleção e com seleção → máscara): molde
- `tools/ps_modelo_so.py` — Gera no Photoshop um PSD com um PNG colocado como objeto inteligente incorporado (escalado e girado): molde do SoLd
- `tools/ps_modelo_texto.py` — Gera no Photoshop (COM + JSX) um PSD com uma camada de texto de ponto e uma de parágrafo: molde do TySh
- `tools/recarregar.py` — Modo agente: aplica código novo no app aberto SEM reiniciar
- `tools/refs.py` — Referências do Pinterest numa chamada: busca (navegador headless, sem login), baixa, monta folhas de contato,
- `tools/revisor.py` — Revisor da peça do Photo Kanivete: confere, sem o Claude olhar, as regras que vieram dos feedbacks do usuário e
- `tools/roteiro_local.py` — Briefing → roteiro JSON do tools/esqueleto.py pelo modelo LOCAL (Ollama; o Jr). O modelo só escreve o roteiro curto;
- `tools/sd.py` — Slider Kanivete pela linha de comando, no app ABERTO (não fecha nem recarrega nada). Para o agente gastar pouco:
- `tools/tripa.py` — tripa.py — a timeline inteira numa "tripa" de quadrinhos para o agente LER a montagem barato (ideia do Pailer)
- `tools/vigia_export.py` — Vigia de exportação do Vídeo Kanivete (barato em tokens): acompanha o export/fila no app aberto em modo agente,
- `tools/vk_cena.py` — Diagramar uma prancheta do Vetor Kanivete com HTML/CSS (VKN.cena) usando o sistema da marca

## 9. Guias (`Instructions/`)
- `Instructions/agente/CLAUDE-detalhes.md` — KANIVETE (antes Canivete do Pailer) — notas para o Claude
- `Instructions/agente/ajuste-premiere.md` — AJUSTE PREMIERE: plano para a próxima sessão
- `Instructions/agente/animacoes-nativas-video.md` — Animações nativas do Vídeo Kanivete — consulta rápida
- `Instructions/agente/arquiteto-local.md` — Arquiteto Local B
- `Instructions/agente/ata-kanivete.md` — Ata Kanivete (At, verde #1FA971) — Beta
- `Instructions/agente/auto-edicao-plano.md` — Edição automática (1 clique) — levantamento 2026-11-05
- `Instructions/agente/autozoom.md` — Autozoom (Vídeo Kanivete)
- `Instructions/agente/cena-3d-editor.md` — Cena 3D no Editor Kanivete (estilo After Effects)
- `Instructions/agente/cor-cinematografica.md` — Cor cinematográfica — pesquisa e uso no Luz e Cor
- `Instructions/agente/design-impressos.md` — Design e fechamento de impressos
- `Instructions/agente/design-photo-kanivete.md` — Fazer arte no Photo Kanivete pela API (guia para IAs)
- `Instructions/agente/direcao-carrossel.md` — Direção de arte de carrossel (para IAs) — o que separa peça boa de "landing page genérica"
- `Instructions/agente/direcao-de-arte.md` — Direção de arte e motion para o AutoFrame e as edições do Pocket Editor
- `Instructions/agente/direcao-logotipo.md` — Direção de logotipo — como os grandes fazem (estudo de 2026-10-16)
- `Instructions/agente/diretor-de-arte.md` — Diretor de arte de carrossel (padrão de resposta + o que o Jr executa por comando)
- `Instructions/agente/efeitos-sonoros-video.md` — Efeitos sonoros do Vídeo Kanivete — referência rápida
- `Instructions/agente/equalizador.md` — Equalizador paramétrico (Vídeo Kanivete)
- `Instructions/agente/estudo-teaser-expocatadores.md` — Estudo: Teaser ExpoCatadores (edição do Pailer, aprovada pela equipe)
- `Instructions/agente/ferramentas-repetitivas.md` — Ferramentas prontas: gatilho → comando
- `Instructions/agente/fluxo-peca-cliente.md` — Peça de cliente: do card à aprovação
- `Instructions/agente/glossario-editor.md` — Glossário do editor (termos de mercado, uso interno)
- `Instructions/agente/guia-edicao.md` — Guia de edição :: Vídeo Kanivete — para agentes de IA
- `Instructions/agente/kani-maos.md` — Mãos da Kani — a Kani operando os apps ao vivo
- `Instructions/agente/kani-motor.md` — Motor da Kani: bancada de modelos e escolha (2026-10-10)
- `Instructions/agente/kaniboard.md` — KaniBoard (Kb, amarelo #FFC933)
- `Instructions/agente/legenda-criativa.md` — Legenda Criativa (estudo, 2026-10-18)
- `Instructions/agente/mapa-editor.md` — Mapa do código — editor (gerado por tools/mapa_codigo.py; nome:linha)
- `Instructions/agente/mapa-habilidades-motion.md` — Mapa de habilidades de motion (árvore de técnicas desbloqueadas)
- `Instructions/agente/mapa-imagem.md` — Mapa do código — imagem (gerado por tools/mapa_codigo.py; nome:linha)
- `Instructions/agente/mapa-kanivete-encoder.md` — Mapa do Kanivete Encoder (Ke)
- `Instructions/agente/mapa-vetor.md` — Mapa do código — vetor (gerado por tools/mapa_codigo.py; nome:linha)
- `Instructions/agente/mcp-video-melhorias.md` — Registro de melhorias do MCP de Vídeo (`kanivete_executar_comando`, domínio `video`)
- `Instructions/agente/metodo-edicao-video.md` — Método de Edição de Vídeo do Pailer
- `Instructions/agente/missao-repertorio-motion.md` — Missão Repertório Motion (desde 2026-11-04)
- `Instructions/agente/mockup-profissional.md` — Mockup profissional — o que os PSDs dos estúdios fazem (estudo 2026-10-15)
- `Instructions/agente/mogrt.md` — MOGRT no Vídeo Kanivete (Motion Graphics Template do Premiere)
- `Instructions/agente/motion-glossario-e-processo.md` — Motion: glossário de mercado + processo em etapas
- `Instructions/agente/motion-html.md` — Motion em HTML → timeline nativa do Vídeo Kanivete
- `Instructions/agente/motions-avancados-catalogo.md` — Motions avançados: catálogo com nome e gatilho
- `Instructions/agente/nucleo-hardware.md` — Núcleo de hardware: o app se ajustar a cada PC (2026-10-10)
- `Instructions/agente/pincel-roto.md` — Pincel Roto e Refinar borda (Roto Brush do After Effects no Editor Kanivete)
- `Instructions/agente/plano-cena.md` — Plano CENA — diagramar no Photo Kanivete escrevendo HTML/CSS (para IAs)
- `Instructions/agente/plano-comp.md` — Plano: Comp (composição estilo After Effects) no Pocket Editor
- `Instructions/agente/plano-economia-ponte-vetor-photo.md` — Planos (2026-10-04): economia de tokens, ponte Vetor ↔ Photo, nível "Herbíssimo"
- `Instructions/agente/plano-estabilizador.md` — Estabilizador (melhor que o Warp Stabilizer) — FEITO v1 (2026-10-23)
- `Instructions/agente/plano-identidade-pocket.md` — Plano — Identidade visual "pocket" (teste da missão, iniciado 2026-10-15)
- `Instructions/agente/plano-kanivete-encoder.md` — Kanivete Encoder (Ke) — plano (rodada 1 de otimização FEITA em 2026-10-08; pendências no fim)
- `Instructions/agente/plano-motion.md` — Motion no Editor Kanivete (recursos do After Effects)
- `Instructions/agente/plano-rust.md` — Plano Rust: acelerar o KANIVETE por gargalos (pedido do Pailer, 2026-11-10)
- `Instructions/agente/plano-slider-kanivete.md` — Plano — Slider Kanivete (Sd, verde-água) — pedido do Pailer em 2026-10-16 (missão da madrugada) — FEITO (v1)
- `Instructions/agente/plugins.md` — Plugins no KANIVETE
- `Instructions/agente/ponte-premiere.md` — Ponte Kanivete ↔ Premiere Pro (plugin UXP "Kanivete Ponte")
- `Instructions/agente/rastreador.md` — Rastreador de movimento (Tracker do After Effects) — FEITO v1 (2026-10-23)
- `Instructions/agente/receita-gancho-texto-atras.md` — Receita: gancho com frase digitada ATRÁS das pessoas + transições curtas (2026-11-12, card Carlinhos "Mais um aprovado")
- `Instructions/agente/receitas-efeitos-referencia.md` — Receitas de efeitos de referência (reels TEVEO e Yerba Madre) — 2026-11-16
- `Instructions/agente/relatorio-aula-deepseek.md` — Relatório da aula do DeepSeek-V4.1-Flash
- `Instructions/agente/remover-fundo.md` — Remover fundo (recorte) — velocidade × qualidade (2026-10-06)
- `Instructions/agente/repertorio-visual.md` — Repertório visual aprovado pelo Pailer
- `Instructions/agente/ritmo-cortes-audio.md` — Ritmo, cortes e áudio — referência de montagem profissional
- `Instructions/agente/roadmap-mcp-video.md` — Roadmap: comandos do Editor de Vídeo no MCP (`kanivete_executar_comando`, domínio `video`)
- `Instructions/agente/tecnicas-de-montagem.md` — Técnicas de montagem: cortes, transições, storytelling e tempo de tela
- `Instructions/agente/teste-4k.md` — Teste de 4K (estresse do Editor de Vídeo)
- `Instructions/agente/worker.md` — Canivete Worker — o assistente local (para o Claude delegar operações)
- `Instructions/build.md` — Guia de Build (Geração do Executável)
- `Instructions/cerebro.md` — Cérebro Local
- `Instructions/compressor-imagem.md` — Compressor de Imagem
- `Instructions/editor-imagem.md` — Editor de Imagem (estilo Photoshop)
- `Instructions/editor-video.md` — Pocket Editor — Editor de Vídeo
- `Instructions/favicon-generator.md` — Favicon Generator
- `Instructions/gdrive-dumper.md` — GDrive Dumper — Documentação de Correções
- `Instructions/howtoeditapp.md` — Guia de Desenvolvimento: Fluxo de Comunicação e Edição
- `Instructions/importar-premiere.md` — Importar projeto do Premiere (.prproj) no Editor Kanivete
- `Instructions/melhorar-audio.md` — Melhorar Áudio
- `Instructions/modo-agente.md` — Modo agente (depuração remota)
- `Instructions/organizador-imagens.md` — Organizador de Imagens
- `Instructions/remover-fundo.md` — Remover Fundo
- `Instructions/slider-kanivete.md` — Slider Kanivete (Sd, verde-água) — apresentações 16:9
- `Instructions/sound-kanivete.md` — Sound Kanivete (Sk) — editor de áudio multipista
- `Instructions/transcrever-audio.md` — Transcrever Áudio
- `Instructions/vetor-kanivete.md` — Vetor Kanivete (estilo Illustrator) — estudo de caso, modelo, API e fechamento
- `Instructions/video-converter.md` — Video Converter (GIF <-> Video)
- `Instructions/video-downloader.md` — Video Downloader - Padrão de Implementação
- `Instructions/webscraper.md` — Web Scraper

## 10. Módulos Python (`Functions/`)
- `Functions/agente_borda.py` — Modo agente: borda laranja nas janelas enquanto um agente (Claude, scripts de teste) está conectado na porta de
- `Functions/agente_midia.py` — agente_midia.py — ferramentas para um agente (Claude) entender as mídias de um projeto sem assistir/ouvir tudo
- `Functions/amostras.py` — Amostras de cor (painel Amostras do Editor de Imagem): lê as do Photoshop instalado (Swatches.psp, com os grupos)
- `Functions/ampliar_imagem.py` — Ampliar foto por IA (super-resolução): Real-ESRGAN ncnn Vulkan (BSD-3, xinntao/Real-ESRGAN), GPU via Vulkan
- `Functions/anti_noise.py` — Anti Noise (efeito de áudio do Vídeo Kanivete): tira o ruído de fundo com o DeepFilterNet3 (rede neural)
- `Functions/apps_suite.py` — Aplicativos da suíte KANIVETE (Vídeo, Photo, Vetor, KaniBoard...): instalar, desinstalar e saber de onde carregar
- `Functions/area_transferencia.py` — area_transferencia.py — o que foi copiado no Windows, para o Ctrl+V da timeline do Pocket Editor
- `Functions/ata_kanivete.py` — ata_kanivete.py — Ata Kanivete (At, verde; Beta): grava reunião do Google Meet e escreve a ATA
- `Functions/audio_cutter.py` — Editor simples de audio com cortes multiponto via ffmpeg
- `Functions/autoframe.py` — AutoFrame — vídeos no ritmo da música a partir de uma pasta de fotos e vídeos (no espírito dos modelos do CapCut)
- `Functions/autoframe_modelos.py` — autoframe_modelos.py — modelos de cliente do AutoFrame (aba "AutoFrame Customizado")
- `Functions/autozoom.py` — autozoom.py — Autozoom do Vídeo Kanivete (frontend/js/editor-autozoom.js): zooms de ênfase em camadas de ajuste
- `Functions/blender_cena.py` — Roda DENTRO do Blender (blender -b -P blender_cena.py -- cena.json): monta a cena dos objetos 3D do Vetor Kanivete e
- `Functions/blender_converter.py` — blender_converter.py — roda DENTRO do Python do Blender (Functions/cena3d.py: converter):
- `Functions/blender_estudio.py` — perfil (r, z) com cada quina interna trocada por um arco (chanfro de verdade, como produto injetado)
- `Functions/blender_mockup.py` — malha de revolução com UV: u = volta (0,5 = frente, virada para −Y), v = z / altura do produto
- `Functions/blender_render.py` — blender_render.py — render fotorrealista dos objetos 3D do Vetor Kanivete (girar_3d / extrudar_3d) no Blender (Cycles)
- `Functions/busca_rosto.py` — Pessoas do projeto por rosto (pedido do Pailer, GaIA 2026-10-14: GCs sobre a pessoa errada)
- `Functions/cena3d.py` — cena3d.py — Cena 3D do Vídeo Kanivete (frontend/js/editor-3d.js): a página renderiza cada quadro com three.js (o MESMO
- `Functions/cerebro_local.py` — Retorna o caminho do cérebro ativo salvo
- `Functions/ceu.py` — Substituição de céu (Photo Kanivete: Editar › Substituição de céu, como o Photoshop) — a máscara do céu
- `Functions/compressor_imagem.py` — EXIF (data, câmera, GPS) e perfil de cor ICC para manter na imagem comprimida
- `Functions/compressor_video.py` — compressor_video.py — Compressor de Vídeo para o Canivete do Pailer
- `Functions/converterimagem.py` — converterimagem.py
- `Functions/convertermp3.py` — Conversor de áudio (e extração de áudio de vídeos) via ffmpeg
- `Functions/cor_icc.py` — Gestão de cor do Photo Kanivete: o app trabalha em sRGB; aqui entram e saem os outros espaços pelo perfil ICC
- `Functions/drive_envio.py` — Envio automático de um arquivo pronto (render da fila) para uma pasta do Google Drive, com progresso
- `Functions/drive_publico.py` — drive_publico.py — GDRIVE DUMPER sem login: pasta/arquivo do Google Drive compartilhado como "qualquer pessoa com o link"
- `Functions/dumper_compressao.py` — dumper_compressao.py — "Comprimir ao baixar" do GDRIVE DUMPER
- `Functions/editor_imagem.py` — Editor de Imagem (frontend/js/imagem-*.js): abrir e salvar PSD/PSB e imagens comuns
- `Functions/efeitos_pr.py` — Efeitos de áudio do Premiere no Kanivete (frontend/dados/premiere_audio.json, gerado por tools/premiere_audio_dados.py)
- `Functions/emenda.py` — Corrigir um trecho de um vídeo já exportado sem exportar tudo de novo (GaIA 2026-10-14: foto do Jhordano preta em 6 s
- `Functions/encoder_monitor.py` — Monitor do Kanivete Encoder: CPU, RAM e placa de vídeo (NVIDIA: uso, encoder, decoder, memória) em tempo real e o
- `Functions/estabilizador.py` — estabilizador.py — Estabilizar do Vídeo Kanivete (o Warp Stabilizer do Premiere, mais leve e sem gelatina)
- `Functions/explorer_unico.py` — Abre uma pasta no Explorer SEM duplicar: se já há janela (ou aba) mostrando a pasta, traz ela para a frente
- `Functions/export_placa.py` — Exportação na placa de vídeo ("modo placa", Kanivete Encoder rodada 3): a timeline inteira montada na GPU, como o
- `Functions/faviconconverter.py` — faviconconverter.py
- `Functions/fontes.py` — fontes.py — famílias de fonte instaladas no Windows e os estilos de cada uma (Light, Regular, Semibold,
- `Functions/gdrive_dumper.py` — gdrive_dumper.py — Módulo do GDRIVE DUMPER para o Canivete do Pailer
- `Functions/gerador_imagem.py` — gerador_imagem.py — Gerar imagem com IA no Photo Kanivete (texto → imagem e edição com imagens de referência)
- `Functions/gerador_sfx.py` — Gerar efeitos sonoros por texto (EzAudio XL, licença MIT; OpenSound/EzAudio) — local, sem torch, sem login
- `Functions/google_fotos.py` — google_fotos.py — álbum compartilhado do Google Fotos no GDRIVE DUMPER (photos.app.goo.gl / photos.google.com/share)
- `Functions/hardware.py` — Núcleo de hardware do KANIVETE: identifica o PC uma vez e diz a cada parte do app quanto ela pode usar
- `Functions/instancia_unica.py` — instancia_unica.py — Uma cópia só do app aberta
- `Functions/kani.py` — Kani — assistente de conversa do KANIVETE (tipo ChatGPT, local e offline), para tarefas do dia a dia e,
- `Functions/kani_agente.py` — kani_agente.py — a Kani trabalhando EM ETAPAS (agente): planeja, usa ferramentas uma de cada vez, olha o resultado,
- `Functions/kani_criar.py` — kani_criar.py — a Kani CRIA coisas no chat: imagem (Z-Image, gerador_imagem), efeito sonoro (EzAudio, gerador_sfx),
- `Functions/kani_ditado.py` — kani_ditado.py — 🎤 no chat da Kani: clica, fala, clica de novo e o texto aparece no campo (para revisar e enviar)
- `Functions/kani_maos.py` — kani_maos.py — as "mãos" da Kani nos apps: ela preenche uma FICHA curta e o código monta a peça AO VIVO na tela
- `Functions/kani_memoria.py` — kani_memoria.py — o que a Kani aprende com a pessoa, sem retreinar o modelo (como as memórias e receitas do Claude):
- `Functions/kani_skills.py` — kani_skills.py — habilidades do dia a dia da Kani (ferramentas do modo em etapas, kani_agente.py):
- `Functions/kaniboard.py` — kaniboard.py — KaniBoard (Kb, amarelo): quadro branco infinito (notas, formas, setas, caneta, imagens, frames)
- `Functions/ke_arquivos.py` — ke_arquivos.py — Kanivete Encoder como Media Encoder: arquivos soltos do disco (e renders de outras ferramentas)
- `Functions/legenda_premium.py` — legenda_premium.py — a Kani escolhe, lendo o texto, a palavra de destaque de cada título da Legenda Premium
- `Functions/legendas.py` — legendas.py — transcrição da timeline do Pocket Editor (painel Texto: Transcrever / Criar legendas)
- `Functions/legendas_formatos.py` — SRT e VTT: blocos separados por linha em branco, com uma linha "início --> fim"
- `Functions/lux_projeto.py` — lux_projeto.py — projeto da Lux Kanivete (.lknv)
- `Functions/media_server.py` — media_server.py — Servidor HTTP local (127.0.0.1) para a interface reproduzir mídia
- `Functions/melhorar_audio.py` — Ferramenta Melhorar Áudio (como o Adobe Podcast Enhance): aceita áudio ou vídeo, um arquivo ou uma pasta
- `Functions/melhorar_audio_runner.py` — Melhorar áudio (estilo Adobe Podcast) — o trabalho pesado, em duas etapas:
- `Functions/memoria.py` — Modelos de IA carregados sob demanda saem da memória quando ficam parados
- `Functions/midia.py` — midia.py — utilidades compartilhadas de mídia (caminhos do app, ffmpeg/ffprobe, progresso)
- `Functions/modelos_compartilhados.py` — Modelos compartilhados entre as instalações do app na mesma máquina (o .exe em dist/ e o app rodado pelo código)
- `Functions/mogrt.py` — Importar MOGRT (Motion Graphics Template do Premiere) no Vídeo Kanivete como Comp editável
- `Functions/mogrt_export.py` — Exportar MOGRT (Motion Graphics Template) a partir de camadas do Vídeo Kanivete
- `Functions/musicas.py` — musicas.py — Biblioteca de músicas do KANIVETE (fundo de vinhetas, AutoFrame, edição)
- `Functions/nuvem_board.py` — nuvem_board.py — KaniBoard na nuvem (mesma conta Google e fila de Functions/nuvem_projetos.py)
- `Functions/nuvem_identidade.py` — Identidade visual do cliente na nuvem: pasta padrão '01 - IDENTIDADE VISUAL' na raiz do cliente (local e Drive)
- `Functions/nuvem_projetos.py` — Projetos na nuvem: login Google do KANIVETE e sincronia dos projetos (Photo primeiro) pelo Google Drive
- `Functions/ofx.py` — import ctypes as C
- `Functions/omnivoice_runner.py` — Runner isolado para operacoes pesadas do OmniVoice
- `Functions/omnivoice_tool.py` — Ferramenta OmniVoice: geração e sintese de voz sob demanda
- `Functions/organizador_de_imagens.py` — limparduplicadas.py
- `Functions/organizador_de_videos.py` — organizador_de_videos.py
- `Functions/otimizar.py` — Forçar Full HD (painel Projeto): vídeo maior que Full HD (2K, 4K, 8K, em pé ou deitado) vira uma cópia com o lado
- `Functions/pastas_peca.py` — Pastas padrão de uma peça (card) do Pailer: <mês>/<nn - TIPO - TÍTULO>/ com BRUTO, ASSETS, PROJETO e RENDER
- `Functions/perfil_comum.py` — perfil_comum.py — A cópia de trabalho do Claude (app de teste na 9333, aberta por tools/agente/abrir_teste.py) usa a
- `Functions/pincel_roto.py` — pincel_roto.py — Pincel Roto do Vídeo Kanivete (o Roto Brush do After Effects): recorta uma pessoa/objeto do vídeo a
- `Functions/plugins_pessoais.py` — Plugins pessoais do KANIVETE: ferramentas que moram SÓ no PC de quem as fez, fora do git e do release
- `Functions/ponte_illustrator.py` — Ponte com o Adobe Illustrator instalado (COM + ExtendScript) — .ai NATIVO, com todas as pranchetas
- `Functions/ponte_premiere.py` — Ponte Kanivete ↔ Premiere Pro: conversa com o plugin UXP "Kanivete Ponte" (guia: Instructions/agente/ponte-premiere.md)
- `Functions/preencher_conteudo.py` — Preenchimento sensível ao conteúdo (Photo Kanivete: Editar › Preenchimento sensível ao conteúdo, como o Photoshop)
- `Functions/premiere.py` — Importar projeto do Premiere Pro (.prproj) no Vídeo Kanivete. Só LEITURA: o .prproj nunca é alterado
- `Functions/premiere_ajuste.py` — Camadas de ajuste depois de importar um XML no Premiere
- `Functions/premiere_xml.py` — Exportar o projeto do Vídeo Kanivete (.vknv) como XML do Final Cut Pro 7 (xmeml v4), que o Premiere Pro abre
- `Functions/projeto.py` — projeto.py — Projetos do KANIVETE: .vknv = editor de vídeo (Pocket Editor), .iknv = editor de imagem
- `Functions/psd_import.py` — Importar PSD/PSB no editor com as camadas separadas (como o "Composição — manter tamanhos das camadas" do After
- `Functions/psd_so_modelo.py` — Moldes de objeto inteligente incorporado do Photoshop (PlLd + SoLd da camada e o lnk2 global com o arquivo),
- `Functions/psd_texto_modelo.py` — Moldes de camada de texto do Photoshop (bloco TySh), gerados pelo Photoshop 2026 (Arial 48 px de ponto e 36 px de
- `Functions/qr_personalizado.py` — qr_personalizado.py — QR Code personalizado (cores, pontos, olhos, logo no centro) com PNG, SVG e PDF
- `Functions/rastreador.py` — rastreador.py — Rastrear movimento do Vídeo Kanivete (o Tracker do After Effects)
- `Functions/recorte_pro.py` — recorte_pro.py — Recorte profissional (Photo Kanivete: Remover plano de fundo; KNV.gerar recortar)
- `Functions/recuperar.py` — recuperar.py — o miolo das ferramentas de recuperação do Photo Kanivete (como as do Photoshop):
- `Functions/remix.py` — remix.py — Remix de música (o "Remix" do Premiere): esticar ou encurtar uma trilha para a duração pedida,
- `Functions/removerfundo.py` — removerfundo.py
- `Functions/render_cache.py` — Cache de render em disco do Pocket Editor (como os "Preview Files" do Premiere)
- `Functions/respiros.py` — respiros.py — acha as pausas e respiros de uma fala e devolve os trechos a cortar SEM perder a naturalidade
- `Functions/sem_janela.py` — sem_janela.py — nenhum subprocesso do app abre janela de CMD
- `Functions/sincronizar.py` — Sincronizar clipes pelo áudio (como o "Sincronizar › Áudio" do Premiere): duas câmeras gravando a mesma cena
- `Functions/sk_banco_vozes.py` — Banco de vozes do Texto para Voz (Sound Kanivete)
- `Functions/sk_espectro.py` — Sound Kanivete — espectrograma, reparo espectral e separação voz/instrumental
- `Functions/sk_gravar.py` — Sound Kanivete — gravar do microfone (ou interface de áudio) direto num WAV 24 bits
- `Functions/slider_html.py` — slider_html.py — Slider Kanivete › Exportar › "Apresentação (HTML)": UM arquivo .html que apresenta em qualquer aparelho
- `Functions/slider_kani.py` — slider_kani.py — a Kani (modelo local) ajudando no Slider Kanivete. Ela só escreve o CONTEÚDO numa ficha JSON travada
- `Functions/slider_kanivete.py` — slider_kanivete.py — Slider Kanivete (Sd, verde-água): apresentações 16:9 (PowerPoint/Canva/Figma no Kanivete)
- `Functions/slider_pptx.py` — slider_pptx.py — o que o python-pptx não faz no PowerPoint do Slider Kanivete: TRANSIÇÕES, ANIMAÇÕES de entrada e
- `Functions/snapshot_logger.py` — snapshot_logger.py — Backup/restauração para o Organizador de Vídeos
- `Functions/sound_kanivete.py` — Sound Kanivete (Sk) — editor de áudio multipista do KANIVETE (frontend/js/som-*.js)
- `Functions/soundboard.py` — soundboard.py — pack de efeitos sonoros do painel Soundboard do Pocket Editor
- `Functions/transcrever_cena.py` — transcrever_cena.py
- `Functions/transcreveraudio.py` — transcreveraudio.py
- `Functions/transicoes.py` — Transições de sobreposição do editor (estilo Mister Horse / Motion Bro): uma camada de ajuste por cima do corte que
- `Functions/updater.py` — updater.py — Atualização automática via GitHub Releases
- `Functions/vetor_exportar.py` — Vetor Kanivete: PDF para gráfica (fechamento de arquivo) — escrito à mão (content stream + pikepdf)
- `Functions/vetor_fonte.py` — Criar fonte própria no Vetor Kanivete: glifos desenhados em pranchetas → OpenType (.otf, contornos CFF cúbicos)
- `Functions/vetor_importar.py` — Vetor Kanivete: abrir PDF, AI, SVG e PowerPoint como documento vetorial editável (modelo em Instructions/vetor-kanivete.md)
- `Functions/vetor_kanivete.py` — Vetor Kanivete (estilo Illustrator): o lado Python do editor vetorial (frontend/js/vetor-*.js)
- `Functions/vetor_saida.py` — Vetor Kanivete — saídas para o mercado
- `Functions/vetor_tracar.py` — Traçado de imagem do Vetor Kanivete (Image Trace do Illustrator, melhorado)
- `Functions/video_cutter.py` — video_cutter.py — Motor do Pocket Editor (editor de vídeo do Canivete do Pailer)
- `Functions/videoconverter.py` — videoconverter.py — converte vídeos entre formatos, vídeo→GIF/MP3 e GIF→vídeo
- `Functions/videodownloader.py` — Traduz os erros mais comuns do yt-dlp para o usuário
- `Functions/vigia_webview.py` — Vigia do navegador embutido (WebView2) do KANIVETE
- `Functions/vst3.py` — vst3.py — carregador PRÓPRIO de plugins de áudio VST3 do KANIVETE (Python puro + ctypes; sem compilador e sem
- `Functions/webscraper.py` — 

## 11. Testes (`testes/`)
- `testes/teste_3d_modelos.py` — Teste dos modelos 3D baixados de banco na Cena 3D do Editor (app em --agente=9333):
- `testes/teste_3d_placas.py` — Camadas em profundidade na Cena 3D (editor-3d-placas.js + editor-3d-mexer.js), app em --agente=9333:
- `testes/teste_abas_projeto.py` — Abas de projeto no app de teste 9333, com vídeo e áudio reais; saídas no D
- `testes/teste_abertura_agente.py` — Regressões de projeto errado e render inexistente; tudo isolado no D
- `testes/teste_atributos.py` — Remover atributos e ajuste em grupo (editor-atributos.js) — abre um app próprio (porta 9334, dados em
- `testes/teste_autozoom.py` — Autozoom (editor-autozoom.js + Functions/autozoom.py) no app de verdade: entrevista de 15 s, transcrição, gerar
- `testes/teste_barra.py` — Barra de tarefas contextual: alça move e lembra, Selecionar assunto / Remover fundo, × esconde só até o próximo clique
- `testes/teste_blender.py` — Teste do render fotorrealista (Vetor 3D → Blender), app em --agente=9333. Rápido (400 px, 24 amostras): copo (girar) com
- `testes/teste_cache_midia.py` — teste_cache_midia.py — A limpeza do cache de mídia (video_cutter.manutencao_midia) nunca apaga o que está em uso
- `testes/teste_cameraraw.py` — Filtro Camera Raw em janela própria (app em --agente=9333; não mexa no mouse durante). Arrasta uma barra com o
- `testes/teste_caneta.py` — Caneta, demarcadores, recuperação e laço magnético com mouse de verdade no app de teste (9333)
- `testes/teste_ceu.py` — Editar › Substituição de céu do Photo Kanivete (SkySeg) — app em --agente=9333
- `testes/teste_comp_cenas.py` — Agrupar cenas em Comps preserva exportação, monitor e desfazer (app em --agente=9333)
- `testes/teste_conteudo.py` — Editar › Preenchimento sensível ao conteúdo do Photo Kanivete (LaMa) — app em --agente=9333
- `testes/teste_copias_edicao.py` — Cópias de edição (Functions/otimizar.py): quadro-chave a cada ~0,25 s e refazer as antigas pelo editor
- `testes/teste_cor_cinema.py` — Cor cinema (camada de ajuste com Luz e Cor + Brilho + Aberração + Granulação) no export, sem abrir o app do Pailer
- `testes/teste_corte_alt.py` — Máscara de corte com Alt + clique na divisa entre duas camadas (como no Photoshop), com mouse de verdade no app de
- `testes/teste_corte_generativo.py` — Corte C e expansão: testa em navegador isolado, com IA sintética
- `testes/teste_cpin.py` — Fixar cantos (efeito 'cpin', editor-cpin.js + video_cutter._cpin_*) no app de verdade: vídeo xadrez 1280x720,
- `testes/teste_cpin_folga.py` — Fixar cantos encolhendo a camada (passa-baixa): fora da tela presa o alfa tem de ser 0
- `testes/teste_dissolver.py` — Filtro > Dissolver (Liquify) com mouse de verdade (app em --agente=9333; não mexa no mouse durante)
- `testes/teste_editar.py` — Editar › Atenuar, Colar especial (dentro/fora) e Localizar e substituir texto do Photo Kanivete (app em --agente=9333)
- `testes/teste_estab.py` — Estabilizador (editor-estab.js + Functions/estabilizador.py) no app de verdade: abre um trecho tremido real, aplica o
- `testes/teste_estab_tripe.py` — Modo Tripé do estabilizador: vídeo sintético (parede texturizada com micro-trepidação de ±1,5 px e uma "pessoa
- `testes/teste_export.py` — teste_export.py — Confere a exportação do editor contra a prévia, quadro a quadro, e reprova se divergir
- `testes/teste_fila.py` — Fila de render do Editor (editor-fila.js) — abre um app próprio (porta 9334, dados em D:/Kanivete/Testes/fila),
- `testes/teste_filtros.py` — Aplica cada filtro do menu Filtro (valores padrão) numa foto e mede; confere que mudou a imagem e não deu erro
- `testes/teste_fisica_timeline.py` — Física da timeline (2026-10-22): centenas de edições aleatórias em várias trilhas (cortes, arrastes, aparos com o
- `testes/teste_fonte.py` — Criar fonte própria no Vetor Kanivete (Texto › Criar fonte) — app em --agente=9333
- `testes/teste_galeria.py` — Filtro > Galeria de filtros (app em --agente=9333). Abre a janela, espera as miniaturas, troca de filtro, empilha
- `testes/teste_generativo.py` — Preenchimento generativo e Expansão generativa do Photo Kanivete (FLUX.2 klein local) — app em --agente=9333
- `testes/teste_generativo_mascara.py` — Regressão da máscara generativa no app 9333; provedor sintético, sem carregar IA
- `testes/teste_gerador_recuperacao.py` — Recuperação limitada do gerador, sem carregar modelos nem usar a GPU; saídas sempre em D
- `testes/teste_guias.py` — Teste das guias/fatias como no Photoshop, com mouse de verdade no app de teste (9333)
- `testes/teste_hardware.py` — Núcleo de hardware (Functions/hardware.py): o PC lido, o plano de cada nível, o modo, o balanceador de memória e,
- `testes/teste_harmonizar.py` — Harmonização: análise, isolamento, ajustes editáveis, prévia, cancelamento e histórico; sem IA
- `testes/teste_identidade_agente.py` — Borda e avisos por agente, com navegador isolado e sem acessar o projeto aberto
- `testes/teste_illustrator.py` — Compatibilidade Vetor Kanivete ↔ Adobe Illustrator (Functions/ponte_illustrator.py) — app em --agente=9333 e o
- `testes/teste_imagem.py` — Teste do Editor de Imagem (frontend/js/imagem-*.js + Functions/editor_imagem.py) no app de verdade
- `testes/teste_imagem_dia_video.py` — Testa tools/agente/imagem_dia_video.py com assets mínimos gerados na hora (card fictício no disco D:)
- `testes/teste_instancia_unica.py` — Abertura segura com agente, app sem CDP e perfil de teste. Não abre nem fecha aplicativos
- `testes/teste_jcut.py` — J-cut após o corte de respiros, no app de teste
- `testes/teste_kani.py` — Kani (assistente) — abre um app próprio (porta 9334, dados em D:/Kanivete/Testes/fila) e confere: bolinha na Home,
- `testes/teste_kani_maos.py` — Teste das mãos da Kani: abre o app de teste (porta 9338, dados em D:/Kanivete/Testes), pede um flyer ao agente da
- `testes/teste_kani_respostas.py` — Kani — bateria de respostas (alucinação, fatos do app, contas, memória da conversa, tela, rotas e tempo da 1ª palavra)
- `testes/teste_ke_aba.py` — Kanivete Encoder na aba própria (editor-encoder.js keAoTrocar) — app em --agente=9333:
- `testes/teste_ke_media.py` — Kanivete Encoder como Media Encoder (ke-arquivos.js + Functions/ke_arquivos.py) — app em --agente=9333:
- `testes/teste_ke_parar.py` — Parar da fila do Ke interrompe o Blender (item da Lux): app em --agente=9333
- `testes/teste_ke_renomear.py` — Título editável da fila: cliques reais, cancelamento, redraw e nomes dos WAVs renderizados; só porta 9333
- `testes/teste_laco.py` — Laço: Shift soma, Alt subtrai, Shift+Alt cruza; o mesmo no magnético; Ctrl+clique na miniatura seleciona a camada
- `testes/teste_lc_hsl.py` — HSL secundário: seletividade, UI e prévia WebGL × render FFmpeg, sem acessar o app aberto
- `testes/teste_lc_local.py` — Luz e Cor: Textura e Realces/Sombras locais — prévia WebGL × filtro real do ffmpeg, e comportamento (sem halo)
- `testes/teste_lobby_camadas.py` — Lobby do Photo/Vetor não cobre a janela Novo documento nem os menus (app 9333)
- `testes/teste_lux_casa.py` — Lux com casa própria: abre sem o Editor, desfaz sozinha, envia cópia para a timeline (app em --agente=9333)
- `testes/teste_mcp_video.py` — Regressão do MCP de vídeo (keyframes, easings, animações de clipe, sobreposições, revisão obrigatória)
- `testes/teste_misturar_se.py` — Misturar se: campos numéricos, arraste, canais, prévia e histórico; fonte do app 9333 em Edge sem janela
- `testes/teste_mixer.py` — Mixer de trilhas de áudio (editor-mixer.js): Premiere → Kanivete → XML do Premiere e a conta do som na exportação
- `testes/teste_motion.py` — Motion do Editor Kanivete (editor-motion.js) com mouse de verdade: ferramenta Máscara (arrastar no monitor), Caneta
- `testes/teste_motion_html.py` — Motion em HTML → timeline nativa: monta cada cena de testes/motion_html no app (--agente=9333), exporta e compara
- `testes/teste_photo_dois_agentes.py` — 
- `testes/teste_pincel.py` — Pincel do Photo Kanivete: traço macio liso e pintura fluida em documento grande (app em --agente=9333)
- `testes/teste_placa_blocos_margem.py` — Trecho pesado (várias camadas 4K) com a placa já meio ocupada: o bloco mínimo usa margem x1,8 em vez de
- `testes/teste_planar.py` — Rastreador planar (Functions/rastreador.rastrear_planar) contra gabarito sintético: superfície texturizada em
- `testes/teste_play.py` — teste_play.py — Mede o play do Pocket Editor no app de verdade (modo agente) e reprova se engasgar
- `testes/teste_ponte.py` — Teste da ponte Vetor <-> Photo (app em --agente=9333). Ponte Vetor ↔ Photo: objeto inteligente vetorial (ida, filtro inteligente, ampliar sem pixeliza
- `testes/teste_prancheta_export.py` — Exportar pranchetas: camada solta (fora de prancheta) entra no PNG, como na tela; outra prancheta não
- `testes/teste_pranchetas.py` — Pranchetas do Vetor Kanivete como no Illustrator — app em --agente=9333
- `testes/teste_premiere.py` — Confere a importação de um projeto do Premiere (Functions/premiere.py) contra o próprio XML do .prproj
- `testes/teste_premiere_xml.py` — Teste da exportação para o Premiere (XML do Final Cut Pro 7): Functions/premiere_xml.py
- `testes/teste_previa_assinaturas.py` — Prévia guardada x o que muda a imagem: cada controle que altera o quadro precisa trocar as assinaturas da prévia
- `testes/teste_prioridade_generativo.py` — ChatGPT antes do FLUX: contrato da CLI e fallback, sem rede nem projetos abertos
- `testes/teste_proxy_corrompido.py` — Prévia leve (proxy) corrompida nunca chega ao monitor (tela preta de 02/12/2026: NVENC devolveu H.264
- `testes/teste_psd_deg_app.py` — Uso: py -3.13 testes/teste_psd_deg_app.py [--photoshop] (app em --agente=9333)
- `testes/teste_psd_forma.py` — Forma criada no Photo Kanivete → camada de forma EDITÁVEL no PSD (Functions/editor_imagem._forma_nova)
- `testes/teste_psd_pre.py` — Camada de preenchimento de cor sólida do Photo Kanivete → camada de preenchimento no PSD (editor_imagem._preenchimento)
- `testes/teste_psd_refs.py` — PSD salvo por cima (ida e volta) não pode trocar pixels entre camadas (2026-10-06: o carrossel do cliente voltou com
- `testes/teste_psd_so.py` — Objeto inteligente criado no Photo Kanivete → objeto inteligente INCORPORADO no PSD (Functions/editor_imagem._so_novo)
- `testes/teste_psd_texto.py` — Texto criado no Photo Kanivete → camada de texto EDITÁVEL no PSD (Functions/editor_imagem._texto_novo)
- `testes/teste_pulso_agente.py` — Reação visual do agente na timeline (pulso no clipe alterado), testada com o código real de editor.js em Node
- `testes/teste_rastro.py` — Rastreador de movimento (editor-rastro.js + Functions/rastreador.py) no app de verdade, com GABARITO: um quadro
- `testes/teste_recuperacao_gpu.py` — Perda real de contexto WebGL e recuperação do player, sem acessar o app aberto
- `testes/teste_refino_mascara.py` — Refino de máscara: alfa, fundo externo, prévia, cancelamento, pixels preservados e histórico; sem IA
- `testes/teste_remix.py` — Remix de música na timeline (editor-remix.js + Functions/remix.py), com mouse de verdade: põe uma música de 3:46
- `testes/teste_respiros.py` — Cortar respiros (editor-respiros.js + Functions/respiros.py) e onda em alta resolução (ve_peaks_faixa) no app de verdade
- `testes/teste_roto.py` — Pincel Roto (editor-roto.js + Functions/pincel_roto.py) no app de verdade: vídeo de entrevista na V1, texto animado
- `testes/teste_roto_saude.py` — Pincel Roto enxuto (3 s em 720p): VEROTO_API.auto (Selecionar assunto + Freeze num comando) e o autorreparo da
- `testes/teste_scopes.py` — Escopos do Vídeo: todos os modos desenham sem erro, estouro/preto contados, CIE e vetorscópio no lugar certo
- `testes/teste_scripts_globais.py` — Nomes globais repetidos entre os scripts da página (frontend/index.html)
- `testes/teste_seq_escala.py` — Configurações da sequência › "Adaptar o conteúdo ao novo tamanho": trocar o quadro (Full HD → 4K → Full HD, e de
- `testes/teste_sfx.py` — Gerador de efeitos sonoros (Functions/gerador_sfx.py): agendador DDIM igual ao do diffusers e uma geração curta
- `testes/teste_slider.py` — Slider Kanivete (Sd): comandos, desfazer, HTML → slide, mídias (imagem, GIF, vídeo), salvar/abrir .dknv, exportar
- `testes/teste_slider_arquivos.py` — Slider Kanivete — 3ª bateria: os ARQUIVOS. PowerPoint exportado com animações, transições, vídeo (sozinho/repetir/mudo)
- `testes/teste_slider_extra.py` — Slider Kanivete — 2ª bateria: janela sem margem, gráficos (todos os modelos, CSV, PPTX nativo), paletas de cliente
- `testes/teste_slider_html.py` — Slider › Exportar › Apresentação (HTML): monta uma apresentação com foto, GIF, vídeo, animações (automática e de
- `testes/teste_som.py` — Sound Kanivete (som.js + Functions/sound_kanivete.py) — app em --agente=9333, mouse de verdade
- `testes/teste_som_atalho_ke.py` — Ctrl+Shift+M do Sound: fila real, In/Out congelado, aba em segundo plano e render de áudio; só porta 9333
- `testes/teste_som_inout.py` — In/Out no Sound: teclas reais, WAV recortado, stems, fila, persistência e desfazer; somente porta 9333
- `testes/teste_som_voz.py` — Tom, velocidade e bitcrusher reais; --interface inclui o app isolado na porta 9333
- `testes/teste_timeline_pr.py` — Timeline como a do Premiere (2026-10-11): ferramentas no topo da coluna das trilhas, alvo de trilha (Track Targeting),
- `testes/teste_trilhas.py` — Faixas da timeline (editor-trilhas.js): adicionar, excluir, excluir vazias e Ctrl+Z (app JÁ aberto em --agente=9333)
- `testes/teste_vetor.py` — Teste do Vetor Kanivete pela API real (app em --agente=9333): monta um cartão de visita pelos comandos (window.VKN),
- `testes/teste_vetor_editor3d.py` — Teste da ponte Vetor → Editor (Cena 3D), app em --agente=9333: copo (girar) com rótulo coral, caixa (extrudar com
- `testes/teste_vetor_paineis.py` — Painéis móveis do Vetor Kanivete (vetor-dock.js, o mecanismo do Photo) — app em --agente=9333, mouse de verdade
- `testes/teste_vigia_piscadas.py` — Crescimento normal não reinicia a GPU; emergência mantém a proteção. Sem acessar processos do usuário

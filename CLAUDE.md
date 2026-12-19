# KANIVETE (antes Canivete do Pailer) — índice para o Claude

Regras abaixo valem sempre. Detalhe de cada ferramenta: `Instructions/agente/CLAUDE-detalhes.md` (buscar pela seção, não ler inteiro)
e `Instructions/MAPA.md`. Achar algo: `py -3.13 tools/mapa_geral.py --busca termo`; criou ferramenta, comando ou teste: rodar
`py -3.13 tools/mapa_geral.py` e acrescentar uma seção no CLAUDE-detalhes.

## Pasta mestra no disco D
Tudo do Kanivete mora em `D:\Kanivete\` e nada novo vai solto na raiz do D: `Cache\` (Canivete Cache, Media Cache, Render Cache),
`Testes\` (appdata, tmp, scripts de teste), `Biblioteca\`, `Build\`, `Rust\`, `Plugins\`, `Ferramentas\`, `Downloads\`, `Músicas\`...
Código: base de cache solta na raiz de um disco vira `<disco>\Kanivete\Cache` (`render_cache.normalizar_base`); pasta de dados
do app = `midia.raiz_dados()`. Pasta nova que o app/ferramenta crie: dentro de `D:\Kanivete\<Nome>`, nunca em `D:\<nome>`.

## Nome
Visível: **KANIVETE**. Internos seguem `CaniveteDoPailer` (exe, zip, `%APPDATA%`, mutex, `CANIVETE_*`): o updater dos amigos procura esses nomes.
Ferramentas: Vídeo (Vd), Photo (Pk), Vetor (Vk), Sound (Sk), Lux (Lk), Encoder (Ke), Slider (Sd), Ata (At), KaniBoard (Kb). Destaque por `var(--primary)`/`veAcc()`, nunca `#D4814A` fixo.
Ferramenta separada = aba e página próprias (`#page-<id>`), sem abrir outra por trás.

## Peça de cliente (card do Pandalab)
Comece em `Instructions/agente/fluxo-peca-cliente.md`; fichas em `Instructions/agente/clientes/<cliente>.md`.

## Trabalhar barato
- Lições do harness (erro repetido → caminho mais barato, por categoria): `D:\Kanivete\Plugins\kanicode\docs\LICOES.md`; nova: `licoes.py nova CATEGORIA "lição" "caminho" "palavras"`.
- Antes de escrever script: `Instructions/agente/ferramentas-repetitivas.md` (gatilho → comando). Assistir vídeo, ler e baixar do WhatsApp, ajustar e conferir já têm ferramenta.
- Celular (Android, ADB): NUNCA `adb shell input`/`uiautomator` cru nem tela por imagem para navegar. Usar `py -3.13 "D:/Kanivete/Plugins/kaniadb/celular.py"`: `abrir PACOTE`, `textos`, `ir "TEXTO"` (toca pelo rótulo), `voltar`, `rolar cima|baixo`, `digitar "txt"`, `atual`. Gatilho: qualquer pedido de mexer no celular ou em app do celular. Captura (`--captura`) só para conferir.
- Editar: `py -3.13 tools/patch.py mudancas.patch` (`@@ arquivo`, `<<<` velho `===` novo `>>>`; um @@ por bloco).
- Achar: `py -3.13 tools/mapa_codigo.py vetor|imagem|editor --busca termo` antes de grep ou ler arquivo.
- App aberto do usuário: `py -3.13 tools/aplicar.py frontend/js/x.js [--py]` depois de cada mudança, sem recarregar. `tools/recarregar.py` só no app de teste.
- Testes: o Jr roda (`tools/worker/codigo.py` com `testes: ["teste:vetor"]`) e devolve só o que falhou.
- Vetor: `VKN.curto = true`, `VKN.revisar()` antes de abrir imagem; imagem só no fim, em folha reduzida. Cliente: `tools/briefing.py "<pasta>"`, `tools/imgprep.py`.

## Testar
- UM app só: antes de abrir o KANIVETE confira processos (`tasklist`, `kanivete_vaga.py listar`); `estado` "fechado" NÃO prova isso (o app do Runapp não tem porta). Já aberto = trabalhar nele (`knv.py --usuario`), nunca abrir outro. Duplicou? avisar o Pailer.
- Modo agente: `py -3.13 main.py --agente` (CDP na porta identificada por `tools/porta_agente.py`). Quando o Pailer pedir trabalho no app aberto, prefira API, CLI e atalhos; preserve o projeto e o trabalho em andamento. Fechar o app dele exige o ok dele; testes usam o app de teste.
- App de teste, sempre no disco D: `APPDATA=D:\Kanivete\Testes\appdata TEMP=D:\Kanivete\Testes\tmp TMP=D:\Kanivete\Testes\tmp LOCALAPPDATA=D:\Kanivete\Testes\localappdata python main.py --agente=9333`; testes `testes/*.py` com o mesmo ambiente. Scripts avulsos em `D:\Kanivete\Testes\scripts`.
- Vários agentes ao mesmo tempo: ANTES de abrir, pegue vaga (MCP `kanivete_vaga` pegar com dono = sua aba, ou `py -3.13 D:\Kanivete\Plugins\kanicode\kanivete_vaga.py pegar --dono X`): devolve porta 9333-9340, pastas e comando. Use só a sua porta; nunca feche app de vaga alheia; ao terminar feche e `liberar`.
- Antes de release: reprodução/áudio → `testes/teste_play.py`; exportação, camadas, efeitos, cor → `testes/teste_export.py`; Photo → `teste_imagem.py`; Vetor → `teste_vetor.py`; ponte → `teste_ponte.py`.
- Bug novo de exportação: caso novo em `CASOS` que reprova sem a correção.

## Edição de vídeo: método obrigatório
Legenda: NUNCA começa em minúscula (1ª do vídeo e depois de . ? ! sempre maiúscula); minúscula só em continuação de fala. `reel_fala.py` já aplica e `conferir_edicao.py` reprova; em SRT/legenda de outra origem rode `tools/agente/legenda_caixa.py`.
Começar por `Instructions/agente/metodo-edicao-video.md` e pelo cérebro, área `video`, títulos "Edição de Vídeo ·". Só dizer pronto com `tools/agente/conferir_edicao.py` sem REPROVADO. Correção ou ajuste do Pailer em edição = lição no mesmo turno (seção "Gatilho de aprendizado" do método; termos em `glossario-editor.md`). Um app só: nunca abrir outro KANIVETE; fechar o de teste ao terminar.

## Antes de começar, ler o guia
Edição de vídeo: método acima; API e histórico em `guia-edicao.md`, teoria em `tecnicas-de-montagem.md`; motion `mapa-habilidades-motion.md` (ao terminar, `veCompAgruparCenas()`); motion em HTML `motion-html.md`;
carrossel/flyer/feed: cérebro "Design ·" + `direcao-carrossel.md`, `diretor-de-arte.md`, `repertorio-visual.md`, `plano-cena.md`; arte no Photo `design-photo-kanivete.md`; logo `direcao-logotipo.md`; Encoder `mapa-kanivete-encoder.md`;
Slider `Instructions/slider-kanivete.md`; Vetor `Instructions/vetor-kanivete.md`; Photo `Instructions/editor-imagem.md`; Sound `Instructions/sound-kanivete.md`; Premiere `Instructions/importar-premiere.md` e `agente/ponte-premiere.md` (teste só em cópia); 3D `agente/cena-3d-editor.md`; Ata `agente/ata-kanivete.md`; KaniBoard `agente/kaniboard.md`; plugins `agente/plugins.md`. Todos em `Instructions/agente/` salvo indicação.

## Plugins
KaniCode é software independente (`D:\Kanivete\Plugins\kanicode`, fora deste git). Pandalab: `py -3.13 D:\Kanivete\Plugins\pandalab\panda.py`; mudança em card real só com o Pailer, salvo entrega liberada. KaniBrowser `D:\Kanivete\Plugins\kanibrowser`: postar ou clicar em site de terceiros só com o ok dele.

## Build e release
- `build.bat` apaga `dist/` com os modelos (~8 GB): gerar com `--distpath dist_novo --workpath build_novo` e copiar só `CaniveteDoPailer.exe`, `_internal/`, `version.txt`, `LEIA-ME.txt`.
- Push na `main` dispara release automático para os amigos.
- Segredos: `Functions/_credenciais.py` fora do git; nunca exibir nem commitar.
- ffmpeg fixo na n8.1 do BtbN: não subir sem conferir o driver NVIDIA mínimo do NVENC; `-filter_complex_script` não existe mais (`_opcao_filtro_script`).

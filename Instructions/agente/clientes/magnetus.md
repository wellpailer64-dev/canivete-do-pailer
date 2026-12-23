# MagnetUS: ficha de produção

Base: `D:/01 - ALL IN CLOUD - HD PAILER/01 - PANDA LAB/01 - CLIENTES/06 - MAGNETUS`
Fluxo geral: `Instructions/agente/fluxo-peca-cliente.md`. Pasta do card: `03 - PAUTAS MENSAIS/<ano>/<pacote>/<nº - peça>`.
Carrossel de Artigo tem modelo próprio: `D:/Kanivete/Biblioteca/modelos/magnetus_artigo/LEIA-ME.md`.

## Presets (`PRESSETS/`)
| Peça | Arquivo | Formato |
|---|---|---|
| Normal ou Alterado | `PRESSET NORMAL OU ALTERADO.psd` | carrossel 2 páginas, 2160×1440, guia em 1080 |
| Enquete do Dia | `PRESSET ENQUETE DO DIA.psb` | pranchetas 1080×1400 e story 1080×1920 |
| Imagem do Dia | `PRESSET IMAGEM DO DIA.psb` | pranchetas 1080×1400 e story 1080×1920 |
| Visão RX | `PRESSET VISÃO RX.psb` | story 1080×1920 |
| Enquete e Imagem em vídeo | subpastas `... EM VÍDEO` (`.psb`; Enquete também tem `.prproj`) | vídeo |
| Monitores e logo | `00 - MODELOS DE MONITORES` | horizontal, quadrado e em pé |

Em Enquete e Imagem do Dia, cada prancheta traz um monitor: `horizontal` (FEED 1, STORY 1), `Monitor quadrado` (FEED 2, STORY 2), `modelo em pé v2` (FEED 2 copy, STORY 2 copy).

## Exame no monitor (regra do Pailer)
- Monitor = o de proporção mais próxima da do exame (telas: horizontal 1,71; quadrado 1,34; em pé 0,59).
- Preservar a região clínica, sem cortar anatomia. Em Imagem do Dia em vídeo, remover os detalhes periféricos da captura do aparelho e ampliar o exame limpo até preencher toda a altura da tela do monitor; barras pretas laterais são aceitas (ajuste do Pailer em 06/11/2026).
- Raio-X nunca passa por upscale de IA, mesmo pequeno: só ampliação comum. A qualidade é a que o cliente enviou.
- Imagem do Dia em vídeo: ferramenta MCP `kanivete_imagem_do_dia_video {card}` monta o projeto a partir do modelo aprovado (assets BASE STORY e VIDEO NO MONITOR já em `02 - ASSETS`; não gera, não exporta, não entrega). Detalhe em `roadmap-mcp-video.md` (Lote 12).

## Enquete do Dia: comando único
`py -3.13 tools/peca.py enquete --pasta "<card>" --nome "NOME" --exame IMG [--seta X,Y] [--apagar X,Y,W,H] [--refazer]`
Escolhe o monitor, deixa só o par certo, cria as fatias, salva e devolve prévias em `D:/Kanivete/Testes/pecas`. `--seta` = ponto na imagem original; `--apagar` = região de letra clara a remover.
Vídeo do cliente: `peca.py instrucao "<video>"` (fala + folha de quadros). Exportar: `peca.py entregar ... --exportar --saida "<card>/04 - RENDERS"`; entregar: `panda.py entregar <id> --pasta "<card>/04 - RENDERS" --legenda-arquivo LEGENDA.txt --sim` (legenda obrigatória).

## Normal ou Alterado
Capa à esquerda (animal + "arrasta"), exame à direita (moldura + "RESPONDA NOS COMENTÁRIOS").

| O que muda | Camada | Área |
|---|---|---|
| Animal da capa | `Layer 8` (o gato de exemplo; `Layer 6` é alternativa oculta) | recortado, x -13..949, y 452..1692 |
| Exame | dentro de `Group 1`, no lugar de `Rectangle 1` | x 1359..1884, y 349..1092 (525×743, cantos arredondados) |
| Seta laranja, se pedida | `Arrow067 1` (oculta): ligar e posicionar | sobre o exame |

Não mudam: títulos, logo, interrogações, "RESPONDA NOS COMENTÁRIOS", triângulo, "arrasta" e fundos.
- O exame cabe na moldura do preset: enquadrar a imagem, sem alargar a moldura. Só alterar se ele pedir.
- O ponto da seta vem do cliente. Conferir se a instrução é deste exame; sem certeza, perguntar.
- Exemplo pronto: `03 - PAUTAS MENSAIS/2026/08 - PACOTE 8/04 - NORMAL OU ALTERADO/images`.

## Ajustes aprovados pelo Pailer em 06/11/2026
- Usar sempre o preset oficial do tipo de arte na pasta PRESSETS; preservar a identidade aprovada.
- Título clínico laranja em caixa normal, sem texto inteiro em maiúsculas.
- Finalizar vídeos com a assinatura animada original: `Finalização videos.mp4`, na raiz do cliente, logo sobre fundo azul, 1080×1920.
- Prévias para aprovação no WhatsApp: grupo KaniCode, conferir o cabeçalho e que é grupo antes do envio; nunca inferir um contato pessoal como destinatário.

**Identidade visual (logo, paleta, fontes):** local `D:\01 - ALL IN CLOUD - HD PAILER\01 - PANDA LAB\01 - CLIENTES\06 - MAGNETUS\01 - IDENTIDADE VISUAL` · Drive `KANIVETE Uploads/Clientes/MAGNETUS/01 - IDENTIDADE VISUAL` (sem no aparelho? a sincronia da nuvem baixa)

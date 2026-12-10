# CULTSP PRO — referência de montagem

Aplicar junto das regras gerais de `Instructions/agente/metodo-edicao-video.md`; confirmar tema e roteiro do episódio. As escolhas abaixo são referências de projetos aprovados, não regras para outros clientes.

## Referências de projeto, não regra universal
- Episódio Bananal: estrutura de apresentação, preparo, depoimentos, degustação e fecho; alternância de falas com J-cuts e imagens de apoio após a apresentação no rosto. O Pailer avaliou o resultado como muito profissional.
- Identidade usada nos episódios: textura Grunge em viradas de bloco e desfoque com preto no fim; confirmar se cabe ao episódio atual.
- No episódio Roadie/Direção de Palco, a trilha escolhida foi boom bap com lofi oldschool. É referência desse tema, não trilha obrigatória de todo CULTSP.
- [CLIENTE] Trilha NUNCA se repete entre episódios (Pailer, 09/12/2026): buscar nova na Epidemic (`D:/Kanivete/Plugins/kanibrowser/epidemic.py buscar|baixar --pasta ASSETS`) e conferir as ASSETS dos episódios anteriores. 05 Libras: Loving Caliber; 06 Papel: Francie (More of the Same) + Northside (Home) (I Found The Answers In You / It Really Makes Me Wonder). 08 Mixagem: Dusty Decks (Inner Groove Hangout) + Jobii (Berk Jam). 09 Quilombo: Sight of Wonders (Trails of Africa, abertura afro pedida pelo Pailer) + Clara Mendes (Tudo Tem Seu Lugar) + Luiz Murá (Palermo).

## Planilha de acompanhamento (Diego Porfírio)
- Planilha Google "Colab com Pailer" (ID `1b7Y_JEejVxf8RU0OjbpMEXZkbv3DuAiRxxPklFOQ6O0`), no Drive do Pailer, pasta "Planilhas". Colunas: Nº, Nome do vídeo, Duração, Valor (R$), Pagamento, Material bruto, Link de entrega, Versão no link. Resumo no topo (total, pago, a receber, nº de vídeos).
- Fluxo: export aprovado entra na planilha (link "Abrir Entrega", fundo verde claro, texto preto; sem entrega = "(em breve)" sem cor) e preenchemos duração, valor, pagamento, bruto e versão. Vídeo novo = linha nova; sem observações.
- Editar: o KaniCode só tem Drive (sem Sheets API): exportar xlsx, mexer com openpyxl e reenviar por PATCH (exemplo: `D:/Kanivete/Testes/tmp/ajuste4.py`).
- Brutos: Drive do Diego baixa para `E:/00 - All In - Cloud/01 - MIDIAGUY/DIEGO PORFÍRIO/CULTSP PRO` (script `D:/Kanivete/Testes/scripts/cultsp_drive.py`). Roadie ↔ pasta "diagnósticos" é dedução, a confirmar.

## Origem
`Instructions/agente/tecnicas-de-montagem.md` e `Instructions/agente/guia-edicao.md`, CALIBRACAO de 22 e 23/10/2026.
- A1 (falas): Anti Noise 40% na faixa inteira pelo Mixer (pedido do 05, 09/12/2026).

## Montar episódio novo (05 Libras, 09/12/2026)
- Gerador: `D:/Kanivete/Testes/scripts/cultsp5_montar.py` (copiar como cultspN_montar.py; trocar PASTA, BRUTOS_TODOS, músicas e o roteiro: ABERTURA, BLOCOS com falas por palavra, B-roll, FIM_BROLL). Parte do Roadie V2 (lower MOGRT, Kodak, Grunge, cor, fim) e corta a fala só nas pausas (vales da onda).
- Antes: briefing na GPU (`tools/briefing.py`) e palavras com tempo (`D:/Kanivete/Testes/scripts/cultsp5_palavras.py`); conferir se a transcrição por palavra cobriu a fala inteira.
- Lower: 2ª linha com até ~30 caracteres por linha (mais que isso corta, ex. "Professora e intérprete de Libr.").
- Abrir no app: lowers renderizam sozinhos (~1 min); sempre olhar uma folha (quadros_monitor.py) antes de dizer pronto.

## Episódio 09 Raízes do Quilombo (10/12/2026)
- Gerador `D:/Kanivete/Testes/scripts/cultsp9_montar.py` (do 08 V2) + ajuste final `cultsp9_ajuste_final.py`. Câmera em 23,976: a sequência vai na taxa da câmera, não na do molde (29,97). O conferir_edicao aceita taxa igual à da câmera.
- Corte "colado na próxima palavra" = ouvir: o Whisper marcou a palavra seguinte cedo e cortou "morrendo" em "morre". O gerador agora procura o silêncio real até 0,8 s depois dela.
- Tema de raiz/quilombo: o Pailer pediu música calma com clima africano e batidas na abertura.

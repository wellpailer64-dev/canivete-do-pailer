# Oficina Gordinhos (Bosch Car Service Gordinhos)

Aplicar junto de `Instructions/agente/metodo-edicao-video.md`; os valores abaixo são referência dos projetos citados, sujeitos ao pedido e às gravações atuais.

Contato: Alessandro Barbosa ("Ale"). Pacote mensal desde nov/2026; escopo e pasta em `PAUTAS/LEIA-ME PACOTE MENSAL.txt`.
Conteúdo: prova social e considerações para atrair clientes que levam o carro à oficina. NÃO é a Oficina Produtiva (cursos para donos de oficina) e não tem a Capricho Imports como tema: não misturar (ver `oficina-produtiva.md`).
Pasta: `01 - CLIENTES/ALESSANDRO BARBOSA/BOSCH GORDINHOS`. Cards: `PAUTAS/<ano>/<mm> - <MÊS>/`. Sistema: `panda.py ... --cliente Gordinhos`.

## Contatos e presença (usar em legenda, CTA e rodapé de arte)
- Endereço: Av. Ralf Bolli, 351 (usado nas peças de dez/2026; a fachada na foto mostra 381: confirmar com o Pailer).
- Instagram: A PREENCHER (@ e link).
- Google Meu Negócio: A PREENCHER (link do perfil/mapa).
- Site: A PREENCHER.
- WhatsApp/telefone de agendamento: A PREENCHER.
Campo vazio: perguntar ao Pailer e gravar aqui antes de entregar; nunca inventar.

## Material pelo WhatsApp
Conversa "Alessandro Barbosa". MP4 como arquivo: `wa.py arquivo --nome`. Vídeo comum: `wa.py midia --tipo video --duracao`.
O mesmo vídeo pode vir nas duas formas: compare a duração e use o arquivo (1080x1920; o comum vem 478x850).
Ele costuma gravar em várias partes com "dando sequência": corte essa frase ao juntar.

## Reels falado: modelo aprovado de montagem
Projeto modelo: card `11 - NOVEMBRO/01 - REELS - UPGRADE DO TROCADOR DE CALOR`. Roteiro: `Instructions/agente/exemplos/reel_fala_gordinhos.json`. Ferramenta: `tools/agente/reel_fala.py`.
- Começa direto na fala, sem abertura. Brasão `01 - IDENTIDADE VISUAL/PERFIL.png`, sc 12,5, x 930, y 175.
- Tarja: texto nativo com fundo `#0d5c91`, SF Pro Display 52 peso 900, raio 44, brasão pequeno à esquerda (sc 8,6), y 1240, 2,9 s.
- Legenda: SF Pro Display, **48 px** (Pailer aprovou no Kit Upgrade Toro, 17/12/2026; antes tam 3,5), py 13, sem caixa, sombra 100, sem maiúsculas, destaque `#e0162b`, entrada "nenhum".
- Zoom: só em camada de ajuste, de ênfase, nos momentos marcados no roteiro ("zooms"), entrando e saindo suave. Cor: outra camada de ajuste, sem bloom (ct 22, hi 10, sh -4, wh 7, bl -6, sat 106, vib 17, clar 20), abaixo do brasão, tarjas e legendas.
- Trilha: rock suave do Epidemic, com guitarras e nada pesado (nota de 2026-11-06; o Upgrade usou lofi). -21 dB na fala, -5 dB na finalização. Voz -6 dB: as gravações dele vêm muito altas.
- Finalização: frascos desfocados, brasão grande (sc 44, y 900), whoosh + impacto, 3,4 s.
- Trilhas de vídeo: 0 fala, 1 apoio, 2 zoom, 3 cor, 4 transição, 5 brasão, 6 tarja, 7 brasão da tarja.

## GC padrão (MOGRT, 05/12/2026) — usar sempre
Pasta `BOSCH GORDINHOS/01 - IDENTIDADE VISUAL/03 - MOTION/`: `GORDINHOS - DESTAQUE.mogrt` (campo Texto; brasão sem ícones girando lento + caixa azul abrindo, y 1280 por padrão, mas NUNCA sobre o rosto: mover o clipe (c.p.y) para o lado livre; no Toro ficou y 170, acima da cabeça; 3,5 s) e `GORDINHOS - GC NOME.mogrt` (Nome, Cargo; apresentação da pessoa). Gerador: `tools/agente/gc_gordinhos_mogrt.py`; inserir: `tools/agente/mogrt_inserir.py` (ou no roteiro `gc_mogrt`/`destaque_mogrt`). Brasão: `03 - MOTION/brasao_sem_icones.png`. Estreou no Kit Upgrade (Solução Definitiva, 17,5 s).

## Não usar
`01 - ASSETS/Base de texto gordinhos.mogrt`: no Kanivete 1.2.441 sai fundo preto opaco, sem a pílula (11 avisos na importação). Use a tarja nativa acima.

## Montagens de 11/11 (cards 03, 04, 05)
Roteiros de exemplo em `exemplos/reel_fala_gordinhos_03|04|05.json`: duas versões num projeto só (`versoes`), `momento_chave` por versão, nomes corrigidos no cache `tx/` do trabalho (Bosch Car Service Gordinhos). Proxy corrompido na primeira abertura: apagar a pasta `m_*` da mídia em `D:Canivete Media CacheProjeto - X` e reabrir.

## Parceiros
Merchandising Total Tech / Capricho Imports: fazer versão com e versão sem quando ele pedir. Na versão sem, conferir falas e imagens.

## Origem
Timeline modelo Upgrade, roteiro de exemplo e histórico em `Instructions/agente/guia-edicao.md`, incluindo notas de 01 e 06/11/2026.

## Nome certo (Pailer, 17/12/2026)
Sempre **Bosch Car Service Gordinhos**. O Whisper erra ("Boticars Services e Gordinos", "Bosch Carcesso seguindo isso"): corrigir no roteiro com `juntas` e nunca repetir o erro em legenda, GC ou mensagem. Kit Upgrade Toro (dez/2026): roteiro em `D:/Kanivete/Testes/gordinhos/r05/roteiro.json`; destaque MOGRT corta texto acima de ~20 caracteres.

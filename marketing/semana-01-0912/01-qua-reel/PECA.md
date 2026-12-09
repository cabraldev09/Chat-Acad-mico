# Qua 09/12: Reel 35 s (1080x1920)

**Objetivo:** levar gestores de polo ao site (link na bio). **Público:** mantenedores, gestores e coordenadores. **Métrica principal:** visitas ao perfil e cliques no link da bio (apoio: compartilhamentos e retenção até o fim).

## Ganchos avaliados (clareza / curiosidade / dor, 1 a 5)
1. **"Um interessado chamou seu polo às 21h47." (5/5/4) ESCOLHIDO.** Cena concreta, hora exata, sem afirmar número ou resultado.
2. "Quem respondeu esse lead ontem à noite?" (4/4/5). Pergunta boa, mas vira a abertura da cena 2.
3. "Seu polo perde lead depois das 18h." (3/4/5). Afirma um fato que não podemos provar.
Obs.: o `hookscore.py` da skill ig-reel foi calibrado para inglês e deu nota baixa a todos; foi usado só como apoio.

## Roteiro segundo a segundo (voz + texto na tela)
| Tempo | Voz (VoiceStudio, voz Vitor) | Texto na tela e imagem |
|---|---|---|
| 0:00-0:04 | "Um interessado chamou seu polo às vinte e uma e quarenta e sete." | Aviso "Novo contato · Instagram 21:47". Título "Um interessado chamou seu polo às 21h47." |
| 0:04-0:08 | "Quem viu? Quem respondeu? Quem vai lembrar amanhã?" | Três linhas entrando em sequência |
| 0:08-0:14 | "Na Ingressa, a conversa chega organizada, com dono e próximo passo." | "A conversa chega organizada." Chat com resumo e responsável (Carla), aviso "Próximo passo: enviar proposta, hoje" |
| 0:14-0:19 | "A proposta de bolsa vai na própria conversa." | Chat com cartão "Proposta de bolsa" (curso, modalidade, polo) |
| 0:19-0:26 | "A pré-análise curricular mostra a previsão de dispensas. A validação final é da instituição." | Lista de disciplinas com "prevista"/"cursar" e aviso de validação final |
| 0:26-0:31 | "Cada lead com dono, prazo e próximo passo." | Funil Novo, Proposta, Matrícula; cartão com dono e prazo |
| 0:31-0:35 | "Veja a Ingressa funcionando. Link na bio." | Logo ingressa, "Veja funcionando.", botão "Link na bio." |
Loop: a abertura fala em "21h47" e o fecho volta ao "funcionando", fechando a cena do começo.

## Direção visual (versão 3)
Estilo de social media de produto: título gigante e apertado (Inter ExtraBold) com uma palavra de destaque em azul ou em marca-texto que se desenha; cenas que alternam fundo escuro (navy com brilho azul) e claro (papel com textura leve); janelas de app com barra de mensagem digitada, cursor que clica, interruptores e passos numerados; cabeçalho com @ingressa_site e logo oficial, rodapé com a editoria. Princípios inspirados em carrosséis de social media de referência, sem copiar texto, cores ou marca. Áreas seguras do Instagram: nada acima de y=230 nem abaixo de y=1440, texto fora dos 230 px da direita. Nota "ilustrativo" nas janelas.

## Voz e áudio
Locução com a voz salva "Vitor" (clone em português do Brasil) do VoiceStudio instalado no seu Mac, autorizada por você. Cada fala leva cerca de 1 minuto para gerar. Eu não consigo ouvir o áudio: confirme o tom ao assistir. A versão com a voz de preset "Portuguese Explainer" ficou guardada (`reel-qua-0912-voz-explainer.mp4` e `voz/explainer/`). Música: não incluí; escolha uma trilha em alta dentro do Instagram na hora de publicar (licenciamento).

## Arquivos (no seu Mac, pasta `~/Desktop/Ingressa-Marketing/marketing/semana-01-0912/01-qua-reel/`)
- `reel-qua-0912-final.mp4` (H.264/AAC, 1080x1920, 35,1 s, normalizado para cerca de -16 LUFS). Vídeo sem normalizar: `reel-qua-0912.mp4`.
- `capa-qua-0912.png` (capa 1080x1920). Versão anterior do Reel: `reel-qua-0912-v2-antigo.mp4` e `capa-qua-0912-v2-antiga.png`.
- Projeto editável: `remotion/` (`npm run render`, composição `ReelQua`). Vozes: `voz/*.mp3`.
No repositório estão o projeto Remotion, o roteiro de voz e esta ficha. MP4 e MP3 não foram commitados.

## Legenda
Ver `legenda.txt`. Hashtags: #polosead #gestaodepolo #ead #educacaosuperior #crmeducacional

## Texto alternativo
"Reel em fundo azul-marinho. Aparece o aviso de um novo contato às 21h47, depois uma conversa organizada com responsável, uma proposta de bolsa enviada na conversa, uma pré-análise curricular com previsão de dispensas e um funil com dono e prazo. Termina com o logo da Ingressa e 'Link na bio'. Telas ilustrativas com dados fictícios."

## QA
- [x] Dimensões 1080x1920, 35,1 s (faixa pedida: 30 a 40 s), com áudio.
- [x] Texto legível sem zoom; áreas seguras respeitadas.
- [x] Pré-análise tratada como previsão, com validação final da instituição na tela e na voz.
- [x] Sem cliente, resultado, número de polos, escassez, garantia, taxa/Efí ou número de WhatsApp. Dados fictícios, selo ilustrativo.
- [x] CTA único: link na bio.
- [ ] Você ouve a voz e aprova o tom.
- [ ] Você confirma que a demonstração mostra: resumo do assistente ao consultor, proposta na conversa, pré-análise curricular.
- [ ] Licença do Remotion: empresa com fins lucrativos pode precisar de licença paga (ver remotion.dev/license) para uso comercial dos renders.

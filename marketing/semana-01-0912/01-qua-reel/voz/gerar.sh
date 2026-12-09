#!/bin/zsh
# Locução do Reel de quarta (09/12) com o VoiceStudio local (macOS), voz "Portuguese Explainer" (preset pt).
# Antes: voicestudio gallery presets use ml_portuguese_explainer  (cria a voz; o id muda por instalação, ajuste VOZ).
V="/Applications/VoiceStudio.app/Contents/Resources/cli/voicestudio"; VOZ=21f620e1
cd "$(dirname "$0")" || exit 1
fala() { "$V" --json speak --voice "$VOZ" --language Portuguese -o "$1.wav" --overwrite "$2" >/dev/null && ffmpeg -y -loglevel error -i "$1.wav" -ac 1 -ar 44100 -b:a 96k "$1.mp3" && rm "$1.wav"; }
fala 01-gancho "Um interessado chamou seu polo às vinte e uma e quarenta e sete."
fala 02-pergunta "Quem viu? Quem respondeu? Quem vai lembrar amanhã?"
fala 03-conversa "Na Ingressa, a conversa chega organizada, com dono e próximo passo."
fala 04-proposta "A proposta de bolsa vai na própria conversa."
fala 05-pre "A pré-análise curricular mostra a previsão de dispensas. A validação final é da instituição."
fala 06-funil "Cada lead com dono, prazo e próximo passo."
fala 07-cta "Veja a Ingressa funcionando. Link na bio."

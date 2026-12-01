---
name: pavo-image
description: Gera e edita imagens e vídeos no Pavo AI (app.pavo-ai.work) automatizando o Microsoft Edge via Playwright/CDP — text-to-image, image-to-image, text-to-video e image-to-video com imagem de referência. Use quando o usuário pedir para criar, gerar, transformar ou testar uma imagem ou um vídeo no Pavo AI.
license: MIT
compatibility: Requer Node.js 18+, o pacote npm `playwright` e Microsoft Edge. Gera mídia em site externo; precisa de login Google em perfil local.
---

# Pavo AI — imagem e vídeo

**Regra padrão:** gerar sempre no **modo oculto** (headless, sem janela). Só use
`--visivel` para depurar ou para refazer login. Ao terminar, mostre o resultado ao
usuário (veja "Mostrar o resultado ao usuário").

Automatiza a geração e a edição de imagens e vídeos no **Pavo AI** usando o Edge real do usuário
(perfil dedicado com login Google salvo) conectado por CDP. O script abre o
navegador, digita o prompt, envia, acompanha o canvas, confirma o modal de
primeira utilização, baixa a mídia gerada e fecha o navegador.

## Pré-requisitos (verificar antes de usar)

1. **Node.js 18+** e **Playwright** — basta o pacote, sem baixar navegadores:
   ```sh
   npm i -g playwright          # global (funciona em qualquer projeto)
   # ou, no projeto:
   npm install playwright
   ```
2. **Microsoft Edge** instalado (o Chrome não é necessário).
3. **Login feito uma vez** no perfil dedicado. Se o script abrir a home com o
   botão "Entrar", o login ainda não existe:
   ```sh
   node scripts/pavo.js --manter   # deixe o navegador aberto, logue com Google e feche
   ```
   O perfil fica em `%TEMP%\opencode\edge-pavo-profile` (ou `PAVO_PROFILE`).

## Os quatro modos

| Pedido do usuário | Comando |
| ----------------- | ------- |
| text-to-image | `node scripts/pavo.js "prompt"` |
| image-to-image | `node scripts/pavo.js "prompt" --imagem ref.jpg` |
| text-to-video | `node scripts/pavo.js "prompt" --tipo video` |
| image-to-video | `node scripts/pavo.js "prompt" --tipo video --imagem ref.jpg` |

## Como usar

```sh
# validar ambiente sem gastar crédito
node scripts/pavo.js --check

# gerar imagem (padrão: oculto, fecha o navegador no final)
node scripts/pavo.js "um gato preto no telhado num dia chuvoso, foto realista"

# gerar vídeo (modelo grátis Agnes Video 2.5 Flash)
node scripts/pavo.js "um gato preto no telhado sob a chuva, cinematico" --tipo vídeo

# gerar vídeo a partir de uma imagem de referência (image-to-video)
node scripts/pavo.js "anime esta cena, câmera lenta" --tipo vídeo --imagem foto.jpg

# gerar com a janela do navegador visível
node scripts/pavo.js "prompt" --visivel

# manter o navegador aberto (para refazer login)
node scripts/pavo.js --visivel --manter

# image-to-image: transformar uma imagem de referência
node scripts/pavo.js "Reimagine como pintura aquarela, mantendo o gato" --imagem gato.jpg

# várias referências
node scripts/pavo.js "combine os estilos" --imagem a.jpg --imagem b.jpg
```

Saída: `<slug-do-prompt>-<AAAA-MM-DD-HH-MM>.(jpg|png|webp)` para imagem ou
`.mp4`/`.webm`/`.mov` para vídeo, gravado em `PAVO_OUT` ou no diretório atual.
O script imprime o caminho e o tamanho.

### Modos

O padrão é **oculto** (headless): nada aparece na tela.

| Flag | Efeito |
| ---- | ------ |
| (nenhuma) | Edge em `--headless=new`, sem janela; fecha ao terminar |
| `--tipo vídeo` / `-t vídeo` | gera vídeo (modelo Agnes Video 2.5 Flash, 10 s, 720P) em vez de imagem |
| `--imagem <caminho>` / `--ref` / `-i` | anexa imagem(ns) de referência (image-to-image / image-to-video); pode repetir |
| `--visivel` / `--mostrar` | abre a janela do Edge (útil para depurar) |
| `--manter` | não fecha o navegador (necessário para fazer login) |
| `--check` | valida Edge, interface e login, sem gerar |

O modo oculto usa o mesmo perfil, então o login salvo continua valendo.
Se a sessão expirar, rode com `--visivel --manter` para logar de novo.

### Mostrar o resultado ao usuário

Depois de gerar, informe o caminho absoluto do arquivo salvo. Se o agente tiver
uma ferramenta capaz de exibir arquivos do workspace, use-a para mostrar a mídia
em vez de apenas descrever o caminho:

- **OpenCode** (Code Mode): `await tools.browser.tabs.open({ path: "<caminho>" })`
- **Claude Code, Codex, Cursor, Copilot e outros**: apenas cite o caminho absoluto; o usuário
  abre o arquivo no visualizador padrão do sistema.

Assim o usuário vê a mídia no painel junto com o texto da resposta. Vale para
JPG/PNG/WebP e para MP4/WebM.

## Fluxo que o script executa

1. Abre o Edge com `--remote-debugging-port=9222` e `--user-data-dir=<perfil>`
   (reutiliza o navegador se já estiver aberto).
2. Conecta com `chromium.connectOverCDP`.
3. Localiza a home do Pavo AI e o campo `[aria-label="Intelligent input area"]`.
4. Anexa a(s) referência(s) no compositor, quando `--imagem` é usado.
5. Digita o prompt com inserção atômica (`insertText`) e confere o texto
   normalizado antes de enviar (até 3 tentativas).
6. Clica em **Enviar** e espera um **canvas novo** (compara o UUID do canvas com
   os que já existiam, para nunca reaproveitar um resultado antigo).
7. Clica em **"Confirmar e enviar"** se aparecer o modal
   "Configurações do assistente criativo".
8. **Modo Agente:** quando há referência, o canvas abre em `agent=1` e o Agente
   pergunta pela imagem. O script reenvia o arquivo no chat do Agente
   (`input[type=file]` do painel) e clica em **Enviar**.
9. **Seleção de modelo (vídeo):** para `--tipo vídeo`, o script desliga o
   "Automático", abre a aba "Vídeos" do seletor de modelo e escolhe
   "Agnes Video 2.5 Flash" (grátis).
10. Aguarda surgir o nó gerado (`img[src*="/pavo/"]` ou `video`) ou o status
    `Gerado`/`Completed`/`Concluído`/`Vídeos Gerado` (imagem até ~200 s; vídeo
    até 20 min, log a cada 20 s).
11. Baixa a mídia gerada do CDN: vídeo pela URL direta (`request.get` com cookies
    da sessão); imagem ignorando o anexo da referência (`chat_attachment`) e
    avatares.
12. Fecha o navegador (inclusive em caso de erro), salvo com `--manter`.

Em erro, grava `pavo-erro.png` e `pavo-erro.txt` (texto da página) na pasta de
saída, para diagnosticar sem repetir a geração.

Antes de gerar, o script verifica o login (avatar `[aria-label="Account"]`) e
aborta com instruções claras se a sessão tiver expirado.

## Image-to-image (referência)

Quando `--imagem` é informado, o script:

1. valida o caminho do arquivo;
2. envia para o `input[type=file]` do compositor (o mesmo do botão
   "Enviar referência") — aceita `image/*`, várias imagens;
3. aguarda o nome do arquivo aparecer como anexo;
4. digita o prompt e envia;
5. no canvas novo, se o **modo Agente** pedir a imagem ("Perguntando / Envie a
   foto..."), anexa a referência no input de arquivo do chat, espera o upload
   (~4,5 s) e clica no botão de texto **Enviar** da barra da pergunta. Se o
   Agente repetir o pedido, tenta de novo (até 2 vezes); se ele não perguntar,
   o anexo foi aceito no handoff e o script segue direto para a geração.
6. o Agente costuma fazer **mais perguntas** logo depois (ex.: "Selecionar
   modelos"). O script responde as perguntas pendentes (até 3) em vez de ficar
   parado esperando uma geração que nunca começou.

No prompt, diga **o que transformar** e **o que manter**, por exemplo:

```sh
node scripts/pavo.js "Estilo cartoon 3D, mantenha a pose e o telhado" --imagem gato.jpg
node scripts/pavo.js "Versão noturna com neon, mesma composição" --imagem cidade.jpg
```

Sem prompt, o padrão é "Transforme a imagem de referência em uma ilustração em
aquarela suave, mantendo a composição e o assunto".

## Vídeo (text-to-video e image-to-video)

Com `--tipo vídeo`, o script gera vídeo em vez de imagem:

1. Desliga o "Automático" no seletor de modelo do Pavo.
2. Abre a aba "Vídeos" e seleciona "Agnes Video 2.5 Flash" (modelo gratuito,
   10 s, 720P, 16:9).
3. Envia o prompt e a referência (se houver) normalmente.
4. No **image-to-video**, o Agente planeja o vídeo com "Seedance 2.0 Fast"
   (pago) e pergunta o modelo. Se a conta estiver sem créditos, a geração falha
   com "Créditos insuficientes": o script então troca o modelo do nó de vídeo
   para **Agnes Video 2.5 Flash (grátis)** e reenvia automaticamente.
5. Acompanha o canvas até aparecer o nó `<video>` (status "Vídeos Gerado").
6. Baixa o MP4 pela URL direta do CDN (`/pavo/cos_video_transcode/...`) com os
   cookies da sessão.

```sh
# text-to-video: vídeo a partir só do prompt
node scripts/pavo.js "um gato preto no telhado sob a chuva, cinematico, camera lenta" --tipo vídeo

# image-to-video: anima uma imagem de referência
node scripts/pavo.js "anime esta cena, câmera lenta, chuva caindo" --tipo vídeo --imagem foto.jpg
```

Sem prompt, o padrão para vídeo é "Uma cena cinematográfica realista, movimento
suave, alta qualidade"; com `--imagem` é "Anime a imagem de referência com leve
movimento de câmera, mantendo a composição e o assunto".

Cada geração de vídeo consome crédito da conta (ou usa o modelo grátis
disponível). Use `--check` para validar o ambiente sem gastar.

## Variáveis de ambiente

| Variável       | Padrão                                   | Função                          |
| -------------- | ---------------------------------------- | ------------------------------- |
| `PAVO_EDGE`    | autodetecta `msedge.exe`                 | caminho do Edge                 |
| `PAVO_PROFILE` | `%TEMP%\opencode\edge-pavo-profile`      | perfil dedicado (mantém login)  |
| `PAVO_PORT`    | `9222`                                   | porta de depuração              |
| `PAVO_OUT`     | diretório atual                          | pasta de saída das imagens      |

## Solução de problemas

- **"Edge não abriu a porta de depuração"**: outro Edge pode estar segurando a
  porta; feche-o ou use `PAVO_PORT=9223`.
- **Home mostra "Entrar"**: login ausente/expirado. Rode com `--manter` e faça
  login Google no perfil.
- **"Nenhum canvas novo abriu"**: o envio falhou (prompt vazio ou sessão
  expirada). Rode `--check` e repita.
- **"Geração falhou: ... insuficiente/sem créditos"**: a conta está sem créditos.
  Avise o usuário; não insista com novas tentativas.
- **Imagem errada baixada**: o script prioriza o nó gerado (`/pavo/`,
  `canvas-image`) e ignora `chat_attachment`/avatares. Se ainda vier errado,
  rode `--visivel --manter` e confira o canvas.
- **Image-to-image não gera**: o modo Agente pode ter ficado esperando a
  referência no chat. O script já reenvia automaticamente; se persistir, veja
  `pavo-erro.txt` (deve conter "Envie a imagem...").
- **Ficou minutos em "Perguntando"**: o Agente fez outra pergunta (ex.:
  "Selecionar modelos") e esperava resposta. O script responde as perguntas
  pendentes; se ainda travar, confira `pavo-erro.png`.
- **"Créditos insuficientes"**: o modelo escolhido é pago e a conta está sem
  créditos. Em vídeo o script troca sozinho para "Agnes Video 2.5 Flash"
  (grátis); em imagem, selecione um modelo gratuito no Pavo.
- **Prompt truncado**: o campo é um `div[contenteditable]` controlado por React;
  o script usa `insertText` + verificação com até 3 tentativas. Não troque por
  `keyboard.type` com delay curto.
- **`playwright` não encontrado**: instale no projeto e rode o script de dentro
  do projeto, ou defina `NODE_PATH` para a pasta `node_modules`.

## Boas práticas

- Prefira prompts descritivos em português; o Pavo traduz internamente.
- Não rode gerações em paralelo (mesmo navegador/perfil).
- **Vídeo na fila padrão**: se o modelo grátis estiver com cota esgotada, o Pavo processa na fila padrão (mais lenta). O script aguarda até aparecer o nó `<video>`; pode demorar vários minutos. Não insista com novas tentativas se aparecer "cota insuficiente".
- **Vídeo não aparece**: o nó é um `<video>` (não `img`). O script procura `video[src]` com duração > 0. Se o canvas estiver vazio após o limite, gere `--visivel --manter` e confira.
- **Modelo de vídeo indisponível**: o script desliga o "Automático" e escolhe "Agnes Video 2.5 Flash". Se o seletor mudar de interface, rode `--visivel --manter` e ajuste manualmente.
- Cada geração consome crédito da conta (ou usa o modelo grátis disponível). Use `--check` para validar o ambiente sem gastar.
- Não rode gerações de vídeo e imagem em paralelo (mesmo navegador/perfil).

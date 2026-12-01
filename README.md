# Pavo AI — Agent Skill

Gera e edita imagens e vídeos no [Pavo AI](https://app.pavo-ai.work) automatizando o Microsoft Edge via Playwright/CDP — text-to-image, image-to-image, text-to-video e image-to-video com referência.

Formato: [Agent Skills](https://agentskills.io/specification) (padrão aberto). Funciona em
OpenCode, Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI e qualquer cliente que leia `SKILL.md`.

## Por que um skill e não uma API

O Google Flow e o Pavo AI não expõem chave de API. O skill empaceta um script Node que
dirige o Edge já autenticado do usuário por CDP, faz o login durar em um perfil dedicado
e devolve o arquivo salvo em disco. O modelo só precisa rodar o comando e ler o caminho.

## Instalação

Com o GitHub CLI (recomendado — escreve na pasta certa de cada agente):

```sh
gh skill install ulianpereira2/pavo-image pavo-image --agent opencode --scope user
gh skill install ulianpereira2/pavo-image pavo-image --agent claude-code --scope user
```

Com o instalador universal:

```sh
npx skills add ulianpereira2/pavo-image
```

Ou manualmente, copiando a pasta do skill:

```sh
git clone https://github.com/ulianpereira2/pavo-image.git
cp -r pavo-image/skills/pavo-image ~/.config/opencode/skills/   # OpenCode
cp -r pavo-image/skills/pavo-image ~/.claude/skills/            # Claude Code
cp -r pavo-image/skills/pavo-image ~/.agents/skills/            # Codex, Cursor, Copilot, Gemini CLI
```

Reinicie a sessão do agente e confirme que o skill aparece na lista.

## Pré-requisitos

- Node.js 18+
- `npm i -g playwright` (basta o pacote; não é preciso baixar navegadores)
- Microsoft Edge instalado
- Login feito uma vez no perfil dedicado — veja o `SKILL.md`

## Uso

O agente carrega o skill sozinho quando o pedido combina com a `description`. Para
forçar, cite o ID. Também dá para rodar direto no terminal:

```sh
cd skills/pavo-image
node scripts/debug-canvas.js
node scripts/debug-video-settings.js
node scripts/pavo.js
```

As flags, exemplos de prompt e variáveis de ambiente estão no [`SKILL.md`](skills/pavo-image/SKILL.md).

## Estrutura

```text
pavo-image/
└── skills/pavo-image/
    ├── SKILL.md
    └── scripts/
    │       └── debug-canvas.js
    │       └── debug-video-settings.js
    │       └── pavo.js
```

## Segurança

- Nenhuma credencial é gravada no repositório. O login fica em um perfil do Edge sob
  `%TEMP%/opencode/` (ou na variável de ambiente indicada no `SKILL.md`).
- Os scripts abrem apenas o domínio do próprio serviço e baixam a mídia gerada.
- Inspecione antes de instalar: `gh skill preview ulianpereira2/pavo-image pavo-image`.

## Licença

MIT — ver [LICENSE](LICENSE).

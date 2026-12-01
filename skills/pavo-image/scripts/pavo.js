#!/usr/bin/env node
/**
 * pavo.js — Gera imagens no Pavo AI via Microsoft Edge + CDP (Playwright).
 *
 * Uso:
 *   node pavo.js "seu prompt"                             (text-to-image)
 *   node pavo.js "seu prompt" --imagem referencia.jpg     (image-to-image)
 *   node pavo.js "seu prompt" --imagem a.jpg --imagem b.jpg
 *   node pavo.js "seu prompt" --tipo video                (text-to-video)
 *   node pavo.js "seu prompt" --tipo video --imagem x.jpg (image-to-video)
 *   node pavo.js "seu prompt" --visivel    (abre a janela; padrão é oculto)
 *   node pavo.js --check                   apenas valida Edge/login/campo (não gera)
 *
 * Requisitos: Node 18+, playwright instalado, Microsoft Edge, login Google feito uma vez no perfil.
 *
 * Variáveis de ambiente opcionais:
 *   PAVO_EDGE     caminho do msedge.exe
 *   PAVO_PROFILE  pasta do perfil dedicado
 *   PAVO_PORT     porta de depuração (padrão 9222)
 *   PAVO_OUT      pasta de saída (padrão: diretório atual)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PORT = Number(process.env.PAVO_PORT || 9222);
const HOME = 'https://app.pavo-ai.work/';
const PROFILE = process.env.PAVO_PROFILE ||
    path.join(os.tmpdir(), 'opencode', 'edge-pavo-profile');
const OUT_DIR = process.env.PAVO_OUT || process.cwd();

const EDGE_CANDIDATOS = [
    process.env.PAVO_EDGE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);

const args = process.argv.slice(2);
const MANTER = args.includes('--manter');
const CHECK = args.includes('--check');
// Padrão: oculto (headless). Use --visivel para abrir a janela.
const VISIVEL = args.includes('--visivel') || args.includes('--mostrar');
const OCULTO = !VISIVEL;

// --imagem <caminho> / --ref <caminho> (pode repetir para várias referências)
const IMAGENS = [];
const semFlags = [];
let TIPO = 'imagem'; // 'imagem' | 'video'
for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--tipo' || a === '-t') {
        const v = args[i + 1];
        if (!v || v.startsWith('--')) throw new Error('Informe o valor depois de ' + a);
        TIPO = /^(video|vídeo)$/i.test(v) ? 'video' : 'imagem';
        i++;
        continue;
    }
    if (a === '--video' || a === '-v') { TIPO = 'video'; continue; }
    if (a === '--imagem' || a === '--ref' || a === '-i') {
        const p = args[i + 1];
        if (!p || p.startsWith('--')) throw new Error('Informe o caminho depois de ' + a);
        IMAGENS.push(p);
        i++;
        continue;
    }
    if (a.startsWith('--')) continue;
    semFlags.push(a);
}

const PROMPT_PADRAO_TXT = 'Um gato preto sentado em um telhado molhado em dia de chuva, fotografia realista, céu cinza, foco suave';
const PROMPT_PADRAO_REF = 'Transforme a imagem de referência em uma ilustração em aquarela suave, mantendo a composição e o assunto';
const PROMPT_PADRAO_VIDEO = 'Uma cena cinematográfica realista, movimento suave, alta qualidade';
const PROMPT_PADRAO_VIDEO_REF = 'Anime a imagem de referência com leve movimento de câmera, mantendo a composição e o assunto';

const MODELO_VIDEO = 'Agnes Video 2.5 Flash'; // modelo de vídeo gratuito

const PROMPT_PADRAO = IMAGENS.length
    ? (TIPO === 'video' ? PROMPT_PADRAO_VIDEO_REF : PROMPT_PADRAO_REF)
    : TIPO === 'video'
        ? PROMPT_PADRAO_VIDEO
        : PROMPT_PADRAO_TXT;
const PROMPT = semFlags.join(' ').trim() || PROMPT_PADRAO;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function acharEdge() {
    for (const p of EDGE_CANDIDATOS) if (p && fs.existsSync(p)) return p;
    throw new Error('Microsoft Edge não encontrado. Defina PAVO_EDGE com o caminho do msedge.exe.');
}

function carregarPlaywright() {
    const tentativas = [];

    const tentar = (fn, rotulo) => {
        try { return fn(); } catch (e) { tentativas.push(rotulo + ': ' + (e.code || e.message)); }
    };

    // 1. Resolução normal (node_modules do projeto)
    const direto = tentar(() => require('playwright'), 'require');
    if (direto) return direto;

    // 2. A partir do cwd (projeto atual)
    const doCwd = tentar(() => require(path.join(process.cwd(), 'node_modules', 'playwright')), 'cwd');
    if (doCwd) return doCwd;

    // 3. Instalações globais do npm (prefixos comuns)
    const candidatosGlobais = [
        path.join(path.dirname(process.execPath), 'node_modules', 'playwright'),
        path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'playwright'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node_modules', 'playwright'),
    ];
    for (const p of candidatosGlobais) {
        if (!p || !fs.existsSync(p)) continue;
        const mod = tentar(() => require(p), p);
        if (mod) return mod;
    }

    // 3b. Último recurso: perguntar ao npm onde fica o diretório global
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const r = spawnSync(npmBin, ['root', '-g'], { encoding: 'utf8', timeout: 15000 });
    if (r.status === 0 && r.stdout && r.stdout.trim()) {
        const p = path.join(r.stdout.trim(), 'playwright');
        if (fs.existsSync(p)) {
            const mod = tentar(() => require(p), p);
            if (mod) return mod;
        }
    }

    // 4. Caminho explícito
    if (process.env.PAVO_NODE_MODULES) {
        const env = tentar(() => require(path.join(process.env.PAVO_NODE_MODULES, 'playwright')), 'env');
        if (env) return env;
    }

    throw new Error(
        'Playwright não encontrado. Instale com "npm i -g playwright" (global) ou "npm install playwright" (no projeto). ' +
        'Tentativas: ' + tentativas.join(' | ')
    );
}

const { chromium } = carregarPlaywright();

function slugify(s, padrao = 'imagem') {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').substring(0, 50) || padrao;
}

function canvasId(url) {
    const m = /\/canvas\/(\d+)/.exec(url || '');
    return m ? m[1] : null;
}

async function debugAtivo() {
    try {
        const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
        return r.ok;
    } catch { return false; }
}

async function abrirEdge() {
    if (await debugAtivo()) return console.log('Edge de depuração já está aberto.');
    const edge = acharEdge();
    console.log(OCULTO ? 'Abrindo Edge em modo oculto (headless)...' : 'Abrindo Edge...');
    fs.mkdirSync(PROFILE, { recursive: true });

    const flags = [
        `--remote-debugging-port=${PORT}`,
        `--user-data-dir=${PROFILE}`,
        '--no-first-run',
        '--no-default-browser-check',
    ];
    if (OCULTO) flags.push('--headless=new', '--disable-gpu', '--mute-audio', '--window-size=1600,1000');
    flags.push(HOME);

    const child = spawn(edge, flags, { detached: true, stdio: 'ignore' });
    child.unref();

    for (let i = 0; i < 30; i++) {
        await sleep(1000);
        if (await debugAtivo()) { console.log('Edge pronto.'); return; }
    }
    throw new Error('Edge não abriu a porta de depuração.');
}

async function fecharEdge(browser) {
    if (MANTER) { console.log('Navegador mantido aberto (--manter).'); return; }
    console.log('Fechando navegador...');
    try { await browser?.close(); } catch { }

    for (let i = 0; i < 12; i++) {
        await sleep(500);
        if (!(await debugAtivo())) { console.log('Navegador fechado.'); return; }
    }

    try {
        const marcador = path.basename(PROFILE);
        const ps = "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | " +
            "Where-Object { $_.CommandLine -like '*" + marcador + "*' } | " +
            "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
        spawnSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore' });
        await sleep(1500);
        console.log(await debugAtivo() ? 'Aviso: navegador ainda responde na porta.' : 'Navegador fechado (fallback).');
    } catch {
        console.log('Aviso: não foi possível encerrar o navegador.');
    }
}

async function esperarStatus(canvas, limiteSeg = 200, tipo = 'imagem', opcoes = {}) {
    const creditos = opcoes.creditos !== false;
    const gracaSeg = opcoes.gracaSeg || 0;
    const maxI = tipo === 'video' ? Math.floor(1200 / 5) : Math.floor(limiteSeg / 5);
    for (let i = 0; i < maxI; i++) {
        await sleep(5000);
        const decorrido = (i + 1) * 5;
        let t = '';
        try { t = await canvas.locator('body').innerText({ timeout: 4000 }); } catch { continue; }

        // Nó de imagem gerado pelo Pavo (o anexo do chat fica em /pixa/chat_attachment)
        const geradas = await canvas.locator('img[src*="canvas-image"]').count().catch(() => 0);
        const videos = await canvas.locator('video').count().catch(() => 0);
        const concluidoImg = /Imagens\s*Gerado|Completed|Concluído|gerada com sucesso/i.test(t) || geradas > 0;
        const concluidoVid = /Vídeos\s*Gerado|Vídeo\s*concluído/i.test(t) || videos > 0;
        if ((tipo === 'video' ? concluidoVid : concluidoImg)) {
            console.log(`[${decorrido}s] Concluído.`);
            return true;
        }

        if (decorrido % 20 === 0) console.log(`[${decorrido}s] gerando...`);

        // Enquanto houver barra de progresso, textos de erro antigos na tela não
        // valem (o card da tentativa anterior continua visível durante a nova).
        const emProgresso = /Gerando\s*\d+%/i.test(t) || /Em andamento/i.test(t);
        if (emProgresso || decorrido <= gracaSeg) continue;

        if (/muitas solicitações|temporariamente indisponível|alta demanda/i.test(t)) {
            throw new Error('O Pavo está com alta demanda e a geração está temporariamente indisponível. Tente novamente mais tarde.');
        }

        // Conta sem créditos para o modelo escolhido: deixa o chamador trocar
        // para o modelo gratuito em vez de esperar 20 min à toa.
        if (creditos && /Créditos insuficientes/i.test(t)) {
            console.log(`[${decorrido}s] Créditos insuficientes para o modelo atual.`);
            return 'creditos';
        }

        const falha = t.match(/Falha na geração|Falhou|Failed|não foi possível/i);
        if (falha) throw new Error('Geração falhou: ' + falha[0]);
    }
    console.log('Status não confirmado; tentando baixar mesmo assim.');
    return false;
}

// O modo Agente do Pavo recebe o prompt da home mas às vezes perde a referência
// anexada lá; ele então PERGUNTA pela imagem. É preciso entregá-la no chat.
// Se o Agente não perguntar, o anexo foi aceito e seguimos em frente.
async function entregarReferenciaAoAgente(canvas, caminhos) {
    const nomes = caminhos.map(c => path.basename(c));

    let pediu = false;
    for (let i = 0; i < 50; i++) {
        const t = await canvas.locator('body').innerText().catch(() => '');
        if (/Perguntando|Envie (a|uma) (imagem|foto)|Enviar (a |sua )?(imagem|foto)/i.test(t)) { pediu = true; break; }
        if (/(Imagens|Vídeos)\s*Gerando|(Imagens|Vídeos)\s*Gerado/i.test(t)) return false;
        await sleep(500);
    }
    if (!pediu) return false;

    console.log('O Agente pediu a referência; anexando no chat...');

    for (let tentativa = 1; tentativa <= 2; tentativa++) {
        const inputs = canvas.locator('input[type=file]');
        const n = await inputs.count();
        if (!n) throw new Error('Chat do Agente não tem input de arquivo.');
        await inputs.nth(n - 1).setInputFiles(caminhos);

        for (let i = 0; i < 20; i++) {
            const t = await canvas.locator('body').innerText().catch(() => '');
            if (nomes.every(nm => t.includes(nm))) break;
            await sleep(500);
        }
        // O nome aparece antes do upload terminar; espera o arquivo subir
        await sleep(4500);

        // O "Enviar" da barra de pergunta é um botão de TEXTO (o ícone tem
        // aria-label e fica no compositor, mas não confirma a pergunta).
        const botoes = canvas.locator('button', { hasText: /^Enviar$/ });
        const nb = await botoes.count().catch(() => 0);
        let alvo = null, maiorY = -1;
        for (let i = 0; i < nb; i++) {
            const b = botoes.nth(i);
            if (!(await b.isVisible().catch(() => false))) continue;
            const box = await b.boundingBox().catch(() => null);
            if (box && box.y > maiorY) { maiorY = box.y; alvo = b; }
        }
        if (!alvo) throw new Error('Não achei o botão Enviar da pergunta do Agente.');
        await alvo.click();

        // Sucesso: a pergunta some e o Agente passa a "Pensando"/"Gerando".
        let pensou = false;
        for (let i = 0; i < 30; i++) {
            const t = await canvas.locator('body').innerText().catch(() => '');
            if (/Pensando|(Imagens|Vídeos)\s*Gerando|(Imagens|Vídeos)\s*Gerado|Concluído/i.test(t) && !/Perguntando/i.test(t)) { pensou = true; break; }
            await sleep(500);
        }
        if (pensou) {
            console.log('Referência enviada ao Agente.');
            return true;
        }

        const t = await canvas.locator('body').innerText().catch(() => '');
        if (!/Perguntando/i.test(t) || !/imagem|foto|refer[êe]ncia/i.test(t)) {
            console.log('Referência enviada ao Agente.');
            return true;
        }
        console.log(`O Agente pediu a referência de novo; repetindo (${tentativa}/2)...`);
        await sleep(2000);
    }

    throw new Error('A referência não foi aceita pelo chat do Agente (pergunta continua na tela).');
}

// Os botões "Enviar" de texto do painel do Agente não têm aria-label; o de
// baixo é o da pergunta atual.
async function botaoEnviarDoPainel(escopo) {
    const botoes = escopo.locator('button', { hasText: /^Enviar$/ });
    const n = await botoes.count().catch(() => 0);
    let alvo = null, maiorY = -1;
    for (let i = 0; i < n; i++) {
        const b = botoes.nth(i);
        if (!(await b.isVisible().catch(() => false))) continue;
        const box = await b.boundingBox().catch(() => null);
        if (box && box.y > maiorY) { maiorY = box.y; alvo = b; }
    }
    return alvo;
}

// Depois da referência, o Agente faz mais perguntas (ex.: "Selecionar modelos")
// e fica em "Perguntando" até alguém responder. Sem isso o script espera vinte
// minutos por uma geração que nem começou.
async function responderPerguntasDoAgente(canvas) {
    for (let rodada = 1; rodada <= 3; rodada++) {
        let perguntando = false;
        for (let i = 0; i < 20; i++) {
            const t = await canvas.locator('body').innerText().catch(() => '');
            if (/Perguntando/i.test(t)) { perguntando = true; break; }
            if (/(Imagens|Vídeos)\s*Gerando|(Imagens|Vídeos)\s*Gerado/i.test(t)) return;
            await sleep(2000);
        }
        if (!perguntando) return;

        const alvo = await botaoEnviarDoPainel(canvas);
        if (!alvo) return;
        console.log(`Respondendo pergunta do Agente (${rodada}/3)...`);
        await alvo.click();
        await sleep(4000);
        const depois = await canvas.locator('body').innerText().catch(() => '');
        if (!/Perguntando/i.test(depois)) { console.log('Pergunta respondida.'); return; }
    }
}

// O Agente planeja o vídeo com "Seedance 2.0 Fast" (pago). Com a conta sem
// créditos a geração falha; este passo volta o nó de vídeo para o modelo
// gratuito "Agnes Video 2.5 Flash" e reenvia.
async function trocarModeloVideoGratuito(page) {
    const seletorModelo = () => page.locator('button').filter({
        hasText: /Seedance|MiniMax|Kling|Sora|Veo|Wan|Hailuo|HappyHorse|PixVerse|Agnes Video/,
    }).first();

    let chip = seletorModelo();
    if (!(await chip.count().catch(() => 0))) {
        // Foca o nó de vídeo no canvas; o compositor passa a mostrar vídeo.
        const labels = page.locator('text=/^Vídeo:/');
        const n = await labels.count().catch(() => 0);
        let box = null, maiorX = -1;
        for (let i = 0; i < n; i++) {
            const b = await labels.nth(i).boundingBox().catch(() => null);
            if (b && b.x > maiorX) { maiorX = b.x; box = b; }
        }
        if (box) await page.mouse.click(box.x + 100, box.y + 95);
        await sleep(2500);
        chip = seletorModelo();
    }
    if (!(await chip.count().catch(() => 0))) {
        console.log('Aviso: seletor de modelo de vídeo não encontrado.');
        return false;
    }

    await chip.click();
    await sleep(2000);
    const gratis = page.locator('li[role="menuitem"]')
        .filter({ hasText: new RegExp(MODELO_VIDEO.replace(/[.+?^${}()|[\]\\]/g, '\\$&')) }).first();
    if (!(await gratis.count().catch(() => 0))) {
        console.log('Aviso: modelo gratuito não apareceu na lista.');
        await page.keyboard.press('Escape').catch(() => { });
        return false;
    }
    await gratis.click();
    await sleep(2500);

    const enviar = page.locator('button[aria-label="Enviar"]:not([disabled])').last();
    if (!(await enviar.count().catch(() => 0))) {
        console.log('Aviso: botão Enviar do compositor não encontrado.');
        return false;
    }
    await enviar.click();
    console.log(`Modelo trocado para ${MODELO_VIDEO} (grátis); reenviando...`);
    return true;
}

async function selecionarModeloVideo(page) {
    // Abre o seletor de modelo
    const btnModelo = page.locator('button[aria-label="Modelo"]').first();
    await btnModelo.click();
    await sleep(1800);

    // Desliga o "Automático" (switch) para permitir escolher modelo manualmente
    const autoEls = await page.locator('[role=switch], input[type=checkbox]').all();
    let desligou = false;
    for (const el of autoEls) {
        if (await el.isVisible().catch(() => false)) {
            try { await el.click(); desligou = true; break; } catch { }
        }
    }
    // Se não achou switch, tenta clicar no rótulo "Automático"
    if (!desligou) {
        const autoLabel = page.locator('*').filter({ hasText: /^Automático$/ }).first();
        if (await autoLabel.count() && await autoLabel.isVisible().catch(() => false)) {
            await autoLabel.click().catch(() => { });
            await sleep(800);
            desligou = true;
        }
    }
    if (desligou) await sleep(800);

    // Abre a aba Vídeos
    const abaVideos = page.locator('button[role=tab]:has-text("Vídeos")').first();
    if (!(await abaVideos.count())) throw new Error('Aba "Vídeos" não encontrada no seletor de modelo.');
    await abaVideos.click();
    await sleep(1500);

    // Seleciona o modelo de vídeo gratuito
    const modelo = page.locator('button').filter({ hasText: new RegExp(`^${MODELO_VIDEO.replace(/[.+?^${}()|[\]\\]/g, '\\$&')}`) }).first();
    if (!(await modelo.count()) || await modelo.isDisabled().catch(() => true)) {
        throw new Error(`Modelo "${MODELO_VIDEO}" não encontrado ou indisponível. Verifique se o Automático está desligado.`);
    }
    await modelo.click();
    await sleep(1200);

    // Fecha o painel de modelo
    await page.keyboard.press('Escape').catch(() => { });
    await sleep(800);

    console.log('Modelo de vídeo selecionado:', MODELO_VIDEO);
}

async function baixarVideo(page, saida) {
    // <video> costuma usar blob: no src; o endereço real está em currentSrc.
    const info = await page.evaluate(() => [...document.querySelectorAll('video')].map((v, i) => ({
        i,
        src: v.currentSrc || v.src || '',
        dur: Number.isFinite(v.duration) ? v.duration : 0,
    })));
    const alvo = info.find(v => v.src && v.dur > 0 &&
        (/\.mp4|\.webm|blob:|data:video|\/video\/|cos_video_transcode/.test(v.src)));
    if (!alvo) throw new Error('Nenhum vídeo gerado encontrado no canvas.');

    let buf, ext = 'mp4';
    if (alvo.src.startsWith('data:video')) {
        buf = Buffer.from(alvo.src.split(',')[1], 'base64');
    } else {
        const resp = await page.context().request.get(alvo.src, { timeout: 120000 });
        if (!resp.ok()) throw new Error(`Download de vídeo falhou HTTP ${resp.status()}`);
        buf = await resp.body();
        const ct = resp.headers()['content-type'] || '';
        if (ct.includes('webm')) ext = 'webm';
        else if (ct.includes('quicktime')) ext = 'mov';
    }
    if (!buf || buf.length < 15000) throw new Error('Arquivo de vídeo baixado inválido.');
    const final = saida.replace(/\.\w+$/, '.' + ext);
    fs.writeFileSync(final, buf);
    return { arquivo: final, kb: Math.round(buf.length / 1024) };
}

async function baixarMaiorImagem(page, saida) {
    const imgs = page.locator('img');
    const n = await imgs.count();
    let melhor = null;
    for (let j = 0; j < n; j++) {
        const el = imgs.nth(j);
        const src = await el.getAttribute('src').catch(() => null);
        const box = await el.boundingBox().catch(() => null);
        if (!src || !box) continue;
        if (!/agnes-ai|cos-|blob:|data:image/.test(src)) continue;
        // ignora anexo da referência e avatares: queremos o nó gerado
        if (/chat_attachment|\/avatars\//.test(src)) continue;
        const area = box.width * box.height;
        const score = (/\/pavo\/|canvas-image/.test(src) ? 1e9 : 0) + area;
        if (!melhor || score > melhor.score) melhor = { src, score, j };
    }
    if (!melhor) throw new Error('Nenhuma imagem gerada encontrada no canvas.');

    let buf = null, ext = 'jpg';
    if (melhor.src.startsWith('data:')) {
        buf = Buffer.from(melhor.src.split(',')[1], 'base64');
    } else if (melhor.src.startsWith('blob:')) {
        const b64 = await page.evaluate(async (s) => {
            const r = await fetch(s); const b = await r.blob();
            return await new Promise(res => { const fr = new FileReader(); fr.onloadend = () => res(fr.result.split(',')[1]); fr.readAsDataURL(b); });
        }, melhor.src);
        buf = Buffer.from(b64, 'base64');
    } else {
        const abs = new URL(melhor.src, page.url()).toString();
        const resp = await page.context().request.get(abs, { timeout: 60000 });
        if (!resp.ok()) throw new Error(`Download HTTP ${resp.status()}`);
        buf = await resp.body();
        const ct = resp.headers()['content-type'] || '';
        if (ct.includes('png')) ext = 'png';
        else if (ct.includes('webp')) ext = 'webp';
    }
    if (!buf || buf.length < 15000) throw new Error('Arquivo baixado inválido.');
    const final = saida.replace(/\.\w+$/, '.' + ext);
    fs.writeFileSync(final, buf);
    return { arquivo: final, kb: Math.round(buf.length / 1024) };
}

async function estaLogado(page) {
    if (await page.locator('[aria-label="Account"]').count().catch(() => 0)) return true;
    const t = await page.locator('body').innerText().catch(() => '');
    return !/(^|\n)\s*Entrar\s*(\n|$)/.test(t);
}

async function fecharPopups(page) {
    // A home do Pavo costuma abrir um modal promocional (ex.: "Pavo First Shot")
    // que cobre o compositor e intercepta os cliques.
    for (let i = 0; i < 6; i++) {
        const modal = page.locator('.ant-modal-wrap, .ant-modal-root .ant-modal').first();
        if (!(await modal.isVisible().catch(() => false))) return;
        const textoModal = (await modal.innerText().catch(() => '')).toLowerCase();
        if (/assistente criativo|confirmar e enviar/.test(textoModal)) return;
        const fechar = page.locator('.ant-modal-close, .ant-modal-close-x, button[aria-label="Close"], button[aria-label="Fechar"]').first();
        if (await fechar.count().catch(() => 0)) {
            await fechar.click({ force: true }).catch(() => {});
        } else {
            await page.keyboard.press('Escape').catch(() => {});
        }
        await page.waitForTimeout(800);
    }
}

async function digitarPrompt(page, input) {
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    const alvo = norm(PROMPT).slice(0, 25);

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
        await input.click({ force: true });
        await sleep(400);
        await page.keyboard.press('Control+A').catch(() => { });
        await page.keyboard.press('Backspace').catch(() => { });
        await sleep(250);

        // insertText é atômico: evita perder caracteres no re-render do editor
        await page.keyboard.insertText(PROMPT);
        await sleep(900);

        const lido = norm(await input.innerText().catch(() => ''));
        if (lido.includes(alvo)) return true;

        console.log(`Campo leu "${lido.slice(0, 40)}"; repetindo (${tentativa}/3)...`);
        await sleep(800);
    }
    return false;
}

let browser = null;
let paginaAtual = null;
let falhou = false;

(async () => {
    if (!CHECK) {
        console.log('Tipo:', TIPO === 'video' ? 'vídeo' : 'imagem');
        console.log('Prompt:', PROMPT);
    }
    await abrirEdge();

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const ctx = browser.contexts()[0];

    const idsAntigos = new Set(ctx.pages().map(p => canvasId(p.url())).filter(Boolean));
    const novasPaginas = [];
    ctx.on('page', p => { novasPaginas.push(p); console.log('nova aba:', p.url().substring(0, 70)); });

    let page = ctx.pages().find(p => /app\.pavo-ai\.work\/?$/.test(p.url()));
    if (!page) page = await ctx.newPage();
    paginaAtual = page;
    // Sempre recarrega a home para começar com o compositor vazio
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.bringToFront();
    await page.waitForTimeout(2500);
    await fecharPopups(page);

    const input = page.locator('[aria-label="Intelligent input area"]').first();
    await input.waitFor({ state: 'visible', timeout: 30000 });
    const enviar = page.locator('button[aria-label="Enviar"], button:has-text("Enviar")').first();

    if (CHECK) {
        const cam = await input.count(), btn = await enviar.count();
        const logado = await estaLogado(page);
        console.log(`CHECK → home: ${page.url()}`);
        console.log(`CHECK → campo de prompt: ${cam} | botão Enviar: ${btn}`);
        console.log(`CHECK → login: ${logado ? 'OK' : 'AUSENTE (rode com --visivel --manter e faça login)'}`);
        console.log(`CHECK → tipo: ${TIPO === 'video' ? 'vídeo' : 'imagem'}`);
        console.log(`CHECK → upload de referência: ${IMAGENS.length ? IMAGENS.length + ' imagem(ns)' : 'n/a'}`);
        if (!cam || !btn) throw new Error('Interface do Pavo AI não reconhecida (campo/botão ausentes).');
        console.log('CHECK → OK');
        return;
    }

    if (!(await estaLogado(page))) {
        throw new Error('Sessão do Pavo AI não está logada. Rode "node scripts/pavo.js --visivel --manter", faça login com Google e feche o navegador.');
    }

    // 0. Imagens de referência (image-to-image)
    if (IMAGENS.length) {
        const caminhos = IMAGENS.map(p => path.resolve(p));
        for (const c of caminhos) {
            if (!fs.existsSync(c)) throw new Error('Imagem de referência não encontrada: ' + c);
        }
        const fileInput = page.locator('input[type=file]').first();
        await fileInput.waitFor({ state: 'attached', timeout: 20000 });
        await fileInput.setInputFiles(caminhos);
        console.log('Referência(s) anexada(s): ' + caminhos.map(c => path.basename(c)).join(', '));

        const nomes = caminhos.map(c => path.basename(c).slice(0, 12));
        for (let i = 0; i < 20; i++) {
            const t = await page.locator('body').innerText().catch(() => '');
            if (nomes.every(n => t.includes(n))) break;
            await sleep(500);
        }
        await page.waitForTimeout(1500);
    }

    // 1. Prompt
    if (!(await digitarPrompt(page, input))) {
        const lido = (await input.innerText().catch(() => '')).trim();
        throw new Error('O prompt não entrou no campo de texto (lido: "' + lido.substring(0, 60) + '"). Veja pavo-erro.png.');
    }
    console.log('Prompt confirmado no campo.');

    // Seleção de modelo de vídeo (desliga Automático e escolhe Agnes Video 2.5 Flash)
    if (TIPO === 'video') {
        await selecionarModeloVideo(page);
    }

    // 2. Enviar
    await enviar.waitFor({ state: 'visible', timeout: 15000 });
    await enviar.click();
    console.log('Enviado. Aguardando canvas novo...');

    // 3. Canvas novo
    let canvas = null;
    for (let i = 0; i < 60; i++) {
        await sleep(2000);
        const candidatos = [...novasPaginas, ...ctx.pages().filter(p => p.url().includes('/canvas/')), page];
        for (const p of candidatos) {
            const id = canvasId(p.url());
            if (id && !idsAntigos.has(id)) { canvas = p; break; }
        }
        if (canvas) break;
    }
    if (!canvas) throw new Error('Nenhum canvas novo abriu (a geração não iniciou).');
    await canvas.bringToFront();
    await canvas.waitForTimeout(1500);
    await fecharPopups(canvas);
    paginaAtual = canvas;
    console.log('Canvas novo:', canvas.url().substring(0, 90));

    // 4. Modal de primeira utilização
    const confirmar = canvas.locator('button:has-text("Confirmar e enviar")').first();
    if (await confirmar.count().catch(() => 0)) {
        console.log('Modal detectado. Confirmando...');
        await confirmar.click().catch(() => {});
        await canvas.waitForTimeout(2000);
    }

    // 4b. Modo Agente: entrega a referência no chat (a home não a repassa)
    if (IMAGENS.length) {
        await entregarReferenciaAoAgente(canvas, IMAGENS.map(p => path.resolve(p)));
        await responderPerguntasDoAgente(canvas);
    }

    // 5. Confirma que o canvas é deste prompt
    const marca = PROMPT.slice(0, 25).toLowerCase();
    let achou = false;
    for (let i = 0; i < 24; i++) {
        const t = await canvas.locator('body').innerText().catch(() => '');
        if (t.toLowerCase().includes(marca)) { achou = true; break; }
        await sleep(2500);
    }
    if (!achou) console.log('Aviso: prompt não localizado no canvas; seguindo mesmo assim.');

    // 6. Aguardar conclusão e baixar
    let status = await esperarStatus(canvas, 200, TIPO);
    if (TIPO === 'video' && status === 'creditos') {
        console.log('Sem créditos no modelo do Agente; tentando o modelo gratuito...');
        if (await trocarModeloVideoGratuito(canvas)) {
            status = await esperarStatus(canvas, 300, TIPO, { creditos: false, gracaSeg: 20 });
        }
    }
    await canvas.waitForTimeout(4000);

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const ext = TIPO === 'video' ? 'mp4' : 'jpg';
    const saida = path.join(OUT_DIR, `${slugify(PROMPT, TIPO === 'video' ? 'video' : 'imagem')}-${stamp}.${ext}`);

    let arquivo, kb;
    if (TIPO === 'video') {
        ({ arquivo, kb } = await baixarVideo(canvas, saida));
    } else {
        ({ arquivo, kb } = await baixarMaiorImagem(canvas, saida));
    }

    console.log(`\n✅ ${TIPO === 'video' ? 'Vídeo' : 'Imagem'} salva: ${arquivo} (${kb} KB)`);
})().catch(async e => {
    falhou = true;
    console.error('\nERRO:', e.message);
    if (paginaAtual && !CHECK) {
        try {
            const base = path.join(OUT_DIR, 'pavo-erro');
            await paginaAtual.screenshot({ path: base + '.png' });
            const texto = await paginaAtual.locator('body').innerText().catch(() => '');
            fs.writeFileSync(base + '.txt', texto, 'utf8');
            console.error('Diagnóstico salvo em: ' + base + '.png e ' + base + '.txt');
        } catch { /* página pode ter fechado */ }
    }
}).finally(async () => {
    await fecharEdge(browser);
    process.exit(falhou ? 1 : 0);
});

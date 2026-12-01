#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const PORT = Number(process.env.PAVO_PORT || 9222);
const PROFILE = process.env.PAVO_PROFILE || path.join(os.tmpdir(), 'opencode', 'edge-pavo-profile');
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')].find(p => fs.existsSync(p));
const URL_CANVAS = process.env.CANVAS_URL;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function debugAtivo() { try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok; } catch { return false; } }
(async () => {
    if (!(await debugAtivo())) {
        fs.mkdirSync(PROFILE, { recursive: true });
        spawn(EDGE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--headless=new', '--no-first-run', URL_CANVAS], { detached: true, stdio: 'ignore' }).unref();
        for (let i = 0; i < 30; i++) { await sleep(1000); if (await debugAtivo()) break; }
    }
    const { chromium } = require('playwright');
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const ctx = b.contexts()[0];
    let page = ctx.pages().find(p => p.url().includes('/canvas/')) || await ctx.newPage();
    if (!page.url().includes('/canvas/')) { await page.goto(URL_CANVAS, { waitUntil: 'domcontentloaded' }); }
    await page.bringToFront();
    await page.waitForTimeout(8000);
    console.log('URL:', page.url());

    const organizar = page.locator('button[aria-label^="Organizar tela"]').first();
    if (await organizar.count().catch(() => 0)) {
        await organizar.click().catch(() => {});
        console.log('organizar tela clicado');
        await page.waitForTimeout(5000);
    }

    const dump = async () => {
        const els = await page.evaluate(() => {
            const out = [];
            for (const el of document.querySelectorAll('button, [role=button], [role=radio], [role=menuitem], [aria-haspopup], video')) {
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                const t = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').substring(0, 60);
                out.push({ tag: el.tagName, aria: el.getAttribute('aria-label'), text: t, cls: (el.className || '').toString().substring(0, 55), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
            }
            return out;
        });
        const seen = new Set();
        return els.filter(e => { const k = e.tag + e.text + e.aria + e.x + e.y; if (seen.has(k)) return false; seen.add(k); return true; });
    };

    console.log('=== CANVAS ELEMENTOS ===');
    console.log(JSON.stringify(await dump(), null, 1));

    // tenta abrir menu de contexto do vídeo (botão de opções perto do nó)
    const vids = await page.locator('video').all();
    console.log('videos:', vids.length);
    for (let i = 0; i < vids.length; i++) {
        const box = await vids[i].boundingBox().catch(() => null);
        console.log('video', i, JSON.stringify(box));
        const src = await vids[i].getAttribute('src');
        console.log('  src:', (src || '').substring(0, 120));
    }
    await page.screenshot({ path: path.join(__dirname, '..', 'debug-pavo-canvas.png'), fullPage: false });
    await b.close();
    process.exit(0);
})().catch(e => { console.error('ERRO:', e.message); process.exit(1); });

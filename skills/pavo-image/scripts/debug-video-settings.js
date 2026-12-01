#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.PAVO_PORT || 9222);
const HOME = 'https://app.pavo-ai.work/';
const PROFILE = process.env.PAVO_PROFILE || path.join(os.tmpdir(), 'opencode', 'edge-pavo-profile');
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')].find(p => fs.existsSync(p));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function debugAtivo() { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); return r.ok; } catch { return false; } }

(async () => {
    if (!(await debugAtivo())) {
        fs.mkdirSync(PROFILE, { recursive: true });
        const child = spawn(EDGE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--headless=new', '--no-first-run', HOME], { detached: true, stdio: 'ignore' });
        child.unref();
        for (let i = 0; i < 30; i++) { await sleep(1000); if (await debugAtivo()) break; }
    }
    const { chromium } = require('playwright');
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const ctx = b.contexts()[0];
    let page = ctx.pages().find(p => /app\.pavo-ai\.work/.test(p.url())) || await ctx.newPage();
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);

    // fecha popup promocional
    for (let i = 0; i < 5; i++) {
        const x = page.locator('.ant-modal-close, .ant-modal-close-x, button[aria-label="Close"]').first();
        if (!(await x.count().catch(() => 0))) break;
        await x.click({ force: true }).catch(() => {});
        await page.waitForTimeout(800);
    }

    // abre seletor de modelo
    const btn = page.locator('button[aria-label="Modelo"]').first();
    console.log('model btn count:', await btn.count());
    await btn.click();
    await page.waitForTimeout(2000);

    const dump = async (rotulo) => {
        const els = await page.evaluate(() => {
            const out = [];
            for (const el of document.querySelectorAll('button, [role=switch], [role=radio], [role=tab], input, [class*=setting], [class*=ratio], [class*=aspect]')) {
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                const t = (el.innerText || el.getAttribute('aria-label') || el.value || '').trim().replace(/\s+/g, ' ').substring(0, 70);
                out.push({ tag: el.tagName, role: el.getAttribute('role'), aria: el.getAttribute('aria-label'), text: t, cls: (el.className || '').toString().substring(0, 70), x: Math.round(r.x), y: Math.round(r.y) });
            }
            return out;
        });
        const seen = new Set();
        const uniq = els.filter(e => { const k = e.tag + e.text + e.x + e.y; if (seen.has(k)) return false; seen.add(k); return true; });
        console.log(`\n=== ${rotulo} (${uniq.length}) ===`);
        console.log(JSON.stringify(uniq, null, 1));
    };

    await dump('PAINEL MODELO ABERTO');
    await page.screenshot({ path: path.join(__dirname, '..', 'debug-pavo-model.png') });

    // desliga automático
    for (const el of await page.locator('[role=switch], input[type=checkbox]').all()) {
        if (await el.isVisible().catch(() => false)) { try { await el.click(); console.log('switch clicado'); break; } catch { } }
    }
    await page.waitForTimeout(1200);
    const aba = page.locator('button[role=tab]:has-text("Vídeos")').first();
    if (await aba.count()) { await aba.click(); console.log('aba Vídeos clicada'); await page.waitForTimeout(1500); }
    const modelo = page.locator('button').filter({ hasText: /^Agnes Video 2\.5 Flash/ }).first();
    if (await modelo.count()) { await modelo.click(); console.log('modelo Agnes clicado'); await page.waitForTimeout(1500); }
    await dump('APOS SELECIONAR MODELO');
    await page.screenshot({ path: path.join(__dirname, '..', 'debug-pavo-model2.png') });

    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await dump('HOME APOS FECHAR PAINEL');
    await page.screenshot({ path: path.join(__dirname, '..', 'debug-pavo-home.png') });

    await b.close();
    process.exit(0);
})().catch(e => { console.error('ERRO:', e.message); process.exit(1); });

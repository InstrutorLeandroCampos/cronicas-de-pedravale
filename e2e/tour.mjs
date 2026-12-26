// Fotografa cada região (desktop e celular) para revisão visual. Uso: node e2e/tour.mjs [url]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
mkdirSync('shots', { recursive: true });
const srv = process.argv[2] ? null : spawn('npx', ['vite', '--port', '5198', '--strictPort'], { stdio: 'ignore', detached: true }), url = process.argv[2] ?? 'http://localhost:5198/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { if (await fetch(url).then(r => r.ok, () => false)) break; await sleep(150); }
const b = await pw.chromium.launch(), errs = [];
const start = async (o, cls) => { const p = await (await b.newContext(o)).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url + '?debug'); await p.click(`label:has(#cls-${cls})`); await p.fill('#hero-name', 'Leandra'); await p.click('#solo'); await p.waitForSelector('#hud:not([hidden])'); return p; };
const go = (p, x, y, q) => p.evaluate(([x, y, q]) => { const s = jogo.host.sim, m = [...s.players.values()][0]; m.x = x * 16; m.y = y * 16; m.hp = 1e3; Object.assign(m.hero, { lv: 9, armor: 6 }); if (q) s.quest = { i: q, stage: 'active', n: 0 }; }, [x, y, q]);
const desk = async () => {
  const p = await start({ viewport: { width: 1280, height: 720 } }, 'mago'), shot = n => p.screenshot({ path: `shots/t-${n}.png` });
  await go(p, 27.5, 45.6); await sleep(500); await p.keyboard.press('KeyE'); await sleep(400); await shot('dialogo'); await p.keyboard.press('Escape');
  await go(p, 60, 48); await sleep(1500); await shot('ponte');
  await go(p, 76, 47.5, 1); await sleep(1800); await shot('floresta');
  await go(p, 98, 75, 2); await sleep(2600); await shot('grask');
  await go(p, 95, 18, 3); await sleep(1500); await shot('cemiterio');
  await go(p, 150, 60, 3); await sleep(1500); await shot('cripta');
  await go(p, 150, 20, 3); await sleep(3400); await p.keyboard.press('KeyK'); await sleep(300); await shot('malachar');
  const fps = await p.evaluate(() => new Promise(r => { let n = 0; const t = performance.now(); (function f() { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : r(n / 1.5); })(); })); console.log('quadros/s na cripta (sem GPU):', fps.toFixed(0));
};
const phone = async () => {
  const o = pw.devices['iPhone 13'], c = await b.newContext(o), t = await c.newPage(); await t.goto(url); await sleep(700); await t.screenshot({ path: 'shots/t-cel-titulo.png' });
  const p = await start(o, 'clerigo'); await sleep(900); await p.screenshot({ path: 'shots/t-cel.png' });
  const q = await start(pw.devices['iPhone 13 landscape'], 'arqueiro'); await sleep(900); await q.screenshot({ path: 'shots/t-cel-h.png' });
};
try { await Promise.all([desk(), phone()]); console.log('erros:', errs.length ? errs : 'nenhum'); } finally { await b.close(); if (srv) try { process.kill(-srv.pid); } catch {} }

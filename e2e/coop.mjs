// Prova de ponta a ponta: quatro navegadores reais, WebRTC real, servidor de salas local.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const shots = 'shots'; mkdirSync(shots, { recursive: true });
const env = { ...process.env, VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: '9000', VITE_PEER_SECURE: 'false' };
const procs = [spawn('npx', ['peerjs', '--port', '9000', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true }), spawn('npx', ['vite', '--port', '5199', '--strictPort'], { env, stdio: 'ignore', detached: true })];
const fail = m => { throw new Error('FALHOU: ' + m); }, ok = (c, m) => { if (!c) fail(m); console.log('ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, m, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f().catch(() => false)) return console.log('ok  ' + m); await sleep(150); } fail(m); };
let browser;
try {
  await until(async () => (await fetch('http://localhost:5199')).ok && (await fetch('http://127.0.0.1:9000')).ok, 'servidores no ar', 25000);
  browser = await pw.chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [], open = async (o = {}, url = '') => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, ...o })).newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); await p.goto('http://localhost:5199/' + url); return p; };
  const h = await open(); await sleep(900); await h.screenshot({ path: shots + '/1-titulo.png' });
  await h.fill('#hero-name', 'Leandra'); await h.click('#host');
  await h.waitForSelector('#roomcode:not([hidden])', { timeout: 15000 });
  const code = await h.textContent('#roomcode'); ok(/^[A-Z0-9]{6}$/.test(code), 'sala aberta com código ' + code);
  await h.screenshot({ path: shots + '/2-sala.png' }); await h.click('#resume');
  const guests = [];
  for (const [cls, name] of [['mago', 'Bento'], ['arqueiro', 'Íris'], ['clerigo', 'Ravi']]) { const g = await open({}, '?sala=' + code); await g.click(`label:has(#cls-${cls})`); await g.fill('#hero-name', name); await g.click('#join'); await g.waitForSelector('#hud:not([hidden])', { timeout: 20000 }); guests.push(g); }
  await until(() => h.evaluate(() => jogo.client.snap.p.length === 4), 'quatro jogadores na mesma partida');
  const g = guests[0], posOf = (p, n) => p.evaluate(n => { const o = jogo.client.snap.p.find(o => o[8] === n); return [o[1], o[2]]; }, n);
  const before = await posOf(h, 'Bento'); await g.keyboard.down('KeyD'); await sleep(900); await g.keyboard.up('KeyD'); await sleep(400);
  const after = await posOf(h, 'Bento'), own = await g.evaluate(() => [jogo.client.pos.x, jogo.client.pos.y]);
  ok(after[0] - before[0] > 40, 'anfitrião vê o convidado andar'); ok(Math.hypot(after[0] - own[0], after[1] - own[1]) < 1, 'predição do convidado bate com o anfitrião');
  await g.keyboard.press('Enter'); await g.keyboard.type('Oi, pessoal!'); await g.keyboard.press('Enter');
  await until(() => h.evaluate(() => document.querySelector('#log').textContent.includes('Oi, pessoal!')), 'chat chega ao anfitrião');
  // luta conjunta
  await h.evaluate(() => { const s = jogo.host.sim; [...s.players.values()].forEach((p, i) => { p.x = 26 * 16 + i * 16; p.y = 35 * 16 + (i % 2) * 16; p.inbox = []; }); for (let i = 0; i < 5; i++) s.spawn(['slime', 'lobo', 'goblin'][i % 3], 440 + i * 18, 500 + (i % 2) * 14, -1); });
  await sleep(500); for (const p of [h, ...guests]) await p.keyboard.down('KeyJ');
  await g.keyboard.press('KeyK'); await sleep(350); await h.screenshot({ path: shots + '/3-coop.png' });
  await until(() => g.evaluate(() => jogo.client.snap.me.hero.xp > 0), 'convidado ganha XP em combate');
  for (const p of [h, ...guests]) await p.keyboard.up('KeyJ');
  // queda e resgate pela rede
  await h.evaluate(() => { const s = jogo.host.sim; s.enemies = []; const [a, b] = s.players.values(); b.x = a.x + 12; b.y = a.y; s.hurtPlayer(a, 9999); });
  await g.keyboard.down('KeyE'); await until(() => h.evaluate(() => jogo.client.snap.me.down === 0 && jogo.client.snap.me.hp > 0), 'convidado levanta o anfitrião'); await g.keyboard.up('KeyE');
  // aba do anfitrião escondida: relógio em Worker continua
  const t0 = await g.evaluate(() => jogo.client.snap.k); await sleep(2000); const hz = (await g.evaluate(() => jogo.client.snap.k) - t0) / 2; ok(hz > 24, `convidado recebe o mundo em tempo real (${hz.toFixed(0)} passos/s)`);
  await guests[2].click('#menu-btn'); await guests[2].click('#quit'); await until(() => h.evaluate(() => jogo.client.snap.p.length === 3), 'saída de um convidado não afeta os outros');
  const five = await open(); await five.fill('#code', 'ZZZZZZ'); await five.click('#join'); await until(() => five.evaluate(() => document.querySelector('#status').textContent.includes('Não encontrei')), 'código errado tem mensagem clara');
  await h.click('#menu-btn'); await h.click('#quit');
  await until(() => g.evaluate(() => !document.querySelector('#title').hidden && document.querySelector('#status').textContent.includes('salvo')), 'anfitrião sai: convidado volta ao início avisado');
  ok(await g.evaluate(() => JSON.parse(localStorage['pedravale:heroi:mago']).xp > 0), 'progresso do convidado ficou salvo');
  const real = errors.filter(e => !/ZZZZZZ|Could not connect to peer/.test(e)); ok(!real.length, 'nenhum erro no console ' + real.slice(0, 3).join(' | '));
  console.log('\nTudo certo.');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); for (const p of procs) try { process.kill(-p.pid); } catch {} }

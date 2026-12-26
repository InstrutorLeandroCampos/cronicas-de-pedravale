import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-400.css';
import './style.css';
import { CLASSES, CLASS_IDS, ENEMIES, ENEMY_IDS, NPCS, QUESTS, TILE, cleanText, xpFor, type ClassId, type NpcId } from '../sim/data';
import { BTN, interactAt } from '../sim/sim';
import { BIOME_NAME, CRYPT_X, biome, makeWorld } from '../sim/world';
import { Client } from '../net/client';
import { Host } from '../net/host';
import { localPair, type Link } from '../net/link';
import { startClock } from '../net/clock';
import type { Room } from '../net/peer';
import { people } from './art';
import { setMood, setSound, sfx, unlock } from './audio';
import { Controls } from './input';
import { Renderer } from './render';
import * as save from './save';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector(q) as T;
const world = makeWorld(), view = new Renderer($<HTMLCanvasElement>('#game'), world), ctl = new Controls($<HTMLCanvasElement>('#game'));
const prefs = save.loadPrefs(), P2P = !import.meta.env.VITE_SOLO && 'RTCPeerConnection' in window;
if (!P2P) document.body.classList.add('solo-only');
let host: Host | null = null, client: Client | null = null, room: Room | null = null, stopTick = () => {}, busy = false;
setSound(prefs.sound);

// ---------- tela inicial ----------
const portrait = (cv: HTMLCanvasElement, id: ClassId | NpcId, h = cv.height) => { const g = cv.getContext('2d')!; g.clearRect(0, 0, 18, h); g.drawImage(people[id][0][0], 0, 0); };
for (const c of CLASS_IDS) {
  const l = document.createElement('label'), r = document.createElement('input'), cv = document.createElement('canvas'), n = document.createElement('span'), s = document.createElement('small');
  r.type = 'radio'; r.name = 'cls'; r.value = c; r.id = 'cls-' + c; r.checked = c === prefs.cls; cv.width = 18; cv.height = 24; portrait(cv, c); n.textContent = CLASSES[c].name;
  l.append(r, cv, n, s); $('#classes').append(l);
  r.addEventListener('change', () => { prefs.cls = c; about(); });
}
function about() {
  const c = CLASSES[prefs.cls];
  $('#about').textContent = `${c.desc} ${c.skill}: ${c.skillDesc[0].toLowerCase()}${c.skillDesc.slice(1)}`;
  for (const k of CLASS_IDS) { const h = save.loadHero(k); $(`label:has(#cls-${k}) small`).textContent = `Nível ${h?.lv ?? 1}`; }
}
const nameIn = $<HTMLInputElement>('#hero-name'), codeIn = $<HTMLInputElement>('#code');
nameIn.value = prefs.name; about();
codeIn.value = (new URLSearchParams(location.search).get('sala') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
if (codeIn.value && P2P) status(`Convite para a sala ${codeIn.value}. Escolha seu herói e toque em Entrar.`);
function status(s: string) { $('#status').textContent = s; }

$('#start').addEventListener('submit', e => { e.preventDefault(); if (document.activeElement === codeIn) return void join(); if (!busy) hostGame(); });
$('#host').addEventListener('click', async () => {
  if (busy) return;
  unlock(); busy = true; status('Abrindo a sala…');
  hostGame();
  try { await invite(); pauseMenu(true); } catch (e) { say((e as Error).message); }
  busy = false; status('');
});
$('#join').addEventListener('click', join);
async function join() {
  if (busy) return;
  if (codeIn.value.trim().length < 6) { status('Digite o código de seis caracteres que o anfitrião recebeu.'); return codeIn.focus(); }
  unlock(); busy = true; status('Procurando a sala…');
  try { const { joinRoom } = await import('../net/peer'); play(await joinRoom(codeIn.value)); } catch (e) { status((e as Error).message); }
  busy = false;
}

// ---------- partida ----------
function hostGame() {
  unlock();
  host = new Host(save.loadWorld(), save.saveWorld);
  const [a, b] = localPair();
  host.accept(b, true);
  play(a);
}
function play(link: Link) {
  prefs.name = cleanText(nameIn.value, 14); save.savePrefs(prefs);
  const c = (client = new Client(link, world, save.heroFor(prefs.cls, prefs.name || CLASSES[prefs.cls].name)));
  c.onReady = () => {
    status(''); $('#title').hidden = true; $('#hud').hidden = false; document.body.classList.add('playing');
    (document.activeElement as HTMLElement | null)?.blur?.(); ctl.clear(); ctl.blocked = !$('#pause').hidden; portrait($<HTMLCanvasElement>('#face'), prefs.cls);
  };
  c.onEvent = event;
  c.onEnd = why => { leave(); status(why); };
  let last = performance.now();
  stopTick(); stopTick = startClock(() => { const n = performance.now(); c.tick(Math.min(0.3, (n - last) / 1000), command); last = n; }, 1000 / 60);
}
let toldRoom = '';
async function invite() {
  if (!host || room) return;
  const { openRoom } = await import('../net/peer'), h = host, r = await openRoom(l => h.accept(l));
  if (host !== h) return r.close();
  room = r; toldRoom = r.code;
  const out = $('#roomcode'); out.hidden = false; out.textContent = r.code; $('#invite').textContent = 'Copiar convite';
  $('#roomtext').textContent = 'Sala aberta. Mande o convite ou dite o código. Se você sair, a sala fecha.';
}
function leave() {
  if (client?.snap) save.saveHero(client.snap.me.hero);
  stopTick(); client?.leave(); host?.stop(); room?.close(); client = null; host = null; room = null; toldRoom = '';
  for (const q of ['#hud', '#talk', '#pause', '#win', '#chat', '#boss', '#banner']) $(q).hidden = true;
  $('#log').textContent = ''; $('#title').hidden = false; document.body.classList.remove('playing');
  $('#roomcode').hidden = true; $('#invite').textContent = 'Abrir sala'; $('#roomtext').textContent = 'Convide até três amigos para esta aventura.';
  ctl.blocked = false; about();
}
addEventListener('pagehide', () => { if (client?.snap) save.saveHero(client.snap.me.hero); if (host) save.saveWorld(host.sim.save()); room?.close(); });

/** Um comando de jogo: movimento, mira e botões. */
function command() {
  const v = ctl.read(), s = client!.snap!, p = client!.pos, r = CLASSES[s.me.hero.cls].range, mouse = !ctl.touch && performance.now() - ctl.mouse.moved < 2500;
  view.moving = Math.hypot(v.x, v.y) > 0.1 && s.me.down <= 0;
  if (mouse) { const m = view.toWorld(ctl.mouse.x, ctl.mouse.y); view.aim = Math.atan2(m.y - (p.y - 7), m.x - p.x); }
  else {
    if (view.moving) view.aim = Math.atan2(v.y, v.x);
    if (v.b & (BTN.attack | BTN.skill)) { // teclado e toque miram no inimigo mais próximo
      let best = r + 40, a = view.aim; for (const e of s.e) { const d = Math.hypot(e[2] - p.x, e[3] - p.y); if (d < best) { best = d; a = Math.atan2(e[3] - p.y, e[2] - p.x); } } view.aim = a;
    }
  }
  return { ...v, a: view.aim };
}

// ---------- eventos do host ----------
function event(e: any[]) {
  view.event(e, client?.id ?? 0);
  const [k, a, b, c] = e;
  if (k === 'toast') say(a);
  else if (k === 'chat') say(c, b);
  else if (k === 'sfx') sfx(a);
  else if (k === 'fx') sfx(a);
  else if (k === 'dmg') { if (c >= 0) sfx(e[4] === 2 ? (e[5] === client?.id ? 'hurt' : 'hit') : e[4] < 2 ? 'hit' : ''); }
  else if (k === 'quest') { sfx('quest'); banner(a, b); }
  else if (k === 'talk') talk(a, b, c);
  else if (k === 'warp') $('#talk').hidden = true;
  else if (k === 'victory') { $('#talk').hidden = true; sfx('level'); $('#win').hidden = false; $('#w-ok').focus(); }
}
function say(text: string, who?: string) {
  const li = document.createElement('li');
  if (who) { const b = document.createElement('b'); b.textContent = who + ' '; li.append(b); }
  li.append(text); $('#log').append(li);
  while ($('#log').children.length > 6) $('#log').firstChild!.remove();
  setTimeout(() => li.remove(), who ? 12000 : 7000);
}
let bannerT = 0;
function banner(a: string, b: string) { $('#banner small').textContent = a; $('#banner b').textContent = b; $('#banner').hidden = false; clearTimeout(bannerT); bannerT = window.setTimeout(() => { $('#banner').hidden = true; }, 3600); }
function talk(id: NpcId, text: string, opts: { id: string; label: string; off?: boolean }[]) {
  $('#t-name').textContent = NPCS[id].name; $('#talk small').textContent = NPCS[id].role; $('#talk p').textContent = text;
  portrait($<HTMLCanvasElement>('#talk canvas'), id);
  const box = $('#talk .opts'), btn = (label: string, f: () => void, main = false, off = false) => { const b = document.createElement('button'); b.textContent = label; b.disabled = off; if (main) b.className = 'main'; b.onclick = f; box.append(b); return b; };
  box.textContent = '';
  opts.forEach(o => btn(o.label, () => client?.act(id, o.id), o.id === 'accept' || o.id === 'finish', o.off));
  btn('Até logo', closeTalk);
  $('#talk').hidden = false; $('#talk').dataset.id = id;
  (box.querySelector('button:not(:disabled)') as HTMLElement).focus();
}
function closeTalk() { $('#talk').hidden = true; (document.activeElement as HTMLElement | null)?.blur?.(); }

// ---------- menus ----------
function pauseMenu(show: boolean) {
  if (!client) return;
  $('#pause').hidden = !show; ctl.blocked = show; if (host) host.paused = show && !room;
  $('#room').hidden = !host; $('#restart').hidden = !host;
  $('#p-title').textContent = !host || room ? 'Menu (o jogo continua)' : 'Pausa';
  if (show) { ctl.clear(); $('#k-skill').textContent = CLASSES[prefs.cls].skill; $('#restart').textContent = 'Recomeçar história'; $('#resume').focus(); } else (document.activeElement as HTMLElement | null)?.blur?.();
}
const soundLabel = () => { $('#sound').textContent = prefs.sound ? 'Som ligado' : 'Som desligado'; };
soundLabel();
$('#sound').onclick = () => { prefs.sound = !prefs.sound; setSound(prefs.sound); soundLabel(); save.savePrefs(prefs); };
$('#menu-btn').onclick = () => pauseMenu(true); $('#resume').onclick = () => pauseMenu(false); $('#quit').onclick = leave;
$('#w-ok').onclick = () => { $('#win').hidden = true; };
$('#restart').onclick = () => {
  if ($('#restart').textContent !== 'Confirmar recomeço') { $('#restart').textContent = 'Confirmar recomeço'; return; }
  leave(); save.resetWorld(); status('História recomeçada. Seus heróis mantêm nível e equipamento.');
};
$('#invite').onclick = async () => {
  if (!room) { const b = $<HTMLButtonElement>('#invite'); b.disabled = true; try { await invite(); pauseMenu(true); } catch (e) { $('#roomtext').textContent = (e as Error).message; } b.disabled = false; return; }
  const url = `${location.origin}${location.pathname}?sala=${toldRoom}`;
  try { await navigator.clipboard.writeText(url); $('#invite').textContent = 'Convite copiado'; setTimeout(() => { if (room) $('#invite').textContent = 'Copiar convite'; }, 2000); } catch { $('#roomtext').textContent = url; }
};
const chat = $<HTMLInputElement>('#chat');
ctl.onUi = k => {
  if (!client) return;
  if (k === 'chat') { if (!$('#talk').hidden) return; chat.hidden = false; ctl.clear(); chat.focus(); return; }
  if (!$('#win').hidden) $('#win').hidden = true; else if (!$('#talk').hidden) closeTalk(); else pauseMenu(!!$('#pause').hidden);
};
chat.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { const t = cleanText(chat.value, 120); if (e.key === 'Enter' && t) client?.say(t); chat.value = ''; chat.blur(); } });
chat.addEventListener('blur', () => { chat.hidden = true; });

// ---------- HUD ----------
const mini = $<HTMLCanvasElement>('#mini').getContext('2d')!; let hudT = 0, saveT = 0;
const bar = (q: string, f: number) => { $(q).style.transform = `scaleX(${Math.max(0, Math.min(1, f))})`; };
const cool = (q: string, f: number) => { $(q).style.transform = `scaleY(${Math.max(0, Math.min(1, f))})`; };
function hud() {
  const s = client?.snap; if (!s || !client) return;
  const me = s.me, h = me.hero, p = client.pos, b = biome(Math.floor(p.x / TILE), Math.floor(p.y / TILE)), cls = CLASSES[h.cls];
  $('#who').textContent = `${h.name}, nível ${h.lv}`; bar('#me .hp i', me.hp / me.max); $('#hptext').textContent = `${me.hp} / ${me.max}`; bar('#me .xp i', h.xp / xpFor(h.lv));
  $('#purse').textContent = `${h.gold} ouro · arma +${h.weapon} · armadura +${h.armor}`;
  $('#s-skill b').textContent = cls.skill; cool('#s-skill i', me.skill / cls.skillCd); cool('#s-dash i', p.dcd); $('#s-potion b').textContent = `Poções: ${h.potions}`; cool('#s-potion i', h.potions ? 0 : 1);
  $('#t-pot').textContent = `Poção ${h.potions}`;
  const party = $('#party'), others = s.p.filter(o => o[0] !== client!.id);
  while (party.children.length > others.length) party.lastChild!.remove();
  others.forEach((o, i) => {
    let d = party.children[i] as HTMLElement; if (!d) { d = document.createElement('div'); d.innerHTML = '<b></b><div class="bar hp"><i></i></div>'; party.append(d); }
    d.className = o[6] & 2 ? 'low' : ''; d.querySelector('b')!.textContent = `${o[8]}, nível ${o[9]}${o[6] & 2 ? ' (caído)' : ''}`; d.querySelector('i')!.style.transform = `scaleX(${o[4] / o[5]})`;
  });
  const [qi, stage, n, chests, herbs, tx, ty] = s.w, q = QUESTS[qi];
  $('#quest b').textContent = stage === 'end' ? 'Pedravale em paz' : stage === 'offer' ? 'Próxima missão' : q.title;
  $('#quest span').textContent = stage === 'end' ? 'Explore à vontade' : stage === 'active' ? (q.count > 1 ? `${q.goal} (${n}/${q.count})` : q.goal) : `Fale com ${NPCS[q.giver].name}`;
  $('#place').textContent = BIOME_NAME[b]; setMood(b);
  const boss = s.e.find(e => !!ENEMIES[ENEMY_IDS[e[1]]].boss && e[5] > 0); $('#boss').hidden = !boss;
  if (boss) { $('#boss b').textContent = ENEMIES[ENEMY_IDS[boss[1]]].name; bar('#boss i', boss[4] / 100); }
  // dica de ação
  const fallen = others.find(o => o[6] & 2 && Math.hypot(o[1] - p.x, o[2] - p.y) < 26), it = interactAt(world, { quest: { i: qi, stage, n }, chests, herbs }, p.x, p.y), hint = $('#hint');
  const label = me.down > 0 ? '' : fallen ? `Segure para levantar ${fallen[8]}` : it ? { npc: () => `Falar com ${NPCS[(it as any).id as NpcId].name}`, herb: () => 'Colher erva da lua', chest: () => 'Abrir baú', door: () => 'Entrar na cripta', exit: () => 'Voltar ao cemitério' }[it.k]() : '';
  hint.hidden = !label || !$('#talk').hidden; hint.textContent = ctl.touch ? label : `E  ${label}`;
  if (!$('#talk').hidden) { const npc = world.npcs.find(o => o.id === $('#talk').dataset.id)!; if (Math.hypot(npc.x - p.x, npc.y - p.y) > 48 || me.down > 0) closeTalk(); }
  $('#fallen').hidden = me.down <= 0;
  if (me.down > 0) $('#fallen span').textContent = others.some(o => !(o[6] & 2)) ? `Um aliado pode levantar você. Fogueira em ${Math.ceil(me.down)} s` : `De volta à fogueira em ${Math.ceil(me.down)} s`;
  // minimapa centrado no herói
  const mx = p.x / TILE, my = p.y / TILE, ox = Math.round(mx >= CRYPT_X ? CRYPT_X - 14 : Math.max(0, Math.min(48, mx - 38))), oy = Math.round(Math.max(0, Math.min(36, my - 30)));
  mini.fillStyle = '#0b1a16'; mini.fillRect(0, 0, 76, 60); mini.drawImage(view.miniMap, -ox, -oy);
  const dot = (x: number, y: number, c: string, r = 2) => { const X = Math.max(1, Math.min(74, Math.round(x / TILE - ox))), Y = Math.max(1, Math.min(58, Math.round(y / TILE - oy))); mini.fillStyle = '#1d1626'; mini.fillRect(X - r + 0, Y - r + 0, r * 2, r * 2); mini.fillStyle = c; mini.fillRect(X - r + 1, Y - r + 1, r * 2 - 2, r * 2 - 2); };
  for (const f of world.fires) if (Math.abs(f.x / TILE - mx) < 38) dot(f.x, f.y, '#ff9a3a');
  if (tx >= 0) dot(tx, ty, '#ffd24a', 3);
  for (const o of others) dot(o[1], o[2], '#7de0ff', 3);
  dot(p.x, p.y, '#fff', 3);
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  view.draw(dt, client);
  if (client?.snap) { if ((hudT -= dt) < 0) { hudT = 0.08; hud(); } if ((saveT -= dt) < 0) { saveT = 5; save.saveHero(client.snap.me.hero); } }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { jogo: { get host() { return host; }, get client() { return client; }, get room() { return room; }, view, ctl } });

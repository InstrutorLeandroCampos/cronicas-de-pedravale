import { ENEMIES, ENEMY_IDS, CLASS_IDS, TILE, CLASSES, NPCS, type EnemyId } from '../sim/data';
import type { Client } from '../net/client';
import { PROJ } from '../sim/sim';
import { CRYPT_X, H, T, W, at, biome, inCrypt, rng, type Pt, type World } from '../sim/world';
import { canvas, flash, monsters, people, props, things, weapons, type Img, type Sheet } from './art';

const CH = 256; // chão pré-desenhado em blocos
const PAL: Record<number, string[]> = {
  [T.Grass]: ['#6aa84f', '#74b356', '#7dbb5c', '#62a04b'], [T.Path]: ['#cfa873', '#d8b37e', '#c79d68', '#dcbb8a'], [T.Water]: ['#3a86b8', '#3f8dbe', '#3680b2', '#4594c4'],
  [T.Forest]: ['#3f7a52', '#458257', '#3a724e', '#4b8a5a'], [T.Dirt]: ['#a07a54', '#a9835b', '#98724e', '#b08a62'], [T.Grave]: ['#6d7d78', '#75857e', '#667670', '#7c8b82'],
  [T.Farm]: ['#8a5a3c', '#935f3f', '#815338', '#9a6644'], [T.Crypt]: ['#564f70', '#5c5577', '#504968', '#625a7e'],
};
const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wob = (x: number, y: number) => Math.sin(x * 0.9 + y * 0.35) * 1.4 + Math.sin(y * 1.3 - x * 0.5) * 1.2 + (hash(x, y) - 0.5) * 2;

interface Part { x: number; y: number; vx: number; vy: number; g: number; t: number; life: number; c: string; s: number }
interface Float { x: number; y: number; t: number; s: string; c: string; big: boolean }
interface Swing { a: number; t: number; dur: number; flip: number }

export class Renderer {
  private g: CanvasRenderingContext2D; private lamp: Img; private lg: CanvasRenderingContext2D;
  private chunks = new Map<number, Img>(); private grid = new Map<number, { img: Img; x: number; y: number; id: string; sway: number }[]>();
  private parts: Part[] = []; private floats: Float[] = []; private swings = new Map<number, Swing>(); private rings: { x: number; y: number; r: number; t: number; dur: number; c: string; fill: boolean }[] = [];
  private white = new Map<Img, Img>();
  private cam = { x: 26 * TILE, y: 46 * TILE }; private shake = 0; private time = 0; private spin = new Map<number, number>();
  zoom = 3; vw = 0; vh = 0;
  bubbles = new Map<number, { s: string; t: number }>();
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  miniMap: Img;

  constructor(private cv: HTMLCanvasElement, private w: World) {
    this.g = cv.getContext('2d', { alpha: false })!;
    [this.lamp, this.lg] = canvas(1, 1);
    const r = rng(5);
    for (const p of w.props) {
      const v = props[p.id], k = Math.floor(p.y / CH) * 64 + Math.floor(p.x / CH);
      let i = Math.floor(r() * v.length);
      if (p.id === 'tree') i = r() < 0.07 ? 2 : Math.floor(r() * 2);
      if (p.id === 'tuft') { const b = biome(Math.floor(p.x / TILE), Math.floor(p.y / TILE)); i = b === 'floresta' ? 1 : b === 'cemiterio' ? 2 : 0; }
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k)!.push({ img: v[i], x: Math.round(p.x), y: Math.round(p.y), id: p.id, sway: r() * 6 });
    }
    // minimapa: um pixel por tile
    const [m, mg] = canvas(W, H), col: Record<number, string> = { [T.Grass]: '#7dbb5c', [T.Path]: '#e0c08c', [T.Water]: '#3f8dbe', [T.Bridge]: '#a8743f', [T.Forest]: '#3f7a52', [T.Dirt]: '#a9835b', [T.Grave]: '#8a9a94', [T.Crypt]: '#7a7198', [T.Wall]: '#2c2742', [T.Void]: '#14101f', [T.Farm]: '#8a5a3c' };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { mg.fillStyle = col[w.ground[at(x, y)]]; mg.fillRect(x, y, 1, 1); if (w.solid[at(x, y)] === 1 && x < CRYPT_X && w.ground[at(x, y)] !== T.Void) { mg.fillStyle = 'rgba(20,40,40,.35)'; mg.fillRect(x, y, 1, 1); } }
    this.miniMap = m;
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, 2), cw = this.cv.clientWidth, ch = this.cv.clientHeight;
    const z = Math.max(1, Math.round(Math.max((cw * d) / 460, (ch * d) / 270)));
    const w = Math.ceil((cw * d) / z), h = Math.ceil((ch * d) / z);
    if (this.vw === w && this.vh === h) return;
    // desenha em resolução nativa do jogo e deixa o CSS ampliar sem borrar
    this.zoom = z / d; this.vw = w; this.vh = h;
    this.cv.width = w; this.cv.height = h; this.lamp.width = w; this.lamp.height = h;
    this.g.imageSmoothingEnabled = false;
  }
  toWorld(px: number, py: number): Pt { return { x: px / this.zoom + this.cam.x - this.vw / 2, y: py / this.zoom + this.cam.y - this.vh / 2 }; }

  private chunk(cx: number, cy: number): Img {
    const k = cy * 64 + cx, had = this.chunks.get(k);
    if (had) return had;
    const [c, g] = canvas(CH, CH), im = g.createImageData(CH, CH), w = this.w, tile = (x: number, y: number) => {
      const i = Math.floor(x / TILE), j = Math.floor(y / TILE);
      return i < 0 || j < 0 || i >= W || j >= H ? T.Void : w.ground[at(i, j)];
    };
    const put = (i: number, hex: string, mul = 1) => { const n = parseInt(hex.slice(1), 16); im.data[i] = (n >> 16) * mul; im.data[i + 1] = ((n >> 8) & 255) * mul; im.data[i + 2] = (n & 255) * mul; im.data[i + 3] = 255; };
    for (let py = 0; py < CH; py++) for (let px = 0; px < CH; px++) {
      const x = cx * CH + px, y = cy * CH + py, i = (py * CH + px) * 4, raw = tile(x, y), tx = x & 15, ty = y & 15;
      if (raw === T.Void) { put(i, x < CRYPT_X * TILE ? '#17303a' : '#0d0a16'); continue; }
      if (raw === T.Wall) {
        const front = tile(x, y + TILE) === T.Crypt;
        if (front) put(i, ty > 13 ? '#1c1830' : ty % 5 === 0 || (tx + (Math.floor(ty / 5) % 2) * 5) % 10 === 0 ? '#322c4a' : ty < 2 ? '#8a82aa' : hash(x >> 2, y >> 2) > 0.8 ? '#544c74' : '#4a4368');
        else put(i, hash(x >> 1, y >> 1) > 0.85 ? '#221d36' : '#1c182e');
        continue;
      }
      if (raw === T.Bridge) { const edge = tile(x, y - 4) === T.Water || tile(x, y + 4) === T.Water; put(i, edge ? '#6b4530' : tx % 5 === 0 ? '#7a5234' : hash(x >> 2, y) > 0.7 ? '#b9854f' : '#a8743f'); continue; }
      if (raw === T.Crypt) {
        const e = tx === 0 || ty === 0, v = hash(x >> 4, y >> 4), sh = tile(x, y - 5) === T.Wall ? 0.72 : 1;
        put(i, e ? '#443e5a' : PAL[T.Crypt][Math.floor(v * 4)], sh * (hash(x, y) > 0.94 ? 0.9 : 1)); continue;
      }
      // bordas orgânicas: consulta o terreno num ponto levemente deslocado
      const o = wob(x, y), t0 = tile(x + o, y + wob(y, x)), t = t0 >= T.Crypt && t0 !== T.Farm || t0 === T.Bridge ? raw : t0, pal = PAL[t], n = hash(x >> 1, y >> 1), big = 0.5 + 0.3 * Math.sin(x * 0.045 + Math.sin(y * 0.03) * 2) * Math.cos(y * 0.052 + Math.sin(x * 0.021) * 2) + (n - 0.5) * 0.22;
      let col = pal[big > 0.62 ? 1 : big < 0.38 ? 3 : 0]; if (n > 0.93) col = pal[2]; else if (n < 0.04) col = pal[1];
      if (t === T.Farm) col = ty % 8 < 3 ? '#6d4430' : ty % 8 === 3 && tx % 6 < 3 ? '#7dbb5c' : col;
      let m = 1;
      if (t === T.Water) { const up = tile(x + o, y - 5 + wob(y, x)); if (up !== T.Water && up !== T.Bridge) { col = '#2b6a96'; const u2 = tile(x + o, y - 2 + wob(y, x)); if (u2 !== T.Water) col = '#8a6a4a'; } else if (tile(x + 2 + o, y + 2) !== T.Water) col = '#a8dcec'; }
      else if (t !== T.Path && t !== T.Dirt && (t0 === t) && [T.Path, T.Dirt].includes(tile(x + wob(x, y + 2), y + 2 + wob(y + 2, x)))) m = 0.82;
      put(i, col, m);
    }
    g.putImageData(im, 0, 0);
    this.chunks.set(k, c);
    if (this.chunks.size > 60) this.chunks.delete(this.chunks.keys().next().value!);
    return c;
  }

  // ---------- efeitos ----------
  private burst(x: number, y: number, n: number, cols: string[], sp: number, life = 0.5, g = 120, s = 2) {
    if (this.calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (0.3 + Math.random() * 0.7); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.4, g, t: 0, life: life * (0.6 + Math.random() * 0.6), c: cols[i % cols.length], s: 1 + Math.floor(Math.random() * s) }); }
  }
  private ring(x: number, y: number, r: number, c: string, dur = 0.35, fill = false) { this.rings.push({ x, y, r, t: 0, dur, c, fill }); }
  private quake(n: number) { if (!this.calm) this.shake = Math.max(this.shake, n); }
  event(e: any[], me: number) {
    if (e[0] === 'dmg') { const [, x, y, n, k, who] = e; this.floats.push({ x: x + Math.random() * 6 - 3, y, t: 0, s: (k === 3 || k === 4 ? '+' : '') + n, c: ['#fff', '#ffd24a', '#ff6a5a', '#7df08a', '#f0c64a'][k], big: k === 1 }); if (k === 2) { this.burst(x, y + 8, 6, ['#e0485a', '#a82f45'], 60); if (who === me) this.quake(4); } else if (k < 2) this.burst(x, y + 6, 4, ['#fff', '#ffe28a'], 70, 0.25, 0); return; }
    if (e[0] === 'chat') { this.bubbles.set(e[1], { s: e[3], t: 5 }); return; }
    if (e[0] !== 'fx') return;
    const [, k, x, y, a, id] = e;
    if (k === 'swing') { const s = this.swings.get(id); this.swings.set(id, { a, t: 0, dur: 0.2, flip: s ? -s.flip : 1 }); }
    else if (k === 'dash') this.burst(x, y, 8, ['#e8dcc0', '#c9b99a'], 45, 0.35, -20, 3);
    else if (k === 'skill') { if (a === 0) { this.spin.set(id, 0.45); this.ring(x, y, 50, '#ffe28a'); this.quake(2); } else if (a === 3) { this.ring(x, y, 85, '#ffe9a0', 0.6, true); this.burst(x, y, 24, ['#fff3b8', '#ffd24a'], 90, 0.8, -60); } else this.burst(x, y - 6, 10, a === 1 ? ['#b6f29a', '#fff'] : ['#ff9a3a', '#ffe28a'], 80, 0.4, 0); }
    else if (k === 'boom') { this.ring(x, y, a, '#ff9a3a', 0.35, true); this.burst(x, y, 34, ['#ffe28a', '#ff9a3a', '#e0485a', '#6a4a4a'], 150, 0.6, 40, 3); this.quake(5); }
    else if (k === 'blast') { this.ring(x, y, a, '#ff5a4a', 0.3, true); this.burst(x, y, 22, ['#ff8a5a', '#c8443a', '#7a5a4a'], 120, 0.5, 200, 3); this.quake(4); }
    else if (k === 'die') { const t = ENEMY_IDS[a] as EnemyId, boss = ENEMIES[t].boss; this.burst(x, y - 6, boss ? 90 : 18, { slime: ['#5cc46a', '#b6f29a'], esqueleto: ['#e6e0cc', '#b9b099'], espectro: ['#9ff0ff', '#6a5aa8'], malachar: ['#7df0c0', '#4b2a66', '#fff'] }[t as string] ?? ['#c8443a', '#8a5a38', '#e8dcc0'], boss ? 200 : 90, boss ? 1.4 : 0.6, 160, 3); if (boss) { this.quake(12); this.ring(x, y, 120, '#fff', 0.8, true); } }
    else if (k === 'level') { this.ring(x, y, 40, '#ffe28a', 0.7); this.burst(x, y, 30, ['#ffe28a', '#fff', '#f0c64a'], 60, 1, -90); }
    else if (k === 'heal') this.burst(x, y - 6, 8, ['#7df08a', '#d6ffd0'], 35, 0.8, -70);
    else if (k === 'spark') this.burst(x, y, 5, a >= 4 ? ['#c08aff', '#fff'] : a === 1 ? ['#7de0ff', '#fff'] : ['#e8dcc0', '#c89a64'], 60, 0.3, 0);
    else if (k === 'herb') this.burst(x, y, 16, ['#7de0ff', '#f0feff'], 50, 0.8, -50);
    else if (k === 'chest') this.burst(x, y, 30, ['#f0c64a', '#fff0a8'], 90, 0.9, 160);
    else if (k === 'blink') this.burst(x, y - 10, 30, ['#7df0c0', '#4b2a66'], 100, 0.6, 0, 3);
    else if (k === 'alert') this.floats.push({ x, y: y - 22, t: 0, s: '!', c: '#ff6a5a', big: true });
  }

  private img(i: Img, x: number, y: number) { this.g.drawImage(i, Math.round(x), Math.round(y)); }
  private whiteOf(i: Img) { let w = this.white.get(i); if (!w) this.white.set(i, (w = flash(i))); return w; }
  private shadow(x: number, y: number, r: number) { this.g.fillStyle = 'rgba(16,14,34,.28)'; this.g.beginPath(); this.g.ellipse(Math.round(x), Math.round(y), r, r * 0.42, 0, 0, 7); this.g.fill(); }
  private body(s: Sheet, x: number, y: number, a: number, moving: boolean, white: boolean, rate = 9) {
    const c = Math.cos(a), dir = Math.abs(c) > 0.6 ? (c > 0 ? 2 : 3) : Math.sin(a) > 0 ? 0 : 1, f = moving ? [1, 0, 2, 0][Math.floor(this.time * rate) % 4] : 0, i = s[dir][f];
    this.img(white ? this.whiteOf(i) : i, x - i.width / 2, y - i.height + 2);
  }
  private weapon(i: Img, x: number, y: number, a: number, off: number, len = 5) {
    const g = this.g; g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(a + off); if (Math.cos(a) < 0) g.scale(1, -1); g.drawImage(i, len, -i.height / 2); g.restore();
  }

  draw(dt: number, c: Client | null) {
    this.resize(); this.time += dt;
    const g = this.g, view = c?.view(dt) ?? null, self = c?.snap ? c.self(dt) : null, w = this.w;
    if (self) {
      const far = Math.hypot(self.x - this.cam.x, self.y - this.cam.y) > 300, k = far ? 1 : 1 - Math.exp(-dt * 9);
      this.cam.x += (self.x - this.cam.x) * k; this.cam.y += (self.y - 8 - this.cam.y) * k;
    } else { const t = this.calm ? 0 : this.time * 0.05; this.cam.x = (27 + Math.sin(t) * 9) * TILE; this.cam.y = (47 + Math.cos(t * 0.8) * 4) * TILE; }
    const crypt = inCrypt(self?.x ?? 0), lo = crypt ? CRYPT_X * TILE : 0, hi = crypt ? W * TILE : 124 * TILE, hw = this.vw / 2, hh = this.vh / 2;
    this.cam.x = Math.max(lo + hw, Math.min(hi - hw, this.cam.x)); this.cam.y = Math.max(hh, Math.min(H * TILE - hh, this.cam.y));
    this.shake = Math.max(0, this.shake - dt * 24);
    const ox = Math.round(this.cam.x - hw + (Math.random() - 0.5) * this.shake), oy = Math.round(this.cam.y - hh + (Math.random() - 0.5) * this.shake);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0d0a16'; g.fillRect(0, 0, this.vw, this.vh); g.translate(-ox, -oy);

    const c0 = Math.floor(ox / CH), c1 = Math.floor((ox + this.vw) / CH), r0 = Math.floor(oy / CH), r1 = Math.floor((oy + this.vh) / CH);
    for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) if (x >= 0 && y >= 0) this.img(this.chunk(x, y), x * CH, y * CH);
    // brilho da água
    g.fillStyle = 'rgba(200,238,248,.75)';
    for (let y = Math.floor(oy / 16); y <= (oy + this.vh) / 16; y++) for (let x = Math.floor(ox / 16); x <= (ox + this.vw) / 16; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || w.ground[at(x, y)] !== T.Water) continue;
      const h = hash(x, y), p = (this.time * 0.4 + h) % 1; if (p < 0.5 && h > 0.45) { const l = Math.round(Math.sin(p * 6.28) * 5); g.fillRect(x * 16 + Math.floor(h * 9) + 2 - (l >> 1), y * 16 + Math.floor(h * 131) % 13 + 1, l, 1); }
    }

    const light: [number, number, number][] = [], list: { y: number; f: () => void }[] = [], put = (y: number, f: () => void) => { list.push({ y, f }); };
    for (let y = r0 - 1; y <= r1 + 1; y++) for (let x = c0 - 1; x <= c1 + 1; x++) for (const p of this.grid.get(y * 64 + x) ?? []) {
      const i = p.img, l = p.x - i.width / 2, t = p.y - i.height;
      if (l > ox + this.vw || l + i.width < ox || t > oy + this.vh || p.y < oy - 4) continue;
      if (p.id === 'flower' || p.id === 'tuft' || p.id === 'bones' || p.id === 'exit') { this.img(i, l, t); continue; }
      const sh = { tree: 12, oak: 12, pine: 11, bush: 9, rock: 8, dead: 7, barrel: 6 }[p.id as string]; if (sh) this.shadow(p.x, p.y - 2, sh);
      // árvore na frente do herói fica translúcida
      const hide = self && i.height > 40 && self.y < p.y - 2 && self.y > t + 12 && Math.abs(self.x - p.x) < i.width / 2 - 2;
      put(p.y, () => {
        if (hide) g.globalAlpha = 0.5;
        this.img(i, l, t); g.globalAlpha = 1;
        if (p.id === 'torch') this.flame(p.x, t + 8, 0.8, p.sway);
      });
      if (p.id === 'torch') light.push([p.x, t + 6, 74]); if (p.id === 'throne') light.push([p.x, p.y - 30, 50]);
      if (p.id === 'house0' || p.id === 'house1' || p.id === 'house2') if (Math.random() < dt * 2) this.parts.push({ x: p.x + 19, y: t + 1, vx: 4, vy: -14, g: -4, t: 0, life: 2.4, c: 'rgba(240,236,230,.6)', s: 3 });
    }
    for (const f of w.fires) { light.push([f.x, f.y - 4, 105]); put(f.y + 4, () => { this.img(things.fire, f.x - 11, f.y - 6); this.flame(f.x, f.y - 1, 1.5, 0); }); }
    const world = c?.snap?.w, chests = world?.[3] ?? 0, herbs = world?.[4] ?? 0;
    w.chests.forEach((h, i) => { const open = chests >> i & 1; this.shadow(h.x, h.y + 5, 9); put(h.y + 5, () => this.img(open ? things.chestOpen : things.chest, h.x - 10, h.y - 10)); if (!open) light.push([h.x, h.y, 34]); });
    w.herbs.forEach((h, i) => { if (herbs >> i & 1) return; put(h.y + 5, () => { this.img(things.herb, h.x - 7, h.y - 11); if (Math.random() < dt * 2.5) this.parts.push({ x: h.x + Math.random() * 12 - 6, y: h.y - 4, vx: 0, vy: -12, g: 0, t: 0, life: 1, c: '#a8f0ff', s: 1 }); }); });
    for (const n of w.npcs) { this.shadow(n.x, n.y + 1, 6); put(n.y, () => { const a = self && Math.hypot(self.x - n.x, self.y - n.y) < 60 ? Math.atan2(self.y - n.y, self.x - n.x) : Math.PI / 2; this.body(people[n.id], n.x, n.y + Math.round(Math.sin(this.time * 2 + n.x) * 0.5), a, false, false); }); }

    if (view && c && self) {
      const { a, b, f } = view, L = (p: number, q: number) => p + (q - p) * f, old = (l: number[][], id: number) => l.find(o => o[0] === id);
      for (const z of b.z) {
        const [, x, y, r, p] = z; g.fillStyle = 'rgba(232,60,50,.22)'; g.strokeStyle = 'rgba(255,110,90,.9)'; g.lineWidth = 1;
        g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(232,60,50,.4)'; g.beginPath(); g.ellipse(x, y, r * p, r * 0.8 * p, 0, 0, 7); g.fill(); light.push([x, y, r]);
      }
      for (const d of b.d) { const o = old(a.d, d[0]) ?? d, x = L(o[2], d[2]), y = L(o[3], d[3]) - Math.abs(Math.sin(this.time * 4 + d[0])) * 3; this.shadow(x, d[3] + 3, 3); put(d[3], () => this.img(d[1] ? things.heart : things.coin, x - 5, y - 6)); }
      for (const e of b.e) {
        const o = old(a.e, e[0]) ?? e, x = L(o[2], e[2]), y = L(o[3], e[3]), t = ENEMY_IDS[e[1]], big = !!ENEMIES[t].boss, st = e[5], mv = Math.hypot(e[2] - o[2], e[3] - o[3]) > 0.4, fly = t === 'espectro' || t === 'malachar';
        const lift = fly ? 5 + Math.sin(this.time * 3 + e[0]) * 2 : t === 'slime' && st === 3 ? 7 : 0, wind = st === 2;
        this.shadow(x, y + 1, big ? 14 : 7); if (fly) light.push([x, y - 8, big ? 80 : 42]);
        put(y, () => {
          const jx = wind && Math.sin(this.time * 60) > 0 ? 1 : 0, wp = (weapons as Record<string, Img>)[t];
          const arm = () => wp && this.weapon(wp, x, y - (big ? 14 : 8) - lift, e[6], wind ? -1.5 : st === 3 ? 0.8 : -0.4, big ? 8 : 4);
          if (Math.sin(e[6]) < -0.3) arm();
          this.body(monsters[t], x + jx, y - lift, e[6], mv || t === 'slime' && st > 0, !!e[7] || (wind && Math.sin(this.time * 26) > 0.55), t === 'slime' ? 6 : 9);
          if (Math.sin(e[6]) >= -0.3) arm();
          if (e[4] < 100 && !big) { const yy = Math.round(y - 27 - lift), xx = Math.round(x); g.fillStyle = '#1d1626'; g.fillRect(xx - 9, yy, 18, 4); g.fillStyle = '#e0485a'; g.fillRect(xx - 8, yy + 1, Math.ceil((16 * e[4]) / 100), 2); }
        });
      }
      for (const p of b.p) {
        const mine = p[0] === c.id, o = a.p.find(q => q[0] === p[0]) ?? p, far = Math.hypot(p[1] - o[1], p[2] - o[2]) > 60;
        const x = mine ? self.x : far ? p[1] : L(o[1], p[1]), y = mine ? self.y : far ? p[2] : L(o[2], p[2]);
        if (Math.abs(x - this.cam.x) > hw + 40 || Math.abs(y - this.cam.y) > hh + 60) continue;
        const cls = CLASS_IDS[p[7]], down = p[6] & 2, aim = mine ? this.aim : p[3], mv = mine ? this.moving : !!(p[6] & 1), wp = weapons[cls], sw = this.swings.get(mine ? -1 : p[0]), spin = this.spin.get(p[0]);
        light.push([x, y - 8, 95]); this.shadow(x, y + 1, 7);
        put(y, () => {
          if (down) { const i = people[cls][2][0]; g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(-Math.PI / 2); g.globalAlpha = 0.85; g.drawImage(i, -9, -12); g.restore(); if (p[10] > 0) { g.fillStyle = '#1d1626'; g.fillRect(Math.round(x) - 13, Math.round(y) - 24, 26, 5); g.fillStyle = '#7df08a'; g.fillRect(Math.round(x) - 12, Math.round(y) - 23, Math.round(24 * Math.min(1, p[10])), 3); } return; }
          let off = CLASSES[cls].melee ? -0.9 : 0, reach = 5;
          if (sw && sw.t < sw.dur) { const k = sw.t / sw.dur; if (CLASSES[cls].melee) off = (-1.5 + 3 * (1 - (1 - k) ** 3)) * sw.flip; else reach = 5 - Math.sin(k * Math.PI) * 4; }
          if (spin) off = (0.45 - spin) * 28;
          const arm = () => this.weapon(wp, x, y - 8, aim, off, reach);
          if (Math.sin(aim) < -0.3) arm();
          if (p[6] & 4) g.globalAlpha = 0.65;
          this.body(people[cls], x, y, aim, mv, false); g.globalAlpha = 1;
          if (Math.sin(aim) >= -0.3) arm();
          if (sw && CLASSES[cls].melee && sw.t < sw.dur) { const k = sw.t / sw.dur; g.strokeStyle = `rgba(255,255,255,${0.75 * (1 - k)})`; g.lineWidth = 3; g.beginPath(); const s = aim - 1.3 * sw.flip, t = s + 2.6 * k * sw.flip; g.arc(x, y - 7, CLASSES[cls].range - 6, Math.min(s, t), Math.max(s, t)); g.stroke(); }
        });
      }
      for (const r of b.r) {
        const o = old(a.r, r[0]) ?? r, x = L(o[2], r[2]), y = L(o[3], r[3]) - 5, k = PROJ[r[1]];
        this.shadow(x, y + 6, 3);
        put(y + 8, () => {
          if (k === 'arrow' || k === 'spear') { g.save(); g.translate(x, y); g.rotate(r[4]); const i = things[k]; g.drawImage(i, -i.width / 2, -i.height / 2); g.restore(); return; }
          const cs = k === 'fire' ? ['#e0524a', '#ff9a3a', '#ffe9a0'] : k === 'orb' ? ['#3a7ad8', '#7de0ff', '#fff'] : ['#6a2fae', '#c08aff', '#fff'], R = k === 'fire' ? 7 : 4;
          cs.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(Math.round(x), Math.round(y), R - i * (R / 3), 0, 7); g.fill(); });
          if (Math.random() < dt * 40) this.parts.push({ x, y, vx: 0, vy: -6, g: 0, t: 0, life: 0.35, c: cs[1], s: k === 'fire' ? 3 : 2 });
        });
        if (k !== 'arrow' && k !== 'spear') light.push([x, y, k === 'fire' ? 60 : 34]);
      }
    }
    list.sort((p, q) => p.y - q.y); for (const o of list) o.f();

    for (const s of this.swings.values()) s.t += dt;
    for (const [k, s] of this.swings) if (s.t > 2) this.swings.delete(k);
    for (const [k, t] of this.spin) if (t - dt <= 0) this.spin.delete(k); else this.spin.set(k, t - dt);
    this.rings = this.rings.filter(r => (r.t += dt) < r.dur);
    for (const r of this.rings) { const k = r.t / r.dur, rr = r.r * (1 - (1 - k) ** 3); g.globalAlpha = 1 - k; g.strokeStyle = r.c; g.lineWidth = 3 * (1 - k) + 1; g.beginPath(); g.ellipse(r.x, r.y, rr, rr * 0.8, 0, 0, 7); g.stroke(); if (r.fill) { g.globalAlpha = 0.35 * (1 - k); g.fillStyle = r.c; g.fill(); } }
    g.globalAlpha = 1;
    this.parts = this.parts.filter(p => (p.t += dt) < p.life); if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; g.fillStyle = p.c; const s = p.t > p.life * 0.6 ? 1 : p.s; g.fillRect(Math.round(p.x), Math.round(p.y), s, s); }

    // luz: a cripta é escura, a mata e o cemitério só um pouco
    const b = biome(Math.floor(this.cam.x / TILE), Math.floor(this.cam.y / TILE)), want = b === 'cripta' ? 0.86 : b === 'cemiterio' ? 0.46 : b === 'floresta' ? 0.24 : b === 'acampamento' ? 0.2 : 0;
    this.dark += (want - this.dark) * Math.min(1, dt * 1.5);
    if (this.dark > 0.02) {
      const l = this.lg; l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, this.vw, this.vh);
      l.fillStyle = `rgba(14,12,38,${this.dark})`; l.fillRect(0, 0, this.vw, this.vh); l.globalCompositeOperation = 'destination-out'; l.translate(-ox, -oy);
      for (const [x, y, r0] of light) { const r = r0 * (1 + Math.sin(this.time * 7 + x) * 0.025), q = l.createRadialGradient(x, y, r * 0.15, x, y, r); q.addColorStop(0, 'rgba(0,0,0,.95)'); q.addColorStop(0.55, 'rgba(0,0,0,.55)'); q.addColorStop(1, 'rgba(0,0,0,0)'); l.fillStyle = q; l.fillRect(x - r, y - r, r * 2, r * 2); }
      g.drawImage(this.lamp, ox, oy);
    }
    if (b === 'floresta' || b === 'cemiterio') for (let i = 0; i < 14; i++) { const h = hash(i, 7), x = ox + ((h * 900 + this.time * (6 + h * 9)) % this.vw), y = oy + ((hash(i, 3) * 700 + Math.sin(this.time * 0.7 + i) * 14 + 900) % this.vh); g.fillStyle = `rgba(${b === 'floresta' ? '226,255,150' : '150,255,220'},${0.3 + 0.6 * Math.max(0, Math.sin(this.time * 2 + i * 2))})`; g.fillRect(Math.round(x), Math.round(y), 1 + (i % 3 ? 0 : 1), 1 + (i % 3 ? 0 : 1)); }
    this.text(dt, c, self, ox, oy);
  }
  private dark = 0;
  aim = Math.PI / 2; moving = false;

  private label(s: string, x: number, y: number, c: string, size = 8) {
    const g = this.g; g.font = `${size}px "Pixelify Sans", monospace`; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = '#1d1626'; g.lineWidth = 3; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y);
  }
  private text(dt: number, c: Client | null, self: Pt | null, ox: number, oy: number) {
    this.floats = this.floats.filter(f => (f.t += dt) < 0.9);
    for (const f of this.floats) { this.g.globalAlpha = Math.min(1, (0.9 - f.t) * 4); this.label(f.s, Math.round(f.x), Math.round(f.y - f.t * 22), f.c, f.big ? 13 : 9); }
    this.g.globalAlpha = 1;
    if (!c?.snap || !self) return;
    for (const p of c.snap.p) {
      const mine = p[0] === c.id, x = Math.round(mine ? self.x : p[1]), y = Math.round(mine ? self.y : p[2]), bub = this.bubbles.get(p[0]);
      if (!mine) this.label(p[8], x, y - 26, '#f3efd8');
      if (p[6] & 2 && !mine) this.label('Segure E', x, y - 36, '#7df08a');
      if (bub) { if ((bub.t -= dt) <= 0) this.bubbles.delete(p[0]); else this.label(bub.s.length > 40 ? bub.s.slice(0, 39) + '…' : bub.s, x, y - 37, '#fff'); }
    }
    const q = c.snap.w;
    for (const n of this.w.npcs) if (Math.hypot(n.x - self.x, n.y - self.y) < 110) this.label(NPCS[n.id].name, n.x, n.y - 27, '#ffe28a');
    // seta da missão, presa à borda da tela
    if (q[5] >= 0) {
      const dx = q[5] - self.x, dy = q[6] - self.y, d = Math.hypot(dx, dy), bob = Math.round(Math.sin(this.time * 5) * 2);
      if (d < 90) this.label('▼', q[5], q[6] - 40 + bob, '#ffd24a', 12);
      else { const m = 34, k = Math.min((this.vw / 2 - m) / Math.abs(dx || 1), (this.vh / 2 - m) / Math.abs(dy || 1), 1), cx = ox + this.vw / 2 + dx * Math.min(k, 90 / d), cy = oy + this.vh / 2 + dy * Math.min(k, 90 / d), g = this.g; g.save(); g.translate(Math.round(cx), Math.round(cy)); g.rotate(Math.atan2(dy, dx)); g.fillStyle = '#1d1626'; g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -7); g.lineTo(-2, 0); g.lineTo(-6, 7); g.fill(); g.fillStyle = '#ffd24a'; g.beginPath(); g.moveTo(7, 0); g.lineTo(-4, -5); g.lineTo(-1, 0); g.lineTo(-4, 5); g.fill(); g.restore(); }
    }
  }
  private flame(x: number, y: number, k: number, ph: number) {
    const g = this.g, t = this.time * 9 + ph;
    for (const [c, w, h] of [['#e0524a', 5, 13], ['#ff9a3a', 4, 10], ['#ffe9a0', 2, 6]] as const) for (let i = 0; i < h * k; i++) { const ww = Math.max(1, Math.round(w * k * (1 - i / (h * k)) + Math.sin(t + i) * 0.7)); g.fillStyle = c; g.fillRect(Math.round(x - ww / 2 + Math.sin(t * 0.8 + i * 0.5) * (i / h) * 1.5), Math.round(y - i), ww, 1); }
    if (Math.random() < 0.05) this.parts.push({ x, y: y - 8, vx: Math.random() * 10 - 5, vy: -26, g: 0, t: 0, life: 0.9, c: '#ffb04a', s: 1 });
  }
}

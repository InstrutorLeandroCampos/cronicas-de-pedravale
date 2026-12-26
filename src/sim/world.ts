// Mapa determinístico: host e convidados geram exatamente o mesmo mundo, então ele nunca trafega na rede.
import { TILE, type EnemyId, type NpcId } from './data';

export const W = 176, H = 96;
export const CRYPT_X = 128; // a partir daqui (em tiles) é o interior da cripta
export const enum T { Grass, Path, Water, Bridge, Forest, Dirt, Grave, Crypt, Wall, Void, Farm }

export type PropId = 'tree' | 'oak' | 'pine' | 'dead' | 'rock' | 'bush' | 'house0' | 'house1' | 'house2' | 'grave' | 'cross'
  | 'torch' | 'pillar' | 'tent' | 'well' | 'barrel' | 'fence' | 'mausoleum' | 'flower' | 'tuft' | 'shroom' | 'bones' | 'exit' | 'throne' | 'anvil' | 'totem';
export interface Prop { id: PropId; x: number; y: number }
export interface Pt { x: number; y: number }
export interface World {
  ground: Uint8Array;
  /** 0 livre, 1 bloqueia tudo, 2 água (bloqueia quem anda, não projéteis) */
  solid: Uint8Array;
  props: Prop[];
  npcs: { id: NpcId; x: number; y: number }[];
  fires: Pt[]; chests: Pt[]; herbs: Pt[];
  spawns: { type: EnemyId; x: number; y: number }[];
  cryptDoor: Pt; cryptExit: Pt;
  reach: Uint8Array;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const at = (x: number, y: number) => y * W + x;
const c = (t: number) => t * TILE + 8;
export const inCrypt = (px: number) => px >= CRYPT_X * TILE;

export function biome(x: number, y: number): 'vila' | 'campos' | 'floresta' | 'acampamento' | 'cemiterio' | 'cripta' {
  if (x >= CRYPT_X) return 'cripta';
  if (Math.hypot(x - 26, y - 48) < 14) return 'vila';
  if (Math.hypot(x - 98, y - 78) < 11) return 'acampamento';
  if (Math.hypot(x - 96, y - 16) < 12) return 'cemiterio';
  return x < 56 ? 'campos' : 'floresta';
}
export const BIOME_NAME = { vila: 'Vila de Pedravale', campos: 'Campos Dourados', floresta: 'Mata Sombria', acampamento: 'Covil de Grask', cemiterio: 'Cemitério Antigo', cripta: 'Cripta de Malachar' };

export function makeWorld(): World {
  const r = rng(20817);
  const ground = new Uint8Array(W * H).fill(T.Void), solid = new Uint8Array(W * H).fill(1);
  const keep = new Uint8Array(W * H); // tiles que não recebem obstáculos
  const props: Prop[] = [];
  const river = (y: number) => 57 + Math.sin(y / 9) * 3;

  for (let y = 0; y < H; y++) for (let x = 0; x < 124; x++) {
    const b = biome(x, y);
    ground[at(x, y)] = b === 'floresta' ? T.Forest : b === 'acampamento' ? T.Dirt : b === 'cemiterio' ? T.Grave : T.Grass;
    solid[at(x, y)] = 0;
    if (Math.abs(x - river(y)) < 2.4) { ground[at(x, y)] = T.Water; solid[at(x, y)] = 2; }
  }
  // lagoa da vila
  for (let y = 56; y < 66; y++) for (let x = 38; x < 50; x++)
    if (((x - 44) / 5) ** 2 + ((y - 61) / 3.6) ** 2 < 1) { ground[at(x, y)] = T.Water; solid[at(x, y)] = 2; }

  const road = (pts: number[][]) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
      for (let k = 0; k <= n; k++) {
        const f = k / n, w = Math.sin(f * Math.PI) * Math.sin(f * 9 + i) * 1.6;
        const horiz = Math.abs(bx - ax) > Math.abs(by - ay);
        const x = Math.round(ax + (bx - ax) * f + (horiz ? 0 : w)), y = Math.round(ay + (by - ay) * f + (horiz ? w : 0));
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const j = at(x + dx, y + dy);
          if (ground[j] === T.Water) { if (Math.abs(dy) > 1) continue; ground[j] = T.Bridge; }
          else if (ground[j] !== T.Bridge && (dx === 0 || dy === 0)) ground[j] = T.Path;
          solid[j] = 0; keep[j] = 1;
        }
      }
    }
  };
  road([[12, 48], [26, 48], [50, 48], [64, 48], [78, 47], [96, 48]]);
  road([[96, 48], [94, 34], [96, 15]]);
  road([[96, 48], [99, 62], [98, 78]]);
  road([[26, 43], [26, 48], [24, 62], [26, 80]]);
  road([[26, 48], [28, 30], [24, 14]]);

  const clear = (x: number, y: number, rad: number) => {
    for (let j = Math.floor(y - rad); j <= y + rad; j++) for (let i = Math.floor(x - rad); i <= x + rad; i++)
      if (Math.hypot(i - x, j - y) <= rad) keep[at(i, j)] = 1;
  };
  const block = (x: number, y: number) => { solid[at(x, y)] = 1; };
  const house = (id: PropId, x: number, y: number) => {
    props.push({ id, x: x * TILE, y: (y + 1) * TILE });
    for (let j = y - 2; j <= y; j++) for (let i = x - 2; i <= x + 1; i++) block(i, j);
    clear(x - 0.5, y - 1, 4);
  };
  const solidProp = (id: PropId, x: number, y: number) => { props.push({ id, x: c(x), y: (y + 1) * TILE - 2 }); block(x, y); };

  house('house0', 27, 41); house('house1', 16, 44); house('house2', 38, 43); house('house1', 17, 56); house('house0', 34, 56);
  clear(26, 48, 9); clear(98, 78, 7); clear(96, 16, 5); clear(66, 48, 4); clear(98, 78, 9);
  for (const [x, y] of [[41, 57], [24, 13], [26, 81], [66, 46], [93, 24]]) clear(x, y, 1.5);
  solidProp('well', 30, 51); solidProp('anvil', 20, 46); solidProp('barrel', 13, 45); solidProp('barrel', 41, 44); solidProp('barrel', 30, 42);
  for (let x = 8; x < 15; x++) for (let y = 52; y < 58; y++) { ground[at(x, y)] = T.Farm; keep[at(x, y)] = 1; }
  for (let x = 7; x <= 15; x++) { if (x !== 11) solidProp('fence', x, 58); }

  // mausoléu
  props.push({ id: 'mausoleum', x: c(96), y: 14 * TILE });
  for (let j = 10; j <= 13; j++) for (let i = 94; i <= 98; i++) block(i, j);
  for (const [x, y] of [[88, 12], [90, 15], [88, 18], [91, 21], [101, 12], [104, 15], [101, 19], [104, 21], [90, 9], [103, 9]]) solidProp((x + y) % 3 ? 'grave' : 'cross', x, y);
  solidProp('torch', 93, 15); solidProp('torch', 99, 15);
  // acampamento
  for (const [x, y] of [[92, 74], [104, 74], [91, 82], [105, 82]]) { solidProp('tent', x, y); block(x - 1, y); block(x + 1, y); }
  solidProp('totem', 98, 71); solidProp('totem', 94, 86); solidProp('totem', 102, 86);

  // vegetação
  for (let y = 0; y < H; y++) for (let x = 0; x < 124; x++) {
    const j = at(x, y), edge = Math.min(x, y, 123 - x, H - 1 - y);
    if (ground[j] === T.Water && edge > 0) continue;
    if (edge < 3 && ground[j] !== T.Water) { props.push({ id: x < 60 ? 'tree' : 'pine', x: c(x) + r() * 6 - 3, y: (y + 1) * TILE - 2 }); block(x, y); continue; }
    if (solid[j] || keep[j]) { if (!solid[j] && ground[j] === T.Grass && r() < 0.04) props.push({ id: 'tuft', x: c(x), y: c(y) }); continue; }
    const b = biome(x, y), k = r(), ox = r() * 8 - 4;
    const put = (id: PropId, s: boolean) => { props.push({ id, x: c(x) + ox, y: (y + 1) * TILE - 2 }); if (s) block(x, y); };
    if (b === 'floresta') {
      if (k < 0.09) put('pine', true); else if (k < 0.17) put('oak', true); else if (k < 0.185) put('rock', true);
      else if (k < 0.21) put('bush', true); else if (k < 0.25) put('shroom', false); else if (k < 0.36) put('tuft', false);
    } else if (b === 'campos') {
      if (k < 0.035) put('tree', true); else if (k < 0.042) put('rock', true); else if (k < 0.055) put('bush', true);
      else if (k < 0.13) put('flower', false); else if (k < 0.22) put('tuft', false);
    } else if (b === 'vila') { if (k < 0.02) put('tree', true); else if (k < 0.1) put('flower', false); else if (k < 0.18) put('tuft', false); }
    else if (b === 'cemiterio') { if (k < 0.05) put('dead', true); else if (k < 0.1) put('bones', false); else if (k < 0.2) put('tuft', false); }
    else if (k < 0.05) put('bones', false);
  }

  // cripta
  const rooms = [[144, 76, 12, 10], [149, 65, 2, 12], [140, 54, 20, 12], [139, 59, 2, 2], [132, 56, 7, 8], [149, 44, 2, 11], [142, 34, 16, 11], [157, 39, 6, 2], [162, 35, 9, 9], [149, 26, 2, 9], [138, 8, 24, 19]];
  for (const [x, y, w, h] of rooms) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { ground[at(i, j)] = T.Crypt; solid[at(i, j)] = 0; }
  for (let y = 1; y < H - 1; y++) for (let x = CRYPT_X; x < W - 1; x++) {
    if (ground[at(x, y)] !== T.Void) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (ground[at(x + i, y + j)] === T.Crypt) ground[at(x, y)] = T.Wall;
  }
  for (const [x, y] of [[143, 57], [156, 57], [143, 62], [156, 62], [145, 37], [154, 37], [145, 41], [154, 41], [142, 12], [157, 12], [142, 21], [157, 21]]) solidProp('pillar', x, y);
  for (const [x, y] of [[145, 77], [154, 77], [146, 55], [153, 55], [133, 57], [147, 35], [152, 35], [166, 36], [146, 9], [153, 9], [139, 16], [160, 16], [146, 25], [153, 25]]) solidProp('torch', x, y);
  props.push({ id: 'throne', x: 150 * TILE, y: 10 * TILE }); block(149, 9); block(150, 9);
  props.push({ id: 'exit', x: 150 * TILE, y: 86 * TILE });
  for (let i = 0; i < 26; i++) {
    const x = 132 + Math.floor(r() * 38), y = 8 + Math.floor(r() * 76);
    if (ground[at(x, y)] === T.Crypt && !solid[at(x, y)]) props.push({ id: 'bones', x: c(x), y: c(y) });
  }

  // alcançabilidade a partir da vila (e do início da cripta)
  const reach = new Uint8Array(W * H), stack = [at(26, 48), at(150, 82)];
  for (const s of stack) reach[s] = 1;
  while (stack.length) {
    const j = stack.pop()!;
    for (const d of [1, -1, W, -W]) if (!solid[j + d] && !reach[j + d]) { reach[j + d] = 1; stack.push(j + d); }
  }

  const spawns: World['spawns'] = [], used: Pt[] = [];
  const scatter = (n: number, gap: number, ok: (x: number, y: number) => boolean, add: (p: Pt) => void) => {
    for (let tries = 0; n > 0 && tries < 20000; tries++) {
      const x = 3 + Math.floor(r() * (W - 6)), y = 3 + Math.floor(r() * (H - 6)), p = { x: c(x), y: c(y) };
      if (!reach[at(x, y)] || !ok(x, y) || used.some(u => Math.hypot(u.x - p.x, u.y - p.y) < gap * TILE)) continue;
      used.push(p); add(p); n--;
    }
  };
  const enemy = (type: EnemyId) => (p: Pt) => { spawns.push({ type, ...p }); };
  const herbs: Pt[] = [];
  scatter(16, 4, (x, y) => biome(x, y) === 'campos' && Math.hypot(x - 26, y - 48) > 16 && Math.hypot(x - 26, y - 48) < 36, enemy('slime'));
  scatter(10, 9, (x, y) => biome(x, y) === 'floresta' && x > 63, p => { herbs.push(p); });
  scatter(13, 5, (x, y) => biome(x, y) === 'floresta' && x > 68 && Math.abs(y - 48) > 4, enemy('lobo'));
  scatter(6, 4, (x, y) => biome(x, y) === 'floresta' && x > 80 && y > 58, enemy('goblin'));
  scatter(5, 3, (x, y) => biome(x, y) === 'acampamento' && y < 78, enemy('goblin'));
  scatter(4, 3, (x, y) => biome(x, y) === 'acampamento', enemy('lanceiro'));
  scatter(7, 3, (x, y) => biome(x, y) === 'cemiterio' && y > 17, enemy('esqueleto'));
  scatter(9, 3, (x, y) => x >= CRYPT_X && y > 30 && y < 66, enemy('esqueleto'));
  scatter(6, 3, (x, y) => x >= CRYPT_X && y > 30 && y < 66, enemy('espectro'));
  spawns.push({ type: 'grask', x: c(98), y: c(80) }, { type: 'malachar', x: 150 * TILE, y: c(14) });

  return {
    ground, solid, props, herbs, spawns, reach,
    npcs: [{ id: 'brisa', x: c(27), y: c(44) }, { id: 'duna', x: c(18), y: c(47) }, { id: 'nilo', x: c(38), y: c(46) }, { id: 'tome', x: c(41), y: c(57) }],
    fires: [{ x: c(25), y: c(51) }, { x: c(66), y: c(46) }, { x: c(93), y: c(24) }, { x: 150 * TILE, y: c(80) }],
    chests: [{ x: c(24), y: c(13) }, { x: c(26), y: c(81) }, { x: c(103), y: c(78) }, { x: c(134), y: c(61) }, { x: c(168), y: c(40) }],
    cryptDoor: { x: c(96), y: c(14) }, cryptExit: { x: 150 * TILE, y: c(84) },
  };
}

export function solidAt(w: World, px: number, py: number, flying = false) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= W || y >= H) return true;
  const s = w.solid[at(x, y)];
  return s === 1 || (s === 2 && !flying);
}
const boxFree = (w: World, x: number, y: number, r: number) =>
  !solidAt(w, x - r, y - r) && !solidAt(w, x + r, y - r) && !solidAt(w, x - r, y + r) && !solidAt(w, x + r, y + r);

/** Anda por eixo separado, deslizando nas paredes. Usada por host e por predição no cliente. */
export function walk(w: World, o: Pt, dx: number, dy: number, r: number) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6));
  for (let i = 0; i < n; i++) {
    if (boxFree(w, o.x + dx / n, o.y, r)) o.x += dx / n;
    if (boxFree(w, o.x, o.y + dy / n, r)) o.y += dy / n;
  }
}

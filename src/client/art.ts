// Toda a arte é desenhada por código, pixel a pixel: sem arquivos externos nem licenças para gerenciar.
import type { ClassId, EnemyId, NpcId } from '../sim/data';
import { rng, type PropId } from '../sim/world';

export type Img = HTMLCanvasElement;
type G = CanvasRenderingContext2D;
export function canvas(w: number, h: number): [Img, G] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingEnabled = false;
  return [c, g];
}
/** Desenha e contorna: todo pixel vazio encostado em um cheio vira contorno escuro. */
function spr(w: number, h: number, draw: (g: G) => void, line = '#1d1626'): Img {
  const [c, g] = canvas(w, h); draw(g);
  if (!line) return c;
  const src = g.getImageData(0, 0, w, h).data, on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 200;
  g.fillStyle = line;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x, y, 1, 1);
  return c;
}
const R = (g: G, col: string, ...r: number[][]) => { g.fillStyle = col; for (const [x, y, w, h] of r) g.fillRect(x, y, w, h); };
export function flash(i: Img): Img {
  const [c, g] = canvas(i.width, i.height); g.drawImage(i, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c;
}
export function flip(i: Img): Img { const [c, g] = canvas(i.width, i.height); g.translate(i.width, 0); g.scale(-1, 1); g.drawImage(i, 0, 0); return c; }

// ---------- gente ----------
interface Look { skin: string; hair: string; body: string; dark: string; trim: string; legs: string; hat?: 'helm' | 'hood' | 'wizard' | 'bun' | 'straw' | 'horns' | 'crown' | 'none'; hatCol?: string; beard?: string; robe?: boolean; cape?: string; eyes?: string; ears?: boolean; bald?: boolean }
/** dir: 0 frente, 1 costas, 2 perfil (olhando para a direita). frame: 0 parado, 1 e 2 passos. */
function person(l: Look, dir: number, frame: number): Img {
  return spr(18, 24, g => {
    const bob = frame ? 1 : 0, y = 3 - bob + 1, f = dir === 0, b = dir === 1, s = dir === 2;
    const la = frame === 1 ? -2 : 0, lb = frame === 2 ? -2 : 0;
    if (l.robe) { R(g, l.body, [5, 15, 8, 6 + (frame ? -0 : 0)]); R(g, l.dark, [5, 20, 8, 1], [frame === 1 ? 6 : 10, 16, 1, 5]); R(g, l.legs, [6, 21, 2, 1 + (la ? 0 : 1)], [10, 21, 2, 1 + (lb ? 0 : 1)]); }
    else if (s) { R(g, l.legs, [frame === 1 ? 5 : 7, 17, 3, 5], [frame === 2 ? 5 : frame === 1 ? 10 : 8, 17, 3, 5]); R(g, '#3a2a2a', [frame === 1 ? 5 : 7, 21, 4, 1], [frame === 2 ? 5 : frame === 1 ? 10 : 8, 21, 4, 1]); }
    else { R(g, l.legs, [6, 17, 3, 5 + la], [10, 17, 3, 5 + lb]); R(g, '#3a2a2a', [6, 21 + la, 3, 1], [10, 21 + lb, 3, 1]); }
    if (l.cape && !b) R(g, l.cape, [s ? 3 : 4, y + 9, s ? 4 : 11, 9]);
    // tronco e braços
    R(g, l.body, [5, y + 8, 8, 7]); R(g, l.dark, [5, y + 13, 8, 2], [11, y + 8, 2, 6]); R(g, l.trim, [5, y + 12, 8, 1]);
    if (!s) { R(g, l.body, [3, y + 9 + (la ? 1 : 0), 2, 4], [13, y + 9 + (lb ? 1 : 0), 2, 4]); R(g, l.skin, [3, y + 13, 2, 1], [13, y + 13, 2, 1]); if (f) R(g, l.trim, [8, y + 8, 2, 4]); }
    else { R(g, l.dark, [7 + (frame === 1 ? 2 : frame === 2 ? -1 : 0), y + 9, 3, 4]); R(g, l.skin, [7 + (frame === 1 ? 3 : frame === 2 ? -1 : 0), y + 13, 2, 1]); }
    if (l.cape && b) { R(g, l.cape, [4, y + 8, 10, 10]); R(g, l.dark, [8, y + 10, 1, 8]); }
    // cabeça
    R(g, l.skin, [5, y, 8, 8]);
    if (!l.bald) {
      if (b) R(g, l.hair, [4, y - 1, 10, 8]); else if (s) R(g, l.hair, [4, y - 1, 8, 3], [4, y - 1, 4, 7]); else R(g, l.hair, [4, y - 1, 10, 3], [4, y + 1, 1, 4], [13, y + 1, 1, 4]);
    }
    if (!b) {
      R(g, l.eyes ?? '#1d1626', ...(f ? [[7, y + 4, 1, 2], [10, y + 4, 1, 2]] : [[10, y + 4, 1, 2]]));
      if (l.beard) R(g, l.beard, f ? [6, y + 6, 6, 3] : [8, y + 6, 5, 3]);
      if (l.ears) R(g, l.skin, ...(f ? [[2, y + 3, 3, 2], [13, y + 3, 3, 2]] : [[4, y + 3, 3, 2]]));
    } else if (l.ears) R(g, l.skin, [2, y + 3, 3, 2], [13, y + 3, 3, 2]);
    const hc = l.hatCol ?? l.trim;
    if (l.hat === 'helm') { R(g, hc, [4, y - 2, 10, 4]); R(g, '#f4f7fa', [5, y - 2, 4, 1]); if (f) R(g, hc, [4, y + 2, 2, 4], [12, y + 2, 2, 4], [8, y + 1, 2, 3]); else if (s) R(g, hc, [4, y + 2, 5, 4]); else R(g, hc, [4, y + 2, 10, 4]); R(g, '#c8443a', [8, y - 4, 3, 2], ...(s || b ? [[4, y - 3, 5, 2]] : [])); }
    if (l.hat === 'hood') { R(g, hc, [4, y - 2, 10, 4]); if (b) R(g, hc, [4, y, 10, 8]); else if (s) R(g, hc, [4, y, 5, 8]); else R(g, hc, [4, y, 2, 7], [12, y, 2, 7]); R(g, '#ffe28a', [12, y - 3, 1, 3], [13, y - 4, 1, 2]); }
    if (l.hat === 'wizard') { R(g, hc, [2, y, 14, 2], [5, y - 2, 8, 2], [6, y - 3, 6, 1], [8, y - 4, 5, 1]); R(g, l.trim, [5, y - 1, 8, 1]); }
    if (l.hat === 'straw') { R(g, '#d9b55c', [2, y, 14, 2], [5, y - 2, 8, 2]); R(g, '#a8552f', [5, y - 1, 8, 1]); }
    if (l.hat === 'bun') R(g, l.hair, [7, y - 3, 4, 3]);
    if (l.hat === 'horns') { R(g, '#6b5a4a', [4, y - 1, 10, 3]); R(g, '#efe6c8', [2, y - 3, 2, 4], [14, y - 3, 2, 4]); }
    if (l.hat === 'crown') { R(g, '#f0c64a', [4, y - 1, 10, 2], [4, y - 3, 2, 2], [8, y - 4, 2, 3], [12, y - 3, 2, 2]); R(g, '#e0524a', [8, y - 1, 2, 1]); }
  });
}
const LOOKS: Record<ClassId | NpcId, Look> = {
  guerreiro: { skin: '#e8b48c', hair: '#6b3a22', body: '#b9c4d0', dark: '#7d8a9c', trim: '#c8443a', legs: '#4d5566', hat: 'helm', hatCol: '#c3ced9', cape: '#a8322f' },
  arqueiro: { skin: '#f0c49a', hair: '#d9893a', body: '#4e8a48', dark: '#33633a', trim: '#8a5a32', legs: '#5a4636', hat: 'hood', hatCol: '#3d7541' },
  mago: { skin: '#c98d64', hair: '#e8e4f0', body: '#4a56b8', dark: '#333c8c', trim: '#f0c64a', legs: '#2c2f55', hat: 'wizard', hatCol: '#3f49a8', robe: true },
  clerigo: { skin: '#8f5a3c', hair: '#2a1c1c', body: '#f2ead6', dark: '#cdbf9f', trim: '#e8a63a', legs: '#7a6a58', robe: true, cape: '#d9853a' },
  brisa: { skin: '#e0ac86', hair: '#e6e2ea', body: '#8a4a7a', dark: '#64335a', trim: '#f0c64a', legs: '#4a2a44', hat: 'bun', robe: true },
  nilo: { skin: '#b87a50', hair: '#3a2620', body: '#5aa08a', dark: '#3a7566', trim: '#f2ead6', legs: '#3a4a44', beard: '#3a2620', robe: true },
  duna: { skin: '#9a6242', hair: '#c0522e', body: '#6b4a34', dark: '#4a3224', trim: '#d9b55c', legs: '#3f3a44', hat: 'bun' },
  tome: { skin: '#e8b48c', hair: '#9a9088', body: '#5a86b0', dark: '#3f6488', trim: '#f2ead6', legs: '#6b5a48', hat: 'straw', beard: '#c9c0b8' },
};
const GOBLIN: Look = { skin: '#7fae4a', hair: '#7fae4a', body: '#8a5a38', dark: '#64402a', trim: '#d9b55c', legs: '#4a3a30', ears: true, bald: true, eyes: '#e8322a' };

export type Sheet = Img[][]; // [direção][quadro], direção 3 = perfil espelhado
const sheet = (f: (dir: number, frame: number) => Img): Sheet => {
  const s = [0, 1, 2].map(d => [0, 1, 2].map(k => f(d, k)));
  s.push(s[2].map(flip)); return s;
};
export const people = Object.fromEntries(Object.entries(LOOKS).map(([k, l]) => [k, sheet((d, f) => person(l, d, f))])) as Record<ClassId | NpcId, Sheet>;

const scaled = (i: Img, k: number) => { const [c, g] = canvas(Math.round(i.width * k), Math.round(i.height * k)); g.drawImage(i, 0, 0, c.width, c.height); return c; };
const skeleton = (d: number, f: number) => {
  const i = person({ skin: '#e6e0cc', hair: '#e6e0cc', body: '#4a4456', dark: '#322d3c', trim: '#8a7f6a', legs: '#d6cfb8', bald: true, eyes: '#ff6a3a' }, d, f), g = i.getContext('2d')!;
  if (d !== 1) { R(g, '#e6e0cc', [6, 13, 6, 1], [6, 15, 6, 1]); R(g, '#1d1626', [d === 2 ? 8 : 7, 10, d === 2 ? 4 : 4, 1]); }
  return i;
};
const lich = (d: number, f: number) => {
  const i = person({ skin: '#d8e6cf', hair: '#d8e6cf', body: '#4b2a66', dark: '#33184a', trim: '#7df0c0', legs: '#24123a', bald: true, eyes: '#6affc0', hat: 'crown', robe: true, cape: '#7a2a52' }, d, f);
  return scaled(i, 2);
};
const grask = (d: number, f: number) => scaled(person({ ...GOBLIN, skin: '#5f9440', body: '#7a3a30', dark: '#552822', hat: 'horns', cape: '#4a3a34' }, d, f), 2);
const slime = (f: number) => spr(20, 18, g => {
  const h = [10, 8, 12][f], w = [14, 16, 12][f], x = 10 - w / 2, y = 16 - h;
  R(g, '#5cc46a', [x + 1, y + 1, w - 2, h - 1], [x, y + 4, w, h - 4], [x + 3, y, w - 6, 1]);
  R(g, '#3a9a56', [x, 14, w, 2], [x + w - 2, y + 4, 2, h - 5]); R(g, '#b6f29a', [x + 3, y + 2, 3, 2], [x + 2, y + 4, 1, 2]);
  R(g, '#16352a', [8, y + h - 6, 1, 3], [12, y + h - 6, 1, 3]);
});
const wolf = (d: number, f: number) => spr(26, 20, g => {
  const c = '#7d8296', k = '#565a70', l = '#b9bccb', o = f === 1 ? 2 : f === 2 ? -2 : 0;
  if (d === 2) {
    R(g, k, [6 + o, 13, 2, 5], [16 - o, 13, 2, 5]); R(g, c, [5, 7, 14, 7], [8 - o, 13, 2, 5], [18 + o, 13, 2, 5], [1, 5, 5, 3], [16, 4, 7, 6], [17, 1, 2, 3], [21, 2, 2, 2], [22, 7, 3, 3]);
    R(g, l, [7, 12, 9, 2], [19, 9, 5, 1]); R(g, k, [5, 7, 13, 2]); R(g, '#ffd24a', [21, 6, 1, 1]); R(g, '#1d1626', [24, 7, 1, 1]);
  } else {
    R(g, c, [9, 5, 8, 11], [8, 1, 2, 4], [16, 1, 2, 4], [8, 15 + (o > 0 ? -1 : 0), 3, 4], [15, 15 + (o < 0 ? -1 : 0), 3, 4]); R(g, k, [10, 9, 6, 5]);
    if (d === 0) { R(g, c, [8, 4, 10, 7]); R(g, l, [11, 8, 4, 5]); R(g, '#ffd24a', [10, 6, 1, 1], [15, 6, 1, 1]); R(g, '#1d1626', [12, 9, 2, 1]); } else R(g, l, [12, 12, 2, 6]);
  }
});
const wraith = (_d: number, f: number) => spr(20, 26, g => {
  R(g, '#6a5aa8', [5, 3, 10, 14], [4, 6, 12, 9], [5, 17, 3, 3 + (f % 2)], [10, 17, 2, 4 - (f % 2)], [13, 17, 2, 2 + (f % 2)]); R(g, '#4a3c86', [13, 5, 3, 11], [6, 15, 8, 2]);
  R(g, '#1a1230', [6, 5, 7, 6]); R(g, '#9ff0ff', [7, 7, 2, 2], [11, 7, 1, 2]); R(g, '#9a8cd8', [5, 4, 1, 6], [2, 10 + (f % 2), 3, 3]);
}, '#2a1f4a');

export const monsters: Record<EnemyId, Sheet> = {
  slime: sheet((_d, f) => slime(f)), lobo: sheet(wolf),
  goblin: sheet((d, f) => person(GOBLIN, d, f)), lanceiro: sheet((d, f) => person({ ...GOBLIN, skin: '#9aa84a', body: '#5a6a86', dark: '#414e68', hat: 'hood', hatCol: '#a8453a' }, d, f)),
  esqueleto: sheet(skeleton), espectro: sheet(wraith), grask: sheet(grask), malachar: sheet(lich),
};

// ---------- armas: apontam para a direita, cabo na origem ----------
export const weapons = {
  guerreiro: spr(20, 9, g => { R(g, '#e6eef5', [6, 3, 12, 2], [18, 3, 1, 1]); R(g, '#9fb0c2', [6, 5, 11, 1]); R(g, '#f0c64a', [5, 1, 2, 7]); R(g, '#6b3a22', [1, 3, 4, 2]); }),
  arqueiro: spr(10, 20, g => { R(g, '#9a5f34', [3, 1, 2, 3], [5, 3, 2, 4], [6, 6, 2, 7], [5, 12, 2, 4], [3, 15, 2, 3]); R(g, '#efe6d0', [2, 2, 1, 15]); }),
  mago: spr(22, 9, g => { R(g, '#7a4e30', [1, 4, 15, 2]); R(g, '#f0c64a', [15, 2, 2, 6]); R(g, '#7de0ff', [17, 2, 4, 5]); R(g, '#e8fbff', [18, 3, 1, 2]); }),
  clerigo: spr(20, 13, g => { R(g, '#8a5a38', [1, 5, 13, 2]); R(g, '#d9dde6', [13, 2, 6, 9]); R(g, '#f0c64a', [13, 5, 6, 2]); }),
  goblin: spr(16, 9, g => { R(g, '#6b4a34', [1, 4, 6, 2]); R(g, '#b9a88a', [6, 2, 8, 4], [7, 6, 5, 1]); }),
  lanceiro: spr(24, 7, g => { R(g, '#8a5a38', [1, 3, 17, 1]); R(g, '#d9dde6', [17, 2, 5, 3]); }),
  esqueleto: spr(18, 9, g => { R(g, '#a8a294', [5, 3, 11, 3]); R(g, '#7a5a3a', [1, 3, 4, 2], [4, 1, 2, 6]); }),
  grask: spr(34, 17, g => { R(g, '#6b4a34', [1, 7, 16, 4]); R(g, '#8a6a4a', [15, 3, 17, 12]); R(g, '#efe6c8', [18, 1, 2, 2], [26, 1, 2, 2], [20, 15, 2, 1], [28, 15, 2, 1]); R(g, '#64472e', [15, 11, 17, 4]); }),
};

// ---------- cenário ----------
const rnd = rng(99);
/** Massa de folhas: bolas sobrepostas, luz vindo do alto à esquerda. */
function foliage(w: number, h: number, balls: number[][], pal: string[], trunk: (g: G) => void): Img {
  return spr(w, h, g => {
    trunk(g);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let best = -9;
      for (const [cx, cy, r] of balls) {
        const dx = (x - cx) / r, dy = (y - cy) / r, d = dx * dx + dy * dy + (rnd() - 0.5) * 0.18;
        if (d < 1) best = Math.max(best, -dx * 0.55 - dy * 0.8 + (rnd() - 0.5) * 0.5);
      }
      if (best > -9) { g.fillStyle = pal[best > 0.65 ? 3 : best > 0.15 ? 2 : best > -0.35 ? 1 : 0]; g.fillRect(x, y, 1, 1); }
    }
  }, '#1c2430');
}
const tree = (pal: string[], n: number) => foliage(38, 46, n ? [[19, 16, 14], [10, 21, 9], [28, 21, 9], [19, 26, 11]] : [[15, 15, 11], [25, 18, 11], [18, 25, 12], [27, 27, 7]], pal, g => { R(g, '#6b4530', [16, 32, 6, 12], [14, 42, 10, 2]); R(g, '#4a2e24', [20, 32, 2, 12]); });
const pine = (pal: string[]) => spr(32, 54, g => {
  R(g, '#5a3a2c', [14, 44, 5, 8]);
  for (const [top, bot, half] of [[2, 20, 8], [12, 33, 12], [24, 46, 15]]) for (let y = top; y < bot; y++) {
    const hw = ((y - top) / (bot - top)) * half + 1 + ((y % 4) < 2 ? 1 : 0);
    for (let x = Math.floor(16 - hw); x <= 16 + hw; x++) { const l = (16 - x) / half + (rnd() - 0.5) * 0.7 + (y - top < 4 ? 0.4 : 0) - (y > bot - 4 ? 0.7 : 0); g.fillStyle = pal[l > 0.6 ? 3 : l > 0.05 ? 2 : l > -0.5 ? 1 : 0]; g.fillRect(x, y, 1, 1); }
  }
}, '#16202c');
const house = (roof: string[], wall: string[]) => spr(80, 84, g => {
  R(g, wall[0], [9, 42, 62, 38]); R(g, wall[1], [9, 42, 62, 4], [66, 42, 5, 38]);
  R(g, '#6b4530', [9, 42, 3, 38], [68, 42, 3, 38], [28, 42, 3, 38], [49, 42, 3, 38], [9, 57, 62, 2]); R(g, '#8d8a94', [8, 76, 64, 5]); R(g, '#6d6a78', [8, 79, 64, 2], [18, 76, 1, 3], [30, 76, 1, 3], [58, 76, 1, 3]);
  R(g, '#5a3524', [33, 56, 14, 25]); R(g, '#7a4a30', [34, 57, 5, 23], [41, 57, 5, 23]); R(g, '#f0c64a', [43, 68, 2, 2]);
  for (const x of [15, 55]) { R(g, '#4a2e24', [x, 60, 11, 12]); R(g, '#ffd978', [x + 1, 61, 9, 10]); R(g, '#fff2b8', [x + 1, 61, 4, 4]); R(g, '#4a2e24', [x + 5, 61, 1, 10], [x + 1, 65, 9, 1]); R(g, '#c8443a', [x, 72, 2, 2], [x + 4, 72, 2, 2], [x + 8, 72, 2, 2]); R(g, '#4e8a48', [x, 73, 11, 2]); }
  for (let y = 6; y < 48; y++) { const hw = 26 + (y - 6) * 0.3; for (let x = Math.floor(40 - hw); x < 40 + hw; x++) { const row = Math.floor(y / 5), tile = (x + (row % 2) * 4) % 8; g.fillStyle = y % 5 === 4 || tile === 0 ? roof[0] : x > 40 + hw * 0.55 ? roof[1] : rnd() < 0.14 ? roof[3] : roof[2]; g.fillRect(x, y, 1, 1); } }
  R(g, roof[3], [15, 5, 50, 2]); R(g, '#8d8a94', [54, 0, 9, 13]); R(g, '#6d6a78', [60, 0, 3, 13], [53, 0, 11, 2]);
});
const G1 = ['#2c5a3c', '#3f7d45', '#5fa24a', '#96c95a'], G2 = ['#1f4a44', '#2c6650', '#3f8558', '#6cab5c'], G3 = ['#173a40', '#21524c', '#306b56', '#549068'];
const tuft = (c: string, d: string) => spr(9, 7, g => { R(g, c, [1, 2, 1, 4], [3, 0, 1, 6], [5, 1, 1, 5], [7, 3, 1, 3]); R(g, d, [2, 3, 1, 3], [4, 3, 1, 3], [6, 4, 1, 2]); }, '');

export const props: Record<PropId, Img[]> = {
  tree: [tree(G1, 0), tree(G1, 1), tree(['#8a4a2c', '#b8662e', '#dd9238', '#f5c45a'], 1)], oak: [tree(G2, 0), tree(G2, 1)], pine: [pine(G3), pine(G2)],
  dead: [spr(34, 40, g => R(g, '#6a5c62', [15, 14, 5, 25], [13, 37, 9, 2], [8, 8, 3, 9], [10, 15, 6, 3], [19, 11, 8, 3], [25, 4, 3, 9], [16, 4, 2, 11], [5, 5, 4, 3]))],
  rock: [spr(20, 16, g => { R(g, '#8d92a0', [3, 5, 14, 10], [6, 2, 9, 4]); R(g, '#b9bfca', [6, 3, 6, 3], [4, 6, 4, 3]); R(g, '#646a7c', [12, 9, 5, 6], [3, 13, 14, 2]); R(g, '#5f8f4e', [4, 13, 5, 2]); })],
  bush: [foliage(24, 20, [[8, 11, 7], [16, 11, 7], [12, 7, 6]], G1, g => R(g, '#5a3a2c', [10, 16, 4, 3])), foliage(24, 20, [[8, 11, 7], [16, 11, 7], [12, 7, 6]], G2, g => { R(g, '#5a3a2c', [10, 16, 4, 3]); })],
  house0: [house(['#7a2f33', '#99403a', '#bd5544', '#dd7a58'], ['#eeddb8', '#cdb48a'])], house1: [house(['#2d4a6b', '#3a5f86', '#4d7ba6', '#75a3c8'], ['#e6d6be', '#bfa888'])], house2: [house(['#3a5a3c', '#4b7348', '#659055', '#8fb56a'], ['#f0e6cc', '#cfc0a0'])],
  grave: [spr(16, 18, g => { R(g, '#8a8f9e', [3, 4, 10, 13], [5, 2, 6, 2]); R(g, '#b0b5c2', [4, 4, 2, 11]); R(g, '#5c6174', [6, 7, 5, 1], [6, 10, 5, 1], [11, 5, 2, 12]); })],
  cross: [spr(16, 22, g => { R(g, '#9a9fae', [6, 2, 4, 19], [2, 6, 12, 4]); R(g, '#6a7084', [9, 2, 1, 19], [2, 9, 12, 1]); })],
  torch: [spr(10, 24, g => { R(g, '#5a5468', [3, 10, 4, 13], [2, 21, 6, 2], [1, 8, 8, 3]); R(g, '#7d768c', [3, 10, 1, 11]); })],
  pillar: [spr(20, 40, g => { R(g, '#5f5a78', [4, 6, 12, 28], [2, 2, 16, 5], [1, 33, 18, 6]); R(g, '#837da0', [4, 6, 3, 27], [2, 2, 16, 1], [1, 33, 18, 1]); R(g, '#443f5a', [13, 7, 3, 26], [2, 6, 16, 1]); })],
  tent: [spr(54, 42, g => { for (let y = 3; y < 40; y++) { const h = (y - 3) * 0.66 + 1; for (let x = Math.floor(27 - h); x < 27 + h; x++) { g.fillStyle = x > 27 ? '#8a5a3c' : (x >> 2) % 3 ? '#b07a4e' : '#c4925e'; g.fillRect(x, y, 1, 1); } } for (let y = 20; y < 40; y++) { const h = (y - 18) * 0.36; R(g, '#2a1a20', [Math.floor(27 - h), y, Math.ceil(h * 2), 1]); } R(g, '#c8443a', [28, 0, 7, 4]); R(g, '#6b4530', [26, 0, 2, 5]); })],
  well: [spr(26, 34, g => { R(g, '#8d92a0', [3, 20, 20, 12]); R(g, '#6a7084', [3, 27, 20, 1], [9, 21, 1, 6], [16, 28, 1, 4], [19, 20, 4, 12]); R(g, '#24405a', [5, 18, 16, 3]); R(g, '#7a4e30', [4, 7, 2, 13], [20, 7, 2, 13]); R(g, '#99403a', [1, 3, 24, 5], [5, 1, 16, 2]); R(g, '#d0b48a', [12, 8, 1, 8]); R(g, '#7a4e30', [10, 14, 5, 4]); })],
  barrel: [spr(14, 18, g => { R(g, '#9a6238', [2, 2, 10, 14], [1, 5, 12, 8]); R(g, '#7a4a2c', [9, 2, 3, 14]); R(g, '#5a5e6e', [1, 5, 12, 1], [1, 12, 12, 1]); R(g, '#c48a54', [3, 3, 2, 12]); })],
  fence: [spr(18, 16, g => { R(g, '#a87a4a', [1, 5, 16, 2], [1, 10, 16, 2]); R(g, '#8a5f38', [3, 2, 3, 13], [12, 2, 3, 13]); R(g, '#c89a64', [3, 2, 1, 12], [12, 2, 1, 12]); }, '#3a2a2a')],
  mausoleum: [spr(92, 88, g => {
    R(g, '#7d8296', [8, 34, 76, 52]); R(g, '#9ca2b4', [8, 34, 76, 5], [4, 80, 84, 7]); R(g, '#5d6278', [72, 39, 12, 41], [4, 85, 84, 2]);
    for (let y = 6; y < 34; y++) { const h = (y - 4) * 1.45; R(g, y % 7 === 6 ? '#4a4f66' : '#676d84', [Math.floor(46 - h), y, Math.floor(h * 2), 1]); }
    R(g, '#c9cedb', [44, 0, 4, 12], [40, 3, 12, 3]); for (const x of [14, 26, 60, 72]) { R(g, '#a9afc0', [x, 38, 7, 43]); R(g, '#d0d5e0', [x, 38, 2, 43]); R(g, '#6d7389', [x + 5, 38, 2, 43]); }
    R(g, '#24203a', [36, 46, 20, 35], [38, 44, 16, 2]); R(g, '#4a3c86', [38, 48, 16, 33]); R(g, '#2c2450', [45, 48, 2, 33]); R(g, '#7df0c0', [41, 60, 2, 3], [49, 60, 2, 3], [44, 52, 4, 2]);
  })],
  flower: ['#f5f0e0', '#f0c64a', '#e0607a', '#9a8cf0'].map(c => spr(7, 8, g => { R(g, '#4c9148', [3, 3, 1, 5], [4, 5, 2, 1]); R(g, c, [2, 0, 3, 3], [1, 1, 5, 1]); R(g, '#c8762e', [3, 1, 1, 1]); }, '')),
  tuft: [tuft('#7fbb52', '#4f9146'), tuft('#4f8f56', '#2f6a4a'), tuft('#8a93a0', '#646c80')],
  shroom: [spr(11, 11, g => { R(g, '#efe6d0', [4, 5, 3, 5]); R(g, '#c8443a', [1, 3, 9, 3], [3, 1, 5, 2]); R(g, '#fff', [3, 3, 1, 1], [6, 2, 2, 1]); }), spr(11, 11, g => { R(g, '#d6cfe8', [4, 5, 3, 5]); R(g, '#7a6ad0', [1, 3, 9, 3], [3, 1, 5, 2]); R(g, '#c9c0ff', [3, 2, 2, 1]); })],
  bones: [spr(14, 8, g => R(g, '#d6cfb8', [1, 4, 8, 1], [1, 3, 1, 3], [9, 1, 4, 4], [3, 6, 6, 1]), '#6a6478'), spr(12, 8, g => R(g, '#c9c2ac', [2, 2, 7, 1], [1, 1, 2, 1], [8, 3, 2, 1], [3, 5, 6, 1]), '')],
  exit: [spr(36, 26, g => { for (let i = 0; i < 5; i++) R(g, ['#c9e8ff', '#a9c0e0', '#8a98c0', '#6a739a', '#525a7c'][i], [2 + i, 22 - i * 5, 32 - i * 2, 4]); }, '')],
  throne: [spr(40, 52, g => { R(g, '#4a3f6a', [6, 6, 28, 44]); R(g, '#6a5c92', [6, 6, 4, 44], [6, 6, 28, 3]); R(g, '#8a2a4a', [12, 14, 16, 24]); R(g, '#352c50', [4, 32, 6, 18], [30, 32, 6, 18], [10, 38, 20, 12]); R(g, '#7df0c0', [18, 8, 4, 4]); R(g, '#e6e0cc', [5, 1, 5, 6], [30, 1, 5, 6]); })],
  anvil: [spr(20, 16, g => { R(g, '#4a4e60', [2, 3, 15, 4], [6, 7, 7, 4], [4, 11, 11, 3]); R(g, '#8a90a4', [2, 3, 15, 1]); })],
  totem: [spr(18, 38, g => { R(g, '#7a4e34', [5, 8, 8, 29]); R(g, '#9a6844', [5, 8, 2, 29]); R(g, '#e6e0cc', [4, 2, 10, 9]); R(g, '#1d1626', [6, 5, 2, 3], [10, 5, 2, 3]); R(g, '#c8443a', [5, 16, 8, 2], [5, 23, 8, 2]); R(g, '#d9b55c', [1, 13, 4, 2], [13, 13, 4, 2]); })],
};

export const things = {
  fire: spr(22, 12, g => { R(g, '#7d8296', [1, 6, 4, 4], [17, 6, 4, 4], [4, 9, 5, 3], [12, 9, 5, 3]); R(g, '#6b4530', [5, 6, 12, 3]); R(g, '#8a5a38', [7, 4, 8, 3]); }),
  chest: spr(20, 17, g => { R(g, '#9a5f34', [2, 3, 16, 12]); R(g, '#7a4628', [2, 11, 16, 4]); R(g, '#f0c64a', [2, 7, 16, 2], [2, 3, 2, 12], [16, 3, 2, 12], [8, 6, 4, 5]); R(g, '#1d1626', [9, 8, 2, 2]); }),
  chestOpen: spr(20, 17, g => { R(g, '#5a3524', [2, 1, 16, 5]); R(g, '#1d1626', [2, 6, 16, 4]); R(g, '#9a5f34', [2, 9, 16, 6]); R(g, '#f0c64a', [2, 9, 16, 1], [2, 9, 2, 6], [16, 9, 2, 6]); }),
  herb: spr(15, 17, g => { R(g, '#3a8a78', [7, 7, 1, 9], [4, 11, 3, 1], [8, 13, 3, 1]); R(g, '#7de0ff', [5, 2, 5, 5], [3, 8, 3, 3], [10, 9, 3, 3]); R(g, '#f0feff', [6, 3, 2, 2], [4, 9, 1, 1], [11, 10, 1, 1]); }, '#1a3f5a'),
  coin: spr(9, 9, g => { R(g, '#f0c64a', [2, 1, 5, 7], [1, 2, 7, 5]); R(g, '#fff0a8', [3, 2, 2, 3]); }), heart: spr(11, 10, g => { R(g, '#e0485a', [1, 2, 4, 3], [6, 2, 4, 3], [2, 1, 2, 1], [7, 1, 2, 1], [2, 5, 7, 1], [3, 6, 5, 1], [4, 7, 3, 1]); R(g, '#ffb0b8', [2, 2, 2, 1]); }),
  arrow: spr(17, 7, g => { R(g, '#c89a64', [2, 3, 10, 1]); R(g, '#f4f7fa', [12, 2, 3, 3]); R(g, '#e0607a', [1, 2, 3, 1], [1, 4, 3, 1]); }), spear: spr(20, 7, g => { R(g, '#8a5a38', [1, 3, 13, 1]); R(g, '#d9dde6', [14, 2, 4, 3]); }),
};

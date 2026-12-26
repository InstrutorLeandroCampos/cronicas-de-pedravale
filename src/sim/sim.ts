// Simulação autoritativa. Não conhece rede, DOM nem relógio: recebe comandos, avança em passos de 1/30 s
// e produz snapshots. O modo solo e o anfitrião de uma sala usam exatamente esta classe.
import {
  CLASSES, CLASS_IDS, DT, ENEMIES, ENEMY_IDS, MAX_GEAR, MAX_LEVEL, MAX_POTIONS, NPCS, POTION_COST, QUESTS,
  gearCost, heroDmg, heroMaxHp, xpFor, type EnemyId, type Hero, type NpcId,
} from './data';
import { inCrypt, makeWorld, rng, solidAt, walk, type Pt, type World } from './world';

export const BTN = { attack: 1, skill: 2, dash: 4, potion: 8, hold: 16, use: 32 } as const;
export interface Input { s: number; x: number; y: number; a: number; b: number }
export interface MoveState { x: number; y: number; dash: number; dcd: number; dx: number; dy: number }

/** Movimento do jogador: função pura compartilhada com a predição do cliente. */
export function stepMove(w: World, m: MoveState, i: Input, speed: number) {
  let { x, y } = i;
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  m.dcd = Math.max(0, m.dcd - DT);
  if (i.b & BTN.dash && m.dcd <= 0 && m.dash <= 0) {
    m.dash = 0.2; m.dcd = 1;
    if (l > 0.1) { m.dx = x; m.dy = y; } else { m.dx = Math.cos(i.a); m.dy = Math.sin(i.a); }
  }
  if (m.dash > 0) { m.dash -= DT; walk(w, m, m.dx * speed * 3 * DT, m.dy * speed * 3 * DT, 4); }
  else walk(w, m, x * speed * DT, y * speed * DT, 4);
}

export interface Quest { i: number; stage: 'offer' | 'active' | 'return' | 'end'; n: number }
export interface WorldSave { quest: Quest; chests: number }
export const newWorldSave = (): WorldSave => ({ quest: { i: 0, stage: 'offer', n: 0 }, chests: 0 });
export function sanitizeWorldSave(v: any): WorldSave {
  const d = newWorldSave(), q = v?.quest;
  if (!q || !['offer', 'active', 'return', 'end'].includes(q.stage)) return d;
  const i = Math.min(QUESTS.length - 1, Math.max(0, Math.floor(Number(q.i)) || 0));
  return { quest: { i, stage: q.stage, n: Math.min(QUESTS[i].count, Math.max(0, Math.floor(Number(q.n)) || 0)) }, chests: Number(v.chests) >>> 0 };
}

export interface Player extends MoveState {
  id: number; hero: Hero; hp: number; aim: number; moving: boolean; atk: number; skill: number; potion: number;
  down: number; revive: number; calm: number; camp: number; inbox: Input[]; budget: number; seq: number; out: any[];
}
export interface Enemy {
  id: number; type: EnemyId; spot: number; x: number; y: number; hp: number; max: number; home: Pt;
  st: 'idle' | 'chase' | 'wind' | 'act' | 'home'; t: number; cd: number; aim: number; target: number;
  kx: number; ky: number; flash: number; move: string; phase: number; hit: Set<number>; wx: number; wy: number; lonely: number;
}
interface Proj { id: number; k: ProjKind; x: number; y: number; vx: number; vy: number; ttl: number; dmg: number; foe: boolean; pierce: boolean; hit: Set<number>; owner: number }
interface Zone { id: number; x: number; y: number; r: number; t: number; dur: number; dmg: number }
interface Drop { id: number; k: 0 | 1; x: number; y: number; v: number; ttl: number }
export const PROJ = ['arrow', 'orb', 'fire', 'spear', 'bolt'] as const;
export type ProjKind = (typeof PROJ)[number];

export type Interactable = { k: 'npc'; id: NpcId; x: number; y: number } | { k: 'herb' | 'chest' | 'door' | 'exit'; i: number; x: number; y: number };
/** O que a tecla E faria nesta posição. O cliente usa para mostrar a dica; o host, para agir. */
export function interactAt(w: World, st: { quest: Quest; chests: number; herbs: number }, x: number, y: number): Interactable | null {
  let best: Interactable | null = null, bd = 28;
  const tryIt = (o: Interactable) => { const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o; } };
  for (const n of w.npcs) tryIt({ k: 'npc', ...n });
  if (QUESTS[st.quest.i].kind === 'herb' && st.quest.stage === 'active') w.herbs.forEach((h, i) => { if (!(st.herbs >> i & 1)) tryIt({ k: 'herb', i, ...h }); });
  w.chests.forEach((h, i) => { if (!(st.chests >> i & 1)) tryIt({ k: 'chest', i, ...h }); });
  tryIt({ k: 'door', i: 0, x: w.cryptDoor.x, y: w.cryptDoor.y + 6 });
  tryIt({ k: 'exit', i: 0, ...w.cryptExit });
  return best;
}
export const cryptOpen = (q: Quest) => q.i >= 3 && q.stage !== 'offer';

/** Para onde a bússola da missão aponta. `foes` são os pontos com inimigo vivo ou prestes a renascer. */
function questTarget(w: World, q: Quest, herbs: number, from: Pt, foes: Pt[]): Pt | null {
  if (q.stage === 'end') return null;
  const def = QUESTS[q.i], inside = inCrypt(from.x);
  let to: Pt;
  if (q.stage !== 'active') to = w.npcs.find(n => n.id === def.giver)!;
  else {
    const list = def.kind === 'herb' ? w.herbs.filter((_, i) => !(herbs >> i & 1)) : foes;
    if (!list.length) return null;
    to = list.reduce((a, b) => (Math.hypot(a.x - from.x, a.y - from.y) < Math.hypot(b.x - from.x, b.y - from.y) ? a : b));
  }
  if (inside !== inCrypt(to.x)) return inside ? w.cryptExit : w.cryptDoor;
  return to;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const VIEW_X = 400, VIEW_Y = 280;
const r1 = (n: number) => Math.round(n * 10) / 10;

export class Sim {
  readonly world = makeWorld();
  tick = 0;
  players = new Map<number, Player>();
  enemies: Enemy[] = []; projs: Proj[] = []; zones: Zone[] = []; drops: Drop[] = [];
  quest: Quest; chests: number;
  herbT = new Array(this.world.herbs.length).fill(0);
  private spotT: number[] = this.world.spawns.map(() => 0);
  private nid = 1;
  private rand: () => number;

  constructor(save: WorldSave = newWorldSave(), seed = 1) {
    this.quest = { ...save.quest }; this.chests = save.chests; this.rand = rng(seed);
  }
  save(): WorldSave { return { quest: { ...this.quest }, chests: this.chests }; }
  get herbs() { return this.herbT.reduce((m, t, i) => (t > 0 ? m | (1 << i) : m), 0); }

  // ---------- jogadores ----------
  addPlayer(hero: Hero): Player {
    const f = this.world.fires[0], n = this.players.size;
    const p: Player = {
      id: this.nid++, hero, x: f.x + 20 + (n % 2) * 14, y: f.y - 14 + (n >> 1) * 14, dash: 0, dcd: 0, dx: 0, dy: 0, hp: heroMaxHp(hero), aim: Math.PI / 2, moving: false,
      atk: 0, skill: 0, potion: 0, down: 0, revive: 0, calm: 0, camp: 0, inbox: [], budget: 0, seq: 0, out: [],
    };
    this.players.set(p.id, p);
    this.all(['toast', `${hero.name} entrou na aventura`]);
    return p;
  }
  removePlayer(id: number) {
    const p = this.players.get(id);
    if (this.players.delete(id) && p) this.all(['toast', `${p.hero.name} saiu da aventura`]);
  }
  input(id: number, list: unknown) {
    const p = this.players.get(id);
    if (!p || !Array.isArray(list)) return;
    for (const v of list.slice(0, 20)) {
      const i = { s: Number(v?.s), x: Number(v?.x), y: Number(v?.y), a: Number(v?.a), b: Number(v?.b) | 0 };
      if (![i.s, i.x, i.y, i.a].every(Number.isFinite)) continue;
      const last = p.inbox.length ? p.inbox[p.inbox.length - 1].s : p.seq;
      if (i.s > last && p.inbox.length < 15) p.inbox.push(i);
    }
  }
  chat(id: number, text: string) {
    const p = this.players.get(id);
    if (p && text) this.all(['chat', p.id, p.hero.name, text]);
  }

  target(p: Pt): Pt | null {
    const type = QUESTS[this.quest.i].target, live = this.enemies.filter(e => e.type === type);
    const foes = live.length ? live : this.world.spawns.filter(s => s.type === type && (ENEMIES[s.type].boss || dist(s, p) > 230));
    return questTarget(this.world, this.quest, this.herbs, p, foes);
  }

  /** Escolha feita numa conversa ou loja. */
  act(id: number, npcId: string, action: string) {
    const p = this.players.get(id), npc = this.world.npcs.find(n => n.id === npcId);
    if (!p || !npc || p.down > 0 || dist(p, npc) > 50) return;
    const h = p.hero, q = this.quest, def = QUESTS[q.i], mine = def.giver === npc.id;
    if (action === 'accept' && mine && q.stage === 'offer') {
      q.stage = 'active'; q.n = 0;
      this.all(['quest', 'Nova missão', def.title]);
    } else if (action === 'finish' && mine && q.stage === 'return') {
      for (const o of this.players.values()) { o.hero.gold += def.gold; this.giveXp(o, def.xp); }
      this.all(['quest', 'Missão cumprida', `${def.title}: +${def.xp} XP, +${def.gold} de ouro`]);
      if (q.i + 1 < QUESTS.length) { q.i++; q.stage = 'offer'; q.n = 0; }
      else { q.stage = 'end'; this.all(['victory']); return; }
    } else if (action === 'potion' && npc.id === 'nilo' && h.potions < MAX_POTIONS && h.gold >= POTION_COST) {
      h.gold -= POTION_COST; h.potions++; p.out.push(['sfx', 'coin']);
    } else if ((action === 'weapon' || action === 'armor') && npc.id === 'duna' && h[action] < MAX_GEAR && h.gold >= gearCost(h[action])) {
      h.gold -= gearCost(h[action]); h[action]++; p.out.push(['sfx', 'forge']);
      if (action === 'armor') p.hp = Math.min(heroMaxHp(h), p.hp + 8);
    } else return;
    this.talk(p, npc.id);
  }

  private talk(p: Player, id: NpcId) {
    const q = this.quest, def = QUESTS[q.i], mine = def.giver === id && q.stage !== 'end', h = p.hero;
    const text = !mine ? NPCS[id].idle : q.stage === 'offer' ? def.offer : q.stage === 'active' ? def.remind : def.done;
    const opts: { id: string; label: string; off?: boolean }[] = [];
    if (mine && q.stage === 'offer') opts.push({ id: 'accept', label: `Aceitar: ${def.title}` });
    if (mine && q.stage === 'return') opts.push({ id: 'finish', label: `Receber ${def.xp} XP e ${def.gold} de ouro` });
    if (id === 'nilo') opts.push({ id: 'potion', label: h.potions >= MAX_POTIONS ? 'Bolsa de poções cheia' : `Comprar poção (${POTION_COST} de ouro)`, off: h.potions >= MAX_POTIONS || h.gold < POTION_COST });
    if (id === 'duna') for (const [k, n] of [['weapon', 'arma'], ['armor', 'armadura']] as const)
      opts.push({ id: k, label: h[k] >= MAX_GEAR ? `Melhor ${n} possível` : `Melhorar ${n} para +${h[k] + 1} (${gearCost(h[k])} de ouro)`, off: h[k] >= MAX_GEAR || h.gold < gearCost(h[k]) });
    p.out.push(['talk', id, text, opts]);
  }

  private giveXp(p: Player, n: number) {
    const h = p.hero;
    if (h.lv >= MAX_LEVEL) return;
    h.xp += n;
    while (h.lv < MAX_LEVEL && h.xp >= xpFor(h.lv)) {
      h.xp -= xpFor(h.lv); h.lv++;
      if (p.down <= 0) p.hp = heroMaxHp(h);
      this.near(p, ['fx', 'level', r1(p.x), r1(p.y), 0, p.id]);
      p.out.push(['toast', `Nível ${h.lv}! Vida e dano aumentaram`]);
    }
    if (h.lv >= MAX_LEVEL) h.xp = 0;
  }

  // ---------- eventos ----------
  private all(e: any[]) { for (const p of this.players.values()) p.out.push(e); }
  private near(o: Pt, e: any[]) { for (const p of this.players.values()) if (Math.abs(p.x - o.x) < VIEW_X && Math.abs(p.y - o.y) < VIEW_Y) p.out.push(e); }
  private fx(k: string, o: Pt, a = 0, id = 0) { this.near(o, ['fx', k, r1(o.x), r1(o.y), r1(a), id]); }

  // ---------- combate ----------
  private hurtEnemy(e: Enemy, dmg: number, from: Pt, push: number, by: number) {
    if (e.hp <= 0) return;
    const crit = this.rand() < 0.1, d = Math.max(1, Math.round(dmg * (0.9 + this.rand() * 0.2) * (crit ? 1.6 : 1)));
    e.hp -= d; e.flash = 0.12;
    const def = ENEMIES[e.type], a = Math.atan2(e.y - from.y, e.x - from.x), k = def.boss ? 0 : push;
    e.kx += Math.cos(a) * k; e.ky += Math.sin(a) * k;
    if (e.st === 'idle' || e.st === 'home') { e.st = 'chase'; e.target = by; }
    this.near(e, ['dmg', r1(e.x), r1(e.y - 12), d, crit ? 1 : 0]);
    if (e.hp <= 0) this.kill(e);
  }
  private kill(e: Enemy) {
    const def = ENEMIES[e.type];
    this.fx('die', e, ENEMY_IDS.indexOf(e.type));
    for (const p of this.players.values()) if (dist(p, e) < 420) this.giveXp(p, def.xp);
    this.drops.push({ id: this.nid++, k: 0, x: e.x, y: e.y, v: def.gold, ttl: 40 });
    if (this.rand() < (def.boss ? 1 : 0.16)) this.drops.push({ id: this.nid++, k: 1, x: e.x + 8, y: e.y + 4, v: 25, ttl: 40 });
    if (e.spot >= 0) this.spotT[e.spot] = def.boss ? 120 : 35;
    const q = this.quest, d = QUESTS[q.i];
    if (q.stage === 'active' && d.kind === 'kill' && d.target === e.type) this.progress();
    if (def.boss) { this.zones = []; this.all(['toast', `${def.name} foi derrotado!`]); for (const o of this.enemies) if (o.spot < 0) o.hp = 0; }
  }
  private progress() {
    const q = this.quest, d = QUESTS[q.i];
    if (++q.n >= d.count) { q.stage = 'return'; this.all(['quest', 'Objetivo concluído', `Volte e fale com ${NPCS[d.giver].name}`]); }
  }
  private hurtPlayer(p: Player, dmg: number) {
    if (p.down > 0 || p.dash > 0) return;
    const d = Math.max(1, Math.round(dmg * (1 - p.hero.armor * 0.05) * (0.9 + this.rand() * 0.2)));
    p.hp -= d; p.calm = 0;
    this.near(p, ['dmg', r1(p.x), r1(p.y - 14), d, 2, p.id]);
    if (p.hp > 0) return;
    p.hp = 0; p.revive = 0; p.dash = 0;
    const help = [...this.players.values()].some(o => o !== p && o.down <= 0);
    p.down = help ? 20 : 4;
    this.all(['toast', help ? `${p.hero.name} caiu! Fique perto e segure E para levantar` : 'O grupo caiu. Voltando à última fogueira']);
    if (!help) for (const o of this.players.values()) if (o.down > 0) o.down = Math.min(o.down, 4);
  }
  private shoot(k: ProjKind, o: Pt, a: number, speed: number, dmg: number, foe: boolean, owner: number, pierce = false, ttl = 1) {
    this.projs.push({ id: this.nid++, k, x: o.x + Math.cos(a) * 8, y: o.y + Math.sin(a) * 8, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, ttl, dmg, foe, pierce, hit: new Set(), owner });
  }
  private slash(p: Player, r: number, half: number, dmg: number, push: number) {
    for (const e of [...this.enemies]) {
      const d = dist(p, e), s = ENEMIES[e.type].size;
      if (d < r + s && (d < 10 + s || angDiff(Math.atan2(e.y - p.y, e.x - p.x), p.aim) < half)) this.hurtEnemy(e, dmg, p, push, p.id);
    }
  }

  private playerInput(p: Player, i: Input) {
    p.seq = i.s;
    if (p.down > 0) return;
    const c = CLASSES[p.hero.cls], dmg = heroDmg(p.hero), was = p.dash;
    p.aim = i.a; p.moving = Math.hypot(i.x, i.y) > 0.1;
    stepMove(this.world, p, i, c.speed);
    if (was <= 0 && p.dash > 0) this.fx('dash', p, 0, p.id);
    if (i.b & BTN.attack && p.atk <= 0) {
      p.atk = c.atkCd;
      this.fx('swing', p, p.aim, p.id);
      if (c.melee) this.slash(p, c.range, 1.05, dmg, 90);
      else this.shoot(p.hero.cls === 'mago' ? 'orb' : 'arrow', p, p.aim, p.hero.cls === 'mago' ? 220 : 310, dmg, false, p.id, false, p.hero.cls === 'mago' ? 0.85 : 0.75);
    }
    if (i.b & BTN.skill && p.skill <= 0) {
      p.skill = c.skillCd;
      this.fx('skill', p, CLASS_IDS.indexOf(p.hero.cls), p.id);
      if (p.hero.cls === 'guerreiro') this.slash(p, 50, 4, dmg * 2, 230);
      else if (p.hero.cls === 'arqueiro') for (let k = -2; k <= 2; k++) this.shoot('arrow', p, p.aim + k * 0.16, 310, dmg * 1.3, false, p.id, true, 0.75);
      else if (p.hero.cls === 'mago') this.shoot('fire', p, p.aim, 190, dmg * 2.6, false, p.id, false, 1);
      else {
        this.slash(p, 60, 4, dmg * 1.3, 120);
        for (const o of this.players.values()) if (o.down <= 0 && dist(o, p) < 85) this.heal(o, heroMaxHp(o.hero) * 0.32);
      }
    }
    if (i.b & BTN.potion && p.potion <= 0 && p.hero.potions > 0 && p.hp < heroMaxHp(p.hero)) {
      p.hero.potions--; p.potion = 1; this.heal(p, heroMaxHp(p.hero) * 0.45);
    }
    const fallen = [...this.players.values()].find(o => o.down > 0 && dist(o, p) < 26);
    if (fallen) { if (i.b & BTN.hold) { fallen.revive += DT * 1.5; fallen.down = Math.max(fallen.down, 1); } }
    else if (i.b & BTN.use) this.use(p);
  }
  private heal(p: Player, n: number) {
    const v = Math.min(Math.round(n), heroMaxHp(p.hero) - p.hp);
    if (v <= 0) return;
    p.hp += v;
    this.near(p, ['dmg', r1(p.x), r1(p.y - 14), Math.round(v), 3]);
    this.fx('heal', p, 0, p.id);
  }
  private use(p: Player) {
    const o = interactAt(this.world, { quest: this.quest, chests: this.chests, herbs: this.herbs }, p.x, p.y);
    if (!o) return;
    if (o.k === 'npc') this.talk(p, o.id);
    else if (o.k === 'herb') { this.herbT[o.i] = 60; this.fx('herb', o); this.progress(); }
    else if (o.k === 'chest') {
      this.chests |= 1 << o.i;
      const gold = 50 + o.i * 25;
      for (const q of this.players.values()) { q.hero.gold += gold; q.hero.potions = Math.min(MAX_POTIONS, q.hero.potions + 1); }
      this.fx('chest', o);
      this.all(['toast', `Baú aberto: +${gold} de ouro e uma poção para cada um`]);
    } else if (o.k === 'door') {
      if (cryptOpen(this.quest)) this.warp(p, this.world.cryptExit.x, this.world.cryptExit.y - 20);
      else p.out.push(['toast', 'A porta está trancada. Falta uma chave de osso']);
    } else this.warp(p, this.world.cryptDoor.x, this.world.cryptDoor.y + 28);
  }
  private warp(p: Player, x: number, y: number) { p.x = x; p.y = y; p.dash = 0; p.out.push(['warp']); }

  // ---------- passo ----------
  step() {
    this.tick++;
    for (const p of this.players.values()) {
      // Um passo de movimento por tick, com folga para rajadas da rede: acelerar o relógio não acelera o herói.
      p.budget = Math.min(10, p.budget + 1);
      p.atk -= DT; p.skill -= DT; p.potion -= DT; p.calm += DT;
      if (!p.inbox.length) p.moving = p.calm > 0.3 ? false : p.moving;
      for (let n = p.inbox.length > 3 ? 2 : 1; n > 0 && p.inbox.length && p.budget >= 1; n--) { p.budget--; this.playerInput(p, p.inbox.shift()!); }
      this.playerTimers(p);
    }
    this.stepSpawns();
    for (const e of this.enemies) this.stepEnemy(e);
    this.enemies = this.enemies.filter(e => e.hp > 0);
    this.stepProjs();
    for (const z of this.zones) if ((z.t -= DT) <= 0) { this.fx('blast', z, z.r); for (const p of this.players.values()) if (dist(p, z) < z.r + 3) this.hurtPlayer(p, z.dmg); }
    this.zones = this.zones.filter(z => z.t > 0);
    this.stepDrops();
    for (let i = 0; i < this.herbT.length; i++) if (this.herbT[i] > 0) this.herbT[i] -= DT;
  }

  private playerTimers(p: Player) {
    const max = heroMaxHp(p.hero);
    if (p.down > 0) {
      p.moving = false;
      p.down -= DT; p.revive = Math.max(0, p.revive - DT * 0.5);
      if (p.revive >= 2) { p.down = 0; p.revive = 0; p.hp = Math.round(max * 0.45); p.calm = 0; this.fx('level', p, 0, p.id); this.all(['toast', `${p.hero.name} está de pé outra vez`]); }
      else if (p.down <= 0) {
        const f = this.world.fires[p.camp], lost = Math.floor(p.hero.gold * 0.1);
        p.down = 0; p.revive = 0; p.hp = max; p.hero.gold -= lost;
        this.warp(p, f.x, f.y + 18);
        p.out.push(['toast', lost ? `Você acordou na fogueira e perdeu ${lost} de ouro` : 'Você acordou na fogueira']);
      }
      return;
    }
    if (p.calm > 5 && p.hp < max) p.hp = Math.min(max, p.hp + max * 0.04 * DT);
    this.world.fires.forEach((f, i) => {
      if (dist(p, f) > 34) return;
      if (p.camp !== i) { p.camp = i; p.out.push(['toast', 'Fogueira acesa: você voltará para cá se cair']); }
      p.hp = Math.min(max, p.hp + max * 0.15 * DT);
    });
  }

  private spawn(type: EnemyId, x: number, y: number, spot: number): Enemy {
    const d = ENEMIES[type], n = Math.max(1, this.players.size), max = Math.round(d.hp * (1 + (n - 1) * (d.boss ? 0.8 : 0.45)));
    const e: Enemy = { id: this.nid++, type, spot, x, y, hp: max, max, home: { x, y }, st: 'idle', t: this.rand() * 2, cd: 0.4, aim: Math.PI / 2, target: 0, kx: 0, ky: 0, flash: 0, move: '', phase: 0, hit: new Set(), wx: x, wy: y, lonely: 0 };
    this.enemies.push(e);
    return e;
  }
  private bossReady(t: EnemyId) {
    const q = this.quest;
    if (t === 'grask') return q.stage === 'end' || (q.i === 2 && q.stage === 'active');
    if (t === 'malachar') return q.stage === 'end' || (q.i === 3 && q.stage === 'active');
    return true;
  }
  private stepSpawns() {
    if (this.tick % 10 !== 1) return;
    const alive = new Set(this.enemies.map(e => e.spot));
    this.world.spawns.forEach((s, i) => {
      if (alive.has(i)) return;
      this.spotT[i] -= DT * 10;
      if (this.spotT[i] > 0 || !this.bossReady(s.type)) return;
      if (this.tick > 1 && !ENEMIES[s.type].boss) for (const p of this.players.values()) if (dist(p, s) < 230) return;
      this.spawn(s.type, s.x, s.y, i);
    });
  }

  private stepEnemy(e: Enemy) {
    if (e.hp <= 0) return;
    const d = ENEMIES[e.type], w = this.world;
    let near: Player | null = null, nd = 1e9;
    for (const p of this.players.values()) if (p.down <= 0) { const k = dist(p, e); if (k < nd) { nd = k; near = p; } }
    if (nd > 650 && e.st === 'idle') return;
    e.flash -= DT; e.cd -= DT; e.t -= DT;
    if (Math.abs(e.kx) + Math.abs(e.ky) > 2) { walk(w, e, e.kx * DT, e.ky * DT, 4); e.kx *= 0.84; e.ky *= 0.84; }
    const go = (x: number, y: number, sp: number) => {
      const a = Math.atan2(y - e.y, x - e.x), ox = e.x, oy = e.y;
      e.aim = a;
      walk(w, e, Math.cos(a) * sp * DT, Math.sin(a) * sp * DT, 4);
      // travou em quina: contorna de lado
      if (Math.hypot(e.x - ox, e.y - oy) < sp * DT * 0.3) { const s = a + (e.id % 2 ? 1.4 : -1.4); walk(w, e, Math.cos(s) * sp * DT, Math.sin(s) * sp * DT, 4); }
    };
    // chefe sem ninguém por perto se recupera
    if (d.boss) {
      e.lonely = nd > 330 ? e.lonely + DT : 0;
      if (e.lonely > 4) { e.st = 'home'; e.hp = e.max; e.phase = 0; for (const o of this.enemies) if (o.spot < 0) o.hp = 0; }
    }
    if (e.st === 'idle') {
      if (near && nd < d.aggro) { e.st = 'chase'; e.target = near.id; this.fx('alert', e); return; }
      if (e.t <= 0) { e.t = 1.5 + this.rand() * 3; const a = this.rand() * 6.28, r = d.boss ? 0 : this.rand() * 40; e.wx = e.home.x + Math.cos(a) * r; e.wy = e.home.y + Math.sin(a) * r; }
      if (Math.hypot(e.wx - e.x, e.wy - e.y) > 4) go(e.wx, e.wy, d.speed * 0.35);
      return;
    }
    if (e.st === 'home') {
      go(e.home.x, e.home.y, d.speed * 1.4);
      e.hp = Math.min(e.max, e.hp + e.max * 0.3 * DT);
      if (dist(e, e.home) < 8 || e.t < -12) { e.x = e.home.x; e.y = e.home.y; e.st = 'idle'; e.t = 1; }
      return;
    }
    let p = this.players.get(e.target);
    if (!p || p.down > 0 || dist(p, e) > nd + 60) { p = near ?? undefined; e.target = p?.id ?? 0; }
    if (e.st === 'chase') {
      if (!p || dist(e, e.home) > (d.boss ? 420 : 300) || dist(p, e) > 280) { e.st = 'home'; e.t = 0; return; }
      const k = dist(p, e), a = Math.atan2(p.y - e.y, p.x - e.x);
      if (e.cd <= 0 && k < d.range + (d.boss ? 60 : 0) && (!d.ranged || this.sight(e, p))) { this.windup(e, p, a, k); return; }
      if (d.ranged && k < 70) go(e.x * 2 - p.x, e.y * 2 - p.y, d.speed);
      else if (k > (e.type === 'malachar' ? 110 : d.ranged ? d.range * 0.8 : 15)) go(p.x, p.y, d.speed);
      else if (d.ranged && !d.boss) { const s = a + ((this.tick >> 6) + e.id) % 2 * Math.PI - Math.PI / 2; walk(w, e, Math.cos(s) * d.speed * 0.6 * DT, Math.sin(s) * d.speed * 0.6 * DT, 4); }
      e.aim = a;
      // não se empilham
      for (const o of this.enemies) if (o !== e && Math.abs(o.x - e.x) < 11 && Math.abs(o.y - e.y) < 11) { const s = dist(o, e) || 1; walk(w, e, ((e.x - o.x) / s + 0.01) * 22 * DT, ((e.y - o.y) / s) * 22 * DT, 4); }
      return;
    }
    if (e.st === 'wind') { if (e.t <= 0) this.strike(e, p); return; }
    // act: investida em andamento
    const sp = e.move === 'charge' ? 250 : e.type === 'lobo' ? 210 : e.type === 'slime' ? 125 : 95;
    walk(w, e, Math.cos(e.aim) * sp * DT, Math.sin(e.aim) * sp * DT, 4);
    for (const q of this.players.values()) if (q.down <= 0 && !e.hit.has(q.id) && dist(q, e) < d.size + 9) { e.hit.add(q.id); this.hurtPlayer(q, d.dmg); }
    if (e.t <= 0) { e.st = 'chase'; e.cd = d.cd * (0.8 + this.rand() * 0.5); }
  }
  sight(a: Pt, b: Pt) {
    const n = Math.ceil(dist(a, b) / 3);
    for (let i = 1; i < n; i++) if (solidAt(this.world, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, true)) return false;
    return true;
  }
  private zone(x: number, y: number, r: number, t: number, dmg: number) { this.zones.push({ id: this.nid++, x, y, r, t, dur: t, dmg }); }

  private windup(e: Enemy, p: Player, a: number, k: number) {
    const d = ENEMIES[e.type];
    e.st = 'wind'; e.t = d.windup; e.aim = a; e.hit.clear(); e.move = 'hit';
    if (e.type === 'grask') {
      if (e.phase === 0 && e.hp < e.max * 0.5) {
        e.phase = 1; this.all(['toast', 'Grask chama reforços!']);
        for (const s of [-1, 1]) { const g = this.spawn('goblin', e.x + s * 26, e.y + 10, -1); g.st = 'chase'; g.target = p.id; }
      }
      e.move = k > 55 ? 'charge' : this.rand() < 0.5 ? 'slam' : 'hit';
      if (e.move === 'slam') { e.t = 0.95; this.zone(e.x, e.y, 46, 0.95, d.dmg * 1.4); }
    } else if (e.type === 'malachar') {
      const f = e.hp / e.max;
      if ((e.phase === 0 && f < 0.66) || (e.phase === 1 && f < 0.33)) {
        e.phase++; this.all(['toast', e.phase === 1 ? '“Levantem-se, meus servos!”' : '“Eu sou a noite sem fim!”']);
        for (const s of [-1, 1]) { const g = this.spawn('esqueleto', e.home.x + s * 80, e.home.y + 60, -1); g.st = 'chase'; g.target = p.id; }
        const spots = [[-90, 90], [90, 90], [0, 130]][Math.floor(this.rand() * 3)];
        this.fx('blink', e); e.x = e.home.x + spots[0]; e.y = e.home.y + spots[1]; this.fx('blink', e);
      }
      const r = this.rand();
      e.move = r < 0.35 ? 'ring' : r < 0.7 ? 'fan' : 'graves';
      if (e.move === 'graves') { e.t = 0.5; for (const q of this.players.values()) if (q.down <= 0 && dist(q, e) < 320) for (let i = 0; i < 1 + e.phase; i++) this.zone(q.x + (i ? (this.rand() - 0.5) * 90 : 0), q.y + (i ? (this.rand() - 0.5) * 90 : 0), 26, 0.95 + i * 0.25, d.dmg * 1.2); }
    }
  }
  private strike(e: Enemy, p?: Player) {
    const d = ENEMIES[e.type], done = () => { e.st = 'chase'; e.cd = d.cd * (0.8 + this.rand() * 0.5); };
    if (e.type === 'malachar') {
      const o = { x: e.x, y: e.y - 6 };
      if (e.move === 'ring') { const n = 10 + e.phase * 3, s = this.rand(); for (let i = 0; i < n; i++) this.shoot('bolt', o, s + (i / n) * Math.PI * 2, 95, d.dmg, true, e.id, false, 2.6); }
      else if (e.move === 'fan') { const a = p ? Math.atan2(p.y - o.y, p.x - o.x) : e.aim; for (let i = -1 - e.phase; i <= 1 + e.phase; i++) this.shoot('bolt', o, a + i * 0.2, 135, d.dmg, true, e.id, false, 2.2); }
      this.fx('cast', e); done(); return;
    }
    if (d.ranged) {
      this.shoot(e.type === 'espectro' ? 'bolt' : 'spear', e, p ? Math.atan2(p.y - e.y, p.x - e.x) : e.aim, e.type === 'espectro' ? 120 : 175, d.dmg, true, e.id, false, 1.6);
      this.fx('throw', e); done(); return;
    }
    if (e.move === 'slam') { done(); return; }
    e.st = 'act'; e.t = e.move === 'charge' ? 0.55 : e.type === 'slime' ? 0.32 : 0.2;
    this.fx('bite', e, e.aim);
  }

  private stepProjs() {
    for (const b of this.projs) {
      b.ttl -= DT; b.x += b.vx * DT; b.y += b.vy * DT;
      let end = b.ttl <= 0 || solidAt(this.world, b.x, b.y, true);
      if (b.foe) { for (const p of this.players.values()) if (!end && p.down <= 0 && Math.hypot(p.x - b.x, p.y - 5 - b.y) < 9) { if (p.dash > 0) continue; this.hurtPlayer(p, b.dmg); end = true; } }
      else for (const e of [...this.enemies]) {
        if (end || e.hp <= 0 || b.hit.has(e.id) || Math.hypot(e.x - b.x, e.y - 5 - b.y) > ENEMIES[e.type].size + 6) continue;
        b.hit.add(e.id);
        if (b.k !== 'fire') this.hurtEnemy(e, b.dmg, { x: b.x - b.vx, y: b.y - b.vy }, 60, b.owner);
        if (!b.pierce) end = true;
      }
      if (!end) continue;
      b.ttl = 0;
      if (b.k === 'fire') { this.fx('boom', b, 46); for (const e of [...this.enemies]) if (dist(e, b) < 46 + ENEMIES[e.type].size) this.hurtEnemy(e, b.dmg, b, 170, b.owner); }
      else this.fx('spark', b, PROJ.indexOf(b.k));
    }
    this.projs = this.projs.filter(b => b.ttl > 0);
  }
  private stepDrops() {
    for (const o of this.drops) {
      o.ttl -= DT;
      for (const p of this.players.values()) {
        const k = dist(p, o);
        if (p.down > 0 || k > 44 || o.ttl <= 0) continue;
        if (o.k === 1 && p.hp >= heroMaxHp(p.hero)) continue;
        if (k > 9) { o.x += ((p.x - o.x) / k) * 130 * DT; o.y += ((p.y - o.y) / k) * 130 * DT; continue; }
        o.ttl = 0;
        if (o.k === 0) { for (const q of this.players.values()) q.hero.gold += o.v; this.near(p, ['dmg', r1(p.x), r1(p.y - 18), o.v, 4]); p.out.push(['sfx', 'coin']); }
        else this.heal(p, heroMaxHp(p.hero) * (o.v / 100));
      }
    }
    this.drops = this.drops.filter(o => o.ttl > 0);
  }

  // ---------- rede ----------
  snapshot(id: number): Snapshot | null {
    const m = this.players.get(id);
    if (!m) return null;
    const see = (o: Pt) => Math.abs(o.x - m.x) < VIEW_X && Math.abs(o.y - m.y) < VIEW_Y;
    const ev = m.out, to = this.target(m); m.out = [];
    return {
      t: 's', k: this.tick, q: m.seq,
      me: { id: m.id, x: m.x, y: m.y, dash: m.dash, dcd: m.dcd, dx: m.dx, dy: m.dy, hp: Math.ceil(m.hp), max: heroMaxHp(m.hero), down: r1(Math.max(0, m.down)), skill: r1(Math.max(0, m.skill)), hero: m.hero },
      p: [...this.players.values()].map(p => [p.id, r1(p.x), r1(p.y), r1(p.aim), Math.ceil(p.hp), heroMaxHp(p.hero), (p.moving ? 1 : 0) | (p.down > 0 ? 2 : 0) | (p.dash > 0 ? 4 : 0), CLASS_IDS.indexOf(p.hero.cls), p.hero.name, p.hero.lv, r1(p.revive / 2)]),
      e: this.enemies.filter(see).map(e => [e.id, ENEMY_IDS.indexOf(e.type), r1(e.x), r1(e.y), Math.round((e.hp / e.max) * 100), e.st === 'idle' ? 0 : e.st === 'wind' ? 2 : e.st === 'act' ? 3 : 1, r1(e.aim), e.flash > 0 ? 1 : 0]),
      r: this.projs.filter(see).map(b => [b.id, PROJ.indexOf(b.k), r1(b.x), r1(b.y), Math.round(Math.atan2(b.vy, b.vx) * 100) / 100]),
      z: this.zones.filter(see).map(z => [z.id, r1(z.x), r1(z.y), z.r, Math.round((1 - z.t / z.dur) * 100) / 100]),
      d: this.drops.filter(see).map(o => [o.id, o.k, r1(o.x), r1(o.y)]),
      w: [this.quest.i, this.quest.stage, this.quest.n, this.chests, this.herbs, to ? Math.round(to.x) : -1, to ? Math.round(to.y) : -1],
      ev,
    };
  }
}

export interface Snapshot {
  t: 's'; k: number; q: number;
  me: MoveState & { id: number; hp: number; max: number; down: number; skill: number; hero: Hero };
  p: [number, number, number, number, number, number, number, number, string, number, number][];
  e: number[][]; r: number[][]; z: number[][]; d: number[][];
  w: [number, Quest['stage'], number, number, number, number, number]; ev: any[][];
}

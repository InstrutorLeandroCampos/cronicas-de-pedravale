// Bot que joga de verdade: só usa comandos de jogador (andar, atacar, falar). Serve para provar que a história é completável.
import { CLASSES, ENEMIES, heroMaxHp, gearCost } from '../src/sim/data';
import { BTN, Sim, cryptOpen, type Player } from '../src/sim/sim';
import { W, at, inCrypt, type Pt } from '../src/sim/world';

const fields = new Map<number, Int32Array>(); // o mapa é fixo: uma busca por destino basta
function path(sim: Sim, from: Pt, to: Pt): Pt {
  const t = (p: Pt) => at(Math.floor(p.x / 16), Math.floor(p.y / 16)), goal = t(to), start = t(from), s = sim.world.solid;
  let prev = fields.get(goal);
  if (!prev) {
    prev = new Int32Array(s.length).fill(-1); prev[goal] = goal;
    const queue = [goal];
    for (let i = 0; i < queue.length; i++) for (const d of [1, -1, W, -W]) {
      const n = queue[i] + d;
      if (prev[n] < 0 && !s[n]) { prev[n] = queue[i]; queue.push(n); }
    }
    fields.set(goal, prev);
  }
  if (prev[start] < 0 || start === goal) return to;
  const n = prev[start];
  return { x: (n % W) * 16 + 8, y: Math.floor(n / W) * 16 + 8 };
}

export class Bot {
  seq = 0; deaths = 0; private key = ''; private idle = 0; private wasDown = false;
  constructor(public sim: Sim, public p: Player, public leader?: Player) {}
  think() {
    const { sim, p } = this, w = sim.world, q = sim.quest;
    if (p.down > 0 !== this.wasDown) { this.wasDown = p.down > 0; if (this.wasDown) this.deaths++; }
    let b = 0, x = 0, y = 0, a = p.aim;
    const d = (o: Pt) => Math.hypot(o.x - p.x, o.y - p.y);
    const go = (o: Pt) => { const n = path(sim, p, o), l = Math.hypot(n.x - p.x, n.y - p.y) || 1; if (l > 1) { x = (n.x - p.x) / l; y = (n.y - p.y) / l; } };
    if (p.hp < heroMaxHp(p.hero) * 0.4) b |= BTN.potion;
    const fallen = [...sim.players.values()].find(o => o !== p && o.down > 0 && d(o) < 200);
    const foe = sim.enemies.filter(e => d(e) < 150 && e.st !== 'home' && (d(e) < 40 || sim.sight(p, e))).sort((m, n) => d(m) - d(n))[0];
    const danger = sim.zones.find(z => d(z) < z.r + 10);
    const c = CLASSES[p.hero.cls];
    if (danger) { const l = d(danger) || 1; x = (p.x - danger.x) / l || 1; y = (p.y - danger.y) / l; b |= BTN.dash; }
    else if (fallen) { go(fallen); if (d(fallen) < 20) { x = y = 0; } b |= BTN.hold; }
    else if (foe) {
      a = Math.atan2(foe.y - (c.melee ? 0 : 5) - p.y, foe.x - p.x);
      const reach = c.melee ? c.range - 6 : 95;
      if (d(foe) > reach || !sim.sight(p, foe)) go(foe); else if (!c.melee && d(foe) < 60) { x = -Math.cos(a); y = -Math.sin(a); }
      if (d(foe) < (c.melee ? c.range + ENEMIES[foe.type].size : 140)) b |= BTN.attack | BTN.skill;
      if (foe.st === 'wind' && d(foe) < 45 && foe.t < 0.12) { b |= BTN.dash; x = -Math.sin(a); y = Math.cos(a); }
    } else if (this.leader && inCrypt(this.leader.x) === inCrypt(p.x)) { if (d(this.leader) > 30) go(this.leader); }
    else {
      const smith = w.npcs.find(n => n.id === 'duna')!, healer = w.npcs.find(n => n.id === 'nilo')!;
      const canGear = p.hero.gold >= gearCost(Math.min(p.hero.weapon, p.hero.armor)) && !inCrypt(p.x) && p.hero.armor < 8;
      const t = canGear ? smith : p.hero.potions < 3 && p.hero.gold >= 15 && !inCrypt(p.x) ? healer : sim.target(p);
      if (t) {
        go(t === w.cryptDoor ? { x: t.x, y: t.y + 18 } : t);
        if (d(t) < 24 && sim.tick % 6 === 0) {
          if (t === smith) sim.act(p.id, 'duna', p.hero.weapon <= p.hero.armor ? 'weapon' : 'armor');
          else if (t === healer && p.hero.potions < 9 && p.hero.gold >= 15) sim.act(p.id, 'nilo', 'potion');
          b |= BTN.use; sim.act(p.id, sim.quest.i === 1 ? 'nilo' : 'brisa', sim.quest.stage === 'offer' ? 'accept' : 'finish');
        }
      }
    }
    // empacou: anda ao acaso por um instante
    const k = `${sim.quest.i}${sim.quest.stage}${sim.quest.n}${p.hero.xp}`;
    if (k !== this.key) { this.key = k; this.idle = 0; }
    if (++this.idle > 900 && this.idle % 400 < 60) { const r = Math.floor(this.idle / 400) * 2.4; x = Math.cos(r); y = Math.sin(r); }
    if (inCrypt(p.x) && !cryptOpen(q)) throw new Error('entrou na cripta trancada');
    sim.input(p.id, [{ s: ++this.seq, x, y, a, b }]);
  }
}

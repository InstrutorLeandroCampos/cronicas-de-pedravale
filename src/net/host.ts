import { DT, MAX_PLAYERS, PROTOCOL, cleanText, sanitizeHero } from '../sim/data';
import { Sim, type WorldSave } from '../sim/sim';
import type { Link } from './link';
import { startClock } from './clock';

interface Guest { link: Link; id: number; seen: number; chatAt: number }

/** Dono da partida: roda a simulação e responde a cada cliente, inclusive ao jogador local. */
export class Host {
  readonly sim: Sim;
  paused = false;
  private guests = new Set<Guest>();
  private acc = 0; private last = performance.now(); private stopClock: () => void;

  constructor(save: WorldSave, private onSave: (w: WorldSave) => void) {
    this.sim = new Sim(save, (Math.random() * 2 ** 31) | 0);
    this.stopClock = startClock(() => this.pump(), 1000 / 60);
  }
  get count() { return this.guests.size; }

  accept(link: Link, local = false) {
    const g: Guest = { link, id: 0, seen: performance.now(), chatAt: 0 };
    const refuse = (why: string) => { link.send({ t: 'no', why }); setTimeout(() => link.close(), 500); };
    this.guests.add(g);
    link.onClose = () => this.drop(g);
    link.onMessage = m => {
      if (!m || typeof m !== 'object') return;
      g.seen = performance.now();
      if (m.t === 'hi' && !g.id) {
        if (m.v !== PROTOCOL) return refuse('As versões do jogo são diferentes. Recarreguem a página, os dois.');
        if (this.sim.players.size >= MAX_PLAYERS) return refuse('A sala está cheia.');
        g.id = this.sim.addPlayer(sanitizeHero(m.hero)).id;
        link.send({ t: 'ok', id: g.id });
      } else if (!g.id) return;
      else if (m.t === 'i') this.sim.input(g.id, m.l);
      else if (m.t === 'act') this.sim.act(g.id, String(m.npc), String(m.a));
      else if (m.t === 'say' && g.seen - g.chatAt > 300) { g.chatAt = g.seen; this.sim.chat(g.id, cleanText(m.m, 120)); }
    };
    if (local) g.seen = Infinity;
  }
  private drop(g: Guest) {
    if (!this.guests.delete(g)) return;
    if (g.id) this.sim.removePlayer(g.id);
  }
  private pump() {
    const now = performance.now();
    this.acc = Math.min(0.5, this.acc + (now - this.last) / 1000);
    this.last = now;
    if (this.paused && this.guests.size <= 1) { this.acc = 0; return; }
    while (this.acc >= DT) {
      this.acc -= DT;
      this.sim.step();
      if (this.sim.tick % 2 === 0) for (const g of [...this.guests]) if (g.id) { const s = this.sim.snapshot(g.id); if (s) g.link.send(s); }
      if (this.sim.tick % 150 === 0) this.onSave(this.sim.save());
    }
    for (const g of [...this.guests]) if (now - g.seen > 12000) { g.link.close(); this.drop(g); }
  }
  stop() {
    this.onSave(this.sim.save());
    this.stopClock();
    for (const g of this.guests) g.link.close();
    this.guests.clear();
  }
}

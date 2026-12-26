import { CLASSES, DT, PROTOCOL, type Hero } from '../sim/data';
import { BTN, stepMove, type Input, type MoveState, type Snapshot } from '../sim/sim';
import type { World } from '../sim/world';
import type { Link } from './link';

export interface View { a: Snapshot; b: Snapshot; f: number }

/** Lado do jogador: prediz o próprio movimento na hora e interpola o resto do mundo ~100 ms atrás. */
export class Client {
  id = 0; snap: Snapshot | null = null;
  pos: MoveState = { x: 0, y: 0, dash: 0, dcd: 0, dx: 0, dy: 1 }; prev = { x: 0, y: 0 };
  atk = 0; frac = 0;
  onEvent: (e: any[]) => void = () => {};
  onEnd: (why: string) => void = () => {};
  onReady: () => void = () => {};
  private pending: Input[] = []; private seq = 0; private snaps: Snapshot[] = []; private rt = 0; private acc = 0; private ended = false;
  private heard = performance.now();

  constructor(private link: Link, private world: World, hero: Hero) {
    link.onMessage = m => this.recv(m);
    link.onClose = () => this.end('A conexão com o anfitrião caiu. Seu herói está salvo.');
    link.send({ t: 'hi', v: PROTOCOL, hero });
  }
  private end(why: string) { if (!this.ended) { this.ended = true; this.onEnd(why); } }

  private recv(m: any) {
    this.heard = performance.now();
    if (m?.t === 'ok') this.id = m.id;
    else if (m?.t === 'no') this.end(String(m.why).slice(0, 200));
    else if (m?.t === 's') {
      for (const e of m.ev) this.onEvent(e);
      if (this.snap && m.k <= this.snap.k) return; // chegou fora de ordem
      const first = !this.snap, s: Snapshot = m, bx = this.pos.x, by = this.pos.y;
      this.snap = s; this.snaps.push(s);
      if (this.snaps.length > 30) this.snaps.shift();
      // reconciliação: parte do estado do host e reaplica o que ele ainda não viu
      this.pending = this.pending.filter(i => i.s > s.q);
      const { x, y, dash, dcd, dx, dy } = s.me;
      this.pos = { x, y, dash, dcd, dx, dy };
      if (s.me.down <= 0) for (const i of this.pending) stepMove(this.world, this.pos, i, CLASSES[s.me.hero.cls].speed);
      const ex = this.pos.x - bx, ey = this.pos.y - by;
      if (first || Math.hypot(ex, ey) > 60) { this.prev = { x: this.pos.x, y: this.pos.y }; this.err = { x: 0, y: 0 }; }
      else { this.prev.x += ex; this.prev.y += ey; this.err.x -= ex; this.err.y -= ey; }
      if (first) { this.id ||= s.me.id; this.rt = s.k - 3; this.onReady(); }
    }
  }
  private err = { x: 0, y: 0 };

  /** Chamado por um relógio que não congela; `read` lê teclado, mouse ou toque. */
  tick(dt: number, read: () => Omit<Input, 's'>) {
    if (performance.now() - this.heard > 12000) this.end('O anfitrião parou de responder. Seu herói está salvo.');
    if (!this.snap || this.ended) return;
    this.acc = Math.min(0.3, this.acc + dt);
    const batch: Input[] = [];
    while (this.acc >= DT) {
      this.acc -= DT;
      const r1 = (n: number) => Math.round(n * 1000) / 1000, v = read();
      const i: Input = { s: ++this.seq, x: r1(v.x), y: r1(v.y), a: r1(v.a), b: v.b };
      this.prev = { x: this.pos.x, y: this.pos.y };
      this.atk -= DT;
      if (this.snap.me.down <= 0) {
        stepMove(this.world, this.pos, i, CLASSES[this.snap.me.hero.cls].speed);
        // golpe aparece na hora; o dano é confirmado pelo host
        if (i.b & BTN.attack && this.atk <= 0) { this.atk = CLASSES[this.snap.me.hero.cls].atkCd; this.onEvent(['fx', 'swing', this.pos.x, this.pos.y, i.a, -1]); }
      }
      this.pending.push(i); batch.push(i);
      if (this.pending.length > 90) this.pending.shift();
    }
    if (batch.length) this.link.send({ t: 'i', l: batch });
    this.frac = this.acc / DT;
  }
  /** Posição suavizada do próprio herói. */
  self(dt: number) {
    const k = Math.exp(-dt * 12);
    this.err.x *= k; this.err.y *= k;
    return { x: this.prev.x + (this.pos.x - this.prev.x) * this.frac + this.err.x, y: this.prev.y + (this.pos.y - this.prev.y) * this.frac + this.err.y };
  }
  view(dt: number): View | null {
    if (!this.snap) return null;
    const want = this.snap.k - 3;
    this.rt += dt * 30;
    const off = want - this.rt;
    if (Math.abs(off) > 12) this.rt = want; else this.rt += off * Math.min(1, dt * 3);
    const l = this.snaps;
    for (let i = l.length - 1; i > 0; i--) if (l[i - 1].k <= this.rt) return { a: l[i - 1], b: l[i], f: Math.min(1, (this.rt - l[i - 1].k) / (l[i].k - l[i - 1].k)) };
    return { a: l[0], b: l[0], f: 1 };
  }
  act(npc: string, a: string) { this.link.send({ t: 'act', npc, a }); }
  say(m: string) { this.link.send({ t: 'say', m }); }
  leave() { this.ended = true; this.link.close(); }
}

import { expect, it } from 'vitest';
import { QUESTS, newHero, type ClassId } from '../src/sim/data';
import { Sim, newWorldSave } from '../src/sim/sim';
import { Bot } from './bot';

/** Joga a campanha inteira com bots. Um arquivo por grupo, para rodarem em paralelo. */
export const story = (...party: ClassId[]) => it(`campanha: ${party.join(' + ')}`, () => {
  const sim = new Sim(newWorldSave(), Number(process.env.SEED ?? 7)), ps = party.map((c, i) => sim.addPlayer(newHero('Bot' + i, c)));
  const bots = ps.map((p, i) => new Bot(sim, p, i ? ps[0] : undefined));
  let maxSnap = 0, last = '', since = 0;
  const log: string[] = [];
  for (let t = 0; sim.quest.stage !== 'end'; t++) {
    for (const b of bots) b.think();
    sim.step();
    if (t % 2) for (const p of ps) { const s = sim.snapshot(p.id); if (t % 10 === 1) maxSnap = Math.max(maxSnap, JSON.stringify(s).length); }
    const k = `${sim.quest.i}${sim.quest.stage}${sim.quest.n}`;
    if (k !== last) { last = k; since = t; log.push(`${(t / 1800).toFixed(1)}min ${QUESTS[sim.quest.i].title}/${sim.quest.stage} ${sim.quest.n} nv${ps[0].hero.lv}`); }
    if (t - since > 1800 * 12) throw new Error(`parado há 12 min de jogo em (${ps[0].x / 16 | 0},${ps[0].y / 16 | 0}) mortes ${bots.map(b => b.deaths)}\n${log.join('\n')}`);
  }
  console.log(party.join('+'), '| mortes', bots.map(b => b.deaths).join(','), '| snapshot máx', maxSnap, 'B\n  ' + log.filter(l => / 0 nv|end/.test(l)).join('\n  '));
  expect(maxSnap).toBeLessThan(16000);
});

import { describe, expect, it } from 'vitest';
import { CLASSES, newHero, sanitizeHero } from '../src/sim/data';
import { BTN, Sim, newWorldSave, sanitizeWorldSave } from '../src/sim/sim';
import { at, makeWorld } from '../src/sim/world';

describe('mundo', () => {
  const w = makeWorld();
  it('é determinístico', () => expect(makeWorld()).toEqual(w));
  it('tudo que importa é alcançável a pé', () => {
    const near = (p: { x: number; y: number }) => { const x = Math.floor(p.x / 16), y = Math.floor(p.y / 16); return [0, 1, -1].some(i => [0, 1, -1].some(j => w.reach[at(x + i, y + j)])); };
    for (const [k, list] of Object.entries({ npcs: w.npcs, fires: w.fires, chests: w.chests, herbs: w.herbs, spawns: w.spawns, portas: [w.cryptDoor, w.cryptExit] }))
      list.forEach((p, i) => expect(near(p), `${k}[${i}]`).toBe(true));
    for (const p of [...w.npcs, ...w.fires, ...w.chests]) expect(w.solid[at(Math.floor(p.x / 16), Math.floor(p.y / 16))]).toBe(0);
    expect(w.herbs.length).toBe(10);
    expect(w.spawns.length).toBeGreaterThan(60);
  });
});

describe('confiança zero no convidado', () => {
  it('limita heróis adulterados', () => {
    const h = sanitizeHero({ name: 'a\u0000\u202e<b>muito comprido mesmo', cls: '__proto__', lv: 999, gold: 1e99, weapon: 'x', potions: -4 });
    expect(h).toMatchObject({ cls: 'guerreiro', lv: 15, gold: 99999, weapon: 0, potions: 0 });
    expect(h.name.length).toBeLessThanOrEqual(14);
    expect(h.name).not.toMatch(/[\u0000\u202e]/);
  });
  it('recupera saves corrompidos', () => { expect(sanitizeWorldSave({ quest: { i: 'x' } })).toEqual(newWorldSave()); expect(sanitizeWorldSave(null)).toEqual(newWorldSave()); });
  it('enviar comandos em excesso não acelera o herói', () => {
    const sim = new Sim(), p = sim.addPlayer(newHero('A', 'guerreiro')), x0 = p.x;
    let s = 0;
    for (let t = 0; t < 60; t++) { sim.input(p.id, Array.from({ length: 10 }, () => ({ s: ++s, x: 50, y: 0, a: 0, b: 0 }))); sim.step(); }
    expect(p.x - x0).toBeLessThan((CLASSES.guerreiro.speed * 2) * 1.2);
  });
  it('ignora lixo e ações à distância', () => {
    const sim = new Sim(), p = sim.addPlayer({ ...newHero('A', 'mago'), gold: 500 });
    sim.input(p.id, 'x'); sim.input(p.id, [null, { s: NaN }, { s: 1, x: Infinity, y: 0, a: 0, b: 1 }]);
    sim.act(p.id, 'duna', 'weapon'); sim.step();
    expect(p.hero.weapon).toBe(0); expect(p.seq).toBe(0);
  });
});

describe('co-op', () => {
  it('aliado levanta quem caiu', () => {
    const sim = new Sim(), a = sim.addPlayer(newHero('A', 'guerreiro')), b = sim.addPlayer(newHero('B', 'clerigo'));
    (sim as any).hurtPlayer(a, 9999);
    expect(a.down).toBeGreaterThan(10);
    for (let s = 1; s < 80; s++) { sim.input(b.id, [{ s, x: 0, y: 0, a: 0, b: BTN.hold }]); sim.step(); }
    expect(a.down).toBe(0); expect(a.hp).toBeGreaterThan(0);
  });
  it('se todos caem, voltam à fogueira', () => {
    const sim = new Sim(), a = sim.addPlayer(newHero('A', 'guerreiro')), b = sim.addPlayer(newHero('B', 'mago'));
    (sim as any).hurtPlayer(a, 9999); (sim as any).hurtPlayer(b, 9999);
    for (let i = 0; i < 150; i++) sim.step();
    expect([a.down, b.down]).toEqual([0, 0]);
  });
});

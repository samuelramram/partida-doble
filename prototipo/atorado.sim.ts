// Busca partidas que ya no puedan terminar.
import { expect, it } from 'vitest';
import * as G from './game';
import { play } from './bots.sim';
for (const r of ['cuidadoso', 'normal', 'forzado', 'atento'] as const) it(`nadie se atora (${r})`, () => {
  for (let i = 0; i < 100; i++) {
    const g = play(i, i % 2 ? 'pago' : 'credito', 'crecer', r);
    if (!g.done) expect.fail(JSON.stringify({ i, tick: g.tick, money: g.money, ops: g.ops, crew: [...G.crew(g).on], orders: g.orders.filter((o) => !o.doneAt).map((o) => [o.caja, o.shipped, o.lotes]), m: g.machines.map((m) => [m.id, m.kind, m.x, m.y, m.in.length, !!m.cur, m.out.map((l) => l.c)]), b: g.belts.map((b) => [b.from, b.to, b.path.length, b.lots.length]) }));
  }
});

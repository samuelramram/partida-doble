// Bots del tower defense: npx vitest run --config prototipo-torres/vitest.config.ts
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import * as G from './game';

type Plan = 'nada' | 'soloImpresoras' | 'parejo' | 'pocasFuertes' | 'muchasBaratas' | 'sinContador' | 'sinApoyo';
const RUNS = Number(process.env.RUNS ?? 15);
const JOB: Record<string, G.Kind> = { I: 'impresora', B: 'barnizadora', S: 'suajadora', P: 'pegadora', C: 'contador' };

/** Mejor celda libre: la que más camino cubre en el tramo que le toca (imprimir al principio, pegar al final). */
function spot(g: G.Game, k: G.Kind): [number, number] | null {
  const L = G.pathLen(g.map), at = { impresora: 0.2, barnizadora: 0.38, suajadora: 0.5, pegadora: 0.75, contador: 0.25, cafetera: 0.5, freno: 0.5 }[k];
  let best: [number, number] | null = null, bs = 0;
  for (let x = 0; x < G.W; x++) for (let y = 0; y < G.H; y++) {
    if (!G.free(g, x, y)) continue;
    let s = 0;
    if (k === 'cafetera') s = g.towers.filter((t) => G.KINDS[t.kind].job && Math.hypot(t.x - x, t.y - y) <= 1.6).length;
    else for (let d = 0; d <= L; d++) { const [a, b] = G.posAt(g.map, d); if (Math.hypot(a - x, b - y) <= G.KINDS[k].range) s += Math.max(0.05, 1 - Math.abs(d / L - at) * 2.6); }
    if (s > bs) { bs = s; best = [x, y]; }
  }
  return best;
}
export function play(seed: number, plan: Plan): G.Game {
  const g = G.newGame(seed);
  const rich: G.Mejora[] = ['remate', 'extension', 'propina', 'cola', 'tinta', 'filo', 'banda', 'union', 'disculpa', 'caja'];
  const cap = (j: G.Job) => g.towers.filter((t) => G.KINDS[t.kind].job === j).reduce((a, t) => { const s = G.statsOf(g, t); return a + (s.power / s.every) * (s.splash ? 1.6 : 1) * s.targets ** 0.6; }, 0);
  const shop = () => {
    for (let n = 0; n < 12; n++) {
      if (plan === 'nada') return;
      if (plan === 'soloImpresoras') { const p = spot(g, 'impresora'); if (g.money < G.priceOf(g, 'impresora') || !p) return; G.build(g, 'impresora', ...p); continue; }
      // cuánto pide el día de cada trabajo contra lo que hay
      const need: Record<string, number> = {};
      for (const [t, c] of G.plan(g.day)) for (const [j, w] of G.TIPOS[t].needs) need[j] = (need[j] ?? 0) + w * c * G.TIPOS[t].speed * G.hard(g.day);
      if (plan === 'sinContador') delete need.C;
      const js = Object.keys(need).filter((j) => G.unlocked(g, JOB[j])).sort((a, b) => need[b] / (cap(b as G.Job) + 0.02) - need[a] / (cap(a as G.Job) + 0.02));
      const k = JOB[js[0]];
      if (plan !== 'sinApoyo' && g.towers.length >= 6 && g.money >= G.priceOf(g, 'cafetera')) {
        const sup = (['freno', 'cafetera'] as G.Kind[]).find((s) => g.towers.filter((t) => t.kind === s).length < Math.floor(g.towers.length / 8) + (s === 'freno' ? 1 : 0));
        const p = sup && spot(g, sup); if (sup && p) { G.build(g, sup, ...p); continue; }
      }
      const mine = g.towers.filter((t) => t.kind === k && t.lvl < 3).sort((a, b) => b.lvl - a.lvl)[0];
      const count = g.towers.filter((t) => t.kind === k).length;
      const up = mine && (plan === 'pocasFuertes' ? count >= 1 : plan === 'muchasBaratas' ? false : count >= 2);
      if (up) { if (g.money < G.upCost(g, mine)) return; G.upgrade(g, mine.id, seed % 2 ? 'a' : 'b'); continue; }
      const p = spot(g, k); if (!p || g.money < G.priceOf(g, k)) return; G.build(g, k, ...p);
    }
  };
  for (let i = 0; i < 400000 && !g.over; i++) {
    if (g.oferta) G.takeMejora(g, [...g.oferta].sort((a, b) => rich.indexOf(a) - rich.indexOf(b))[0]);
    if (!g.running) { shop(); G.startDay(g); }
    if (i % 100 === 0) shop();
    G.step(g);
  }
  return g;
}
it('estrategias', () => {
  const rows = (['nada', 'soloImpresoras', 'parejo', 'pocasFuertes', 'muchasBaratas', 'sinContador', 'sinApoyo'] as Plan[]).map((p) => {
    const gs = Array.from({ length: RUNS }, (_, i) => play(i, p));
    const avg = (f: (g: G.Game) => number) => Math.round((gs.reduce((a, g) => a + f(g), 0) / RUNS) * 10) / 10;
    return { plan: p, gana: gs.filter((g) => g.over === 'gano').length + '/' + RUNS, porNave: [0, 1, 2].map((m) => gs.filter((g) => g.map === m && g.over === 'gano').length).join('/'), dia: avg((g) => g.day), rep: avg((g) => g.rep), maq: avg((g) => g.towers.length), dinero: avg((g) => g.money), min: avg((g) => g.tick / 20 / 60),
      falla: JSON.stringify(gs.reduce((a, g) => { for (const [k, v] of Object.entries(g.failJob)) a[k] = (a[k] ?? 0) + v!; return a; }, {} as Record<string, number>)) };
  });
  writeFileSync('/tmp/td.json', JSON.stringify(rows));
});

// Bots del tower defense: npx vitest run --config prototipo-polizas/vitest.config.ts
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import * as G from './game';
import { conecta, MAX, paga, type Ficha } from './polizas';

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
type Mano = 'nunca' | 'una' | 'mejor' | 'paciente';
/** nunca: no juega; una: la ficha más cara sola; mejor: la mejor cadena de hoy; paciente: si no llega a 3, juega solo una y guarda lo demás. */
function pick(g: G.Game, m: Mano): string[] {
  if (m === 'nunca') return [];
  const x = G.contexto(g); let best: Ficha[] = [], bv = 0;
  const go = (c: Ficha[], max: number) => {
    const v = paga(c, x); if (v.ok && v.money > bv) { bv = v.money; best = c; }
    if (c.length < max) for (const f of g.mano) if (!c.includes(f) && (!c.length || conecta(c[c.length - 1], f))) go([...c, f], max);
  };
  go([], m === 'una' ? 1 : MAX);
  if (m === 'paciente' && best.length < 3 && g.day < 12) { best = []; bv = 0; const n = g.mano.filter((f) => f.tipo === 'nomina' || f.tipo === 'prestamo' || g.mano.some((o) => o !== f && o.tipo === f.tipo && o.val >= f.val)); for (const f of n) { const v = paga([f], x); if (v.ok && v.money > bv) { bv = v.money; best = [f]; } } }
  return best.map((c) => c.id);
}
export function play(seed: number, plan: Plan, mano: Mano): G.Game {
  const g = G.newGame(seed);
  const rich: G.Mejora[] = ['vendedor', 'filo', 'union', 'proveedor', 'cobrador', 'extension', 'cfdi', 'godin', 'quincena', 'banda', 'disculpa', 'caja'];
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
    if (g.mesa) G.jugar(g, pick(g, mano));
    if (g.oferta) G.takeMejora(g, [...g.oferta].sort((a, b) => rich.indexOf(a) - rich.indexOf(b))[0]);
    if (!g.running) { shop(); G.startDay(g); }
    if (i % 100 === 0) shop();
    G.step(g);
  }
  return g;
}
const CASES: [Plan, Mano][] = (['nunca', 'una', 'mejor', 'paciente'] as Mano[]).flatMap((m): [Plan, Mano][] => [['parejo', m], ['pocasFuertes', m], ['muchasBaratas', m]]);
it('estrategias', () => {
  const [k, n] = (process.env.PARTE ?? '0/1').split('/').map(Number);
  const rows = CASES.filter((_, i) => i % n === k).map(([p, m]) => {
    const gs = Array.from({ length: RUNS }, (_, i) => play(i, p, m));
    const avg = (f: (g: G.Game) => number) => Math.round((gs.reduce((a, g) => a + f(g), 0) / RUNS) * 10) / 10;
    const js = gs.flatMap((g) => g.jugadas), mix: Record<string, number> = {};
    for (const j of js) { const k = j.largo + (j.vuelta ? 'v' : ''); mix[k] = (mix[k] ?? 0) + 1; };
    const dia = (d: number) => { const q = js.filter((j) => j.day === d); return q.length ? Math.round(q.reduce((a, j) => a + j.money, 0) / q.length) : 0; };
    return { plan: p, mano: m, gana: gs.filter((g) => g.over === 'gano').length + '/' + RUNS, dia: avg((g) => g.day), rep: avg((g) => g.rep), sobra: avg((g) => g.money), perd: avg((g) => g.perdidas), pago: [1, 3, 5, 7, 9, 11].map(dia).join(' '), mix: JSON.stringify(mix) };
  });
  writeFileSync(process.env.OUT ?? '/tmp/pol.json', JSON.stringify(rows));
});

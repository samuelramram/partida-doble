// Bots del prototipo: ¿dejarlo solo sale mal?, ¿hay una sola estrategia ganadora?
// npx vitest run --config prototipo/vitest.config.ts
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as G from './game';

type Pick = 'azar' | 'pago' | 'exhibidor' | 'contado' | 'credito' | 'pegado' | 'maquila';
type Build = 'nada' | 'crecer';
const RUNS = Number(process.env.RUNS ?? 60);

function score(o: G.Offer, p: Pick, i: number, seed: number): number {
  switch (p) {
    case 'azar': return ((seed * 7919 + i * 104729) % 101) / 100;
    case 'pago': return o.pay;
    case 'exhibidor': return (o.caja === 'exhibidor' ? 100 : o.caja === 'recta' ? 50 : 0) + o.pay;
    case 'contado': return (o.trato === 'contado' || o.trato === 'urgente' ? 100 : 0) + o.pay;
    case 'credito': return (o.trato === 'credito' ? 100 : 0) + o.pay;
    case 'maquila': return (o.trato === 'maquila' ? 100 : 0) + o.pay;
    case 'pegado': return (o.caja === 'fondo' ? 100 : 0) + o.pay;
  }
}
const FEEDS: Record<G.Kind, [G.Kind[], G.Kind[]]> = {
  almacen: [[], ['impresora']], impresora: [['almacen'], ['suajadora']],
  suajadora: [['impresora'], ['pegadora', 'embarque']], pegadora: [['suajadora'], ['embarque']], embarque: [['pegadora', 'suajadora'], []],
};
/** Coloca donde logre más conexiones, prefiriendo formar célula; null si no hay lugar útil. */
function auto(g: G.Game, kind: G.Kind): G.Game | null {
  let best: G.Game | null = null, bs = 0;
  for (let x = 0; x < G.W; x++) for (let y = 0; y < G.H; y++) {
    if (!G.fits(g, kind, x, y)) continue;
    const t = structuredClone(g);
    const si = t.stock.findIndex((s) => s.kind === kind);
    const id = si >= 0 ? G.placeStock(t, si, x, y) : G.buy(t, kind, x, y);
    let ups = 0, downs = 0;
    const [up, down] = FEEDS[kind];
    for (const k of up) for (const m of t.machines.filter((m) => m.kind === k)) { if (ups) break; try { G.link(t, m.id, id); ups++; } catch { /* sin paso */ } }
    for (const k of down) for (const m of t.machines.filter((m) => m.kind === k)) { try { G.link(t, id, m.id); downs++; } catch { /* sin paso */ } }
    if (!ups || !downs) continue;
    const s = downs * 2 + (G.crew(t).pairs.some((p) => p.includes(id)) ? 3 : 0) - t.belts.reduce((a, b) => a + b.path.length, 0) / 50;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}
export function play(seed: number, pick: Pick, build: Build, modo: G.Ritmo | 'atento'): G.Game {
  let g = G.newGame(seed * 131 + 7);
  const ritmo: G.Ritmo = modo === 'atento' ? 'normal' : modo;
  const useful: G.Mejora[] = ['pegUsada', 'bodega', 'suaUsada', 'chalan', 'pegamento', 'suaje', 'caja', 'impUsada', 'comida', 'tinta'];
  for (let k = 0; !g.done && k < 9000; k++) {
    if (G.canPick(g)) {
      const w = g.next!;
      const idx = w.offers.map((o, i) => ({ i, s: score(o, pick, i, seed + g.week) })).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.i);
      G.pickWeek(g, idx, build === 'crecer' ? [...w.mejoras].sort((a, b) => useful.indexOf(a) - useful.indexOf(b))[0] : w.mejoras[0]);
    }
    if (g.tick === 1) { const s = g.machines.find((m) => m.kind === 'suajadora')!, e = g.machines.find((m) => m.kind === 'embarque')!; G.link(g, s.id, e.id); for (const m of g.machines) m.ritmo = ritmo; }
    if (build === 'crecer' && g.tick % 20 === 0) {
      const c = G.crew(g);
      if (c.need > g.ops && g.money >= G.OP_PRICE) G.hire(g);
      const want = (['pegadora', 'suajadora', 'impresora'] as G.Kind[]).sort((a, b) => load(g, b) - load(g, a))[0];
      const has = g.stock[0]?.kind;
      if (has || (load(g, want) > 1 && g.money >= G.KINDS[want].price)) {
        const t = auto(g, has ?? want);
        if (t) g = t;
        else if (G.AREAS[g.area + 1] && g.money >= G.AREAS[g.area + 1].price) G.expand(g);
      }
      for (const m of g.machines) m.ritmo = ritmo;
      if (modo === 'atento') {
        // lo que haría alguien fijándose: surtir por fecha y forzar solo lo que va apretado
        g.orders.sort((a, b) => a.due - b.due);
        for (const m of g.machines) if (load(g, m.kind) > 0.9) m.ritmo = 'forzado';
      }
    }
    G.step(g);
  }
  return g;
}
/** Semanas de trabajo pendiente por tipo de máquina, contando lo que viene. */
function load(g: G.Game, k: G.Kind): number {
  const ms = g.machines.filter((m) => m.kind === k);
  let t = 0;
  for (const o of g.orders) if (o.doneAt === null && G.CAJAS[o.caja].route.includes(k)) t += (o.lotes - o.shipped) * G.cycleOf(g, ms[0], o.caja);
  return t / ms.length / 300;
}

if (!process.env.SOLO_ATORADO) it('estrategias', () => {
  const rows: Record<string, unknown>[] = [];
  const avg = (a: number[]) => Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10;
  const run = (name: string, p: Pick, b: Build, r: G.Ritmo | 'atento') => {
    const gs = Array.from({ length: RUNS }, (_, i) => play(i, p, b, r));
    const stuck = gs.filter((g) => !g.done).length;
    if (stuck) { const g = gs.find((x) => !x.done)!; writeFileSync('/tmp/stuck.json', JSON.stringify(g)); }
    const D = gs.map((g) => G.deckOf(g));
    rows.push({ name, ganado: avg(gs.map((g) => g.earned)), aTiempo: avg(gs.map((g) => g.orders.filter((o) => !o.late).length)),
      dias: avg(gs.map((g) => g.tick / G.DAY)), merma: avg(gs.map((g) => Object.values(g.merma).reduce((a, x) => a + x!, 0))),
      maq: avg(gs.map((g) => g.machines.length)), mazo: avg(D.map((d) => G.deckPower(d, 12))), cartas: avg(D.map((d) => d.flatMap((f) => f.cards).length)), atorados: stuck,
      metas: [0, 1, 2, 3].map((n) => gs.filter((g, i) => [g.earned >= 80, g.orders.filter((o) => !o.late).length >= 6, G.deckPower(D[i], 12) >= 240].filter(Boolean).length === n).length).join('/') });
    return gs;
  };
  const quiet = run('quieta', 'azar', 'nada', 'normal');
  run('quieta forzada', 'azar', 'nada', 'forzado');
  for (const p of ['azar', 'pago', 'exhibidor', 'pegado', 'contado', 'credito', 'maquila'] as Pick[]) run(`crecer ${p}`, p, 'crecer', 'normal');
  run('crecer pago forzado', 'pago', 'crecer', 'forzado');
  run('crecer pago cuidadoso', 'pago', 'crecer', 'cuidadoso');
  run('atento pago', 'pago', 'crecer', 'atento');
  run('atento contado', 'contado', 'crecer', 'atento');
  run('atento exhibidor', 'exhibidor', 'crecer', 'atento');
  writeFileSync(process.env.OUT ?? '/tmp/bots.json', JSON.stringify(rows));
  expect(rows.every((r) => r.atorados === 0)).toBe(true);
  expect(quiet.length).toBe(RUNS);
});

// PROTOTIPO DESECHABLE de la planta por semanas. No es parte del juego publicado: sirve para saber si divierte.
// Lógica sin DOM y determinista con semilla, para que los bots de `bots.sim.ts` jueguen lo mismo que una persona.
import { makeCard, type Card } from '../src/core/cards';
import { discard, playHand, startClosing } from '../src/core/closing';
import { Rng } from '../src/core/rng';
import { buildTransaction, ivaOf, roundAmount, sumSide } from '../src/core/transactions';
import { initialBaseDeck } from '../src/data/baseDeck';
import { BALANCE } from '../src/data/balance';
import { CLIENT_NAMES } from '../src/data/people';
import type { TxKind } from '../src/data/transactions';
import { humanTurn } from '../scripts/bots';

export const W = 14;
export const H = 9;
export const DAY = 60; // ticks por día; 1 tick = 1 s a ×1
export const WEEK = DAY * 7;
export const WEEKS = 4;
export const BUF = 4;
export const WIP = 6; // lotes de un mismo pedido que pueden andar en piso a la vez
export const BELT = 2; // ticks por celda de banda
export const MOVE_TICKS = 15;

export type Kind = 'almacen' | 'impresora' | 'suajadora' | 'pegadora' | 'embarque';
export type Caja = 'exhibidor' | 'recta' | 'fondo';
export type Trato = 'contado' | 'credito' | 'maquila' | 'urgente';
export type Ritmo = 'cuidadoso' | 'normal' | 'forzado';
type Cell = [number, number];

export const KINDS: Record<Kind, { name: string; w: number; h: number; cycle: number; merma: number; price: number; op: boolean }> = {
  almacen: { name: 'Almacén', w: 2, h: 2, cycle: 0, merma: 0, price: 3, op: false },
  impresora: { name: 'Impresora', w: 3, h: 2, cycle: 24, merma: 0.05, price: 8, op: true },
  suajadora: { name: 'Suajadora', w: 2, h: 2, cycle: 28, merma: 0.04, price: 7, op: true },
  pegadora: { name: 'Pegadora', w: 3, h: 1, cycle: 34, merma: 0.03, price: 7, op: true },
  embarque: { name: 'Embarque', w: 2, h: 2, cycle: 0, merma: 0, price: 3, op: false },
};
export const OP_PRICE = 4;
export const AREAS = [
  { w: 10, h: 6, price: 0 },
  { w: 12, h: 7, price: 6 },
  { w: 14, h: 9, price: 9 },
];
export const CAJAS: Record<Caja, { name: string; route: Kind[]; value: number; lotes: number; text: string }> = {
  exhibidor: { name: 'Exhibidor', route: ['impresora', 'suajadora', 'embarque'], value: 1, lotes: 1.1, text: 'No pasa por pegadora' },
  recta: { name: 'Caja recta', route: ['impresora', 'suajadora', 'pegadora', 'embarque'], value: 1.3, lotes: 1, text: 'Ruta completa' },
  fondo: { name: 'Fondo automático', route: ['impresora', 'suajadora', 'pegadora', 'embarque'], value: 2.1, lotes: 0.75, text: 'La pegadora tarda el doble' },
};
export const TRATOS: Record<Trato, { name: string; mult: number; days: number; text: string }> = {
  contado: { name: 'Contado', mult: 1, days: 7, text: 'Pagan al embarcar' },
  credito: { name: 'A crédito', mult: 1.4, days: 7, text: 'Pagan 7 días después' },
  maquila: { name: 'Maquila', mult: 0.85, days: 9, text: 'El cliente pone el cartón' },
  urgente: { name: 'Urgente', mult: 1.6, days: 5, text: 'Pagan al embarcar' },
};
export const RITMOS: Record<Ritmo, { name: string; cycle: number; merma: number }> = {
  cuidadoso: { name: 'Cuidadoso', cycle: 1.35, merma: 0.4 },
  normal: { name: 'Normal', cycle: 1, merma: 1 },
  forzado: { name: 'Forzado', cycle: 0.7, merma: 3 },
};
export const MEJORAS = {
  pegUsada: { name: 'Pegadora de remate', text: 'Gratis, pero con el doble de merma.' },
  suaUsada: { name: 'Suajadora de remate', text: 'Gratis, pero con el doble de merma.' },
  impUsada: { name: 'Impresora de remate', text: 'Gratis, pero con el doble de merma.' },
  chalan: { name: 'El sobrino del dueño', text: 'Un operador más, sin costo. Sí trabaja, eh.' },
  bodega: { name: 'Se fue el vecino', text: 'Amplías la nave gratis.' },
  pegamento: { name: 'Pegamento rápido', text: 'El fondo automático tarda 1.4 veces en pegar, no el doble.' },
  tinta: { name: 'Prensista mañoso', text: 'Tus impresoras tiran 60 % menos merma.' },
  suaje: { name: 'Suaje alemán', text: 'Tus suajadoras van 25 % más rápido.' },
  comida: { name: 'Comida con el cliente', text: 'Dos días más de plazo en los pedidos que tomes desde hoy.' },
  caja: { name: 'Anticipo', text: '$6 a la caja, ahorita.' },
} as const;
export type Mejora = keyof typeof MEJORAS;

export interface Lot { o: number; c: Caja }
export interface Machine {
  id: string; kind: Kind; x: number; y: number; ritmo: Ritmo; off: boolean; usada: boolean;
  in: Lot[]; cur: Lot | null; out: Lot[]; t: number; cyc: number; pause: number; busy: number;
}
export interface Belt { id: string; from: string; to: string; path: Cell[]; lots: { l: Lot; t: number }[] }
export interface Offer { client: string; caja: Caja; trato: Trato; lotes: number; pay: number; days: number }
export interface Order extends Offer { id: number; week: number; shipped: number; due: number; doneAt: number | null; late: boolean }
export interface Week { offers: Offer[]; mejoras: Mejora[] }
export interface Game {
  v: 1; seed: number; rng: number; tick: number; money: number; earned: number; area: number;
  week: number; // semanas ya elegidas (0 = falta la primera)
  arrive: number; next: Week | null;
  machines: Machine[]; belts: Belt[]; stock: { kind: Kind; usada: boolean }[]; ops: number; uid: number;
  orders: Order[]; pend: { at: number; pay: number }[]; mejoras: Mejora[]; merma: Partial<Record<Kind, number>>;
  done: boolean; edits: number;
}
export type Fx = { type: 'pago' | 'credito' | 'merma' | 'tarde' | 'listo'; at?: string; n?: number };

// ---------- semanas y ofertas ----------
const LOTES = [4, 6, 9, 12];

function makeWeek(g: Game, n: number): Week {
  const rng = new Rng(g.rng);
  const cajas = rng.shuffle<Caja>(['exhibidor', 'recta', 'fondo', rng.pick<Caja>(['exhibidor', 'recta', 'fondo'])]);
  const tratos = rng.shuffle<Trato>(['contado', 'credito', 'maquila', 'urgente']);
  const used = new Set(g.orders.map((o) => o.client));
  const clients = rng.shuffle(CLIENT_NAMES).filter((c) => !used.has(c));
  const offers = cajas.map((caja, i): Offer => {
    const trato = tratos[i];
    const base = LOTES[n] + rng.int(-1, 1);
    const lotes = Math.max(3, Math.round(base * CAJAS[caja].lotes * (trato === 'urgente' ? 0.75 : 1)));
    const pay = Math.max(2, Math.round(lotes * CAJAS[caja].value * TRATOS[trato].mult));
    return { client: clients[i], caja, trato, lotes, pay, days: TRATOS[trato].days };
  });
  const pool = (Object.keys(MEJORAS) as Mejora[]).filter((m) => !g.mejoras.includes(m) || m === 'caja' || m === 'chalan')
    .filter((m) => m !== 'bodega' || g.area < AREAS.length - 1);
  const mejoras = rng.shuffle(pool).slice(0, 3);
  g.rng = rng.state;
  return { offers, mejoras };
}

export function newGame(seed: number): Game {
  const g: Game = {
    v: 1, seed, rng: seed >>> 0, tick: 0, money: 6, earned: 0, area: 0, week: 0, arrive: 0, next: null,
    machines: [], belts: [], stock: [], ops: 3, uid: 1, orders: [], pend: [], mejoras: [], merma: {}, done: false, edits: 0,
  };
  const a = place(g, 'almacen', 0, 0);
  const i = place(g, 'impresora', 3, 0);
  const s = place(g, 'suajadora', 7, 0);
  const p = place(g, 'pegadora', 6, 4);
  const e = place(g, 'embarque', 3, 4);
  link(g, a, i); link(g, i, s); link(g, s, p); link(g, p, e);
  g.edits = 0;
  g.next = makeWeek(g, 0);
  return g;
}

/** Se puede elegir cuando ya llegó la semana, o antes si ya no debes nada. */
export const canPick = (g: Game) => !!g.next && (g.tick >= g.arrive || allShipped(g));
export const allShipped = (g: Game) => g.orders.every((o) => o.doneAt !== null);

export function pickWeek(g: Game, offers: number[], mejora: Mejora): void {
  if (!canPick(g) || !g.next) throw new Error('Todavía no llega esa semana');
  if (new Set(offers).size !== 2) throw new Error('Elige dos pedidos');
  if (!g.next.mejoras.includes(mejora)) throw new Error('Esa mejora no está');
  if (mejora === 'pegUsada') g.stock.push({ kind: 'pegadora', usada: true });
  if (mejora === 'suaUsada') g.stock.push({ kind: 'suajadora', usada: true });
  if (mejora === 'impUsada') g.stock.push({ kind: 'impresora', usada: true });
  if (mejora === 'chalan') g.ops++;
  if (mejora === 'bodega') g.area = Math.min(AREAS.length - 1, g.area + 1);
  if (mejora === 'caja') g.money += 6;
  g.mejoras.push(mejora);
  const extra = g.mejoras.includes('comida') ? 2 : 0;
  for (const i of offers) {
    const o = g.next.offers[i];
    g.orders.push({ ...o, days: o.days + extra, id: g.orders.length + 1, week: g.week, shipped: 0, due: g.tick + (o.days + extra) * DAY, doneAt: null, late: false });
  }
  g.week++;
  g.arrive = g.tick + WEEK;
  g.next = g.week < WEEKS ? makeWeek(g, g.week) : null;
}

// ---------- nave ----------
const key = (x: number, y: number) => x * 100 + y;
export const cells = (kind: Kind, x: number, y: number): Cell[] => {
  const out: Cell[] = [];
  for (let j = 0; j < KINDS[kind].h; j++) for (let i = 0; i < KINDS[kind].w; i++) out.push([x + i, y + j]);
  return out;
};
const inside = (g: Game, x: number, y: number) => x >= 0 && y >= 0 && x < AREAS[g.area].w && y < AREAS[g.area].h;
const DIRS: Cell[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const byId = (g: Game, id: string) => g.machines.find((m) => m.id === id)!;

function busyCells(g: Game, ignore?: string): Set<number> {
  const s = new Set<number>();
  for (const m of g.machines) if (m.id !== ignore) for (const [x, y] of cells(m.kind, m.x, m.y)) s.add(key(x, y));
  for (const b of g.belts) if (b.from !== ignore && b.to !== ignore) for (const [x, y] of b.path) s.add(key(x, y));
  return s;
}
export function fits(g: Game, kind: Kind, x: number, y: number, ignore?: string): boolean {
  const occ = busyCells(g, ignore);
  return cells(kind, x, y).every(([a, b]) => inside(g, a, b) && !occ.has(key(a, b)));
}
export function place(g: Game, kind: Kind, x: number, y: number, usada = false): string {
  if (!fits(g, kind, x, y)) throw new Error('Ahí no cabe');
  const id = `m${g.uid++}`;
  g.machines.push({ id, kind, x, y, ritmo: 'normal', off: false, usada, in: [], cur: null, out: [], t: 0, cyc: 1, pause: 0, busy: 0 });
  g.edits++;
  return id;
}
export function placeStock(g: Game, i: number, x: number, y: number): string {
  const s = g.stock[i];
  const id = place(g, s.kind, x, y, s.usada);
  g.stock.splice(i, 1);
  return id;
}
/** Compra y coloca de un jalón: si no cabe, no cobra. */
export function buy(g: Game, kind: Kind, x: number, y: number): string {
  if (g.money < KINDS[kind].price) throw new Error('No te alcanza');
  const id = place(g, kind, x, y);
  g.money -= KINDS[kind].price;
  return id;
}
export function hire(g: Game): void {
  if (g.money < OP_PRICE) throw new Error('No te alcanza');
  g.money -= OP_PRICE; g.ops++;
}
export function expand(g: Game): void {
  const a = AREAS[g.area + 1];
  if (!a) throw new Error('Ya no hay más terreno');
  if (g.money < a.price) throw new Error('No te alcanza');
  g.money -= a.price; g.area++;
}
export function sellValue(m: Machine): number { return m.usada ? 1 : Math.floor(KINDS[m.kind].price / 2); }
export function sell(g: Game, id: string): void {
  const m = byId(g, id);
  if (g.machines.filter((x) => x.kind === m.kind).length < 2) throw new Error('Es la única que tienes de ese tipo');
  g.money += sellValue(m);
  g.belts = g.belts.filter((b) => b.from !== id && b.to !== id);
  g.machines = g.machines.filter((x) => x !== m); // los lotes que traía se vuelven a mandar desde el almacén
  g.edits++;
}

const rim = (g: Game, m: Machine): Cell[] => {
  const own = new Set(cells(m.kind, m.x, m.y).map(([x, y]) => key(x, y)));
  const out = new Map<number, Cell>();
  for (const [x, y] of cells(m.kind, m.x, m.y)) for (const [dx, dy] of DIRS) {
    const k = key(x + dx, y + dy);
    if (inside(g, x + dx, y + dy) && !own.has(k)) out.set(k, [x + dx, y + dy]);
  }
  return [...out.values()];
};
export const touching = (a: Machine, b: Machine) => {
  const B = new Set(cells(b.kind, b.x, b.y).map(([x, y]) => key(x, y)));
  return cells(a.kind, a.x, a.y).some(([x, y]) => DIRS.some(([dx, dy]) => B.has(key(x + dx, y + dy))));
};
function route(g: Game, a: Machine, b: Machine): Cell[] | null {
  if (touching(a, b)) return [];
  const occ = busyCells(g);
  const goals = new Set(rim(g, b).map(([x, y]) => key(x, y)));
  const prev = new Map<number, Cell | null>();
  const q: Cell[] = [];
  for (const c of rim(g, a)) if (!occ.has(key(...c))) { prev.set(key(...c), null); q.push(c); }
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    if (goals.has(key(x, y))) {
      const path: Cell[] = [];
      for (let c: Cell | null = q[i]; c; c = prev.get(key(...c)) ?? null) path.unshift(c);
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const n: Cell = [x + dx, y + dy];
      if (!inside(g, ...n) || occ.has(key(...n)) || prev.has(key(...n))) continue;
      prev.set(key(...n), [x, y]); q.push(n);
    }
  }
  return null;
}
export function embona(a: Kind, b: Kind): boolean {
  if (a === 'almacen') return b === 'impresora';
  return Object.values(CAJAS).some((c) => { const i = c.route.indexOf(a); return i >= 0 && c.route[i + 1] === b; });
}
export function link(g: Game, from: string, to: string): string {
  const a = byId(g, from), b = byId(g, to);
  if (a === b) throw new Error('Suéltala sobre otra máquina');
  if (!embona(a.kind, b.kind)) throw new Error(`${KINDS[a.kind].name} no le surte a ${KINDS[b.kind].name}`);
  if (g.belts.some((x) => x.from === from && x.to === to)) throw new Error('Ya están conectadas');
  const path = route(g, a, b);
  if (!path) throw new Error('No hay por dónde pasar la banda');
  const id = `b${g.uid++}`;
  g.belts.push({ id, from, to, path, lots: [] });
  g.edits++;
  return id;
}
export function unlink(g: Game, id: string): void {
  g.belts = g.belts.filter((b) => b.id !== id);
  g.edits++;
}
/** Mueve y vuelve a trazar sus bandas. Regresa cuántas ya no tuvieron paso. */
export function move(g: Game, id: string, x: number, y: number): number {
  const m = byId(g, id);
  if (!fits(g, m.kind, x, y, id)) throw new Error('Ahí no cabe');
  if (m.x === x && m.y === y) return 0;
  const mine = g.belts.filter((b) => b.from === id || b.to === id);
  g.belts = g.belts.filter((b) => !mine.includes(b));
  m.x = x; m.y = y; m.pause = MOVE_TICKS;
  g.edits++;
  let lost = 0;
  for (const b of mine) {
    const path = route(g, byId(g, b.from), byId(g, b.to));
    if (path) g.belts.push({ ...b, path, lots: b.lots.slice(0, Math.max(1, path.length)) }); else lost++;
  }
  return lost;
}

// ---------- gente ----------
/** Máquinas con operador. Dos iguales pegadas hacen célula y comparten uno. Van primero las que ya estaban antes. */
export function crew(g: Game): { on: Set<string>; pairs: [string, string][]; used: number; need: number } {
  const on = new Set<string>(); const pairs: [string, string][] = []; const seen = new Set<string>();
  let used = 0, need = 0;
  for (const m of g.machines) {
    if (!KINDS[m.kind].op || m.off || seen.has(m.id)) continue;
    const mate = g.machines.find((x) => x !== m && x.kind === m.kind && !x.off && !seen.has(x.id) && touching(m, x));
    seen.add(m.id);
    if (mate) { seen.add(mate.id); pairs.push([m.id, mate.id]); }
    need++;
    if (used < g.ops) { used++; on.add(m.id); if (mate) on.add(mate.id); }
  }
  return { on, pairs, used, need };
}

// ---------- simulación ----------
const nextKind = (k: Kind, c: Caja): Kind | null => {
  if (k === 'almacen') return 'impresora';
  const r = CAJAS[c].route; return r[r.indexOf(k) + 1] ?? null;
};
/** ¿Desde esta máquina hay camino completo a embarque para esta caja? */
export function reaches(g: Game, id: string, c: Caja): boolean {
  const m = byId(g, id);
  if (m.kind === 'embarque') return true;
  const nk = nextKind(m.kind, c);
  return g.belts.some((b) => b.from === id && byId(g, b.to).kind === nk && reaches(g, b.to, c));
}
export const hasRoute = (g: Game, c: Caja) => g.machines.some((m) => m.kind === 'almacen' && reaches(g, m.id, c));

export function cycleOf(g: Game, m: Machine, c: Caja): number {
  let t = KINDS[m.kind].cycle * RITMOS[m.ritmo].cycle;
  if (m.kind === 'pegadora' && c === 'fondo') t *= g.mejoras.includes('pegamento') ? 1.4 : 2;
  if (m.kind === 'suajadora' && g.mejoras.includes('suaje')) t *= 0.75;
  return Math.round(t);
}
export function mermaOf(g: Game, m: Machine): number {
  let p = KINDS[m.kind].merma * RITMOS[m.ritmo].merma * (m.usada ? 2 : 1);
  if (m.kind === 'impresora' && g.mejoras.includes('tinta')) p *= 0.4;
  return p;
}
export function inPlant(g: Game): Map<number, number> {
  const n = new Map<number, number>();
  const add = (l: Lot) => n.set(l.o, (n.get(l.o) ?? 0) + 1);
  for (const m of g.machines) { m.in.forEach(add); m.out.forEach(add); if (m.cur) add(m.cur); }
  for (const b of g.belts) b.lots.forEach((x) => add(x.l));
  return n;
}

export type Estado = 'trabajando' | 'sinOperador' | 'espera' | 'llena' | 'sinRuta' | 'apagada' | 'moviendo';
export function estado(g: Game, m: Machine, on = crew(g).on): Estado {
  if (m.pause > 0) return 'moviendo';
  if (m.off) return 'apagada';
  if (KINDS[m.kind].op && !on.has(m.id)) return 'sinOperador';
  if (m.out.length && m.out.every((l) => !reaches(g, m.id, l.c))) return 'sinRuta';
  if (m.cur) return 'trabajando';
  return m.out.length >= BUF ? 'llena' : 'espera';
}

/** Un tick. Regresa lo que pasó, para animarlo. */
export function step(g: Game): Fx[] {
  const fx: Fx[] = [];
  if (g.done) return fx;
  g.tick++;
  const rng = new Rng(g.rng);
  const rank = new Map(g.orders.map((o, i) => [o.id, i]));
  const prio = (l: Lot) => rank.get(l.o) ?? 99;

  for (const p of g.pend.filter((x) => x.at <= g.tick)) { g.money += p.pay; fx.push({ type: 'credito', n: p.pay }); }
  g.pend = g.pend.filter((x) => x.at > g.tick);

  for (const b of g.belts) {
    const to = byId(g, b.to);
    for (const x of b.lots) if (x.t > 0) x.t--;
    if (b.lots.length && b.lots[0].t === 0 && to.in.length < BUF) to.in.push(b.lots.shift()!.l);
  }
  const { on } = crew(g);
  const send = (m: Machine, l: Lot): boolean => {
    const nk = nextKind(m.kind, l.c);
    let best: Belt | null = null, load = 99;
    for (const b of g.belts) {
      if (b.from !== m.id) continue;
      const to = byId(g, b.to);
      if (to.kind !== nk || !reaches(g, to.id, l.c)) continue;
      if (KINDS[to.kind].op && !on.has(to.id)) continue; // sin operador no se le manda nada: ahí se quedaría atorado
      const cap = Math.max(1, b.path.length);
      const last = b.lots[b.lots.length - 1];
      if (b.lots.length >= cap || (last && last.t > cap * BELT - BELT)) continue;
      const n = to.in.length + b.lots.length + (to.cur ? 1 : 0);
      if (n < load) { load = n; best = b; }
    }
    if (!best) return false;
    best.lots.push({ l, t: Math.max(1, best.path.length) * BELT });
    return true;
  };

  for (const m of g.machines) {
    if (m.pause > 0) { m.pause--; continue; }
    if (m.kind === 'almacen') {
      const wip = inPlant(g);
      for (const o of g.orders) {
        const n = wip.get(o.id) ?? 0;
        if (o.doneAt !== null || n >= WIP || o.shipped + n >= o.lotes) continue;
        if (send(m, { o: o.id, c: o.caja })) break;
      }
      continue;
    }
    if (m.kind === 'embarque') {
      const l = m.in.shift();
      if (!l) continue;
      const o = g.orders.find((x) => x.id === l.o)!;
      o.shipped++;
      if (o.shipped === o.lotes) finish(g, o, m.id, fx);
      continue;
    }
    const working = on.has(m.id);
    if (m.cur && working) {
      m.busy++;
      if (++m.t >= m.cyc) {
        if (rng.next() < mermaOf(g, m)) { g.merma[m.kind] = (g.merma[m.kind] ?? 0) + 1; fx.push({ type: 'merma', at: m.id }); }
        else m.out.push(m.cur);
        m.cur = null; m.t = 0;
      }
    }
    if (!m.cur && working && m.in.length && m.out.length < BUF) {
      let k = 0;
      m.in.forEach((l, i) => { if (prio(l) < prio(m.in[k])) k = i; });
      m.cur = m.in.splice(k, 1)[0];
      m.t = 0; m.cyc = cycleOf(g, m, m.cur.c);
    }
    for (const l of [...m.out].sort((a, b) => prio(a) - prio(b))) if (send(m, l)) { m.out.splice(m.out.indexOf(l), 1); break; }
  }
  g.rng = rng.state;
  if (!g.next && allShipped(g)) {
    for (const p of g.pend) g.money += p.pay;
    g.pend = []; g.done = true; fx.push({ type: 'listo' });
  }
  return fx;
}

function finish(g: Game, o: Order, at: string, fx: Fx[]): void {
  o.doneAt = g.tick;
  o.late = g.tick > o.due;
  const pay = o.late ? Math.floor(o.pay / 2) : o.pay;
  g.earned += pay;
  if (o.trato === 'credito') g.pend.push({ at: g.tick + WEEK, pay });
  else { g.money += pay; fx.push({ type: 'pago', at, n: pay }); }
  if (o.late) fx.push({ type: 'tarde', at });
}
export function prioritize(g: Game, id: number): void {
  const i = g.orders.findIndex((o) => o.id === id);
  g.orders.unshift(...g.orders.splice(i, 1));
}

// ---------- el mazo ----------
/** Folios que mete un pedido al cierre, sin contar la merma ni la nómina. */
export function foliosOf(t: Trato): TxKind[] {
  if (t === 'maquila') return ['venta'];
  if (t === 'credito') return ['venta', 'compra'];
  return ['venta', 'cobranza', 'compra'];
}
export interface Folio { label: string; kind: TxKind | 'nota'; cards: Card[] }

export function deckOf(g: Game): Folio[] {
  const out: Folio[] = [];
  let n = 0;
  const add = (kind: TxKind, base: number, label: string, linkTx?: string) => {
    const tx = buildTransaction(kind, `p${n++}`, base, linkTx ? { linkTx } : {});
    out.push({ label, kind, cards: tx.cards });
    return tx;
  };
  for (const o of [...g.orders].sort((a, b) => a.id - b.id)) {
    const base = roundAmount(o.lotes * CAJAS[o.caja].value * 2);
    const v = add('venta', base, o.client);
    const f = foliosOf(o.trato);
    // De contado, venta y cobranza son un solo folio de 5 cartas: así el trato sí se siente en el cierre (Ciclo completo).
    if (f.includes('cobranza')) {
      const cb = buildTransaction('cobranza', `p${n++}`, sumSide(v.cards, 'C'), { linkTx: v.id });
      out[out.length - 1].cards.push(...cb.cards.map((c) => ({ ...c, txId: v.id })));
    }
    if (f.includes('compra')) add('compra', roundAmount(o.lotes * 2), 'Cartón');
    if (o.late) {
      const b = 5, iva = ivaOf(b), tx = `p${n++}`;
      out.push({ label: o.client, kind: 'nota', cards: [
        makeCard(`${tx}-0`, 'ventas', 'C', b, { txId: tx }), makeCard(`${tx}-1`, 'ivaTrasladado', 'C', iva, { txId: tx }),
        makeCard(`${tx}-2`, 'clientes', 'A', b + iva, { txId: tx }) ] });
    }
  }
  for (const k of Object.keys(g.merma) as Kind[]) for (let i = 0; i < g.merma[k]!; i++) add('merma', 5, KINDS[k].name);
  for (let q = 0; q < 2; q++) for (let left = g.ops; left > 0; left -= 5) add('nomina', roundAmount(Math.min(5, left) * 3), 'Quincena');
  return out;
}

/** Puntos promedio que saca con este mazo el mismo bot que afina el juego real, sin comodines y sin tope de meta. */
export function deckPower(folios: Folio[], runs = 40): number {
  const cards = [...folios.flatMap((f) => f.cards), ...initialBaseDeck()];
  let sum = 0;
  for (let i = 0; i < runs; i++) {
    let s = startClosing({ cards, target: 1e9, rngState: 1000 + i * 77, idPrefix: 'x' });
    for (let k = 0; s.status === 'jugando' && s.hand.length >= 2 && k < 20; k++) {
      const t = humanTurn(s);
      s = 'play' in t ? playHand(s, t.play).state : discard(s, t.discard);
    }
    sum += s.score;
  }
  return Math.round(sum / runs);
}
export const DECK_TARGET = BALANCE.firstMonthTarget;

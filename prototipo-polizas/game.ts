// PROTOTIPO DESECHABLE: tower defense de cajas con una póliza entre días. Lo entregado deja cartas y la póliza paga el presupuesto.
// Los pliegos avanzan al camión y las máquinas (torres) los terminan antes.
// Lógica sin DOM y determinista con semilla; los bots de `bots.sim.ts` juegan lo mismo que una persona.
import { Rng } from '../src/core/rng';
import { buildTransaction, roundAmount } from '../src/core/transactions';
import { ACLARAR, CHAROLA, makeCard, POLITICAS, uglyAmount, valor, type Card, type Politica, type PolizaId, type Valor } from './polizas';

export const W = 14;
export const H = 9;
export const TPS = 20; // ticks por segundo a ×1
export const DAYS = 12;
export const REP = 20;

/** Trabajos: impresión, barniz, suaje, pegado y papeles (solo inspectores). Se hacen en el orden que trae cada caja. */
export type Job = 'I' | 'B' | 'S' | 'P' | 'C';
export const JOBS: Record<Job, string> = { I: 'impresión', B: 'barniz', S: 'suaje', P: 'pegado', C: 'papeles' };
export type Kind = 'impresora' | 'suajadora' | 'pegadora' | 'barnizadora' | 'contador' | 'cafetera' | 'freno';
export type Tipo = 'recta' | 'exhibidor' | 'fondo' | 'mini' | 'premium' | 'inspector' | 'sat' | 'dueno';
export type Rama = 'a' | 'b';
type Cell = readonly [number, number];

export interface KindDef { name: string; price: number; job: Job | null; power: number; every: number; range: number; splash: number; text: string; from: number; a: [string, string]; b: [string, string] }
export const KINDS: Record<Kind, KindDef> = {
  impresora: { name: 'Impresora', price: 30, job: 'I', power: 6, every: 16, range: 2.1, splash: 0, from: 1, text: 'Imprime un pliego a la vez.',
    a: ['Offset de 8 colores', 'Imprime 3 pliegos a la vez'], b: ['Digital', 'Alcance enorme y tiros rapidísimos'] },
  suajadora: { name: 'Suajadora', price: 35, job: 'S', power: 8, every: 26, range: 1.9, splash: 0.9, from: 1, text: 'Lenta, pero suaja todo lo que esté junto.',
    a: ['Plana grande', 'Área doble y golpe más fuerte'], b: ['Rotativa', 'Suaja al doble de velocidad'] },
  pegadora: { name: 'Pegadora', price: 30, job: 'P', power: 4, every: 9, range: 1.9, splash: 0, from: 1, text: 'Pega rápido, una caja a la vez.',
    a: ['Pegamento chicloso', 'Además frena la caja que toca'], b: ['Línea turbo', 'Pega con el doble de fuerza'] },
  barnizadora: { name: 'Barnizadora', price: 40, job: 'B', power: 9, every: 20, range: 2, splash: 0.7, from: 4, text: 'Solo la piden las cajas premium.',
    a: ['Barniz UV', 'Golpe mucho más fuerte'], b: ['Barniz a registro', 'Cada premium lista paga $3 más'] },
  contador: { name: 'Contador', price: 40, job: 'C', power: 8, every: 16, range: 2.4, splash: 0, from: 3, text: 'Despacha inspectores. Inmune a clausuras.',
    a: ['Fiscalista', 'Triple de papeles por visita'], b: ['Cobrador', 'Tus pólizas pagan 15 % más'] },
  cafetera: { name: 'Cafetera', price: 45, job: null, power: 0.25, every: 0, range: 1.6, splash: 0, from: 2, text: 'Las máquinas cercanas van 25 % más rápido.',
    a: ['Espresso', 'Acelera 60 %'], b: ['Barra de café', 'Cubre mucho más lugar'] },
  freno: { name: 'Tope', price: 35, job: null, power: 0.35, every: 0, range: 1.5, splash: 0, from: 2, text: 'Las cajas pasan 35 % más lento.',
    a: ['Tope de los grandes', 'Frena 55 %'], b: ['Control de calidad', 'Cubre mucho más lugar'] },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];

export const TIPOS: Record<Tipo, { name: string; needs: [Job, number][]; speed: number; pay: number; hurt: number; text: string }> = {
  recta: { name: 'Caja recta', needs: [['I', 12], ['S', 10], ['P', 10]], speed: 1, pay: 5, hurt: 1, text: 'Impresión, suaje y pegado' },
  exhibidor: { name: 'Exhibidor', needs: [['I', 18], ['S', 18]], speed: 0.95, pay: 5, hurt: 1, text: 'No se pega' },
  mini: { name: 'Cajita urgente', needs: [['I', 6], ['S', 5], ['P', 5]], speed: 1.7, pay: 3, hurt: 1, text: 'Va hecha la mocha' },
  fondo: { name: 'Fondo automático', needs: [['I', 14], ['S', 12], ['P', 34]], speed: 0.8, pay: 8, hurt: 2, text: 'Pide muchísimo pegado' },
  premium: { name: 'Caja premium', needs: [['I', 20], ['B', 18], ['S', 14], ['P', 14]], speed: 0.85, pay: 12, hurt: 2, text: 'Pide barniz después de imprimir' },
  inspector: { name: 'Inspector', needs: [['C', 26]], speed: 0.9, pay: 6, hurt: 2, text: 'Clausura las máquinas por donde pasa' },
  sat: { name: 'Auditoría sorpresa', needs: [['C', 130]], speed: 0.55, pay: 40, hurt: 6, text: 'Inspector gigante: necesitas contadores' },
  dueno: { name: 'El pedido del Dueño', needs: [['I', 320], ['B', 140], ['S', 220], ['P', 260]], speed: 0.38, pay: 100, hurt: 12, text: 'Una caja del tamaño de su ego' },
};

export const MAPS: { name: string; pts: Cell[] }[] = [
  { name: 'Nave en S', pts: [[0, 1], [11, 1], [11, 4], [2, 4], [2, 7], [13, 7]] },
  { name: 'Nave caracol', pts: [[0, 7], [12, 7], [12, 1], [3, 1], [3, 5], [9, 5], [9, 3], [5, 3]] },
  { name: 'Nave zigzag', pts: [[1, 0], [1, 7], [4, 7], [4, 1], [7, 1], [7, 7], [10, 7], [10, 1], [13, 1]] },
];
export function pathOf(map: number): Cell[] {
  const out: Cell[] = [];
  const p = MAPS[map].pts;
  for (let i = 1; i < p.length; i++) {
    const dx = Math.sign(p[i][0] - p[i - 1][0]), dy = Math.sign(p[i][1] - p[i - 1][1]);
    for (let x = p[i - 1][0], y = p[i - 1][1]; x !== p[i][0] || y !== p[i][1]; x += dx, y += dy) out.push([x, y]);
  }
  out.push(p[p.length - 1]);
  return out;
}

export const MEJORAS = POLITICAS;
export type Mejora = Politica;

export interface Box { id: number; tipo: Tipo; d: number; needs: [Job, number][]; max: number; pay: number; slow: number; done: boolean }
export interface Tower { id: number; kind: Kind; x: number; y: number; lvl: 1 | 2 | 3; rama: Rama | null; cd: number; closed: number; spent: number; made: number; aim: 'primera' | 'ultima' }
export interface Game {
  v: 1; seed: number; rng: number; tick: number; map: number; day: number; money: number; rep: number; running: boolean;
  queue: { at: number; tipo: Tipo }[]; t0: number; boxes: Box[]; towers: Tower[]; uid: number;
  mejoras: Mejora[]; oferta: Mejora[] | null; ok: number; bad: number; failJob: Partial<Record<Job, number>>; over: 'gano' | 'perdio' | null; extra: boolean;
  /** Cartas en la charola, y si toca jugar póliza. */
  mano: Card[]; mesa: boolean; hoy: Partial<Record<Tipo, number>>; malas: number; racha: number; porCobrar: { tx: string; total: number } | null;
  jugadas: { day: number; poliza: PolizaId | null; money: number; seg: number }[]; perdidas: number;
}
export type Fx = { type: 'hit'; from: number; to: number; job: Job } | { type: 'lista'; id: number; pay: number; d: number } | { type: 'reclamo'; id: number; hurt: number; job: Job } | { type: 'fin' };

export function newGame(seed: number, map = seed % MAPS.length): Game {
  return { v: 1, seed, rng: seed >>> 0, tick: 0, map, day: 1, money: 105, rep: REP, running: false, queue: [], t0: 0, boxes: [], towers: [], uid: 1,
    mejoras: [], oferta: null, ok: 0, bad: 0, failJob: {}, over: null, extra: false,
    mano: [], mesa: false, hoy: {}, malas: 0, racha: 0, porCobrar: null, jugadas: [], perdidas: 0 };
}

// ---------- días ----------
/** Qué llega cada día, en grupos. Del 13 en adelante (horas extra) se arma con fórmula. */
export function plan(day: number): [Tipo, number][] {
  const P: [Tipo, number][][] = [
    [['recta', 6]],
    [['recta', 6], ['exhibidor', 4]],
    [['mini', 10], ['recta', 4], ['inspector', 1]],
    [['fondo', 4], ['exhibidor', 6]],
    [['premium', 4], ['recta', 8], ['inspector', 1]],
    [['mini', 12], ['sat', 1], ['recta', 8]],
    [['fondo', 7], ['premium', 5]],
    [['exhibidor', 12], ['inspector', 3], ['mini', 10]],
    [['premium', 8], ['fondo', 8]],
    [['mini', 26], ['inspector', 3], ['recta', 8]],
    [['fondo', 9], ['premium', 9], ['exhibidor', 10]],
    [['recta', 10], ['inspector', 2], ['dueno', 1], ['mini', 14]],
  ];
  if (day <= DAYS) return P[day - 1];
  const k = day - DAYS;
  const mix: [Tipo, number][] = [['premium', 8 + k * 2], ['mini', 14 + k * 3], ['fondo', 8 + k * 2], ['inspector', 2 + k]];
  if (k % 3 === 0) mix.push(['dueno', Math.ceil(k / 3)]);
  return mix;
}
/** Cuánto más trabajo trae cada caja según el día. */
export const hard = (day: number) => (1 + 0.15 * (day - 1)) * (day > DAYS ? 1.14 ** (day - DAYS) : 1);
const GAP: Record<Tipo, number> = { recta: 26, exhibidor: 28, mini: 12, fondo: 34, premium: 32, inspector: 50, sat: 80, dueno: 90 };

export function startDay(g: Game): void {
  if (g.running || g.mesa || g.oferta || g.over) throw new Error('Todavía no');
  const rng = new Rng(g.rng);
  g.queue = [];
  let at = 10;
  // Los grupos salen partidos y revueltos para que no siempre venga todo formado
  const groups = plan(g.day).flatMap(([t, n]): [Tipo, number][] => (n > 5 ? [[t, Math.ceil(n / 2)], [t, Math.floor(n / 2)]] : [[t, n]]));
  const order = g.day <= 2 ? groups : rng.shuffle(groups);
  for (const [tipo, n] of order) { for (let i = 0; i < n; i++) { g.queue.push({ at, tipo }); at += GAP[tipo]; } at += 24; }
  g.rng = rng.state; g.t0 = g.tick; g.running = true; g.hoy = {}; g.malas = 0;
}
export const dayBonus = (day: number) => 22 + day * 4;

/** Monto de la venta que deja un tipo de caja según cuántas salieron listas (0 si ninguna). */
export function ventaDe(tipo: Tipo, listas: number, total: number): number {
  const lleno = roundAmount(total * TIPOS[tipo].pay * 0.7);
  return listas > 0 ? roundAmount((lleno * listas) / total) : 0;
}
export const vende = (t: Tipo) => TIPOS[t].needs[0][0] !== 'C';
/** Cartas de fin de día: ventas, la cobranza de ayer (si ese cliente paga), un gasto y, si hubo reclamos, un estorbo. */
function repartir(g: Game): void {
  const rng = new Rng(g.rng), d = g.day, nuevas: Card[] = [];
  const ventas = plan(d).filter(([t]) => vende(t)).map(([t, n]) => ventaDe(t, g.hoy[t] ?? 0, n)).filter((n) => n > 0).sort((a, b) => b - a).slice(0, 2)
    .map((n, i) => buildTransaction('venta', `d${d}v${i}`, n));
  for (const v of ventas) nuevas.push(...v.cards);
  if (g.porCobrar) nuevas.push(...buildTransaction('cobranza', `d${d}c`, g.porCobrar.total, { linkTx: g.porCobrar.tx }).cards);
  if (d % 2 === 0) nuevas.push(...buildTransaction('compra', `d${d}k`, rng.int(2, 6) * 5).cards);
  else nuevas.push(...buildTransaction('nomina', `d${d}n`, roundAmount(Math.ceil(g.towers.length / 2) * 5)).cards);
  const espera = g.porCobrar?.tx, v = ventas[0];
  // No todos los clientes pagan: cuando pagan, la carta lo dice y conviene pensar si esperas
  const paga = rng.next() < 0.55 && (d !== DAYS - 1 || g.extra); // el último día ya no hay póliza
  g.porCobrar = v && paga ? { tx: v.id, total: v.cards[0].amount } : null;
  if (g.malas && g.mano.filter((c) => c.origin === 'aclarar').length < 3) nuevas.push(makeCard(`d${d}x`, 'diferenciaPorAclarar', rng.next() < 0.5 ? 'C' : 'A', uglyAmount(5 + g.malas), { origin: 'aclarar' }));
  g.mano.push(...nuevas); g.rng = rng.state;
  // Si no caben, se archivan las más viejas (los estorbos no se van solos; la venta que está por cobrarse no se toca)
  while (g.mano.length > CHAROLA) { g.mano.splice(g.mano.findIndex((c) => c.origin !== 'aclarar' && c.txId !== espera && c.linkTx !== espera && c.txId !== g.porCobrar?.tx), 1); g.perdidas++; }
  g.mesa = true;
}
export const contexto = (g: Game) => ({ mejoras: g.mejoras, enMano: g.mano.length, racha: g.racha, extra: g.towers.some((x) => x.kind === 'contador' && x.rama === 'b') ? 1.15 : 1 });
/** Juega la póliza del día (o nada, con lista vacía) y cobra. */
export function jugar(g: Game, ids: readonly string[], seg = 0): Valor | null {
  if (!g.mesa) throw new Error('Ahorita no hay póliza');
  let v: Valor | null = null;
  if (ids.length) {
    const cards = g.mano.filter((c) => ids.includes(c.id));
    v = valor(cards, contexto(g));
    if (!v.cuadra) throw new Error('No cuadra');
    g.money += v.money; g.mano = g.mano.filter((c) => !ids.includes(c.id));
  }
  g.jugadas.push({ day: g.day - 1, poliza: v?.poliza ?? null, money: v?.money ?? 0, seg }); g.mesa = false;
  return v;
}
export function aclarar(g: Game, id: string): void {
  if (g.money < ACLARAR) throw new Error('No te alcanza');
  g.money -= ACLARAR; g.mano = g.mano.filter((c) => c.id !== id);
}
export function mover(g: Game, id: number, x: number, y: number): void {
  if (g.running) throw new Error('Se mueven entre días');
  if (!free(g, x, y)) throw new Error('Ahí no se puede');
  Object.assign(g.towers.find((t) => t.id === id)!, { x, y });
}

function endDay(g: Game, fx: Fx[]): void {
  g.running = false; g.money += dayBonus(g.day); fx.push({ type: 'fin' });
  for (const t of g.towers) t.closed = 0;
  if (g.day === DAYS && !g.extra) { g.over = 'gano'; return; }
  g.racha = g.malas ? 0 : g.racha + 1;
  if (g.mejoras.includes('quincena')) g.rep = Math.min(REP, g.rep + 1);
  repartir(g);
  if (g.day % 2 === 0) {
    const rng = new Rng(g.rng);
    const pool = (Object.keys(MEJORAS) as Mejora[]).filter((m) => m === 'caja' || !g.mejoras.includes(m)).filter((m) => m !== 'disculpa' || g.rep <= REP - 3);
    g.oferta = rng.shuffle(pool).slice(0, 3); g.rng = rng.state;
  }
  g.day++;
}
export function takeMejora(g: Game, m: Mejora): void {
  if (!g.oferta?.includes(m)) throw new Error('Esa mejora no está');
  if (m === 'caja') g.money += 60;
  if (m === 'disculpa') g.rep = Math.min(REP, g.rep + 5);
  g.mejoras.push(m); g.oferta = null;
}
export function overtime(g: Game): void { g.over = null; g.extra = true; g.day = DAYS + 1; }

// ---------- máquinas ----------
const cut = (g: Game, n: number) => Math.round(n * (g.mejoras.includes('proveedor') ? 0.85 : 1));
export const priceOf = (g: Game, k: Kind) => cut(g, KINDS[k].price);
export const upCost = (g: Game, t: Tower) => (t.lvl === 3 ? 0 : cut(g, KINDS[t.kind].price * (t.lvl === 1 ? 1 : 2)));
export const sellValue = (t: Tower) => Math.floor(t.spent * 0.7);
export const unlocked = (g: Game, k: Kind) => g.day >= KINDS[k].from;
export function free(g: Game, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < W && y < H && !pathOf(g.map).some(([a, b]) => a === x && b === y) && !g.towers.some((t) => t.x === x && t.y === y);
}
export function build(g: Game, k: Kind, x: number, y: number): Tower {
  if (!unlocked(g, k)) throw new Error(`Llega el día ${KINDS[k].from}`);
  if (g.money < priceOf(g, k)) throw new Error('No te alcanza');
  if (!free(g, x, y)) throw new Error('Ahí no se puede');
  const t: Tower = { id: g.uid++, kind: k, x, y, lvl: 1, rama: null, cd: 0, closed: 0, spent: priceOf(g, k), made: 0, aim: 'primera' };
  g.money -= t.spent; g.towers.push(t);
  return t;
}
export function upgrade(g: Game, id: number, rama?: Rama): void {
  const t = g.towers.find((x) => x.id === id)!;
  const c = upCost(g, t);
  if (t.lvl === 3) throw new Error('Ya está al máximo');
  if (g.money < c) throw new Error('No te alcanza');
  if (t.lvl === 2) { if (!rama) throw new Error('Elige una versión'); t.rama = rama; }
  g.money -= c; t.spent += c; t.lvl = (t.lvl + 1) as 2 | 3;
}
export function sell(g: Game, id: number): void {
  const t = g.towers.find((x) => x.id === id)!;
  g.money += sellValue(t); g.towers = g.towers.filter((x) => x !== t);
}
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export interface Stats { power: number; every: number; range: number; splash: number; targets: number; slow: number }
export function statsOf(g: Game, t: Tower): Stats {
  const k = KINDS[t.kind];
  const s: Stats = { power: k.power, every: k.every, range: k.range, splash: k.splash, targets: 1, slow: 0 };
  const a = t.rama === 'a', b = t.rama === 'b';
  if (k.job && t.lvl >= 2) { s.power *= 1.7; s.range += 0.2; }
  if (k.job && t.lvl === 3) s.power *= 1.25;
  if (t.kind === 'impresora') { if (a) s.targets = 3; if (b) { s.range += 1.4; s.every *= 0.5; } }
  if (t.kind === 'suajadora') { if (a) { s.splash = 1.7; s.power *= 1.4; } if (b) s.every *= 0.5; }
  if (t.kind === 'pegadora') { if (a) { s.slow = 0.45; s.power *= 1.3; } if (b) s.power *= 2; }
  if (t.kind === 'barnizadora' && a) s.power *= 2;
  if (t.kind === 'contador' && a) s.power *= 3;
  if (t.kind === 'cafetera') { if (t.lvl >= 2) s.power = 0.38; if (a) s.power = 0.6; if (b) s.range = 2.9; }
  if (t.kind === 'freno') { if (t.lvl >= 2) s.power = 0.43; if (a) s.power = 0.55; if (b) s.range = 2.7; }
  const M = g.mejoras;
  if ((t.kind === 'impresora' && M.includes('cfdi')) || (t.kind === 'suajadora' && M.includes('filo')) || (t.kind === 'pegadora' && M.includes('cobrador'))) s.power *= 1.25;
  if (t.kind === 'contador' && M.includes('godin')) s.power *= 1.5;
  if (M.includes('extension')) s.range += 0.35;
  if (k.job) {
    // El café no se acumula: cuenta la cafetera más fuerte
    let boost = 0;
    for (const c of g.towers) if (c.kind === 'cafetera' && c.closed <= 0) { const q = statsOf(g, c); if (dist(c.x, c.y, t.x, t.y) <= q.range) boost = Math.max(boost, q.power); }
    if (M.includes('union') && g.towers.some((o) => o.kind !== t.kind && KINDS[o.kind].job && Math.abs(o.x - t.x) + Math.abs(o.y - t.y) === 1)) boost += 0.15;
    s.every = Math.max(2, s.every / (1 + boost));
  }
  return s;
}

// ---------- simulación ----------
const paths = MAPS.map((_, i) => pathOf(i));
export function posAt(map: number, d: number): [number, number] {
  const p = paths[map], i = Math.max(0, Math.min(p.length - 1, Math.floor(d))), n = p[Math.min(p.length - 1, i + 1)], f = Math.max(0, d) - i;
  return [p[i][0] + (n[0] - p[i][0]) * Math.min(1, f), p[i][1] + (n[1] - p[i][1]) * Math.min(1, f)];
}
export const pathLen = (map: number) => paths[map].length - 1;

export function step(g: Game): Fx[] {
  const fx: Fx[] = [];
  if (!g.running || g.over) return fx;
  g.tick++;
  while (g.queue.length && g.tick - g.t0 >= g.queue[0].at) {
    const { tipo } = g.queue.shift()!, T = TIPOS[tipo], h = hard(g.day);
    const needs = T.needs.map(([j, n]): [Job, number] => [j, Math.round(n * h)]);
    g.boxes.push({ id: g.uid++, tipo, d: 0, needs, max: needs[0][1], pay: T.pay, slow: 0, done: false });
  }
  const st = new Map(g.towers.map((t) => [t.id, statsOf(g, t)]));
  const live = g.towers.filter((t) => t.closed <= 0);
  for (const t of g.towers) if (t.closed > 0) t.closed--;

  const len = pathLen(g.map);
  const pos = new Map<number, [number, number]>();
  for (const b of g.boxes) {
    const [x, y] = posAt(g.map, b.d);
    let slow = b.slow > 0 ? 0.45 : 0;
    if (b.slow > 0) b.slow--;
    if (!b.done) for (const t of live) if (t.kind === 'freno') { const s = st.get(t.id)!; if (dist(t.x, t.y, x, y) <= s.range) slow = Math.max(slow, s.power); }
    if (b.tipo === 'dueno') slow *= 0.5;
    b.d += (TIPOS[b.tipo].speed * 1.15 * (1 - slow) * (g.mejoras.includes('banda') ? 0.9 : 1) * (b.done ? 1.8 : 1)) / TPS;
    pos.set(b.id, posAt(g.map, b.d));
    if (!b.done && (b.tipo === 'inspector' || b.tipo === 'sat')) {
      const [ix, iy] = pos.get(b.id)!;
      for (const t of g.towers) if (t.kind !== 'contador' && dist(t.x, t.y, ix, iy) <= (b.tipo === 'sat' ? 1.7 : 1.1)) t.closed = Math.max(t.closed, 40);
    }
  }

  for (const t of live) {
    const job = KINDS[t.kind].job;
    if (!job || t.closed > 0) continue;
    const s = st.get(t.id)!;
    if (t.cd > 0) t.cd--;
    if (t.cd > 0) continue;
    const near = g.boxes.filter((b) => !b.done && b.needs[0]?.[0] === job && dist(t.x, t.y, ...pos.get(b.id)!) <= s.range + 0.25)
      .sort((a, b) => (t.aim === 'primera' ? b.d - a.d : a.d - b.d));
    if (!near.length) continue;
    t.cd = s.every;
    const hit = new Set(near.slice(0, s.targets));
    if (s.splash) { const [cx, cy] = pos.get(near[0].id)!; for (const b of g.boxes) if (!b.done && b.needs[0]?.[0] === job && dist(cx, cy, ...pos.get(b.id)!) <= s.splash) hit.add(b); }
    for (const b of hit) {
      const n = Math.min(b.needs[0][1], s.power);
      b.needs[0][1] -= n; t.made += n;
      if (s.slow) b.slow = 16;
      fx.push({ type: 'hit', from: t.id, to: b.id, job });
      if (b.needs[0][1] > 0.001) continue;
      b.needs.shift();
      if (b.needs.length) { b.max = b.needs[0][1]; continue; }
      b.done = true; g.ok++; g.hoy[b.tipo] = (g.hoy[b.tipo] ?? 0) + 1;
      let pay = Math.ceil(b.pay / 5) + (g.mejoras.includes('vendedor') ? 1 : 0);
      if (b.tipo === 'premium' && g.towers.some((x) => x.kind === 'barnizadora' && x.rama === 'b')) pay += 3;
      g.money += pay; fx.push({ type: 'lista', id: b.id, pay, d: b.d });
    }
  }

  for (const b of g.boxes) if (b.d >= len && !b.done) {
    const job = b.needs[0][0];
    g.rep = Math.max(0, g.rep - TIPOS[b.tipo].hurt); g.bad++; g.malas++; g.failJob[job] = (g.failJob[job] ?? 0) + 1;
    fx.push({ type: 'reclamo', id: b.id, hurt: TIPOS[b.tipo].hurt, job });
  }
  g.boxes = g.boxes.filter((b) => b.d < len);
  if (g.rep <= 0) { g.over = 'perdio'; g.running = false; return fx; }
  if (!g.queue.length && !g.boxes.some((b) => !b.done)) { g.boxes = []; endDay(g, fx); }
  return fx;
}
export const stars = (g: Game) => (g.over !== 'gano' ? 0 : g.rep >= 18 ? 3 : g.rep >= 10 ? 2 : 1);

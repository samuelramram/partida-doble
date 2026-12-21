// Lo que la UI necesita para dibujar la planta, calculado puro desde el estado (sin DOM ni Canvas).
import { PLANT } from '../../data/balance';
import { MACHINES } from '../../data/machines';
import { staffedSet } from './crew';
import { footprint, type Belt, type Cell, type Layout, type PlacedMachine } from './layout';
import { openLotes } from './orders';
import type { Plant } from './plant';

export type MachineState = 'trabajando' | 'sinOperador' | 'esperando' | 'salidaLlena' | 'sinPedidos';

export const STATE_TEXT: Record<MachineState, string> = {
  trabajando: 'Trabajando',
  sinOperador: 'Sin operador',
  esperando: 'Esperando material',
  salidaLlena: 'Salida llena',
  sinPedidos: 'Sin pedidos',
};

export interface MachineStatus {
  state: MachineState;
  /** Avance del ciclo en curso, de 0 a 1 (0 si está parada). */
  progress: number;
  in: number;
  out: number;
  /** Nombre del operador asignado; null si no tiene (o no lo necesita). */
  operator: string | null;
}

export function machineStatus(plant: Plant, uid: string): MachineStatus {
  const m = plant.layout.machines.find((x) => x.uid === uid);
  if (!m) throw new Error(`No existe la máquina ${uid}`);
  const def = MACHINES[m.kind];
  const rt = plant.runtime.machines[uid] ?? { in: 0, out: 0, t: 0, done: 0, rr: 0 };
  const cycle = PLANT.machines[m.kind].cycle;
  const operator = plant.operators.find((o) => o.machine === uid)?.name ?? null;
  const base = { in: rt.in, out: rt.out, operator };

  if (rt.t > 0) return { ...base, state: 'trabajando', progress: Math.min(1, rt.t / cycle) };
  let state: MachineState = 'esperando';
  if (def.needsOperator && !staffedSet(plant.operators, plant.layout).has(uid)) state = 'sinOperador';
  else if ((def.input === null || def.output === null) && openLotes(plant.orders) === 0) state = 'sinPedidos';
  else if (def.output !== null && rt.out >= PLANT.bufferSize) state = 'salidaLlena';
  return { ...base, state, progress: 0 };
}

export type Point = [number, number];

const DIRS: Cell[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

const center = ([x, y]: Cell): Point => [x + 0.5, y + 0.5];

/** Punto en la frontera entre la celda `c` y la máquina vecina (en unidades de celda). */
function edgeToward(c: Cell, machine: Set<string>): Point | null {
  for (const [dx, dy] of DIRS) {
    if (machine.has(`${c[0] + dx},${c[1] + dy}`)) return [c[0] + 0.5 + dx * 0.5, c[1] + 0.5 + dy * 0.5];
  }
  return null;
}

/**
 * Polilínea de una banda, en unidades de celda: del borde de la máquina que entrega, por el centro de cada celda de
 * su ruta, al borde de la que recibe. Si las máquinas se tocan, es un punto en la frontera.
 */
export function beltPoints(layout: Layout, belt: Belt): Point[] {
  const from = layout.machines.find((m) => m.uid === belt.from);
  const to = layout.machines.find((m) => m.uid === belt.to);
  if (!from || !to) return [];
  const cellsOf = (cells: Cell[]) => new Set(cells.map(([x, y]) => `${x},${y}`));
  const src = cellsOf(footprint(from));
  const dst = cellsOf(footprint(to));
  if (belt.path.length === 0) {
    for (const c of footprint(from)) {
      const p = edgeToward(c, dst);
      if (p) return [p, p];
    }
    return [];
  }
  const first = belt.path[0];
  const last = belt.path[belt.path.length - 1];
  const start = edgeToward(first, src) ?? center(first);
  const end = edgeToward(last, dst) ?? center(last);
  return [start, ...belt.path.map(center), end];
}

/** Punto a una fracción `f` (0–1) del largo de la polilínea. */
export function pointAt(pts: readonly Point[], f: number): Point {
  if (pts.length === 0) return [0, 0];
  if (pts.length === 1) return [pts[0][0], pts[0][1]];
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  if (total === 0) return [pts[0][0], pts[0][1]];
  let left = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] || i === seg.length - 1) {
      const k = seg[i] === 0 ? 0 : Math.min(1, left / seg[i]);
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
    }
    left -= seg[i];
  }
  return [pts[pts.length - 1][0], pts[pts.length - 1][1]];
}

/**
 * Posición (0 = salida, 1 = entrada) de cada lote en una banda, según los ticks que le faltan.
 * `frac` (0–1) es cuánto del tick actual ya pasó, para animar suave entre ticks.
 */
export function lotePositions(lotes: readonly number[], transit: number, frac: number): number[] {
  if (transit <= 0) return lotes.map(() => 1);
  return lotes.map((r) => Math.max(0, Math.min(1, 1 - Math.max(0, r - frac) / transit)));
}

/** Máquina en la posición (x, y) en unidades de celda, o null. */
export function machineAt(layout: Layout, x: number, y: number): PlacedMachine | null {
  return (
    layout.machines.find((m) => {
      const { w, h } = MACHINES[m.kind];
      return x >= m.x && x < m.x + w && y >= m.y && y < m.y + h;
    }) ?? null
  );
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Banda cuyo trazo pasa a menos de `tol` celdas de (x, y), o null. */
export function beltAt(layout: Layout, x: number, y: number, tol = 0.25): Belt | null {
  for (const b of layout.belts) {
    const pts = beltPoints(layout, b);
    for (let i = 1; i < pts.length; i++) if (distToSegment([x, y], pts[i - 1], pts[i]) <= tol) return b;
    if (pts.length === 1 && Math.hypot(x - pts[0][0], y - pts[0][1]) <= tol) return b;
  }
  return null;
}

/** Dónde se dibuja la pestaña de salida (centro del lado derecho), o null si la máquina no entrega nada. */
export function outputPort(m: PlacedMachine): Point | null {
  const def = MACHINES[m.kind];
  if (def.output === null) return null;
  return [m.x + def.w, m.y + def.h / 2];
}

// Layout de la planta (GDD §3.1, §11.5): máquinas en una cuadrícula y bandas trazadas solas entre ellas.
// Puro e inmutable: cada operación regresa un layout nuevo o truena con un mensaje para el jugador.
import { PLANT } from '../../data/balance';
import { MACHINES, type MachineKind } from '../../data/machines';

export type Cell = [number, number];

export interface PlacedMachine {
  uid: string;
  kind: MachineKind;
  x: number;
  y: number;
}

export interface Belt {
  uid: string;
  from: string;
  to: string;
  /** Celdas que ocupa, de la salida a la entrada. Vacía si las máquinas se tocan. */
  path: Cell[];
}

export interface Layout {
  machines: PlacedMachine[];
  belts: Belt[];
  nextUid: number;
}

export type PlaceError = 'fuera' | 'ocupado';

const PLACE_MSG: Record<PlaceError, string> = {
  fuera: 'No cabe: se sale de la nave',
  ocupado: 'Ahí ya hay algo',
};

export function emptyLayout(): Layout {
  return { machines: [], belts: [], nextUid: 1 };
}

export function footprintAt(kind: MachineKind, x: number, y: number): Cell[] {
  const { w, h } = MACHINES[kind];
  const cells: Cell[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) cells.push([x + dx, y + dy]);
  return cells;
}

export function footprint(m: PlacedMachine): Cell[] {
  return footprintAt(m.kind, m.x, m.y);
}

const key = (x: number, y: number) => `${x},${y}`;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < PLANT.gridW && y < PLANT.gridH;

/** Celdas ocupadas, sin contar la máquina `ignore` ni sus bandas. */
function occupied(layout: Layout, ignore?: string): Set<string> {
  const set = new Set<string>();
  for (const m of layout.machines) {
    if (m.uid === ignore) continue;
    for (const [x, y] of footprint(m)) set.add(key(x, y));
  }
  for (const b of layout.belts) {
    if (ignore && (b.from === ignore || b.to === ignore)) continue;
    for (const [x, y] of b.path) set.add(key(x, y));
  }
  return set;
}

function placeError(layout: Layout, kind: MachineKind, x: number, y: number, ignore?: string): PlaceError | null {
  const cells = footprintAt(kind, x, y);
  if (cells.some(([cx, cy]) => !inside(cx, cy))) return 'fuera';
  const occ = occupied(layout, ignore);
  if (cells.some(([cx, cy]) => occ.has(key(cx, cy)))) return 'ocupado';
  return null;
}

/** ¿Cabe aquí? `ignore`: la máquina que se está moviendo (su propio lugar no cuenta como ocupado). */
export function canPlace(layout: Layout, kind: MachineKind, x: number, y: number, ignore?: string): PlaceError | null {
  return placeError(layout, kind, x, y, ignore);
}

export function placeMachine(
  layout: Layout,
  kind: MachineKind,
  x: number,
  y: number,
): { layout: Layout; uid: string } {
  const err = placeError(layout, kind, x, y);
  if (err) throw new Error(PLACE_MSG[err]);
  const uid = `m${layout.nextUid}`;
  return {
    uid,
    layout: { ...layout, machines: [...layout.machines, { uid, kind, x, y }], nextUid: layout.nextUid + 1 },
  };
}

export function removeMachine(layout: Layout, uid: string): Layout {
  return {
    ...layout,
    machines: layout.machines.filter((m) => m.uid !== uid),
    belts: layout.belts.filter((b) => b.from !== uid && b.to !== uid),
  };
}

const DIRS: Cell[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** Celdas vecinas (4 direcciones) del contorno de una máquina, en orden determinista. */
function rim(m: PlacedMachine): Cell[] {
  const own = new Set(footprint(m).map(([x, y]) => key(x, y)));
  const seen = new Set<string>();
  const out: Cell[] = [];
  for (const [x, y] of footprint(m)) {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const k = key(nx, ny);
      if (!inside(nx, ny) || own.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push([nx, ny]);
    }
  }
  return out;
}

/** Ruta más corta (BFS) entre dos máquinas por celdas libres; [] si se tocan; null si no hay. */
function route(layout: Layout, from: PlacedMachine, to: PlacedMachine): Cell[] | null {
  const toCells = new Set(footprint(to).map(([x, y]) => key(x, y)));
  if (rim(from).some(([x, y]) => toCells.has(key(x, y)))) return [];
  const occ = occupied(layout);
  const goals = new Set(rim(to).map(([x, y]) => key(x, y)));
  const prev = new Map<string, string | null>();
  const queue: Cell[] = [];
  for (const [x, y] of rim(from)) {
    const k = key(x, y);
    if (occ.has(k)) continue;
    prev.set(k, null);
    queue.push([x, y]);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    const k = key(x, y);
    if (goals.has(k)) {
      const path: Cell[] = [];
      for (let c: string | null = k; c !== null; c = prev.get(c)!) {
        const [px, py] = c.split(',').map(Number);
        path.unshift([px, py]);
      }
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const nk = key(nx, ny);
      if (!inside(nx, ny) || occ.has(nk) || prev.has(nk)) continue;
      prev.set(nk, k);
      queue.push([nx, ny]);
    }
  }
  return null;
}

function machine(layout: Layout, uid: string): PlacedMachine {
  const m = layout.machines.find((x) => x.uid === uid);
  if (!m) throw new Error(`No existe la máquina ${uid}`);
  return m;
}

function buildBelt(layout: Layout, fromUid: string, toUid: string, uid: string): Belt {
  if (fromUid === toUid) throw new Error('Una máquina no se puede conectar consigo misma');
  const from = machine(layout, fromUid);
  const to = machine(layout, toUid);
  const out = MACHINES[from.kind].output;
  if (!out) throw new Error(`${MACHINES[from.kind].name} no tiene salida`);
  if (MACHINES[to.kind].input !== out) {
    throw new Error(`No embona: ${MACHINES[from.kind].name} no surte a ${MACHINES[to.kind].name}`);
  }
  if (layout.belts.some((b) => b.from === fromUid && b.to === toUid)) throw new Error('Esas máquinas ya están conectadas');
  const path = route(layout, from, to);
  if (!path) throw new Error('No hay ruta libre para la banda');
  return { uid, from: fromUid, to: toUid, path };
}

export function connect(layout: Layout, fromUid: string, toUid: string): Layout {
  const belt = buildBelt(layout, fromUid, toUid, `b${layout.nextUid}`);
  return { ...layout, belts: [...layout.belts, belt], nextUid: layout.nextUid + 1 };
}

export function disconnect(layout: Layout, beltUid: string): Layout {
  return { ...layout, belts: layout.belts.filter((b) => b.uid !== beltUid) };
}

/** Mueve una máquina y vuelve a trazar sus bandas; las que ya no tienen ruta se quitan (`dropped`). */
export function moveMachine(layout: Layout, uid: string, x: number, y: number): { layout: Layout; dropped: number } {
  const m = machine(layout, uid);
  const err = placeError(layout, m.kind, x, y, uid);
  if (err) throw new Error(PLACE_MSG[err]);
  const mine = layout.belts.filter((b) => b.from === uid || b.to === uid);
  let next: Layout = {
    ...layout,
    machines: layout.machines.map((k) => (k.uid === uid ? { ...k, x, y } : k)),
    belts: layout.belts.filter((b) => b.from !== uid && b.to !== uid),
  };
  let dropped = 0;
  for (const b of mine) {
    try {
      next = { ...next, belts: [...next.belts, buildBelt(next, b.from, b.to, b.uid)] };
    } catch {
      dropped++;
    }
  }
  return { layout: next, dropped };
}

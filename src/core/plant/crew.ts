// Operadores (GDD §3.3): cada máquina que lo necesita corre solo con uno asignado.
import { MACHINES } from '../../data/machines';
import { OPERATOR_NAMES } from '../../data/people';
import type { Layout } from './layout';

export interface Operator {
  id: string;
  name: string;
  /** Máquina asignada, o null si está libre. */
  machine: string | null;
}

export function hireOperator(ops: readonly Operator[]): Operator[] {
  const n = ops.reduce((max, o) => Math.max(max, Number(o.id.slice(1))), 0) + 1;
  const base = OPERATOR_NAMES[(n - 1) % OPERATOR_NAMES.length];
  const round = Math.floor((n - 1) / OPERATOR_NAMES.length);
  const name = round === 0 ? base : `${base} ${round + 1}`;
  return [...ops, { id: `o${n}`, name, machine: null }];
}

export function assignOperator(
  ops: readonly Operator[],
  layout: Layout,
  opId: string,
  machineUid: string | null,
): Operator[] {
  if (!ops.some((o) => o.id === opId)) throw new Error(`No existe el operador ${opId}`);
  if (machineUid !== null) {
    const m = layout.machines.find((x) => x.uid === machineUid);
    if (!m) throw new Error(`No existe la máquina ${machineUid}`);
    if (!MACHINES[m.kind].needsOperator) throw new Error(`${MACHINES[m.kind].name} no necesita operador`);
  }
  return ops.map((o) => {
    if (o.id === opId) return { ...o, machine: machineUid };
    if (machineUid !== null && o.machine === machineUid) return { ...o, machine: null };
    return o;
  });
}

/** Máquinas con operador que existen en el layout. */
export function staffedSet(ops: readonly Operator[], layout: Layout): Set<string> {
  const exists = new Set(layout.machines.map((m) => m.uid));
  return new Set(ops.filter((o) => o.machine !== null && exists.has(o.machine)).map((o) => o.machine!));
}

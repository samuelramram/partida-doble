// Ediciones de la planta que respetan las reglas del juego (la línea nunca se queda sin un tipo de máquina).
import { PLANT } from '../../data/balance';
import { MACHINES } from '../../data/machines';
import { assignOperator } from './crew';
import { connect, disconnect, moveMachine, placeMachine, removeMachine, type PlacedMachine } from './layout';
import type { Plant } from './plant';

export function removePlantMachine(plant: Plant, uid: string): Plant {
  const m = plant.layout.machines.find((x) => x.uid === uid);
  if (!m) throw new Error(`No existe la máquina ${uid}`);
  if (plant.layout.machines.filter((x) => x.kind === m.kind).length < 2) {
    throw new Error(`Es la única ${MACHINES[m.kind].name}: sin ella la línea se para`);
  }
  return {
    ...plant,
    layout: removeMachine(plant.layout, uid),
    operators: plant.operators.map((o) => (o.machine === uid ? { ...o, machine: null } : o)),
  };
}

/** Quita una máquina de la nave y la regresa al almacén de máquinas (se pagó: no se pierde). */
export function storePlantMachine(plant: Plant, uid: string): Plant {
  const m = plant.layout.machines.find((x) => x.uid === uid);
  if (!m) throw new Error(`No existe la máquina ${uid}`);
  const p = removePlantMachine(plant, uid);
  return { ...p, stock: [...p.stock, m.kind] };
}

export function movePlantMachine(plant: Plant, uid: string, x: number, y: number): { plant: Plant; dropped: number } {
  const { layout, dropped } = moveMachine(plant.layout, uid, x, y);
  return { plant: { ...plant, layout }, dropped };
}

export function connectPlant(plant: Plant, from: string, to: string): Plant {
  return { ...plant, layout: connect(plant.layout, from, to) };
}

export function disconnectPlant(plant: Plant, beltUid: string): Plant {
  return { ...plant, layout: disconnect(plant.layout, beltUid) };
}

export function assignPlant(plant: Plant, opId: string, machineUid: string | null): Plant {
  return { ...plant, operators: assignOperator(plant.operators, plant.layout, opId, machineUid) };
}

/** Lo que embargan tras una clausura (GDD §6.5): la máquina más cara que tenga repuesto; la más nueva si empatan. */
export function embargoTarget(plant: Plant): PlacedMachine | null {
  const count = (kind: string) => plant.layout.machines.filter((m) => m.kind === kind).length;
  let best: PlacedMachine | null = null;
  for (const m of plant.layout.machines) {
    if (count(m.kind) < 2) continue;
    if (!best || PLANT.machines[m.kind].price >= PLANT.machines[best.kind].price) best = m;
  }
  return best;
}

/** Coloca en la nave una máquina comprada (la del lugar `index` del almacén de máquinas). */
export function placeFromStock(plant: Plant, index: number, x: number, y: number): Plant {
  const kind = plant.stock[index];
  if (!kind) throw new Error('No hay esa máquina por colocar');
  const { layout } = placeMachine(plant.layout, kind, x, y);
  return { ...plant, layout, stock: plant.stock.filter((_, i) => i !== index) };
}

import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { Rng } from '../rng';
import { connect, emptyLayout, placeMachine } from './layout';
import { advancePlant, newPlant, startPlantMonth, type Plant } from './plant';
import { beltAt, beltPoints, lotePositions, machineAt, machineStatus, outputPort, pointAt } from './view';

const T0 = 1_700_000_000_000;
const started = (): Plant => startPlantMonth(newPlant(11, T0), new Rng(4), { ejercicio: 1, mes: 1 });
const uidOf = (p: Plant, kind: string) => p.layout.machines.find((m) => m.kind === kind)!.uid;

describe('estado de cada máquina para dibujarla', () => {
  it('sin pedidos todo está parado esperando', () => {
    const p = newPlant(11, T0);
    expect(machineStatus(p, uidOf(p, 'almacen')).state).toBe('sinPedidos');
    expect(machineStatus(p, uidOf(p, 'impresora')).state).toBe('esperando');
  });

  it('con pedidos, la línea trabaja y reporta el avance del ciclo entre 0 y 1', () => {
    const p = advancePlant(started(), 200).plant;
    const s = machineStatus(p, uidOf(p, 'impresora'));
    expect(['trabajando', 'esperando', 'salidaLlena']).toContain(s.state);
    const all = p.layout.machines.map((m) => machineStatus(p, m.uid));
    expect(all.some((x) => x.state === 'trabajando')).toBe(true);
    for (const x of all) {
      expect(x.progress).toBeGreaterThanOrEqual(0);
      expect(x.progress).toBeLessThanOrEqual(1);
    }
  });

  it('una máquina que necesita operador y no lo tiene dice "sinOperador"', () => {
    const p0 = started();
    const imp = uidOf(p0, 'impresora');
    const p = advancePlant({ ...p0, operators: p0.operators.map((o) => (o.machine === imp ? { ...o, machine: null } : o)) }, 300).plant;
    expect(machineStatus(p, imp).state).toBe('sinOperador');
    expect(machineStatus(p, imp).operator).toBeNull();
  });

  it('trae el nombre del operador asignado y los buffers', () => {
    const p = advancePlant(started(), 400).plant;
    const s = machineStatus(p, uidOf(p, 'impresora'));
    expect(typeof s.operator).toBe('string');
    expect(s.in).toBeGreaterThanOrEqual(0);
    expect(s.out).toBeLessThanOrEqual(PLANT.bufferSize);
  });
});

describe('geometría de las bandas', () => {
  it('una banda de una celda va del borde de la salida al borde de la entrada, pasando por el centro de la celda', () => {
    const p = newPlant(11, T0);
    const belt = p.layout.belts[0]; // almacén (x 0–1, y 4–5) → impresora (x 3–5)
    const pts = beltPoints(p.layout, belt);
    expect(pts[0][0]).toBe(2); // borde derecho del almacén
    expect(pts[pts.length - 1][0]).toBe(3); // borde izquierdo de la impresora
    expect(pts).toContainEqual([2.5, belt.path[0][1] + 0.5]);
  });

  it('una banda con vuelta pasa por cada celda de su ruta', () => {
    const a = placeMachine(emptyLayout(), 'almacen', 0, 0);
    const b0 = placeMachine(a.layout, 'impresora', 5, 6);
    const l = connect(b0.layout, a.uid, b0.uid);
    const b = l.belts[0];
    const pts = beltPoints(l, b);
    expect(pts.length).toBe(b.path.length + 2);
    for (let i = 1; i < pts.length - 1; i++) expect(pts[i]).toEqual([b.path[i - 1][0] + 0.5, b.path[i - 1][1] + 0.5]);
  });

  it('máquinas pegadas: la banda es un punto en la frontera', () => {
    const a = placeMachine(emptyLayout(), 'almacen', 0, 0);
    const b = placeMachine(a.layout, 'impresora', 2, 0);
    const l = connect(b.layout, a.uid, b.uid);
    const pts = beltPoints(l, l.belts[0]);
    expect(pts.length).toBeGreaterThanOrEqual(1);
    for (const p of pts) expect(p[0]).toBe(2);
  });

  it('pointAt recorre la polilínea por distancia: 0 = inicio, 1 = fin, 0.5 = mitad del largo', () => {
    const pts: [number, number][] = [[0, 0], [2, 0], [2, 2]];
    expect(pointAt(pts, 0)).toEqual([0, 0]);
    expect(pointAt(pts, 1)).toEqual([2, 2]);
    expect(pointAt(pts, 0.5)).toEqual([2, 0]);
    expect(pointAt(pts, 0.25)).toEqual([1, 0]);
    expect(pointAt([[1, 1]], 0.7)).toEqual([1, 1]);
  });

  it('los lotes en la banda se ubican por lo que les falta, y se adelantan con la fracción del tick', () => {
    const transit = 3 * PLANT.beltTicksPerCell;
    expect(lotePositions([transit, 0], transit, 0)).toEqual([0, 1]);
    expect(lotePositions([transit], transit, 0.5)[0]).toBeCloseTo(0.5 / transit);
    // nunca pasan del final
    expect(lotePositions([0], transit, 0.9)).toEqual([1]);
  });
});

describe('qué hay bajo el cursor', () => {
  it('machineAt encuentra la máquina por celda', () => {
    const p = newPlant(11, T0);
    const imp = p.layout.machines.find((m) => m.kind === 'impresora')!;
    expect(machineAt(p.layout, imp.x + 0.5, imp.y + 1.9)?.uid).toBe(imp.uid);
    expect(machineAt(p.layout, 8.5, 0.5)).toBeNull();
  });

  it('beltAt encuentra la banda cerca de su trazo', () => {
    const p = newPlant(11, T0);
    const b = p.layout.belts[0];
    const [cx, cy] = b.path[0];
    expect(beltAt(p.layout, cx + 0.5, cy + 0.55)?.uid).toBe(b.uid);
    expect(beltAt(p.layout, cx + 0.5, cy - 2)).toBeNull();
  });

  it('outputPort: la pestaña de salida va al centro del lado derecho, solo si la máquina entrega algo', () => {
    const p = newPlant(11, T0);
    const alm = p.layout.machines.find((m) => m.kind === 'almacen')!;
    const emb = p.layout.machines.find((m) => m.kind === 'embarque')!;
    expect(outputPort(alm)).toEqual([alm.x + 2, alm.y + 1]);
    expect(outputPort(emb)).toBeNull();
  });
});

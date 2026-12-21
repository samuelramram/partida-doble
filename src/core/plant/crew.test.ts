import { describe, expect, it } from 'vitest';
import { assignOperator, hireOperator, staffedSet, type Operator } from './crew';
import { removeMachine } from './layout';
import { startingLayout } from './starting';

const layout = startingLayout();
const uid = (kind: string) => layout.machines.find((m) => m.kind === kind)!.uid;

describe('operadores', () => {
  it('contratar da ids y nombres ficticios consecutivos', () => {
    let ops: Operator[] = [];
    ops = hireOperator(ops);
    ops = hireOperator(ops);
    expect(ops.map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(ops[0].name).not.toBe(ops[1].name);
    expect(ops.every((o) => o.machine === null)).toBe(true);
  });

  it('asignar pone a trabajar la máquina', () => {
    let ops = hireOperator([]);
    ops = assignOperator(ops, layout, 'o1', uid('impresora'));
    expect([...staffedSet(ops, layout)]).toEqual([uid('impresora')]);
  });

  it('si la máquina ya tenía operador, el anterior queda libre', () => {
    let ops = hireOperator(hireOperator([]));
    ops = assignOperator(ops, layout, 'o1', uid('pegadora'));
    ops = assignOperator(ops, layout, 'o2', uid('pegadora'));
    expect(ops.find((o) => o.id === 'o1')!.machine).toBeNull();
    expect(ops.find((o) => o.id === 'o2')!.machine).toBe(uid('pegadora'));
  });

  it('no se asigna a máquinas que no llevan operador o no existen', () => {
    const ops = hireOperator([]);
    expect(() => assignOperator(ops, layout, 'o1', uid('almacen'))).toThrow(/no necesita/);
    expect(() => assignOperator(ops, layout, 'o1', 'm999')).toThrow();
    expect(() => assignOperator(ops, layout, 'o9', uid('impresora'))).toThrow();
  });

  it('desasignar con null', () => {
    let ops = assignOperator(hireOperator([]), layout, 'o1', uid('suajadora'));
    ops = assignOperator(ops, layout, 'o1', null);
    expect(staffedSet(ops, layout).size).toBe(0);
  });

  it('un operador de una máquina quitada no cuenta', () => {
    const ops = assignOperator(hireOperator([]), layout, 'o1', uid('suajadora'));
    expect(staffedSet(ops, removeMachine(layout, uid('suajadora'))).size).toBe(0);
  });
});

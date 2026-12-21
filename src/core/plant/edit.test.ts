import { describe, expect, it } from 'vitest';
import { assignPlant, connectPlant, disconnectPlant, embargoTarget, movePlantMachine, placeFromStock, removePlantMachine } from './edit';
import { placeMachine } from './layout';
import { newPlant, type Plant } from './plant';

const base = () => newPlant(1, 0);
const uid = (p: Plant, kind: string) => p.layout.machines.find((m) => m.kind === kind)!.uid;
function withExtra(p: Plant, kind: Parameters<typeof placeMachine>[1], x: number, y: number): Plant {
  return { ...p, layout: placeMachine(p.layout, kind, x, y).layout };
}

describe('editar la planta', () => {
  it('no deja quitar la única máquina de su tipo', () => {
    const p = base();
    expect(() => removePlantMachine(p, uid(p, 'pegadora'))).toThrow(/única/);
  });

  it('quitar una repetida libera a su operador y sus bandas', () => {
    let p = withExtra(base(), 'pegadora', 10, 7);
    const extra = p.layout.machines[p.layout.machines.length - 1].uid;
    p = connectPlant(p, uid(p, 'suajadora'), extra);
    p = assignPlant(p, 'o3', extra);
    const after = removePlantMachine(p, extra);
    expect(after.layout.machines.some((m) => m.uid === extra)).toBe(false);
    expect(after.layout.belts.some((b) => b.to === extra)).toBe(false);
    expect(after.operators.find((o) => o.id === 'o3')!.machine).toBeNull();
  });

  it('mover, conectar, desconectar y asignar pasan al layout', () => {
    let p = base();
    const { plant, dropped } = movePlantMachine(p, uid(p, 'embarque'), 14, 7);
    expect(dropped).toBe(0);
    p = plant;
    expect(p.layout.machines.find((m) => m.kind === 'embarque')).toMatchObject({ x: 14, y: 7 });
    const belt = p.layout.belts[0].uid;
    p = disconnectPlant(p, belt);
    expect(p.layout.belts.some((b) => b.uid === belt)).toBe(false);
    p = assignPlant(p, 'o1', null);
    expect(p.operators[0].machine).toBeNull();
  });

  it('el embargo se lleva la máquina más cara que tenga repuesto', () => {
    expect(embargoTarget(base())).toBeNull();
    let p = withExtra(base(), 'suajadora', 0, 0);
    p = withExtra(p, 'impresora', 4, 7);
    const target = embargoTarget(p)!;
    expect(target.kind).toBe('impresora');
    // de las dos impresoras se va la más nueva
    expect(target.uid).toBe(p.layout.machines[p.layout.machines.length - 1].uid);
  });

  it('colocar una máquina comprada la saca del almacén de máquinas', () => {
    const p = { ...base(), stock: ['pegadora', 'impresora'] as Plant['stock'] };
    const after = placeFromStock(p, 1, 3, 7);
    expect(after.stock).toEqual(['pegadora']);
    expect(after.layout.machines[after.layout.machines.length - 1]).toMatchObject({ kind: 'impresora', x: 3, y: 7 });
    expect(() => placeFromStock(p, 0, 0, 4)).toThrow();
    expect(() => placeFromStock(p, 5, 3, 7)).toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { newRuntime, runTicks, type SimConfig, type SimEvent } from './sim';
import { startingLayout } from './starting';

const layout = startingLayout();
const uidOf = (kind: string) => layout.machines.find((m) => m.kind === kind)!.uid;
const allStaffed = new Set(layout.machines.map((m) => m.uid));
const sinMerma: SimConfig = {
  ...PLANT,
  machines: Object.fromEntries(
    Object.entries(PLANT.machines).map(([k, v]) => [k, { ...v, merma: 0 }]),
  ) as unknown as SimConfig['machines'],
};
const count = (ev: SimEvent[], type: SimEvent['type']) => ev.filter((e) => e.type === type).length;

describe('simulación de la planta', () => {
  it('la línea inicial saca cajas al ritmo de su cuello de botella', () => {
    const { events } = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: Infinity }, 3600, sinMerma);
    const cajas = count(events, 'embarcado');
    // la pegadora (170 s) manda: ~21 por hora menos el arranque de la línea
    expect(cajas).toBeGreaterThanOrEqual(15);
    expect(cajas).toBeLessThanOrEqual(21);
    expect(count(events, 'merma')).toBe(0);
  });

  it('el almacén compra cartón solo cuando se le acaba y hay pedidos', () => {
    const { events } = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: Infinity }, 600, sinMerma);
    const compras = events.filter((e) => e.type === 'compra');
    expect(compras[0]).toMatchObject({ type: 'compra', lotes: PLANT.compraLotes, tick: 1 });
    const sinPedidos = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: 0 }, 3600, sinMerma);
    expect(sinPedidos.events).toEqual([]);
  });

  it('una máquina sin operador se para y la línea se atora sin desbordar buffers', () => {
    const staffed = new Set(allStaffed);
    staffed.delete(uidOf('pegadora'));
    const r = runTicks(newRuntime(layout, 1), layout, { staffed, demand: Infinity }, 5000, sinMerma);
    expect(count(r.events, 'embarcado')).toBe(0);
    for (const [uid, m] of Object.entries(r.runtime.machines)) {
      // el almacén guarda la compra completa; los demás buffers topan en bufferSize
      expect(m.in).toBeLessThanOrEqual(uid === uidOf('almacen') ? PLANT.compraLotes : PLANT.bufferSize);
      expect(m.out).toBeLessThanOrEqual(PLANT.bufferSize);
    }
    expect(r.runtime.machines[uidOf('pegadora')].in).toBe(PLANT.bufferSize);
  });

  it('la merma tira lotes y lo reporta', () => {
    const cfg: SimConfig = {
      ...sinMerma,
      machines: { ...sinMerma.machines, impresora: { ...sinMerma.machines.impresora, merma: 1 } },
    };
    const r = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: Infinity }, 2000, cfg);
    expect(count(r.events, 'embarcado')).toBe(0);
    expect(count(r.events, 'merma')).toBeGreaterThan(0);
    expect(r.events.find((e) => e.type === 'merma')).toMatchObject({ kind: 'impresora' });
  });

  it('la banda tarda según su largo', () => {
    const r = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: Infinity }, 400, sinMerma);
    // almacén → impresora: 1 celda de banda; el primer lote llega en ciclo del almacén + 1 celda
    const belt = layout.belts[0];
    expect(belt.path).toHaveLength(1);
    const imp = r.runtime.machines[uidOf('impresora')];
    expect(imp.in + (imp.t > 0 ? 1 : 0) + imp.done).toBeGreaterThan(0);
    const early = runTicks(newRuntime(layout, 1), layout, { staffed: allStaffed, demand: Infinity }, PLANT.machines.almacen.cycle, sinMerma);
    expect(early.runtime.belts[belt.uid].lotes).toEqual([PLANT.beltTicksPerCell]);
  });

  it('es determinista con la misma semilla y cambia con otra', () => {
    const a = runTicks(newRuntime(layout, 7), layout, { staffed: allStaffed, demand: Infinity }, 7200);
    const b = runTicks(newRuntime(layout, 7), layout, { staffed: allStaffed, demand: Infinity }, 7200);
    const c = runTicks(newRuntime(layout, 8), layout, { staffed: allStaffed, demand: Infinity }, 7200);
    expect(a).toEqual(b);
    expect(JSON.stringify(a.events)).not.toBe(JSON.stringify(c.events));
  });

  it('correr en dos tramos da lo mismo que en uno', () => {
    const ctx = { staffed: allStaffed, demand: Infinity };
    const whole = runTicks(newRuntime(layout, 3), layout, ctx, 5000);
    const first = runTicks(newRuntime(layout, 3), layout, ctx, 2000);
    const second = runTicks(first.runtime, layout, ctx, 3000);
    expect(second.runtime).toEqual(whole.runtime);
    expect([...first.events, ...second.events]).toEqual(whole.events);
  });

  it('no surte más de lo que piden los pedidos', () => {
    const ctx = { staffed: allStaffed, demand: 5 };
    const a = runTicks(newRuntime(layout, 1), layout, ctx, 4000, sinMerma);
    expect(count(a.events, 'embarcado')).toBe(5);
    // en dos tramos, descontando lo ya surtido, tampoco
    const p1 = runTicks(newRuntime(layout, 1), layout, ctx, 1300, sinMerma);
    const n1 = count(p1.events, 'embarcado');
    const p2 = runTicks(p1.runtime, layout, { ...ctx, demand: 5 - n1 }, 4000, sinMerma);
    expect(n1 + count(p2.events, 'embarcado')).toBe(5);
  });

  it('se adapta si el layout cambia: máquinas nuevas entran, las quitadas se olvidan', () => {
    const rt = newRuntime(layout, 1);
    const small = { ...layout, machines: layout.machines.slice(0, 2), belts: layout.belts.slice(0, 1) };
    const r = runTicks(rt, small, { staffed: allStaffed, demand: Infinity }, 10);
    expect(Object.keys(r.runtime.machines)).toEqual(small.machines.map((m) => m.uid));
    expect(Object.keys(r.runtime.belts)).toEqual([small.belts[0].uid]);
  });
});

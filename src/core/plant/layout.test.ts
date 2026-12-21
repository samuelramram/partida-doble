import { describe, expect, it } from 'vitest';
import {
  canPlace,
  connect,
  disconnect,
  emptyLayout,
  footprint,
  moveMachine,
  placeMachine,
  removeMachine,
  type Layout,
} from './layout';

function put(layout: Layout, kind: Parameters<typeof placeMachine>[1], x: number, y: number) {
  return placeMachine(layout, kind, x, y);
}

describe('cuadrícula de la planta', () => {
  it('una máquina ocupa su tamaño completo', () => {
    const { layout, uid } = put(emptyLayout(), 'impresora', 2, 3);
    const m = layout.machines.find((x) => x.uid === uid)!;
    expect(footprint(m)).toEqual([
      [2, 3], [3, 3], [4, 3],
      [2, 4], [3, 4], [4, 4],
    ]);
  });

  it('no se sale de la nave de 16×10', () => {
    expect(canPlace(emptyLayout(), 'impresora', 14, 0)).toBe('fuera');
    expect(canPlace(emptyLayout(), 'impresora', 13, 8)).toBeNull();
    expect(canPlace(emptyLayout(), 'almacen', -1, 0)).toBe('fuera');
    expect(canPlace(emptyLayout(), 'almacen', 0, 9)).toBe('fuera');
  });

  it('no se enciman máquinas', () => {
    const { layout } = put(emptyLayout(), 'impresora', 2, 3);
    expect(canPlace(layout, 'almacen', 4, 4)).toBe('ocupado');
    expect(canPlace(layout, 'almacen', 5, 4)).toBeNull();
    expect(() => put(layout, 'almacen', 4, 4)).toThrow();
  });

  it('asigna uids consecutivos', () => {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0);
    l = a.layout;
    const b = put(l, 'embarque', 10, 0);
    expect([a.uid, b.uid]).toEqual(['m1', 'm2']);
  });

  it('quitar una máquina quita sus bandas', () => {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0); l = a.layout;
    const b = put(l, 'impresora', 5, 0); l = b.layout;
    l = connect(l, a.uid, b.uid);
    expect(l.belts).toHaveLength(1);
    l = removeMachine(l, b.uid);
    expect(l.machines).toHaveLength(1);
    expect(l.belts).toHaveLength(0);
  });
});

describe('bandas (conexiones dibujadas)', () => {
  function pair() {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0); l = a.layout;
    const b = put(l, 'impresora', 6, 0); l = b.layout;
    return { l, a: a.uid, b: b.uid };
  }

  it('traza la ruta más corta por celdas libres', () => {
    const { l, a, b } = pair();
    const belt = connect(l, a, b).belts[0];
    // almacén ocupa x 0–1; impresora empieza en x 6: celdas 2..5 en la fila 0
    expect(belt.path).toEqual([[2, 0], [3, 0], [4, 0], [5, 0]]);
    expect(belt).toMatchObject({ from: a, to: b, uid: 'b3' });
  });

  it('es determinista', () => {
    const { l, a, b } = pair();
    expect(connect(l, a, b)).toEqual(connect(l, a, b));
  });

  it('si las máquinas se tocan, la banda no ocupa celdas', () => {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0); l = a.layout;
    const b = put(l, 'impresora', 2, 0); l = b.layout;
    expect(connect(l, a.uid, b.uid).belts[0].path).toEqual([]);
  });

  it('solo conecta salida con la entrada que embona', () => {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0); l = a.layout;
    const p = put(l, 'pegadora', 6, 0); l = p.layout;
    const e = put(l, 'embarque', 6, 4); l = e.layout;
    expect(() => connect(l, a.uid, p.uid)).toThrow(/embona/);
    expect(() => connect(l, e.uid, a.uid)).toThrow(/salida/);
    expect(() => connect(l, a.uid, a.uid)).toThrow();
  });

  it('no repite la misma conexión', () => {
    const { l, a, b } = pair();
    expect(() => connect(connect(l, a, b), a, b)).toThrow(/ya/);
  });

  it('las bandas no se cruzan ni pasan por máquinas', () => {
    const { l, a, b } = pair();
    const l2 = connect(l, a, b);
    const used = new Set(l2.belts[0].path.map(([x, y]) => `${x},${y}`));
    expect(canPlace(l2, 'almacen', 3, 0)).toBe('ocupado');
    // otra pareja que tiene que rodear la banda existente
    let l3 = l2;
    const c = put(l3, 'almacen', 2, 2); l3 = c.layout;
    const d = put(l3, 'impresora', 10, 4); l3 = d.layout;
    const p = connect(l3, c.uid, d.uid).belts[1].path;
    expect(p.some(([x, y]) => used.has(`${x},${y}`))).toBe(false);
  });

  it('avisa si no hay ruta', () => {
    let l = emptyLayout();
    const a = put(l, 'almacen', 0, 0); l = a.layout;
    // encierra el almacén con máquinas
    l = put(l, 'suajadora', 2, 0).layout;
    l = put(l, 'suajadora', 0, 2).layout;
    l = put(l, 'suajadora', 2, 2).layout;
    const b = put(l, 'impresora', 10, 6); l = b.layout;
    expect(() => connect(l, a.uid, b.uid)).toThrow(/ruta/);
  });

  it('desconectar libera las celdas', () => {
    const { l, a, b } = pair();
    const l2 = connect(l, a, b);
    const l3 = disconnect(l2, l2.belts[0].uid);
    expect(l3.belts).toHaveLength(0);
    expect(canPlace(l3, 'almacen', 3, 0)).toBeNull();
  });

  it('mover una máquina vuelve a trazar sus bandas', () => {
    const { l, a, b } = pair();
    const l2 = connect(l, a, b);
    const { layout, dropped } = moveMachine(l2, b, 6, 5);
    expect(dropped).toBe(0);
    expect(layout.belts).toHaveLength(1);
    expect(layout.belts[0].uid).toBe(l2.belts[0].uid);
    expect(layout.machines.find((m) => m.uid === b)).toMatchObject({ x: 6, y: 5 });
  });

  it('mover a un lugar ocupado truena y no cambia nada', () => {
    const { l, b } = pair();
    expect(() => moveMachine(l, b, 0, 0)).toThrow();
    expect(moveMachine(l, b, 6, 0).layout).toEqual(l);
  });

  it('una máquina puede moverse encima de su propia banda', () => {
    const { l, a, b } = pair();
    expect(a).toBe('m1');
    const l2 = connect(l, a, b);
    const { layout, dropped } = moveMachine(l2, b, 2, 0);
    expect(dropped).toBe(0);
    expect(layout.belts[0].path).toEqual([]);
  });
});

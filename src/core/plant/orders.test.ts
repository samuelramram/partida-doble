import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { Rng } from '../rng';
import { generateOrders, monthLotes, openLotes, shipLotes } from './orders';

describe('pedidos del mes', () => {
  it('la carga del mes crece con el mes y el ejercicio', () => {
    expect(monthLotes(1, 1)).toBe(PLANT.lotesBase);
    expect(monthLotes(2, 1)).toBeGreaterThan(monthLotes(1, 1));
    expect(monthLotes(1, 2)).toBeGreaterThan(monthLotes(1, 1));
  });

  it('reparte la carga en 2–4 pedidos (más si no caben) con precios en rango', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const mes of [1, 6, 12]) {
        const orders = generateOrders(new Rng(seed), mes, 1, 'e1m1');
        const total = orders.reduce((a, o) => a + o.lotes, 0);
        expect(total).toBe(monthLotes(mes, 1));
        expect(orders.length).toBeGreaterThanOrEqual(2);
        if (mes === 1) expect(orders.length).toBeLessThanOrEqual(4);
        for (const o of orders) {
          expect(o.lotes).toBeGreaterThanOrEqual(PLANT.orderLotesMin);
          expect(o.lotes).toBeLessThanOrEqual(PLANT.orderLotesMax);
          expect(o.base).toBeGreaterThanOrEqual(8);
          expect(o.base).toBeLessThanOrEqual(34);
          expect(o.shipped).toBe(0);
          expect(o.client.length).toBeGreaterThan(3);
        }
        expect(new Set(orders.map((o) => o.id)).size).toBe(orders.length);
      }
    }
  });

  it('es determinista', () => {
    expect(generateOrders(new Rng(5), 3, 1, 'x')).toEqual(generateOrders(new Rng(5), 3, 1, 'x'));
  });

  it('embarcar surte primero el pedido más viejo y reporta los completados', () => {
    const orders = [
      { id: 'p1', client: 'A', lotes: 3, shipped: 0, base: 10 },
      { id: 'p2', client: 'B', lotes: 4, shipped: 0, base: 12 },
    ];
    const r1 = shipLotes(orders, 2);
    expect(r1.orders.map((o) => o.shipped)).toEqual([2, 0]);
    expect(r1.completed).toEqual([]);
    const r2 = shipLotes(r1.orders, 3);
    expect(r2.orders.map((o) => o.shipped)).toEqual([3, 2]);
    expect(r2.completed.map((o) => o.id)).toEqual(['p1']);
    expect(openLotes(r2.orders)).toBe(2);
    const r3 = shipLotes(r2.orders, 9);
    expect(openLotes(r3.orders)).toBe(0);
    expect(r3.completed.map((o) => o.id)).toEqual(['p2']);
  });
});

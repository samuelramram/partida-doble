// Pedidos del mes (GDD §3.4): llegan al iniciar el mes; el mes termina al embarcar el último.
import { PLANT } from '../../data/balance';
import { CLIENT_NAMES } from '../../data/people';
import type { Rng } from '../rng';
import { roundAmount } from '../transactions';

export interface Order {
  id: string;
  client: string;
  lotes: number;
  shipped: number;
  /** Precio de venta sin IVA, en miles (monto base de la carta de venta). */
  base: number;
}

export function monthLotes(mes: number, ejercicio: number): number {
  return Math.round(
    (PLANT.lotesBase + PLANT.lotesPerMonth * (mes - 1)) * PLANT.lotesEjercicioGrowth ** (ejercicio - 1),
  );
}

export function generateOrders(rng: Rng, mes: number, ejercicio: number, idPrefix: string): Order[] {
  const total = monthLotes(mes, ejercicio);
  const [lo, hi] = PLANT.ordersPerMonth;
  const n = Math.max(rng.int(lo, hi), Math.ceil(total / PLANT.orderLotesMax), 1);
  // Reparto parejo y luego se mueve carga entre pares al azar sin salirse de los límites.
  const sizes = Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  for (let k = 0; k < n * 2; k++) {
    const a = rng.int(0, n - 1);
    const b = rng.int(0, n - 1);
    const d = rng.int(0, 3);
    if (a !== b && sizes[a] - d >= PLANT.orderLotesMin && sizes[b] + d <= PLANT.orderLotesMax) {
      sizes[a] -= d;
      sizes[b] += d;
    }
  }
  const clients = rng.shuffle(CLIENT_NAMES);
  return sizes.map((lotes, i) => ({
    id: `${idPrefix}p${i + 1}`,
    client: clients[i % clients.length],
    lotes,
    shipped: 0,
    base: roundAmount(lotes * PLANT.precioPorLote),
  }));
}

export function openLotes(orders: readonly Order[]): number {
  return orders.reduce((a, o) => a + o.lotes - o.shipped, 0);
}

/** Surte `n` lotes empezando por el pedido más viejo. */
export function shipLotes(orders: readonly Order[], n: number): { orders: Order[]; completed: Order[] } {
  let left = n;
  const completed: Order[] = [];
  const next = orders.map((o) => {
    if (left <= 0 || o.shipped >= o.lotes) return o;
    const take = Math.min(left, o.lotes - o.shipped);
    left -= take;
    const shipped = { ...o, shipped: o.shipped + take };
    if (shipped.shipped === shipped.lotes) completed.push(shipped);
    return shipped;
  });
  return { orders: next, completed };
}

import { describe, expect, it } from 'vitest';
import { makeCard, makePuente, type Card } from './cards';
import { discard, playHand, startClosing } from './closing';
import { BALANCE } from '../data/balance';
import { carryOver, closeMonth, monthEconomy, monthPayout } from './monthEnd';
import { buildTransaction } from './transactions';
import { newJoker } from './jokers';

const pend = (card: Card, age: number): Card => ({ ...card, pendingAge: age });

describe('carryOver: arrastre de Pendientes (GDD §11.1)', () => {
  const venta = buildTransaction('venta', 'v1', 20).cards; // clientes C23, ventas A20, iva A3
  const compra = buildTransaction('compra', 'k1', 10).cards; // inv C10, iva C2, prov A12

  it('transacción incompleta: lo no jugado se vuelve Pendiente con edad 1', () => {
    const carry = carryOver({ played: [venta[0]], unplayed: [venta[1], venta[2], ...compra], newAclarar: [] });
    expect(carry.map((c) => [c.id, c.pendingAge])).toEqual([
      ['v1-1', 1],
      ['v1-2', 1],
    ]);
  });

  it('transacciones completas o sin tocar se van', () => {
    const carry = carryOver({ played: venta, unplayed: compra, newAclarar: [] });
    expect(carry).toEqual([]);
  });

  it('el mazo base nunca se arrastra (regresa solo cada mes)', () => {
    const base = [makePuente('base-p'), makeCard('base-c', 'capitalSocial', 'A', 10, { origin: 'base' })];
    expect(carryOver({ played: [base[0]], unplayed: [base[1]], newAclarar: [] })).toEqual([]);
  });

  it('una Pendiente sin jugar envejece', () => {
    const carry = carryOver({ played: [], unplayed: [pend(venta[1], 1)], newAclarar: [] });
    expect(carry).toEqual([{ ...venta[1], pendingAge: 2 }]);
  });

  it('una Pendiente con 2 meses arrastrándose se vuelve Partida por aclarar (monto feo, mismo lado)', () => {
    const carry = carryOver({ played: [], unplayed: [pend(venta[1], 2)], newAclarar: [] });
    expect(carry).toHaveLength(1);
    expect(carry[0]).toMatchObject({ account: 'partidaPorAclarar', side: 'A', amount: 23, origin: 'aclarar' });
    expect(carry[0].pendingAge).toBeUndefined();
  });

  it('una Pendiente jugada ya no se arrastra', () => {
    expect(carryOver({ played: [pend(venta[1], 1)], unplayed: [], newAclarar: [] })).toEqual([]);
  });

  it('tope de 6 Pendientes: las más viejas pasan a Partida por aclarar', () => {
    const viejas = [1, 2].map((i) => pend(makeCard(`old${i}`, 'clientes', 'C', 5, { txId: `old${i}` }), 1));
    const nuevas = Array.from({ length: 6 }, (_, i) => makeCard(`n${i}-1`, 'ventas', 'A', 4, { txId: `n${i}` }));
    const jugadas = Array.from({ length: 6 }, (_, i) => makeCard(`n${i}-0`, 'clientes', 'C', 4, { txId: `n${i}` }));
    const carry = carryOver({ played: jugadas, unplayed: [...viejas, ...nuevas], newAclarar: [] });
    const pendientes = carry.filter((c) => c.pendingAge !== undefined);
    const aclarar = carry.filter((c) => c.account === 'partidaPorAclarar');
    expect(pendientes).toHaveLength(6);
    expect(pendientes.every((c) => c.id.startsWith('n'))).toBe(true);
    expect(aclarar).toHaveLength(2);
  });

  it('Partidas/Diferencias por aclarar no jugadas se quedan; las nuevas se agregan', () => {
    const vieja = makeCard('pa1', 'partidaPorAclarar', 'C', 7, { origin: 'aclarar' });
    const jugada = makeCard('pa2', 'diferenciaPorAclarar', 'A', 11, { origin: 'aclarar' });
    const nueva = makeCard('pa3', 'partidaPorAclarar', 'A', 4, { origin: 'aclarar' });
    const carry = carryOver({ played: [jugada], unplayed: [vieja], newAclarar: [nueva] });
    expect(carry.map((c) => c.id)).toEqual(['pa1', 'pa3']);
  });
});

describe('cobro del mes (estilo Balatro)', () => {
  const at = (p: Partial<Parameters<typeof monthPayout>[0]>) =>
    monthPayout({ score: 300, target: 300, handsLeft: 0, discardsLeft: 0, money: 0, ...p });
  const line = (p: Partial<Parameters<typeof monthPayout>[0]>, key: string) => at(p).lines.find((l) => l.key === key);

  it('justo en la meta, sin sobrantes ni ahorro: solo la utilidad base', () => {
    expect(at({}).lines).toEqual([{ key: 'base', label: 'Utilidad del mes', amount: BALANCE.utilidadBase }]);
    expect(at({}).total).toBe(BALANCE.utilidadBase);
  });
  it('+$1 por cada mano y cada descarte sin usar', () => {
    expect(line({ handsLeft: 3 }, 'manos')).toMatchObject({ qty: 3, amount: 3 * BALANCE.utilidadPerHandLeft });
    expect(line({ discardsLeft: 2 }, 'descartes')).toMatchObject({ qty: 2, amount: 2 * BALANCE.utilidadPerDiscardLeft });
  });
  it('excedente: +$1 por cada 25 % arriba de la meta, con tope', () => {
    expect(line({ score: 374 }, 'excedente')).toBeUndefined(); // 24.7 %
    expect(line({ score: 375 }, 'excedente')).toMatchObject({ qty: 1, amount: 1 });
    expect(line({ score: 600 }, 'excedente')).toMatchObject({ qty: 4, amount: 4 });
    expect(line({ score: 30000 }, 'excedente')!.amount).toBe(BALANCE.utilidadExcessCap);
  });
  it('intereses: +$1 por cada $5 ahorrados, tope $5', () => {
    expect(line({ money: 4 }, 'intereses')).toBeUndefined();
    expect(line({ money: 14 }, 'intereses')).toMatchObject({ qty: 2, amount: 2 });
    expect(line({ money: 99 }, 'intereses')!.amount).toBe(BALANCE.interestCap);
  });
  it('el total es la suma de las líneas', () => {
    const p = at({ score: 700, handsLeft: 2, discardsLeft: 1, money: 12 });
    expect(p.total).toBe(p.lines.reduce((a, l) => a + l.amount, 0));
  });
});

describe('monthEconomy', () => {
  it('GDD §5.3: aprobar paga utilidad por excedente y manos sin usar, más descartes e intereses', () => {
    // base 6, 2 manos × $1, 1 descarte × $1, excedente 60 % ⇒ +2, intereses de $10 ⇒ +2
    const r = monthEconomy({ score: 480, target: 300, handsLeft: 2, discardsLeft: 1, money: 10, debt: 0, isFinalBoss: false });
    expect(r).toMatchObject({ approved: true, utilidad: 6 + 2 + 1 + 2 + 2, multa: 0, money: 23, debt: 0, clausura: false });
    expect(r.payout.map((l) => l.key)).toEqual(['base', 'manos', 'descartes', 'excedente', 'intereses']);
  });

  it('reprobar no paga intereses ni bonos', () => {
    const r = monthEconomy({ score: 150, target: 300, handsLeft: 3, discardsLeft: 3, money: 25, debt: 0, isFinalBoss: false });
    expect(r.utilidad).toBe(0);
    expect(r.payout).toEqual([]);
  });

  it('el bono por excedente tiene tope', () => {
    const r = monthEconomy({ score: 3000, target: 300, handsLeft: 0, discardsLeft: 0, money: 0, debt: 0, isFinalBoss: false });
    expect(r.utilidad).toBe(6 + 5);
  });

  it('la utilidad cuadra con el desglose del cobro', () => {
    const input = { score: 410, target: 300, handsLeft: 1, discardsLeft: 2, money: 13 };
    const r = monthEconomy({ ...input, debt: 0, isFinalBoss: false });
    expect(r.utilidad).toBe(monthPayout(input).total);
  });

  it('la utilidad paga deuda primero', () => {
    const r = monthEconomy({ score: 300, target: 300, handsLeft: 0, discardsLeft: 0, money: 1, debt: 3, isFinalBoss: false });
    expect(r).toMatchObject({ utilidad: 6, debt: 0, money: 4 });
  });

  it('no aprobado: multa = base + 1 por cada 20 % que faltó', () => {
    // faltó 50 % ⇒ +2
    const r = monthEconomy({ score: 150, target: 300, handsLeft: 0, discardsLeft: 0, money: 20, debt: 0, isFinalBoss: false });
    expect(r).toMatchObject({ approved: false, utilidad: 0, multa: 7, money: 13, debt: 0, clausura: false });
  });

  it('si el $ queda negativo, el faltante se vuelve deuda simple', () => {
    const r = monthEconomy({ score: 0, target: 300, handsLeft: 0, discardsLeft: 0, money: 4, debt: 2, isFinalBoss: false });
    // multa 5 + 5 = 10; 4 - 10 = -6 ⇒ deuda 2 + 6
    expect(r).toMatchObject({ multa: 10, money: 0, debt: 8, clausura: false });
  });

  it('deuda por encima del umbral ⇒ clausura', () => {
    const r = monthEconomy({ score: 0, target: 300, handsLeft: 0, discardsLeft: 0, money: 0, debt: 20, isFinalBoss: false });
    expect(r.debt).toBe(30);
    expect(r.clausura).toBe(true);
  });

  it('no vencer al jefe del mes 12 ⇒ clausura', () => {
    const r = monthEconomy({ score: 299, target: 300, handsLeft: 0, discardsLeft: 0, money: 100, debt: 0, isFinalBoss: true });
    expect(r.clausura).toBe(true);
  });
});

describe('closeMonth (integración con el cierre)', () => {
  it('junta arrastre y economía a partir del estado final del cierre', () => {
    const venta = buildTransaction('venta', 'v1', 20).cards;
    const nomina = buildTransaction('nomina', 'n1', 8).cards;
    let s = startClosing({ cards: [...nomina, ...venta], target: 20, rngState: 1, idPrefix: 'e1m1', shuffle: false });
    s = discard(s, ['v1-2']); // IVA de la venta al descarte
    s = playHand(s, ['n1-0', 'n1-1']).state; // (8+5)×2 = 26 ⇒ aprobado
    expect(s.status).toBe('aprobado');

    const r = closeMonth(s, { money: 0, debt: 0, isFinalBoss: false });
    expect(r.approved).toBe(true);
    expect(r.carry).toEqual([]); // la venta no se tocó: se va
  });
});

describe('closeMonth con comodines', () => {
  it('Godín de 20 años crece si se aprueba el mes; lo aclarado por el Becario no regresa', () => {
    const nomina = buildTransaction('nomina', 'n1', 8).cards;
    const aclarar = makeCard('pa1', 'partidaPorAclarar', 'C', 7, { origin: 'aclarar' });
    let s = startClosing({
      cards: [...nomina, aclarar],
      target: 20,
      rngState: 1,
      idPrefix: 'e1m1',
      shuffle: false,
      jokers: [newJoker('godin20', 'g'), newJoker('becario', 'b')],
    });
    s = playHand(s, ['n1-0', 'n1-1']).state;
    const r = closeMonth(s, { money: 0, debt: 0, isFinalBoss: false });
    expect(r.jokers.find((j) => j.id === 'godin20')?.counter).toBe(1);
    expect(r.carry).toEqual([]);
  });
});

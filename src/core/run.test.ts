import { describe, expect, it } from 'vitest';
import { BALANCE, monthTarget, PLANT } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { buyJoker } from './shop';
import { assignPlant } from './plant/edit';
import { placeMachine } from './plant/layout';
import {
  advanceRun,
  endMonth,
  leaveShop,
  runUntilCierre,
  newRun,
  nextEjercicio,
  runDiscard,
  runBuyMachine,
  runHireOperator,
  runPlay,
  runPlant,
  runSetSpeed,
  runShop,
  type RunState,
} from './run';

const toCierre = (r: RunState) => runUntilCierre(leaveShop(r, 0));

/** Juega las primeras 2 cartas hasta agotar el mes (casi siempre descuadra ⇒ mes reprobado). */
function burnMonth(run: RunState): RunState {
  let r = run;
  while (r.closing && r.closing.status === 'jugando') {
    r = runPlay(r, r.closing.hand.slice(0, 2).map((c) => c.id));
  }
  return endMonth(r);
}

describe('newRun', () => {
  it('arranca en la tienda de arranque del ejercicio 1, mes 1', () => {
    const run = newRun(2027);
    expect(run).toMatchObject({ seed: 2027, ejercicio: 1, mes: 1, phase: 'tienda', debt: 0, closing: null });
    expect(run.wallet.money).toBe(BALANCE.startingMoney);
    expect(run.wallet.baseDeck).toEqual(initialBaseDeck());
    expect(run.shop?.jokerOffers.length).toBe(BALANCE.shopJokerOffers);
    expect(run.shop?.starterPicks).toHaveLength(BALANCE.starterPicks);
    expect(run.reforms.length).toBeGreaterThanOrEqual(1);
  });

  it('es determinista con la semilla', () => {
    expect(newRun(5)).toEqual(newRun(5));
    expect(newRun(5)).not.toEqual(newRun(6));
  });
});

describe('flujo de un mes', () => {
  it('salir de la tienda arranca el cierre con la meta del mes', () => {
    const run = toCierre(newRun(1));
    expect(run.phase).toBe('cierre');
    expect(run.shop).toBeNull();
    expect(run.closing?.target).toBe(monthTarget(1, 1));
    expect(run.closing?.hand).toHaveLength(BALANCE.handSize);
    expect(run.closing?.money).toBe(run.wallet.money);
  });

  it('no se puede cerrar el mes mientras se juega', () => {
    expect(() => endMonth(toCierre(newRun(1)))).toThrow();
  });

  it('las compras de la tienda pasan al cierre', () => {
    let run = newRun(1);
    run = runShop(run, (shop, wallet) => buyJoker(shop, wallet, 0));
    expect(run.wallet.jokers).toHaveLength(1);
    run = toCierre(run);
    expect(run.closing?.jokers.map((j) => j.id)).toEqual(run.wallet.jokers.map((j) => j.id));
  });

  it('runShop y acciones de cierre truenan en la fase equivocada', () => {
    const run = newRun(1);
    expect(() => runPlay(run, ['x', 'y'])).toThrow();
    expect(() => runShop(toCierre(run), (s, w) => ({ shop: s, wallet: w }))).toThrow();
  });

  it('descartar funciona a través del run', () => {
    const run = toCierre(newRun(1));
    const r = runDiscard(run, [run.closing!.hand[0].id]);
    expect(r.closing?.discardsLeft).toBe(BALANCE.discardsPerMonth - 1);
  });

  it('reprobar: multa, registro y tienda del mes siguiente', () => {
    const run = burnMonth(toCierre(newRun(1)));
    expect(run.phase).toBe('tienda');
    expect(run.mes).toBe(2);
    expect(run.monthLog).toHaveLength(1);
    expect(run.monthLog[0]).toMatchObject({ mes: 1, approved: false });
    expect(run.lastMonth?.multa).toBeGreaterThan(0);
    expect(run.closing).toBeNull();
    expect(run.shop?.starterPicks).toEqual([]);
  });

  it('la meta del mes 1 es más suave y la curva de los demás no se mueve', () => {
    expect(monthTarget(1)).toBe(BALANCE.firstMonthTarget);
    for (let mes = 2; mes <= 12; mes++) {
      expect(monthTarget(mes)).toBe(Math.round((BALANCE.targetBase * BALANCE.targetMonthGrowth ** (mes - 1)) / 10) * 10);
    }
    expect(monthTarget(1, 2)).toBe(Math.round((BALANCE.firstMonthTarget * BALANCE.targetEjercicioGrowth) / 10) * 10);
  });

  it('el mes 3 trae al SAT salvo con Año electoral', () => {
    let run = newRun(1);
    run = { ...run, reforms: ['iva18'] };
    for (let i = 0; i < 2; i++) run = burnMonth(toCierre(run));
    if (run.phase === 'tienda') expect(toCierre(run).closing?.boss).toBe('sat');
    let r2: RunState = { ...newRun(1), reforms: ['electoral'] };
    for (let i = 0; i < 2; i++) r2 = burnMonth(toCierre(r2));
    if (r2.phase === 'tienda') expect(toCierre(r2).closing?.boss).toBeNull();
  });

  it('IVA al 18 % llega a las transacciones del mes', () => {
    const run = toCierre({ ...newRun(1), reforms: ['iva18'] });
    expect(run.closing?.bonuses.ivaChips).toBe(5);
  });
});

describe('clausura y fin de ejercicio', () => {
  it('deuda sobre el umbral ⇒ clausura; el siguiente ejercicio arranca con castigo', () => {
    let run = newRun(3);
    let guard = 0;
    while (run.phase !== 'clausura' && guard++ < 12) run = burnMonth(toCierre(run));
    expect(run.phase).toBe('clausura');
    expect(run.history[run.history.length - 1]).toMatchObject({ ejercicio: 1, endedBy: 'clausura' });

    const next = nextEjercicio(run);
    expect(next).toMatchObject({ ejercicio: 2, mes: 1, phase: 'tienda', debt: 0, monthLog: [] });
    expect(next.wallet.money).toBe(BALANCE.startingMoney - BALANCE.clausuraStartPenalty);
    expect(next.wallet.jokers).toEqual([]);
    expect(next.wallet.polizaLevels).toEqual({});
    expect(next.wallet.carry).toEqual([]);
    expect(next.wallet.baseDeck).toEqual(initialBaseDeck());
    expect(next.shop?.starterPicks).toHaveLength(BALANCE.starterPicks);
  });

  it('aprobar el mes 12 cierra el ejercicio completo', () => {
    let run = toCierre(newRun(4));
    run = { ...run, mes: 12, closing: { ...run.closing!, status: 'aprobado', score: run.closing!.target } };
    run = endMonth(run);
    expect(run.phase).toBe('finEjercicio');
    expect(run.history[run.history.length - 1]).toMatchObject({ ejercicio: 1, endedBy: 'completo' });
    const next = nextEjercicio(run);
    expect(next.wallet.money).toBe(BALANCE.startingMoney);
    expect(next.ejercicio).toBe(2);
  });

  it('la meta escala con el ejercicio', () => {
    const run = toCierre(nextEjercicio({ ...newRun(1), phase: 'finEjercicio' }));
    expect(run.closing?.target).toBe(monthTarget(1, 2));
  });

  it('nextEjercicio solo aplica tras clausura o fin de ejercicio', () => {
    expect(() => nextEjercicio(newRun(1))).toThrow();
  });
});

describe('determinismo', () => {
  it('misma semilla + mismas acciones ⇒ mismo estado', () => {
    const play = () => burnMonth(toCierre(burnMonth(toCierre(newRun(77)))));
    expect(play()).toEqual(play());
  });
});

describe('la planta dentro de la run', () => {
  const H = 3600 * 1000;

  it('salir de la tienda trae los pedidos del mes y arranca la planta', () => {
    const run = leaveShop(newRun(1, 0), 5000);
    expect(run.phase).toBe('planta');
    expect(run.shop).toBeNull();
    expect(run.plant.orders.length).toBeGreaterThanOrEqual(2);
    expect(run.plant.updatedAt).toBe(5000);
  });

  it('el tiempo pasado en la tienda no regala producción', () => {
    const run = advanceRun(newRun(1, 0), 10 * H).run;
    expect(run.plant.updatedAt).toBe(10 * H);
    expect(run.plant.runtime.tick).toBe(0);
    const planta = leaveShop(run, 10 * H);
    expect(advanceRun(planta, 10 * H).report.ticks).toBe(0);
  });

  it('cambiar la velocidad primero cobra lo corrido a la velocidad anterior', () => {
    const run = leaveShop(newRun(1, 0), 0);
    const fast = runSetSpeed(run, 3, 10_000).run; // 10 s a ×1
    expect(fast.plant.runtime.tick).toBe(10);
    expect(fast.plant.speed).toBe(3);
    expect(advanceRun(fast, 20_000).run.plant.runtime.tick).toBe(40); // + 10 s a ×3
    const paused = runSetSpeed(fast, 0, 20_000).run;
    expect(advanceRun(paused, 99_000).run.plant.runtime.tick).toBe(40);
  });

  it('la velocidad se conserva entre meses', () => {
    const run = runSetSpeed(newRun(1, 0), 2, 0).run;
    expect(leaveShop(run, 0).plant.speed).toBe(2);
  });

  it('con poco tiempo sigue en planta; al embarcar todo arranca el cierre con el mazo real', () => {
    const run = leaveShop(newRun(1, 0), 0);
    const early = advanceRun(run, 10 * 60 * 1000);
    expect(early.run.phase).toBe('planta');
    expect(early.report.ticks).toBe(600);
    let done = run;
    for (let t = 60_000; done.phase === 'planta' && t <= 4 * H; t += 60_000) done = advanceRun(done, t).run;
    expect(done.phase).toBe('cierre');
    expect(done.closing?.target).toBe(monthTarget(1, 1));
    const deck = [...done.closing!.hand, ...done.closing!.drawPile];
    const ventas = deck.filter((c) => c.account === 'ventas');
    expect(ventas).toHaveLength(run.plant.orders.length);
    expect(deck.every((c) => !c.txId || c.txId.startsWith('e1m1t'))).toBe(true);
    expect(done.plant.orders).toEqual([]);
  });

  it('la planta se conserva de un mes a otro y entre ejercicios', () => {
    let run = toCierre(newRun(9));
    const layout = run.plant.layout;
    run = burnMonth(run);
    expect(run.plant.layout).toEqual(layout);
    const next = nextEjercicio({ ...run, phase: 'finEjercicio' });
    expect(next.plant.layout).toEqual(layout);
    expect(next.plant.operators).toEqual(run.plant.operators);
  });

  it('clausura con máquina repetida: la embargan en vez de quitar $', () => {
    const run = newRun(1);
    const extra = placeMachine(run.plant.layout, 'impresora', 3, 7);
    const withExtra: RunState = { ...run, phase: 'clausura', plant: { ...run.plant, layout: extra.layout } };
    const next = nextEjercicio(withExtra);
    expect(next.plant.layout.machines.some((m) => m.uid === extra.uid)).toBe(false);
    expect(next.wallet.money).toBe(BALANCE.startingMoney);
  });

  it('editar la planta pasa por runPlant en cualquier fase', () => {
    const run = runPlant(newRun(1), (p) => assignPlant(p, 'o1', null));
    expect(run.plant.operators[0].machine).toBeNull();
  });

  it('la tienda vende máquinas (al almacén de máquinas) y operadores', () => {
    const rich: RunState = { ...newRun(1), wallet: { ...newRun(1).wallet, money: 20 } };
    const r1 = runBuyMachine(rich, 'pegadora');
    expect(r1.plant.stock).toEqual(['pegadora']);
    expect(r1.wallet.money).toBe(20 - PLANT.machines.pegadora.price);
    const r2 = runHireOperator(r1);
    expect(r2.plant.operators).toHaveLength(PLANT.startingOperators + 1);
    expect(r2.plant.operators[r2.plant.operators.length - 1].machine).toBeNull();
    expect(r2.wallet.money).toBe(r1.wallet.money - PLANT.operatorPrice);
    const poor: RunState = { ...newRun(1), wallet: { ...newRun(1).wallet, money: 1 } };
    expect(() => runBuyMachine(poor, 'pegadora')).toThrow(/alcanza/);
    expect(() => runHireOperator(poor)).toThrow(/alcanza/);
    expect(() => runBuyMachine(leaveShop(rich, 0), 'pegadora')).toThrow();
  });
});

describe('tamaño del mazo de la planta (bloque 12)', () => {
  it('con la línea inicial, el mazo del mes 1 queda entre 34 y 50 cartas', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const c = toCierre(newRun(seed)).closing!;
      const n = c.hand.length + c.drawPile.length;
      expect(n).toBeGreaterThanOrEqual(34);
      expect(n).toBeLessThanOrEqual(50);
    }
  });
});

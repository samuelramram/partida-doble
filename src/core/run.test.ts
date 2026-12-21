import { describe, expect, it } from 'vitest';
import { BALANCE, monthTarget } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { buyJoker } from './shop';
import {
  endMonth,
  leaveShop,
  newRun,
  nextEjercicio,
  runDiscard,
  runPlay,
  runShop,
  type RunState,
} from './run';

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
    const run = leaveShop(newRun(1));
    expect(run.phase).toBe('cierre');
    expect(run.shop).toBeNull();
    expect(run.closing?.target).toBe(monthTarget(1, 1));
    expect(run.closing?.hand).toHaveLength(BALANCE.handSize);
    expect(run.closing?.money).toBe(run.wallet.money);
  });

  it('no se puede cerrar el mes mientras se juega', () => {
    expect(() => endMonth(leaveShop(newRun(1)))).toThrow();
  });

  it('las compras de la tienda pasan al cierre', () => {
    let run = newRun(1);
    run = runShop(run, (shop, wallet) => buyJoker(shop, wallet, 0));
    expect(run.wallet.jokers).toHaveLength(1);
    run = leaveShop(run);
    expect(run.closing?.jokers.map((j) => j.id)).toEqual(run.wallet.jokers.map((j) => j.id));
  });

  it('runShop y acciones de cierre truenan en la fase equivocada', () => {
    const run = newRun(1);
    expect(() => runPlay(run, ['x', 'y'])).toThrow();
    expect(() => runShop(leaveShop(run), (s, w) => ({ shop: s, wallet: w }))).toThrow();
  });

  it('descartar funciona a través del run', () => {
    const run = leaveShop(newRun(1));
    const r = runDiscard(run, [run.closing!.hand[0].id]);
    expect(r.closing?.discardsLeft).toBe(BALANCE.discardsPerMonth - 1);
  });

  it('reprobar: multa, registro y tienda del mes siguiente', () => {
    const run = burnMonth(leaveShop(newRun(1)));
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
    for (let i = 0; i < 2; i++) run = burnMonth(leaveShop(run));
    if (run.phase === 'tienda') expect(leaveShop(run).closing?.boss).toBe('sat');
    let r2: RunState = { ...newRun(1), reforms: ['electoral'] };
    for (let i = 0; i < 2; i++) r2 = burnMonth(leaveShop(r2));
    if (r2.phase === 'tienda') expect(leaveShop(r2).closing?.boss).toBeNull();
  });

  it('IVA al 18 % llega a las transacciones del mes', () => {
    const run = leaveShop({ ...newRun(1), reforms: ['iva18'] });
    expect(run.closing?.bonuses.ivaChips).toBe(5);
  });
});

describe('clausura y fin de ejercicio', () => {
  it('deuda sobre el umbral ⇒ clausura; el siguiente ejercicio arranca con castigo', () => {
    let run = newRun(3);
    let guard = 0;
    while (run.phase !== 'clausura' && guard++ < 12) run = burnMonth(leaveShop(run));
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
    let run = leaveShop(newRun(4));
    run = { ...run, mes: 12, closing: { ...run.closing!, status: 'aprobado', score: run.closing!.target } };
    run = endMonth(run);
    expect(run.phase).toBe('finEjercicio');
    expect(run.history[run.history.length - 1]).toMatchObject({ ejercicio: 1, endedBy: 'completo' });
    const next = nextEjercicio(run);
    expect(next.wallet.money).toBe(BALANCE.startingMoney);
    expect(next.ejercicio).toBe(2);
  });

  it('la meta escala con el ejercicio', () => {
    const run = leaveShop(nextEjercicio({ ...newRun(1), phase: 'finEjercicio' }));
    expect(run.closing?.target).toBe(monthTarget(1, 2));
  });

  it('nextEjercicio solo aplica tras clausura o fin de ejercicio', () => {
    expect(() => nextEjercicio(newRun(1))).toThrow();
  });
});

describe('determinismo', () => {
  it('misma semilla + mismas acciones ⇒ mismo estado', () => {
    const play = () => burnMonth(leaveShop(burnMonth(leaveShop(newRun(77)))));
    expect(play()).toEqual(play());
  });
});

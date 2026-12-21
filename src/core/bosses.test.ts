import { BALANCE } from '../data/balance';
import { describe, expect, it } from 'vitest';
import { BOSSES, bossForMonth } from '../data/bosses';
import { makeCard, makePuente, type Card } from './cards';
import { bossTarget, checkBossRule } from './bosses';
import { playHand, startClosing } from './closing';
import { generateFakeMonth } from './fakeMonth';
import { newJoker } from './jokers';
import { Rng } from './rng';
import { buildTransaction } from './transactions';

describe('calendario de jefes (GDD §5.6)', () => {
  it('meses 3, 6, 9 y 12', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(bossForMonth)).toEqual([
      null, null, 'sat', null, null, 'imss', null, null, 'auditor', null, null, 'dueno',
    ]);
    for (const id of ['sat', 'imss', 'auditor', 'dueno'] as const) {
      expect(BOSSES[id].name.length).toBeGreaterThan(0);
      expect(BOSSES[id].text.length).toBeGreaterThan(0);
    }
  });
});

describe('SAT: IVA sin su contraparte anula la mano', () => {
  const compra = buildTransaction('compra', 'k1', 10).cards; // inv C10, iva C2, prov A12

  it('IVA con otra carta de su misma transacción: pasa', () => {
    expect(checkBossRule('sat', compra)).toBeNull();
  });

  it('IVA solo (sin cartas de su transacción): anula', () => {
    const hand: Card[] = [compra[1], makeCard('x', 'capitalSocial', 'A', 2)];
    expect(checkBossRule('sat', hand)).toBeTruthy();
  });

  it('manos sin IVA no se ven afectadas', () => {
    expect(checkBossRule('sat', buildTransaction('nomina', 'n', 8).cards)).toBeNull();
  });
});

describe('IMSS: las manos sin Sueldos valen la mitad', () => {
  it('sin Sueldos rompe la regla; con Sueldos pasa', () => {
    expect(checkBossRule('imss', buildTransaction('pago', 'p', 8).cards)).toBeTruthy();
    expect(checkBossRule('imss', buildTransaction('nomina', 'n', 8).cards)).toBeNull();
  });

  it('el mes del IMSS trae 3 nóminas extra', () => {
    const count = (extra: boolean) =>
      generateFakeMonth(new Rng(5), { ejercicio: 1, mes: 6 }, extra ? BOSSES.imss.extraTx : undefined).filter(
        (t) => t.kind === 'nomina',
      ).length;
    expect(count(true)).toBe(count(false) + 3);
  });
});

describe('Auditor externo: 3+ cuentas distintas y sin cuenta puente', () => {
  it('2 cuentas: anula; 3 cuentas: pasa; con puente: anula', () => {
    expect(checkBossRule('auditor', buildTransaction('nomina', 'n', 8).cards)).toBeTruthy();
    expect(checkBossRule('auditor', buildTransaction('venta', 'v', 20).cards)).toBeNull();
    const conPuente = [...buildTransaction('venta', 'v', 20).cards, makePuente('p')];
    expect(checkBossRule('auditor', conPuente)).toBeTruthy();
  });
});

describe('El Dueño: meta ×2 y montos ocultos', () => {
  it('no tiene regla de mano, pero duplica la meta y oculta montos', () => {
    expect(checkBossRule('dueno', buildTransaction('nomina', 'n', 8).cards)).toBeNull();
    expect(bossTarget(1000, 'dueno')).toBe(Math.round(1000 * BALANCE.bossTargetMult.dueno));
    expect(bossTarget(1000, 'sat')).toBe(Math.round(1000 * BALANCE.bossTargetMult.sat));
    expect(BALANCE.bossTargetMult.dueno).toBeGreaterThan(BALANCE.bossTargetMult.sat);
    expect(bossTarget(1000, null)).toBe(1000);
    expect(BOSSES.dueno.hideAmounts).toBe(true);
  });
});

describe('jefes en el cierre', () => {
  const deck = () => [...buildTransaction('pago', 'p1', 8).cards, ...buildTransaction('nomina', 'n1', 8).cards];
  const start = (extra = {}) =>
    startClosing({ cards: deck(), target: 1000, rngState: 1, idPrefix: 'e1m6', shuffle: false, boss: 'imss', ...extra });

  it('una mano anulada vale 0, gasta la mano y no deja Diferencia por aclarar', () => {
    const r = playHand(start({ boss: 'auditor' }), ['p1-0', 'p1-1']); // 2 cuentas
    expect(r.score.points).toBe(0);
    expect(r.annulled).toBeTruthy();
    expect(r.halved).toBeNull();
    expect(r.state.handsLeft).toBe(3);
    expect(r.state.newAclarar).toEqual([]);
  });

  it('IMSS: una mano sin Sueldos vale la mitad (no se anula)', () => {
    const r = playHand(start(), ['p1-0', 'p1-1']); // egresos 26 ⇒ 13
    expect(r.annulled).toBeNull();
    expect(r.halved).toBeTruthy();
    expect(r.score.points).toBe(13);
    expect(r.state.score).toBe(13);
  });

  it('una mano que cumple la regla puntúa normal', () => {
    const r = playHand(start(), ['n1-0', 'n1-1']);
    expect(r.annulled).toBeNull();
    expect(r.halved).toBeNull();
    expect(r.score.points).toBe(26);
  });

  it('Licenciado fiscalista ignora la regla solo en la primera mano', () => {
    const s0 = startClosing({
      cards: [...deck(), ...buildTransaction('pago', 'p2', 5).cards],
      target: 1000, rngState: 1, idPrefix: 'x', shuffle: false, boss: 'auditor',
      jokers: [newJoker('fiscalista', 'f')],
    });
    const r1 = playHand(s0, ['p1-0', 'p1-1']);
    expect(r1.annulled).toBeNull();
    expect(r1.score.points).toBe(26);
    const r2 = playHand(r1.state, ['p2-0', 'p2-1']);
    expect(r2.annulled).toBeTruthy();
  });

  it('Licenciado fiscalista también evita la mitad del IMSS en la primera mano', () => {
    const s0 = start({ jokers: [newJoker('fiscalista', 'f')] });
    expect(playHand(s0, ['p1-0', 'p1-1']).score.points).toBe(26);
  });

  it('el estado expone si los montos van ocultos (El Dueño)', () => {
    expect(start({ boss: 'dueno' }).hideAmounts).toBe(true);
    expect(start().hideAmounts).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { makeCard, makePuente, type Card } from './cards';
import { evaluateHand, handConsequences } from './hand';

const c = (amount: number, id = `c${amount}`): Card => makeCard(id, 'bancos', 'C', amount);
const a = (amount: number, id = `a${amount}`): Card => makeCard(id, 'proveedores', 'A', amount);
const p = (id = 'p1'): Card => makePuente(id);

describe('evaluateHand: jugables', () => {
  it('rechaza menos de 2 o más de 6 cartas', () => {
    expect(evaluateHand([c(5)])).toEqual({ ok: false, error: 'tamaño' });
    expect(
      evaluateHand([c(1, '1'), c(1, '2'), c(1, '3'), a(1, '4'), a(1, '5'), a(1, '6'), a(1, '7')]),
    ).toEqual({ ok: false, error: 'tamaño' });
  });

  it('rechaza dos cuentas puente en la misma mano', () => {
    expect(evaluateHand([p('p1'), p('p2'), c(5)])).toEqual({ ok: false, error: 'dosPuentes' });
  });
});

describe('evaluateHand: cuadre', () => {
  it('cuadra cuando Σ cargos = Σ abonos', () => {
    const ev = evaluateHand([c(12), a(10, 'x'), a(2, 'y')]);
    expect(ev).toMatchObject({ ok: true, balanced: true, sumC: 12, sumA: 12, diff: 0 });
  });

  it('descuadra si no son iguales', () => {
    const ev = evaluateHand([c(12), a(10)]);
    expect(ev).toMatchObject({ ok: true, balanced: false, sumC: 12, sumA: 10, diff: 2 });
  });

  it('la puente absorbe la diferencia del lado que falta (abono)', () => {
    const ev = evaluateHand([c(12), a(5), p()]);
    expect(ev).toMatchObject({
      ok: true, balanced: true, sumC: 12, sumA: 12, diff: 7,
      puente: { cardId: 'p1', side: 'A', amount: 7 },
    });
  });

  it('la puente absorbe del lado cargo cuando faltan cargos', () => {
    const ev = evaluateHand([c(3), a(10), p()]);
    expect(ev).toMatchObject({ balanced: true, sumC: 10, sumA: 10, puente: { side: 'C', amount: 7 } });
  });

  it('la puente absorbe justo el tope', () => {
    expect(evaluateHand([c(15), a(5), p()])).toMatchObject({ balanced: true, puente: { amount: 10 } });
  });

  it('pasado el tope, la mano descuadra y la puente no absorbe', () => {
    const ev = evaluateHand([c(16), a(5), p()]);
    expect(ev).toMatchObject({ balanced: false, diff: 11, sumC: 16, sumA: 5 });
    expect(ev.ok && ev.puente).toBeFalsy();
  });

  it('el tope es configurable (comodines)', () => {
    expect(evaluateHand([c(16), a(5), p()], 15)).toMatchObject({ balanced: true, puente: { amount: 11 } });
  });

  it('puente con mano ya cuadrada absorbe 0', () => {
    expect(evaluateHand([c(5), a(5), p()])).toMatchObject({ balanced: true, puente: { amount: 0 } });
  });
});

describe('handConsequences', () => {
  let n = 0;
  const newId = () => `nuevo${++n}`;

  it('mano limpia no deja nada', () => {
    expect(handConsequences(evaluateHand([c(5), a(5)]), newId)).toEqual([]);
  });

  it('puente deja una Partida por aclarar por lo absorbido, del lado contrario', () => {
    const out = handConsequences(evaluateHand([c(12), a(5), p()]), newId);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ account: 'partidaPorAclarar', side: 'C', amount: 7, origin: 'aclarar' });
  });

  it('puente que absorbió 0 no deja nada', () => {
    expect(handConsequences(evaluateHand([c(5), a(5), p()]), newId)).toEqual([]);
  });

  it('mano descuadrada deja una Diferencia por aclarar con monto feo del lado corto', () => {
    const out = handConsequences(evaluateHand([c(12), a(10)]), newId);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ account: 'diferenciaPorAclarar', side: 'A', amount: 7, origin: 'aclarar' });
    const out2 = handConsequences(evaluateHand([c(3), a(15)]), newId);
    expect(out2[0]).toMatchObject({ side: 'C', amount: 13 });
  });
});

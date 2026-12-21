import { describe, expect, it } from 'vitest';
import { POLIZAS } from '../data/polizas';
import { makeCard, makePuente } from './cards';
import { evaluateHand } from './hand';
import { detectPolizas, scoreHand } from './scoring';
import { buildTransaction } from './transactions';

const score = (cards: Parameters<typeof evaluateHand>[0]) => scoreHand(evaluateHand(cards));

describe('tabla de pólizas (GDD §5.2)', () => {
  it('tiene los 7 tipos con fichas y mult de la tabla', () => {
    expect(POLIZAS.map((p) => [p.id, p.chips, p.mult])).toEqual([
      ['simple', 0, 1],
      ['egresos', 5, 2],
      ['ingresos', 5, 2],
      ['compras', 10, 3],
      ['ventas', 15, 3],
      ['ciclo', 25, 5],
      ['perfecta', 40, 8],
    ]);
  });
});

describe('detección de pólizas', () => {
  it('asiento simple', () => {
    const cards = [makeCard('1', 'sueldos', 'C', 4), makeCard('2', 'capitalSocial', 'A', 4)];
    expect(score(cards)).toMatchObject({ poliza: 'simple', chips: 0, mult: 1, points: 4 });
  });

  it('póliza de egresos: Bancos en abono', () => {
    const nomina = buildTransaction('nomina', 'n', 8).cards;
    expect(score(nomina)).toMatchObject({ poliza: 'egresos', points: (8 + 5) * 2 });
  });

  it('póliza de ingresos: Bancos en cargo', () => {
    const cob = buildTransaction('cobranza', 'c', 23).cards;
    expect(score(cob)).toMatchObject({ poliza: 'ingresos', points: (23 + 5) * 2 });
  });

  it('póliza de compras', () => {
    const compra = buildTransaction('compra', 'k', 10).cards; // 10 + 2 = 12
    expect(score(compra)).toMatchObject({ poliza: 'compras', points: (12 + 10) * 3 });
  });

  it('póliza de ventas', () => {
    const venta = buildTransaction('venta', 'v', 20).cards; // C 23
    expect(score(venta)).toMatchObject({ poliza: 'ventas', points: (23 + 15) * 3 });
  });

  it('ciclo completo: venta y SU cobranza', () => {
    const venta = buildTransaction('venta', 'v1', 20).cards;
    const cob = buildTransaction('cobranza', 'c1', 23, { linkTx: 'v1' }).cards;
    const hand = [...venta, ...cob]; // C: 23 + 23 = 46
    expect(score(hand)).toMatchObject({ poliza: 'ciclo', sumCargos: 46, points: (46 + 25) * 5 });
  });

  it('venta + cobranza de OTRA venta no es ciclo completo', () => {
    const venta = buildTransaction('venta', 'v1', 20).cards;
    const cob = buildTransaction('cobranza', 'c1', 23, { linkTx: 'v9' }).cards;
    expect(score([...venta, ...cob]).poliza).toBe('ventas');
  });

  it('póliza perfecta: 6 cartas, 6 cuentas distintas, sin puente', () => {
    const cards = [
      makeCard('1', 'inventarioMP', 'C', 10),
      makeCard('2', 'ivaAcreditable', 'C', 2),
      makeCard('3', 'sueldos', 'C', 8),
      makeCard('4', 'proveedores', 'A', 12),
      makeCard('5', 'bancos', 'A', 5),
      makeCard('6', 'ventas', 'A', 3),
    ];
    expect(score(cards)).toMatchObject({ poliza: 'perfecta', points: (20 + 40) * 8 });
  });

  it('con puente no hay póliza perfecta', () => {
    const cards = [
      makeCard('1', 'inventarioMP', 'C', 10),
      makeCard('2', 'ivaAcreditable', 'C', 2),
      makeCard('3', 'sueldos', 'C', 8),
      makeCard('4', 'proveedores', 'A', 12),
      makeCard('5', 'bancos', 'A', 5),
      makePuente('p'),
    ];
    expect(score(cards).poliza).not.toBe('perfecta');
  });

  it('si cumple varias, cuenta solo la de mayor rango', () => {
    const compra = buildTransaction('compra', 'k', 10).cards;
    const pago = [makeCard('x', 'capitalSocial', 'C', 5), makeCard('y', 'bancos', 'A', 5)];
    const ev = evaluateHand([...compra, ...pago]);
    expect(detectPolizas(ev)).toEqual(expect.arrayContaining(['simple', 'egresos', 'compras']));
    expect(scoreHand(ev).poliza).toBe('compras');
  });

  it('la puente cuenta en Σ cargos cuando juega de cargo', () => {
    const cards = [makeCard('1', 'sueldos', 'C', 3), makeCard('2', 'capitalSocial', 'A', 10), makePuente('p')];
    expect(score(cards)).toMatchObject({ poliza: 'simple', sumCargos: 10, points: 10 });
  });
});

describe('manos que no puntúan', () => {
  it('descuadrada puntúa 0 y sin póliza', () => {
    const cards = [makeCard('1', 'bancos', 'C', 9), makeCard('2', 'ventas', 'A', 4)];
    expect(score(cards)).toMatchObject({ poliza: null, points: 0 });
  });
});

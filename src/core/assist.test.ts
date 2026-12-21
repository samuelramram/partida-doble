import { describe, expect, it } from 'vitest';
import { closers, siblingIds } from './assist';
import { makeCard, makePuente } from './cards';

const c = (id: string, side: 'C' | 'A', amount: number, txId?: string) =>
  makeCard(id, side === 'C' ? 'bancos' : 'proveedores', side, amount, txId ? { txId } : {});

describe('hermanas del folio', () => {
  const hand = [c('a', 'C', 10, 't1'), c('b', 'A', 10, 't1'), c('x', 'C', 5, 't2'), c('s', 'C', 5)];
  it('regresa las otras cartas en mano de la misma transacción', () => {
    expect(siblingIds(hand, 'a')).toEqual(['b']);
    expect(siblingIds(hand, 'x')).toEqual([]);
  });
  it('una carta sin transacción no tiene hermanas', () => {
    expect(siblingIds(hand, 's')).toEqual([]);
    expect(siblingIds(hand, 'nope')).toEqual([]);
  });
});

describe('cartas que cerrarían la diferencia', () => {
  it('sin selección o cuadrada no sugiere nada', () => {
    const hand = [c('a', 'C', 10), c('b', 'A', 10), c('z', 'A', 5)];
    expect(closers(hand, [])).toEqual([]);
    expect(closers(hand, ['a', 'b'])).toEqual([]);
  });

  it('sugiere una carta del lado corto con el monto exacto', () => {
    const hand = [c('a', 'C', 15), c('b', 'A', 10), c('k', 'A', 5), c('m', 'A', 5), c('n', 'C', 5), c('o', 'A', 10)];
    expect(closers(hand, ['a', 'b']).sort()).toEqual(['k', 'm']);
  });

  it('la cuenta puente cierra si la diferencia cabe en su tope', () => {
    const hand = [c('a', 'C', 15), c('b', 'A', 10), makePuente('p'), c('o', 'A', 20)];
    expect(closers(hand, ['a', 'b'], 10)).toEqual(['p']);
    expect(closers(hand, ['a', 'b'], 4)).toEqual([]);
  });

  it('si ninguna sola cierra, sugiere pares', () => {
    const hand = [c('a', 'C', 20), c('b', 'A', 5), c('k', 'A', 10), c('m', 'A', 5), c('q', 'C', 30)];
    // falta 15 de abono: k (10) + m (5)
    expect(closers(hand, ['a', 'b']).sort()).toEqual(['k', 'm']);
  });

  it('no se pasa del máximo de cartas por póliza', () => {
    const hand = [c('1', 'C', 5), c('2', 'C', 5), c('3', 'C', 5), c('4', 'C', 5), c('5', 'C', 5), c('6', 'A', 20), c('k', 'A', 5)];
    expect(closers(hand, ['1', '2', '3', '4', '5', '6'])).toEqual([]);
  });
});

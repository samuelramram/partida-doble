import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { makeCard, makePuente } from './cards';
import { assignFolios, folioPrefix, handFolioColors, inferTxKind } from './folios';
import { buildTransaction } from './transactions';

describe('folios de transacción', () => {
  it('buildTransaction marca cada carta con su tipo', () => {
    const t = buildTransaction('compra', 'e1m1t0', 10);
    expect(t.cards.every((c) => c.txKind === 'compra')).toBe(true);
  });

  it('numera por tipo en orden de aparición, con prefijo corto', () => {
    const cards = [
      ...buildTransaction('compra', 't0', 10).cards,
      ...buildTransaction('venta', 't1', 10).cards,
      ...buildTransaction('compra', 't2', 10).cards,
      ...buildTransaction('nomina', 't3', 10).cards,
    ];
    const f = assignFolios(cards);
    expect(f.t0.label).toBe('C-01');
    expect(f.t1.label).toBe('V-01');
    expect(f.t2.label).toBe('C-02');
    expect(f.t3.label).toBe('N-01');
  });

  it('los prefijos de todos los tipos son distintos', () => {
    const kinds = ['compra', 'venta', 'merma', 'nomina', 'mantenimiento', 'cobranza', 'pago'] as const;
    expect(new Set(kinds.map(folioPrefix)).size).toBe(kinds.length);
  });

  it('transacciones distintas seguidas no comparten color', () => {
    const cards = Array.from({ length: BALANCE.folioColors }, (_, i) => buildTransaction('venta', `t${i}`, 10).cards).flat();
    const f = assignFolios(cards);
    const colors = Object.values(f).map((x) => x.color);
    expect(new Set(colors).size).toBe(BALANCE.folioColors);
    expect(colors.every((c) => c >= 0 && c < BALANCE.folioColors)).toBe(true);
  });

  it('ignora cartas sin transacción (base, puente) y es determinista', () => {
    const cards = [makePuente('p'), makeCard('b', 'bancos', 'C', 3, { origin: 'base' }), ...buildTransaction('pago', 'x', 5).cards];
    expect(Object.keys(assignFolios(cards))).toEqual(['x']);
    expect(assignFolios(cards)).toEqual(assignFolios(cards));
  });

  it('una carta con txId pero sin tipo (guardado viejo) usa el prefijo genérico', () => {
    const c = makeCard('a', 'bancos', 'C', 3, { txId: 'viejo' });
    expect(assignFolios([c]).viejo.label).toBe('T-01');
  });
});

describe('colores de folio en la mano', () => {
  it('nunca repite color entre transacciones distintas de la mano y respeta el color propio si está libre', () => {
    const cards = Array.from({ length: BALANCE.folioColors + 2 }, (_, i) => buildTransaction('venta', `t${i}`, 10).cards).flat();
    const folios = assignFolios(cards);
    // t0 y t8 comparten color base (se turnan cada folioColors)
    expect(folios.t0.color).toBe(folios[`t${BALANCE.folioColors}`].color);
    const hand = [cards.find((c) => c.txId === 't0')!, cards.find((c) => c.txId === `t${BALANCE.folioColors}`)!, cards.find((c) => c.txId === 't3')!];
    const colors = handFolioColors(hand, folios);
    expect(colors.t0).toBe(folios.t0.color);
    expect(colors.t3).toBe(folios.t3.color);
    expect(new Set(Object.values(colors)).size).toBe(3);
  });

  it('ignora cartas sin folio', () => {
    expect(handFolioColors([makePuente('p')], {})).toEqual({});
  });
});

describe('deducir el tipo de una transacción vieja (guardados sin txKind)', () => {
  const strip = (kind: Parameters<typeof buildTransaction>[0], linkTx?: string) =>
    buildTransaction(kind, 'x', 10, linkTx ? { linkTx } : {}).cards.map(({ txKind: _k, ...c }) => c);

  it('con todas sus cartas, cada tipo se reconoce', () => {
    for (const kind of ['compra', 'venta', 'merma', 'nomina', 'mantenimiento', 'pago'] as const) {
      expect(inferTxKind(strip(kind))).toBe(kind);
    }
    expect(inferTxKind(strip('cobranza', 'v1'))).toBe('cobranza');
  });

  it('con solo una parte, si nada más encaja, también', () => {
    expect(inferTxKind(strip('compra').slice(0, 1))).toBe('compra'); // Inventario MP cargo
    expect(inferTxKind(strip('venta').slice(2))).toBe('venta'); // IVA trasladado
  });

  it('si encaja en varios tipos, no adivina', () => {
    expect(inferTxKind([makeCard('a', 'bancos', 'A', 5, { txId: 'x' })])).toBeUndefined();
  });

  it('una cobranza suelta se reconoce por su liga a la venta', () => {
    expect(inferTxKind([makeCard('a', 'bancos', 'C', 5, { txId: 'x', linkTx: 'v1' })])).toBe('cobranza');
  });
});

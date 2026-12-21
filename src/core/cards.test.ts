import { describe, expect, it } from 'vitest';
import { ACCOUNTS, ACCOUNT_IDS } from '../data/accounts';
import { isPendiente, isPuente, makeCard, makePuente, uglyAmount } from './cards';

describe('catálogo de cuentas', () => {
  it('cada cuenta tiene nombre y familia', () => {
    for (const id of ACCOUNT_IDS) {
      expect(ACCOUNTS[id].name.length).toBeGreaterThan(0);
      expect(ACCOUNTS[id].family).toBeTruthy();
    }
  });

  it('incluye las cuentas de la tabla de GDD §4', () => {
    for (const id of [
      'bancos', 'clientes', 'inventarioMP', 'ivaAcreditable', 'proveedores',
      'ventas', 'ivaTrasladado', 'costoMerma', 'sueldos', 'mantenimiento',
    ] as const) {
      expect(ACCOUNT_IDS).toContain(id);
    }
  });
});

describe('cartas', () => {
  it('makeCard arma una carta normal', () => {
    const c = makeCard('x1', 'bancos', 'C', 12, { txId: 't1' });
    expect(c).toMatchObject({ id: 'x1', account: 'bancos', side: 'C', amount: 12, txId: 't1', origin: 'mes' });
    expect(isPuente(c)).toBe(false);
    expect(isPendiente(c)).toBe(false);
  });

  it('makePuente no tiene lado ni monto fijo', () => {
    const p = makePuente('p1');
    expect(isPuente(p)).toBe(true);
    expect(p.side).toBeNull();
    expect(p.origin).toBe('base');
  });

  it('una carta con pendingAge es Pendiente', () => {
    const c = { ...makeCard('x', 'clientes', 'A', 5), pendingAge: 1 };
    expect(isPendiente(c)).toBe(true);
  });

  it.each([
    [1, 7], [7, 7], [8, 11], [12, 13], [24, 29], [37, 37], [40, 37],
  ])('uglyAmount(%i) = %i', (n, expected) => {
    expect(uglyAmount(n)).toBe(expected);
  });
});

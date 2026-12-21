import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';

describe('andamiaje', () => {
  it('carga balance.ts', () => {
    expect(BALANCE).toBeDefined();
  });
});

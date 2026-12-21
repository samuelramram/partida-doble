import { describe, expect, it } from 'vitest';
import { buildLabel } from './buildInfo';

describe('etiqueta de versión', () => {
  it('versión corta, hash corto y fecha del build en hora de México', () => {
    // 21 dic 2026 03:00 UTC = 20 dic 21:00 en Ciudad de México
    expect(buildLabel({ version: '0.5.0', commit: 'a1b2c3d4e5f6', builtAt: '2026-12-21T03:00:00Z' })).toBe(
      'v0.5 · a1b2c3d · 20 dic',
    );
  });

  it('sin hash (fuera de git) no truena', () => {
    expect(buildLabel({ version: '1.2.3', commit: '', builtAt: '2026-12-21T18:00:00Z' })).toBe('v1.2 · dev · 21 dic');
  });

  it('una fecha inválida no truena', () => {
    expect(buildLabel({ version: '0.5.0', commit: 'abc1234', builtAt: 'nunca' })).toBe('v0.5 · abc1234');
  });
});

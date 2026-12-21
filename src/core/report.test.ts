import { describe, expect, it } from 'vitest';
import { dictamenOf, ejercicioReport } from './report';
import type { EjercicioRecord } from './run';

const rec = (p: Partial<EjercicioRecord>): EjercicioRecord => ({
  ejercicio: 1, endedBy: 'completo', mesAlcanzado: 12, mesesAprobados: 12, puntosTotales: 1000, reforms: [], ...p,
});

describe('dictamen del auditor', () => {
  it('sin salvedades, con salvedades, negativa', () => {
    expect(dictamenOf(rec({}))).toBe('limpio');
    expect(dictamenOf(rec({ mesesAprobados: 9 }))).toBe('salvedades');
    expect(dictamenOf(rec({ endedBy: 'clausura', mesAlcanzado: 7, mesesAprobados: 4 }))).toBe('negativa');
  });
});

describe('ejercicioReport', () => {
  it('marca récord si es el mejor ejercicio (completo > meses aprobados > puntos)', () => {
    const history = [
      rec({ ejercicio: 1, endedBy: 'clausura', mesAlcanzado: 8, mesesAprobados: 5, puntosTotales: 9000 }),
      rec({ ejercicio: 2, mesesAprobados: 10, puntosTotales: 500 }),
    ];
    const r = ejercicioReport(history);
    expect(r.current.ejercicio).toBe(2);
    expect(r.isRecord).toBe(true);
    expect(r.best.ejercicio).toBe(2);

    const worse = [...history, rec({ ejercicio: 3, mesesAprobados: 9 })];
    const r2 = ejercicioReport(worse);
    expect(r2.isRecord).toBe(false);
    expect(r2.best.ejercicio).toBe(2);
  });

  it('el primer ejercicio siempre es récord', () => {
    expect(ejercicioReport([rec({ endedBy: 'clausura', mesesAprobados: 0, mesAlcanzado: 3 })]).isRecord).toBe(true);
  });

  it('sin historial truena', () => {
    expect(() => ejercicioReport([])).toThrow();
  });
});

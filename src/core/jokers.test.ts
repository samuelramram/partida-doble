import { describe, expect, it } from 'vitest';
import { JOKERS, JOKER_IDS, type JokerId } from '../data/jokers';
import { POLIZAS } from '../data/polizas';
import { makeCard, makePuente, type Card } from './cards';
import { evaluateHand } from './hand';
import { closingMods, newJoker, onHandPlayed, onMonthEnd, type JokerInstance } from './jokers';
import { scoreHand, type ScoreCtx } from './scoring';
import { buildTransaction } from './transactions';

const ctx = (ids: JokerId[], extra: Partial<ScoreCtx> = {}): ScoreCtx => ({
  jokers: ids.map((id, i) => newJoker(id, `j${i}`)),
  money: 0,
  ...extra,
});
const score = (cards: Card[], c: ScoreCtx) => scoreHand(evaluateHand(cards), c);

const nomina = () => buildTransaction('nomina', 'n', 8).cards; // egresos: (8+5)×2 = 26
const simple = () => [makeCard('s1', 'sueldos', 'C', 4), makeCard('s2', 'capitalSocial', 'A', 4)];

describe('catálogo de comodines', () => {
  it('incluye los 8 de GDD §5.4 y 6 escalables', () => {
    for (const id of ['auxiliar', 'contralor', 'cfdi', 'proveedor', 'cobrador', 'becario', 'software', 'fiscalista']) {
      expect(JOKER_IDS).toContain(id);
    }
    for (const id of ['godin20', 'archivero', 'contadorGeneral', 'ceroDiferencias', 'cajaChica', 'conciliacion']) {
      expect(JOKER_IDS).toContain(id);
    }
    expect(JOKER_IDS).toHaveLength(14);
  });

  it('cada comodín tiene nombre, texto, rareza y precio', () => {
    for (const id of JOKER_IDS) {
      const j = JOKERS[id];
      expect(j.name.length).toBeGreaterThan(0);
      expect(j.text.length).toBeGreaterThan(0);
      expect(['comun', 'rara']).toContain(j.rarity);
      expect(j.price).toBeGreaterThan(0);
    }
  });
});

describe('sin comodines el puntaje no cambia', () => {
  it('nómina = 26', () => {
    expect(score(nomina(), ctx([])).points).toBe(26);
    expect(scoreHand(evaluateHand(nomina())).points).toBe(26);
  });
});

describe('comodines de puntaje', () => {
  it('Auxiliar meticuloso: ×1.5 sin puente', () => {
    expect(score(nomina(), ctx(['auxiliar'])).points).toBe(39);
    const conPuente = [makeCard('1', 'sueldos', 'C', 3), makeCard('2', 'capitalSocial', 'A', 10), makePuente('p')];
    expect(score(conPuente, ctx(['auxiliar'])).points).toBe(10);
  });

  it('CFDI 4.0: +10 fichas por carta de IVA', () => {
    const compra = buildTransaction('compra', 'k', 10).cards; // (12 + 10) × 3 = 66
    expect(score(compra, ctx(['cfdi'])).points).toBe((12 + 10 + 10) * 3);
  });

  it('Proveedor de confianza: ×2 en póliza de compras', () => {
    const compra = buildTransaction('compra', 'k', 10).cards;
    expect(score(compra, ctx(['proveedor'])).points).toBe(66 * 2);
    expect(score(nomina(), ctx(['proveedor'])).points).toBe(26);
  });

  it('Cobrador implacable: +15 fichas por Bancos en cargo', () => {
    const cob = buildTransaction('cobranza', 'c', 23).cards; // (23 + 5) × 2
    expect(score(cob, ctx(['cobrador'])).points).toBe((23 + 5 + 15) * 2);
  });

  it('Conciliación bancaria: ×3 si hay Bancos en cargo y en abono', () => {
    const hand = [makeCard('1', 'bancos', 'C', 5), makeCard('2', 'bancos', 'A', 5)]; // ingresos (5+5)×2 = 20
    expect(score(hand, ctx(['conciliacion'])).points).toBe(60);
    expect(score(nomina(), ctx(['conciliacion'])).points).toBe(26);
  });

  it('Caja chica: +1 mult por cada $2', () => {
    expect(score(nomina(), ctx(['cajaChica'], { money: 7 })).points).toBe(13 * (2 + 3));
  });

  it('Política de cero diferencias: ×2', () => {
    expect(score(nomina(), ctx(['ceroDiferencias'])).points).toBe(52);
  });

  it('los comodines se aplican en orden: +mult antes o después de ×mult importa', () => {
    // nómina: fichas 13, mult 2. Caja chica con $2 = +1 mult; Auxiliar ×1.5.
    const a = score(nomina(), ctx(['cajaChica', 'auxiliar'], { money: 2 })).points; // 13 × (3 × 1.5)
    const b = score(nomina(), ctx(['auxiliar', 'cajaChica'], { money: 2 })).points; // 13 × (2 × 1.5 + 1)
    expect(a).toBe(Math.floor(13 * 4.5));
    expect(b).toBe(13 * 4);
  });

  it('el puntaje final se redondea hacia abajo', () => {
    const p = score(simple(), ctx(['auxiliar'])).points; // 4 × 1.5 = 6
    expect(Number.isInteger(p)).toBe(true);
  });

  it('una mano descuadrada sigue valiendo 0 con cualquier comodín', () => {
    const bad = [makeCard('1', 'bancos', 'C', 9), makeCard('2', 'ventas', 'A', 4)];
    expect(score(bad, ctx(['ceroDiferencias', 'cajaChica'], { money: 50 })).points).toBe(0);
  });

  it('reporta qué comodines se activaron', () => {
    const r = score(nomina(), ctx(['auxiliar', 'proveedor']));
    expect(r.triggered).toEqual(['j0']);
  });
});

describe('comodines escalables', () => {
  it('Archivero: +3 fichas por cada mano válida jugada (después de puntuar)', () => {
    let jk: JokerInstance[] = [newJoker('archivero', 'a')];
    expect(score(nomina(), { jokers: jk, money: 0 }).points).toBe(26);
    jk = onHandPlayed(jk, { balanced: true, poliza: 'egresos' });
    jk = onHandPlayed(jk, { balanced: false, poliza: null });
    expect(jk[0].counter).toBe(1);
    expect(score(nomina(), { jokers: jk, money: 0 }).points).toBe((13 + 3) * 2);
  });

  it('Contador general: +1 mult por cada póliza de ventas o ciclo jugada', () => {
    let jk: JokerInstance[] = [newJoker('contadorGeneral', 'c')];
    jk = onHandPlayed(jk, { balanced: true, poliza: 'ventas' });
    jk = onHandPlayed(jk, { balanced: true, poliza: 'ciclo' });
    jk = onHandPlayed(jk, { balanced: true, poliza: 'egresos' });
    expect(jk[0].counter).toBe(2);
    expect(score(nomina(), { jokers: jk, money: 0 }).points).toBe(13 * 4);
  });

  it('Godín de 20 años: ×(1 + 0.25 por mes aprobado)', () => {
    let jk: JokerInstance[] = [newJoker('godin20', 'g')];
    expect(score(nomina(), { jokers: jk, money: 0 }).points).toBe(26);
    jk = onMonthEnd(jk, { approved: true });
    jk = onMonthEnd(jk, { approved: false });
    jk = onMonthEnd(jk, { approved: true });
    expect(jk[0].counter).toBe(2);
    expect(score(nomina(), { jokers: jk, money: 0 }).points).toBe(Math.floor(26 * 1.5));
  });

  it('Política de cero diferencias se destruye al descuadrar', () => {
    let jk: JokerInstance[] = [newJoker('ceroDiferencias', 'z'), newJoker('auxiliar', 'a')];
    jk = onHandPlayed(jk, { balanced: true, poliza: 'simple' });
    expect(jk).toHaveLength(2);
    jk = onHandPlayed(jk, { balanced: false, poliza: null });
    expect(jk.map((j) => j.id)).toEqual(['auxiliar']);
  });

  it('onHandPlayed no muta la lista original', () => {
    const jk: JokerInstance[] = [newJoker('archivero', 'a')];
    onHandPlayed(jk, { balanced: true, poliza: 'simple' });
    expect(jk[0].counter).toBe(0);
  });
});

describe('comodines de utilidad', () => {
  it('closingMods suma sus efectos', () => {
    const jk = ['contralor', 'contralor', 'software', 'becario', 'fiscalista'].map((id, i) =>
      newJoker(id as JokerId, `u${i}`),
    );
    expect(closingMods(jk)).toEqual({ extraDiscards: 2, peek: 3, clearAclarar: 1, ignoreBossFirstHand: true });
    expect(closingMods([])).toEqual({ extraDiscards: 0, peek: 0, clearAclarar: 0, ignoreBossFirstHand: false });
  });
});

describe('Capacitación: niveles de póliza (GDD §11.2)', () => {
  it('cada tipo de póliza define cuánto sube por nivel', () => {
    for (const p of POLIZAS) {
      expect(p.levelChips).toBeGreaterThan(0);
      expect(p.levelMult).toBeGreaterThan(0);
    }
  });

  it('un nivel extra suma fichas y mult de esa póliza', () => {
    const egresos = POLIZAS.find((p) => p.id === 'egresos')!;
    const r = score(nomina(), ctx([], { polizaLevels: { egresos: 2 } }));
    expect(r).toMatchObject({ chips: 5 + 2 * egresos.levelChips, mult: 2 + 2 * egresos.levelMult });
    expect(r.points).toBe((8 + 5 + 2 * egresos.levelChips) * (2 + 2 * egresos.levelMult));
  });
});

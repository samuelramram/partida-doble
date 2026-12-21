import { describe, expect, it } from 'vitest';
import { Rng } from './rng';

describe('Rng', () => {
  it('misma semilla ⇒ misma secuencia', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const sa = Array.from({ length: 20 }, () => a.next());
    const sb = Array.from({ length: 20 }, () => b.next());
    expect(sa).toEqual(sb);
  });

  it('semillas distintas ⇒ secuencias distintas', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    expect(a.next()).not.toEqual(b.next());
  });

  it('next() está en [0, 1)', () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('int(min, max) es inclusivo y cubre el rango', () => {
    const r = new Rng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const x = r.int(1, 6);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(1);
      expect(x).toBeLessThanOrEqual(6);
      seen.add(x);
    }
    expect(seen.size).toBe(6);
  });

  it('el estado se puede guardar y retomar', () => {
    const a = new Rng(99);
    a.next();
    a.next();
    const b = new Rng(0);
    b.state = a.state;
    expect(b.next()).toEqual(a.next());
  });

  it('clone() no comparte estado', () => {
    const a = new Rng(5);
    const b = a.clone();
    expect(b.next()).toEqual(a.next());
    b.next();
    expect(b.state).not.toEqual(a.state);
  });

  it('shuffle es determinista, no muta y conserva elementos', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const s1 = new Rng(11).shuffle(items);
    const s2 = new Rng(11).shuffle(items);
    expect(s1).toEqual(s2);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect([...s1].sort((x, y) => x - y)).toEqual(items);
    expect(s1).not.toEqual(items);
  });

  it('pick regresa un elemento de la lista', () => {
    const r = new Rng(8);
    const list = ['a', 'b', 'c'];
    for (let i = 0; i < 20; i++) expect(list).toContain(r.pick(list));
  });
});

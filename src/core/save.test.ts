import { describe, expect, it } from 'vitest';
import { leaveShop, newRun, runPlay, runUntilCierre, type RunState } from './run';
import {
  BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  deserialize,
  exportCode,
  importCode,
  loadFromStorage,
  saveToStorage,
  serialize,
  type KeyValueStore,
} from './save';

const toCierre = (r: RunState) => runUntilCierre(leaveShop(r, 0));

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const midRun = () => toCierre(newRun(2027));

describe('serialize / deserialize', () => {
  it('ida y vuelta sin pérdida, con versión y fecha', () => {
    const run = midRun();
    const file = deserialize(serialize(run, 1_700_000_000_000));
    expect(file.saveVersion).toBe(SAVE_VERSION);
    expect(file.savedAt).toBe(1_700_000_000_000);
    expect(file.run).toEqual(run);
  });

  it('una partida cargada sigue igual que la original', () => {
    const run = midRun();
    const loaded = deserialize(serialize(run, 0)).run;
    const ids = run.closing!.hand.slice(0, 2).map((c) => c.id);
    expect(runPlay(loaded, ids)).toEqual(runPlay(run, ids));
  });

  it('rechaza basura, sin versión o de una versión del futuro', () => {
    expect(() => deserialize('no es json')).toThrow();
    expect(() => deserialize(JSON.stringify({ run: {} }))).toThrow();
    expect(() => deserialize(JSON.stringify({ saveVersion: SAVE_VERSION + 1, savedAt: 0, run: {} }))).toThrow();
    expect(() => deserialize(JSON.stringify({ saveVersion: SAVE_VERSION, savedAt: 0 }))).toThrow();
  });
});

describe('localStorage (autoguardado)', () => {
  it('guarda y carga', () => {
    const kv = memoryStore();
    const run = midRun();
    saveToStorage(kv, run, 5);
    expect(loadFromStorage(kv)).toMatchObject({ savedAt: 5, run });
  });

  it('sin guardado regresa null', () => {
    expect(loadFromStorage(memoryStore())).toBeNull();
  });

  it('el guardado anterior queda como respaldo', () => {
    const kv = memoryStore();
    saveToStorage(kv, newRun(1), 1);
    saveToStorage(kv, newRun(2), 2);
    expect(deserialize(kv.data.get(BACKUP_KEY)!).run.seed).toBe(1);
    expect(loadFromStorage(kv)?.run.seed).toBe(2);
  });

  it('si el guardado principal está corrupto, usa el respaldo', () => {
    const kv = memoryStore();
    saveToStorage(kv, newRun(1), 1);
    saveToStorage(kv, newRun(2), 2);
    kv.data.set(SAVE_KEY, '{corrupto');
    expect(loadFromStorage(kv)?.run.seed).toBe(1);
  });
});

describe('Copiar / Pegar partida (código de texto)', () => {
  it('ida y vuelta, con prefijo y caracteres seguros para chat', async () => {
    const run = midRun();
    const code = await exportCode(run, 9);
    expect(code.startsWith('PD1.')).toBe(true);
    expect(code.slice(4)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(serialize(run, 9).length / 2);
    const file = await importCode(code);
    expect(file.run).toEqual(run);
    expect(file.savedAt).toBe(9);
  });

  it('aguanta espacios y saltos de línea al pegar', async () => {
    const code = await exportCode(midRun(), 9);
    const messy = `  ${code.slice(0, 30)}\n${code.slice(30, 70)} \r\n${code.slice(70)}\n`;
    expect((await importCode(messy)).run).toEqual(midRun());
  });

  it('rechaza códigos que no son de Partida Doble', async () => {
    await expect(importCode('hola')).rejects.toThrow();
    await expect(importCode('PD1.@@@')).rejects.toThrow();
    await expect(importCode('PD1.AAAA')).rejects.toThrow();
  });
});

describe('migraciones', () => {
  it('va en la versión 2 (con planta)', () => {
    expect(SAVE_VERSION).toBe(2);
  });

  it('una partida de la Fase 1 (v1) carga con la línea inicial y sigue donde iba', () => {
    const run = newRun(2027);
    const { plant: _drop, ...v1run } = run;
    const v1 = JSON.stringify({ saveVersion: 1, savedAt: 123_000, run: v1run });
    const file = deserialize(v1);
    expect(file.saveVersion).toBe(2);
    expect(file.run.phase).toBe('tienda');
    expect(file.run.wallet).toEqual(run.wallet);
    expect(file.run.plant.layout.machines.map((m) => m.kind)).toEqual(['almacen', 'impresora', 'suajadora', 'pegadora', 'embarque']);
    expect(file.run.plant.updatedAt).toBe(123_000);
    expect(file.run.plant.orders).toEqual([]);
  });

  it('una v2 sin planta no pasa', () => {
    const { plant: _drop, ...broken } = newRun(1);
    expect(() => deserialize(JSON.stringify({ saveVersion: 2, savedAt: 0, run: broken }))).toThrow();
  });
});


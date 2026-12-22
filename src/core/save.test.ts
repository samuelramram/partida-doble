import { describe, expect, it } from 'vitest';
import { advanceRun, leaveShop, newRun, runPlay, runUntilCierre, type RunState } from './run';
import {
  BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  deserialize,
  exportCode,
  importCode,
  INCOMPATIBLE_KEY,
  loadFromStorage,
  openSave,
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
  it('va en la versión 4 (1 → 2 folios, 2 → 3 planta, 3 → 4 reloj y velocidad)', () => {
    expect(SAVE_VERSION).toBe(4);
  });

  it('una partida v3 a media planta recibe velocidad ×1 y su reloj arranca donde va', () => {
    const run = advanceRun(leaveShop(newRun(5, 0), 0), 600_000).run;
    const { speed: _s, monthStartTick: _m, ...oldPlant } = run.plant;
    const file = deserialize(JSON.stringify({ saveVersion: 3, savedAt: 600_000, run: { ...run, plant: oldPlant } }));
    expect(file.run.plant.speed).toBe(1);
    expect(file.run.plant.monthStartTick).toBe(run.plant.runtime.tick);
  });

  it('una partida de la Fase 1 (v1) carga con la línea inicial y sigue donde iba', () => {
    const run = newRun(2027);
    const { plant: _drop, ...v1run } = run;
    const v1 = JSON.stringify({ saveVersion: 1, savedAt: 123_000, run: v1run });
    const file = deserialize(v1);
    expect(file.saveVersion).toBe(4);
    expect(file.run.phase).toBe('tienda');
    expect(file.run.wallet).toEqual(run.wallet);
    expect(file.run.plant.layout.machines.map((m) => m.kind)).toEqual(['almacen', 'impresora', 'suajadora', 'pegadora', 'embarque']);
    expect(file.run.plant.updatedAt).toBe(123_000);
    expect(file.run.plant.orders).toEqual([]);
  });

  it('al abrir el juego, una partida v1 en el navegador se migra y avisa', () => {
    const { plant: _drop, ...v1run } = newRun(2027);
    const kv = memoryStore();
    kv.data.set(SAVE_KEY, JSON.stringify({ saveVersion: 1, savedAt: 5, run: v1run }));
    const r = openSave(kv);
    expect(r.file?.migratedFrom).toBe(1);
    expect(r.file?.run.plant).toBeDefined();
    expect(r.notice).toMatch(/versión 1.*la 4/);
  });

  it('una v3 sin planta no pasa', () => {
    const { plant: _drop, ...broken } = newRun(1);
    expect(() => deserialize(JSON.stringify({ saveVersion: 3, savedAt: 0, run: broken }))).toThrow();
  });
});

describe('versiones del guardado', () => {
  // Una migración de prueba: la "versión 0" guardaba la partida en `partida` en vez de `run`.
  const opts = {
    version: 1,
    migrations: { 0: (f: Record<string, unknown>) => ({ ...f, run: f.partida }) },
  };
  const v0 = (run = newRun(7)) => JSON.stringify({ saveVersion: 0, savedAt: 9, partida: run });

  it('migra un guardado viejo y dice de qué versión venía', () => {
    const file = deserialize(v0(), opts);
    expect(file.saveVersion).toBe(1);
    expect(file.migratedFrom).toBe(0);
    expect(file.run.seed).toBe(7);
  });

  it('un guardado de la versión actual no trae migratedFrom', () => {
    expect(deserialize(serialize(newRun(1), 0)).migratedFrom).toBeUndefined();
  });

  it('sin migración para su versión, el error lo dice', () => {
    expect(() => deserialize(v0(), { version: 1, migrations: {} })).toThrow(/versión 0/);
  });

  it('openSave avisa cuando migró la partida', () => {
    const kv = memoryStore();
    kv.data.set(SAVE_KEY, v0());
    const r = openSave(kv, opts);
    expect(r.file?.run.seed).toBe(7);
    expect(r.notice).toMatch(/versión 0.*1|actualic/i);
  });

  it('openSave sin guardado: nada que avisar', () => {
    expect(openSave(memoryStore())).toEqual({ file: null, notice: null });
  });

  it('un guardado de una versión más nueva no se pierde: se aparta antes de seguir y se avisa', () => {
    const kv = memoryStore();
    kv.data.set(BACKUP_KEY, serialize(newRun(1), 1));
    const future = JSON.stringify({ saveVersion: SAVE_VERSION + 1, savedAt: 2, run: newRun(2) });
    kv.data.set(SAVE_KEY, future);
    const r = openSave(kv);
    expect(kv.data.get(INCOMPATIBLE_KEY)).toBe(future);
    expect(r.file?.run.seed).toBe(1); // cayó al respaldo
    expect(r.notice).toMatch(/más nueva/);
  });

  it('un guardado dañado sin respaldo: se aparta y se avisa que arranca de cero', () => {
    const kv = memoryStore();
    kv.data.set(SAVE_KEY, '{corrupto');
    const r = openSave(kv);
    expect(r.file).toBeNull();
    expect(kv.data.get(INCOMPATIBLE_KEY)).toBe('{corrupto');
    expect(r.notice).toBeTruthy();
  });

  it('el aviso por usar el respaldo dice que se usó el respaldo', () => {
    const kv = memoryStore();
    saveToStorage(kv, newRun(1), 1);
    saveToStorage(kv, newRun(2), 2);
    kv.data.set(SAVE_KEY, '{corrupto');
    const r = openSave(kv);
    expect(r.file?.run.seed).toBe(1);
    expect(r.notice).toMatch(/respaldo/);
  });
});

describe('migración v1 → v2: folios para partidas guardadas antes de los folios', () => {
  /** Un guardado v1 como los de antes: cartas sin txKind y cierre sin folios. */
  function v1Save(): string {
    const run = midRun();
    const json = JSON.parse(serialize(run, 10));
    const strip = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(strip);
      else if (v && typeof v === 'object') {
        delete (v as Record<string, unknown>).txKind;
        Object.values(v).forEach(strip);
      }
    };
    strip(json.run);
    delete json.run.closing.folios;
    json.saveVersion = 1;
    return JSON.stringify(json);
  }

  it('el cierre recupera un folio por transacción y las cartas su tipo', () => {
    const before = midRun().closing!;
    const file = deserialize(v1Save());
    expect(file.migratedFrom).toBe(1);
    const c = file.run.closing!;
    const cards = [...c.hand, ...c.drawPile];
    for (const card of cards) {
      if (!card.txId) continue;
      expect(c.folios[card.txId]).toBeDefined();
      // el tipo deducido es el de verdad, o queda sin tipo si era ambiguo (nunca uno equivocado)
      const real = [...before.hand, ...before.drawPile].find((x) => x.id === card.id)!.txKind;
      if (card.txKind) expect(card.txKind).toBe(real);
    }
    // la mayoría se reconoce
    const tx = new Set(cards.filter((x) => x.txId).map((x) => x.txId));
    const known = [...tx].filter((id) => !c.folios[id!].label.startsWith('T-'));
    expect(known.length / tx.size).toBeGreaterThan(0.8);
  });

  it('las hermanas comparten tipo y folio', () => {
    const c = deserialize(v1Save()).run.closing!;
    const byTx = new Map<string, Set<string | undefined>>();
    for (const card of [...c.hand, ...c.drawPile]) {
      if (!card.txId) continue;
      if (!byTx.has(card.txId)) byTx.set(card.txId, new Set());
      byTx.get(card.txId)!.add(card.txKind);
    }
    for (const kinds of byTx.values()) expect(kinds.size).toBe(1);
  });

  it('una partida en la tienda (sin cierre) también migra', () => {
    const json = JSON.parse(serialize(newRun(3), 0));
    json.saveVersion = 1;
    expect(deserialize(JSON.stringify(json)).run.phase).toBe('tienda');
  });
});

// Guardado (GDD §8): JSON versionado, autoguardado con respaldo y código "Copiar/Pegar partida".
import { newPlant } from './plant/plant';
import type { Card } from './cards';
import { assignFolios, withInferredKinds } from './folios';
import type { RunState } from './run';

export const SAVE_VERSION = 4;
export const SAVE_KEY = 'partida-doble:save';
export const BACKUP_KEY = 'partida-doble:save:prev';
/** Aquí se aparta un guardado que no se pudo abrir (más nuevo o dañado), para que el autoguardado no lo pise. */
export const INCOMPATIBLE_KEY = 'partida-doble:save:incompatible';
const CODE_PREFIX = 'PD1.';

export interface SaveFile {
  saveVersion: number;
  /** Timestamp (ms) del guardado. La planta no avanza con el juego cerrado (GDD §3.6). */
  savedAt: number;
  run: RunState;
  /** Si el guardado venía de una versión anterior y se migró: de cuál. */
  migratedFrom?: number;
}

type Migration = (file: Record<string, unknown>) => Record<string, unknown>;

/** Para pruebas: otra versión actual y otras migraciones. */
export interface SaveVersioning {
  version: number;
  migrations: Record<number, Migration>;
}

/** Lo mínimo de localStorage que usamos (inyectable para pruebas). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Migraciones: MIGRATIONS[n] convierte un guardado de la versión n a la n+1.
 * Cuando cambie la forma de RunState, sube SAVE_VERSION y agrega aquí la migración.
 */
const MIGRATIONS: Record<number, Migration> = {
  // v1 → v2: llegan los folios. Las cartas de cada transacción recuperan su tipo (deducido por sus cuentas)
  // y el cierre en curso, su tabla de folios.
  1: (file) => {
    const run = { ...((file.run ?? {}) as Record<string, unknown>) };
    const closing = run.closing ? { ...(run.closing as Record<string, unknown>) } : null;
    const wallet = run.wallet ? { ...(run.wallet as Record<string, unknown>) } : null;
    const piles = ['hand', 'drawPile', 'played', 'discarded', 'newAclarar', 'clearedByBecario'] as const;
    const groups: Card[][] = [
      ...piles.map((k) => (closing?.[k] as Card[] | undefined) ?? []),
      (wallet?.carry as Card[] | undefined) ?? [],
    ];
    const fixed = withInferredKinds(groups);
    if (closing) {
      piles.forEach((k, i) => {
        if (Array.isArray(closing[k])) closing[k] = fixed[i];
      });
      closing.folios = assignFolios(fixed.slice(0, piles.length).flat());
      run.closing = closing;
    }
    if (wallet && Array.isArray(wallet.carry)) {
      wallet.carry = fixed[piles.length];
      run.wallet = wallet;
    }
    return { ...file, run };
  },
  // v2 → v3 (Fase 2): llega la planta. Las partidas de la Fase 1 reciben la línea inicial.
  2: (file) => {
    const run = (file.run ?? {}) as Record<string, unknown>;
    const seed = ((Number(run.seed) || 1) ^ 0x5f3759df) >>> 0 || 1;
    return { ...file, run: { ...run, plant: newPlant(seed, Number(file.savedAt) || 0) } };
  },
  // v3 → v4: reloj de juego y velocidad. Arranca a ×1 y el reloj del mes en curso cuenta desde donde va.
  3: (file) => {
    const run = (file.run ?? {}) as Record<string, unknown>;
    const plant = (run.plant ?? {}) as Record<string, unknown>;
    const runtime = (plant.runtime ?? {}) as Record<string, unknown>;
    return { ...file, run: { ...run, plant: { ...plant, speed: 1, monthStartTick: Number(runtime.tick) || 0 } } };
  },
};
const CURRENT: SaveVersioning = { version: SAVE_VERSION, migrations: MIGRATIONS };

export function serialize(run: RunState, now: number): string {
  const file: SaveFile = { saveVersion: SAVE_VERSION, savedAt: now, run };
  return JSON.stringify(file);
}

function looksLikeRun(run: unknown): run is RunState {
  if (!run || typeof run !== 'object') return false;
  const r = run as Record<string, unknown>;
  return (
    typeof r.seed === 'number' &&
    typeof r.ejercicio === 'number' &&
    typeof r.mes === 'number' &&
    typeof r.phase === 'string' &&
    !!r.wallet &&
    typeof r.wallet === 'object' &&
    !!r.plant &&
    typeof r.plant === 'object' &&
    Array.isArray((r.plant as Record<string, unknown>).orders)
  );
}

export function deserialize(json: string, versioning: SaveVersioning = CURRENT): SaveFile {
  const { version, migrations } = versioning;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('El guardado no es JSON válido');
  }
  if (!raw || typeof raw !== 'object') throw new Error('Guardado inválido');
  let file = raw as Record<string, unknown>;
  if (typeof file.saveVersion !== 'number') throw new Error('Guardado sin versión');
  const from = file.saveVersion;
  if (from > version) throw new SaveTooNewError(from, version);
  while ((file.saveVersion as number) < version) {
    const migrate = migrations[file.saveVersion as number];
    if (!migrate) throw new Error(`No hay migración desde la versión ${file.saveVersion} del guardado`);
    file = { ...migrate(file), saveVersion: (file.saveVersion as number) + 1 };
  }
  if (!looksLikeRun(file.run)) throw new Error('El guardado no trae una partida válida');
  return {
    saveVersion: version,
    savedAt: Number(file.savedAt) || 0,
    run: file.run,
    ...(from < version ? { migratedFrom: from } : {}),
  };
}

/** Autoguardado: el guardado anterior pasa a respaldo antes de escribir el nuevo. */
export function saveToStorage(kv: KeyValueStore, run: RunState, now: number): void {
  const prev = kv.getItem(SAVE_KEY);
  if (prev !== null) kv.setItem(BACKUP_KEY, prev);
  kv.setItem(SAVE_KEY, serialize(run, now));
}

export class SaveTooNewError extends Error {
  constructor(
    readonly found: number,
    readonly current: number,
  ) {
    super(`El guardado es de una versión más nueva del juego (guardado v${found}, este juego lee hasta v${current})`);
  }
}

export interface OpenedSave {
  file: SaveFile | null;
  /** Qué decirle al jugador (migración, respaldo, guardado apartado); null si no hay nada que contar. */
  notice: string | null;
}

/**
 * Abre el autoguardado al arrancar. Si el principal no se puede abrir (más nuevo o dañado), primero lo aparta en
 * INCOMPATIBLE_KEY, porque el autoguardado lo pisaría, y luego prueba con el respaldo.
 */
export function openSave(kv: KeyValueStore, versioning: SaveVersioning = CURRENT): OpenedSave {
  const main = kv.getItem(SAVE_KEY);
  if (main === null) return { file: null, notice: null };
  try {
    const file = deserialize(main, versioning);
    const notice =
      file.migratedFrom !== undefined
        ? `Tu partida venía de la versión ${file.migratedFrom} del guardado; la actualicé a la ${file.saveVersion}.`
        : null;
    return { file, notice };
  } catch (e) {
    kv.setItem(INCOMPATIBLE_KEY, main);
    const why =
      e instanceof SaveTooNewError
        ? 'Tu partida guardada es de una versión más nueva del juego (¿página vieja en caché? recarga con Ctrl+F5).'
        : `Tu partida guardada no se pudo abrir (${e instanceof Error ? e.message : 'error desconocido'}).`;
    const backup = kv.getItem(BACKUP_KEY);
    if (backup !== null) {
      try {
        const file = deserialize(backup, versioning);
        return { file, notice: `${why} La aparté sin borrarla y abrí el respaldo anterior.` };
      } catch {
        // el respaldo tampoco sirve
      }
    }
    return { file: null, notice: `${why} La aparté sin borrarla y empecé una partida nueva.` };
  }
}

/** Carga el guardado; si está corrupto usa el respaldo; si no hay nada, null. */
export function loadFromStorage(kv: KeyValueStore): SaveFile | null {
  return openSave(kv).file;
}

// --- Código de texto comprimido ("Copiar partida" / "Pegar partida") ---

async function pipe(bytes: Uint8Array, transform: GenericTransformStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('El código trae caracteres inválidos');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

export async function exportCode(run: RunState, now: number): Promise<string> {
  const bytes = new TextEncoder().encode(serialize(run, now));
  return CODE_PREFIX + toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
}

export async function importCode(code: string): Promise<SaveFile> {
  const clean = code.replace(/\s+/g, '');
  if (!clean.startsWith(CODE_PREFIX)) throw new Error('Ese código no es de Partida Doble');
  let json: string;
  try {
    const bytes = await pipe(fromBase64Url(clean.slice(CODE_PREFIX.length)), new DecompressionStream('deflate-raw'));
    json = new TextDecoder().decode(bytes);
  } catch {
    throw new Error('El código está incompleto o dañado');
  }
  return deserialize(json);
}

// Estado de la app en el navegador: la partida, autoguardado en localStorage en cada acción (GDD §8).
import { newRun, resumeRun, type RunState } from '../core/run';
import { openSave, saveToStorage } from '../core/save';

type Listener = (run: RunState) => void;

let run: RunState;
const listeners: Listener[] = [];

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function randomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % 2147483647 || 1;
}

export function initStore(): RunState {
  const kv = storage();
  const opened = kv ? openSave(kv) : { file: null, notice: null };
  // sin progreso offline (GDD §3.6): la planta sigue donde se congeló al cerrar la pestaña
  run = opened.file ? resumeRun(opened.file.run, Date.now()) : newRun(randomSeed());
  persist();
  // el aviso sale ya con la pantalla pintada, y dura más que un toast normal
  if (opened.notice) window.setTimeout(() => notify(opened.notice!, 9000), 0);
  return run;
}

function persist(): void {
  const kv = storage();
  if (!kv) return;
  try {
    saveToStorage(kv, run, Date.now());
  } catch {
    notify('No se pudo guardar en este navegador. Usa "Copiar partida" para respaldar.');
  }
}

export function getRun(): RunState {
  return run;
}

export function onChange(fn: Listener): void {
  listeners.push(fn);
}

/** Aplica una acción del core; si truena, avisa y deja el estado como estaba. */
export function dispatch(action: (r: RunState) => RunState): boolean {
  try {
    run = action(run);
  } catch (e) {
    notify(e instanceof Error ? e.message : 'Algo salió mal');
    return false;
  }
  persist();
  for (const fn of listeners) fn(run);
  return true;
}

export function replaceRun(next: RunState): void {
  dispatch(() => resumeRun(next, Date.now()));
}

export function startNewRun(): void {
  dispatch(() => newRun(randomSeed()));
}

let toastTimer: number | undefined;
export function notify(message: string, ms = 3200): void {
  let el = document.querySelector<HTMLDivElement>('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (el) el.hidden = true;
  }, ms);
}

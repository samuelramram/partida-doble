// Esquina inferior derecha: "v0.5 · a1b2c3d · 21 dic", para saber qué build estás jugando.
import { buildLabel } from '../core/buildInfo';
import { SAVE_VERSION } from '../core/save';

export function installVersionBadge(): void {
  const el = document.createElement('div');
  el.className = 'version';
  el.textContent = buildLabel(__BUILD_INFO__);
  el.title = `Guardado versión ${SAVE_VERSION}`;
  document.body.appendChild(el);
}

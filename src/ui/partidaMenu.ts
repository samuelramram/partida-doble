// Controles de la partida (GDD §8): copiar/pegar código, exportar/importar archivo y partida nueva.
import { deserialize, exportCode, importCode, serialize } from '../core/save';
import { anio } from './chrome';
import { openDialog } from './dialog';
import { getRun, notify, replaceRun, startNewRun } from './store';

export function partidaMenu(): string {
  return `
    <div class="partida" role="group" aria-label="Partida">
      <button type="button" class="btn chico" data-action="copy-code">Copiar partida</button>
      <button type="button" class="btn chico" data-action="paste-code">Pegar partida</button>
      <button type="button" class="btn chico" data-action="export-file">Exportar archivo</button>
      <button type="button" class="btn chico" data-action="import-file">Importar archivo</button>
      <button type="button" class="btn chico" data-action="new-run">Nueva partida</button>
    </div>`;
}

/** Menú de la partida en un diálogo: se abre desde la barra superior en cualquier pantalla. */
export function openPartidaMenu(): void {
  const d = openDialog(`
    <h3>Partida</h3>
    ${partidaMenu()}
    <form method="dialog"><button class="btn">Cerrar</button></form>`, 'menu-partida');
  d.addEventListener('click', (e) => {
    const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
    if (!action) return;
    d.close();
    handlePartidaAction(action);
  });
}

async function copyCode(): Promise<void> {
  const code = await exportCode(getRun(), Date.now());
  try {
    await navigator.clipboard.writeText(code);
    notify('Partida copiada. Pégala en un chat o correo para llevártela.');
  } catch {
    const d = openDialog(`
      <h3>Copia este código</h3>
      <textarea readonly rows="6">${code}</textarea>
      <form method="dialog"><button class="btn primario">Listo</button></form>`);
    d.querySelector('textarea')!.select();
  }
}

function pasteCode(): void {
  const d = openDialog(`
    <h3>Pegar partida</h3>
    <p>Pega el código que copiaste en la otra computadora. Reemplaza la partida actual.</p>
    <textarea rows="6" placeholder="PD1.…"></textarea>
    <div class="fila">
      <button type="button" class="btn primario" data-load>Cargar partida</button>
      <form method="dialog"><button class="btn">Cancelar</button></form>
    </div>`);
  d.querySelector('[data-load]')!.addEventListener('click', async () => {
    try {
      const file = await importCode(d.querySelector('textarea')!.value);
      replaceRun(file.run);
      d.close();
      notify(migratedNote(file.migratedFrom) ?? 'Partida cargada.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Ese código no sirve');
    }
  });
}

function migratedNote(from: number | undefined): string | null {
  return from === undefined ? null : `Partida cargada. Venía de la versión ${from} del guardado; la actualicé.`;
}

function exportFile(): void {
  const run = getRun();
  const blob = new Blob([serialize(run, Date.now())], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `partida-doble-${anio(run.ejercicio)}-${String(run.mes).padStart(2, '0')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function importFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      const file = deserialize(await f.text());
      if (window.confirm('¿Reemplazar la partida actual con la del archivo?')) {
        replaceRun(file.run);
        const note = migratedNote(file.migratedFrom);
        if (note) notify(note);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Ese archivo no es una partida');
    }
  });
  input.click();
}

function newRun(): void {
  if (window.confirm('¿Empezar una nueva partida? La actual se pierde si no la copiaste o exportaste.')) startNewRun();
}

/** Atiende las acciones del menú; regresa true si era suya. */
export function handlePartidaAction(action: string | undefined): boolean {
  switch (action) {
    case 'copy-code':
      void copyCode();
      return true;
    case 'paste-code':
      pasteCode();
      return true;
    case 'export-file':
      exportFile();
      return true;
    case 'import-file':
      importFile();
      return true;
    case 'new-run':
      newRun();
      return true;
    case 'open-menu':
      openPartidaMenu();
      return true;
    default:
      return false;
  }
}

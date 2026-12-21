// Construir con el mouse (bloque 14): seleccionar, mover arrastrando, conectar desde la pestaña de salida,
// colocar máquinas compradas y quitar bandas. Las reglas viven en core/plant; aquí solo se traduce el mouse.
import { connectPlant, movePlantMachine, placeFromStock } from '../../core/plant/edit';
import { canPlace } from '../../core/plant/layout';
import { beltAt, machineAt, outputPort, type Point } from '../../core/plant/view';
import { runPlant, type RunState } from '../../core/run';
import { MACHINES, type MachineKind } from '../../data/machines';
import { dispatch, getRun, notify } from '../store';
import { CELL } from './plantCanvas';

export type PlantSelection = { type: 'machine'; uid: string } | { type: 'belt'; uid: string } | null;

/** Lo que el canvas dibuja encima de la planta mientras editas. */
export interface EditorOverlay {
  selection: PlantSelection;
  /** Sombra de una máquina que se coloca o se mueve. */
  ghost: { kind: MachineKind; x: number; y: number; ok: boolean; moving?: string } | null;
  /** Banda que se está jalando: de la pestaña de salida al cursor. */
  link: { from: Point; to: Point; target: string | null } | null;
  /** Lo que está bajo el cursor (para resaltarlo). */
  hover: PlantSelection;
}

export const editor: EditorOverlay & { placing: number | null } = {
  selection: null,
  ghost: null,
  link: null,
  hover: null,
  placing: null,
};

const PORT_RADIUS = 0.38; // celdas
const DRAG_START = 5; // px antes de que un clic se vuelva arrastre

type Drag =
  | { type: 'link'; from: string; start: Point }
  | { type: 'move'; uid: string; kind: MachineKind; grab: Point; startPx: Point; moved: boolean }
  | null;

let drag: Drag = null;
let onChange: () => void = () => {};

/** Celda superior izquierda para que la máquina quede centrada en el cursor. */
function topLeftFor(kind: MachineKind, at: Point): [number, number] {
  const { w, h } = MACHINES[kind];
  return [Math.round(at[0] - w / 2), Math.round(at[1] - h / 2)];
}

function portUnder(run: RunState, at: Point): string | null {
  for (const m of run.plant.layout.machines) {
    const p = outputPort(m);
    if (p && Math.hypot(at[0] - p[0], at[1] - p[1]) <= PORT_RADIUS) return m.uid;
  }
  return null;
}

function cellPoint(canvas: HTMLCanvasElement, e: PointerEvent): Point {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / CELL, (e.clientY - r.top) / CELL];
}

export function selectPlant(sel: PlantSelection): void {
  editor.selection = sel;
  onChange();
}

export function startPlacing(index: number): void {
  editor.placing = index;
  editor.selection = null;
  onChange();
}

export function cancelEditing(): void {
  editor.placing = null;
  editor.ghost = null;
  editor.link = null;
  editor.selection = null;
  drag = null;
  onChange();
}

/** Quita la selección si lo seleccionado ya no existe (p. ej. tras guardar la máquina en bodega). */
export function pruneEditor(run: RunState): void {
  const s = editor.selection;
  if (s?.type === 'machine' && !run.plant.layout.machines.some((m) => m.uid === s.uid)) editor.selection = null;
  if (s?.type === 'belt' && !run.plant.layout.belts.some((b) => b.uid === s.uid)) editor.selection = null;
  if (editor.placing !== null && editor.placing >= run.plant.stock.length) editor.placing = null;
}

/** Conecta el canvas; `changed` repinta el panel cuando cambia la selección. */
export function installPlantEditor(canvas: HTMLCanvasElement, changed: () => void): void {
  onChange = changed;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const run = getRun();
    const at = cellPoint(canvas, e);
    canvas.setPointerCapture(e.pointerId);

    if (editor.placing !== null) {
      const kind = run.plant.stock[editor.placing];
      const [x, y] = topLeftFor(kind, at);
      const index = editor.placing;
      if (dispatch((r) => runPlant(r, (p) => placeFromStock(p, index, x, y)))) {
        editor.placing = null;
        editor.ghost = null;
        const placed = getRun().plant.layout.machines.find((m) => m.x === x && m.y === y);
        editor.selection = placed ? { type: 'machine', uid: placed.uid } : null;
        notify(`${MACHINES[kind].name} colocada. Conéctala jalando su pestaña de salida.`);
        onChange();
      }
      return;
    }

    const port = portUnder(run, at);
    if (port) {
      drag = { type: 'link', from: port, start: outputPort(run.plant.layout.machines.find((m) => m.uid === port)!)! };
      editor.link = { from: drag.start, to: at, target: null };
      return;
    }
    const m = machineAt(run.plant.layout, at[0], at[1]);
    if (m) {
      drag = { type: 'move', uid: m.uid, kind: m.kind, grab: [at[0] - m.x, at[1] - m.y], startPx: [e.clientX, e.clientY], moved: false };
      return;
    }
    const b = beltAt(run.plant.layout, at[0], at[1]);
    selectPlant(b ? { type: 'belt', uid: b.uid } : null);
  });

  canvas.addEventListener('pointermove', (e) => {
    const run = getRun();
    const at = cellPoint(canvas, e);
    const layout = run.plant.layout;

    if (editor.placing !== null) {
      const kind = run.plant.stock[editor.placing];
      const [x, y] = topLeftFor(kind, at);
      editor.ghost = { kind, x, y, ok: canPlace(layout, kind, x, y) === null };
      canvas.style.cursor = editor.ghost.ok ? 'copy' : 'not-allowed';
      return;
    }
    if (drag?.type === 'link') {
      const t = machineAt(layout, at[0], at[1]);
      editor.link = { from: drag.start, to: at, target: t && t.uid !== drag.from ? t.uid : null };
      canvas.style.cursor = 'crosshair';
      return;
    }
    if (drag?.type === 'move') {
      if (!drag.moved && Math.hypot(e.clientX - drag.startPx[0], e.clientY - drag.startPx[1]) < DRAG_START) return;
      drag.moved = true;
      const x = Math.round(at[0] - drag.grab[0]);
      const y = Math.round(at[1] - drag.grab[1]);
      editor.ghost = { kind: drag.kind, x, y, ok: canPlace(layout, drag.kind, x, y, drag.uid) === null, moving: drag.uid };
      canvas.style.cursor = 'grabbing';
      return;
    }

    // solo pasando: resaltar y cambiar el cursor
    const port = portUnder(run, at);
    const m = port ? null : machineAt(layout, at[0], at[1]);
    const b = port || m ? null : beltAt(layout, at[0], at[1]);
    editor.hover = m ? { type: 'machine', uid: m.uid } : b ? { type: 'belt', uid: b.uid } : null;
    canvas.style.cursor = port ? 'crosshair' : m ? 'grab' : b ? 'pointer' : 'default';
  });

  const finish = (e: PointerEvent) => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.type === 'link') {
      const target = editor.link?.target ?? null;
      editor.link = null;
      if (target) {
        if (dispatch((r) => runPlant(r, (p) => connectPlant(p, d.from, target)))) {
          const belt = getRun().plant.layout.belts.at(-1);
          editor.selection = belt ? { type: 'belt', uid: belt.uid } : null;
        }
      }
      onChange();
      return;
    }
    if (!d.moved) {
      selectPlant({ type: 'machine', uid: d.uid });
      return;
    }
    const g = editor.ghost;
    editor.ghost = null;
    if (g && e.type === 'pointerup') {
      let dropped = 0;
      const ok = dispatch((r) =>
        runPlant(r, (p) => {
          const res = movePlantMachine(p, d.uid, g.x, g.y);
          dropped = res.dropped;
          return res.plant;
        }),
      );
      if (ok && dropped > 0) {
        notify(`Al mover las bandas se tiraron ${dropped} ${dropped === 1 ? 'lote' : 'lotes'} que iban en camino.`);
      }
      editor.selection = { type: 'machine', uid: d.uid };
    }
    onChange();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('pointerleave', () => {
    editor.hover = null;
    if (editor.placing !== null) editor.ghost = null;
  });
}

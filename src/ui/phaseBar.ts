// Barra de fases del mes, siempre arriba: Tienda → Planta (tycoon) → Cierre (roguelike).
// Dice dónde estás, qué fase va, y te lleva de un modo al otro en los dos sentidos.
// En la planta lleva el reloj de juego, la velocidad y el estimado de lo que falta (GDD §3.6).
import { estimateRemaining, formatClock, formatGameDuration, gameClock, plantMonthTicks } from '../core/plant/clock';
import { formatDuration } from '../core/progress';
import type { RunState } from '../core/run';
import { PLANT, type Speed } from '../data/balance';
import { MESES } from '../data/months';
import { esc } from './html';

export type View = 'tienda' | 'planta' | 'cierre';

const STEPS: { id: View; name: string; sub: string }[] = [
  { id: 'tienda', name: 'Tienda', sub: 'compras' },
  { id: 'planta', name: 'Planta', sub: 'producción' },
  { id: 'cierre', name: 'Cierre', sub: 'contabilidad' },
];

const SPEED_LABEL: Record<Speed, string> = { 0: 'Pausa', 1: '×1', 2: '×2', 3: '×3' };

function stepAction(run: RunState, view: View, target: View): string | null {
  if (target === view) return null;
  if (target === 'planta' && run.phase !== 'planta') return 'plant-peek';
  if (target === run.phase && view === 'planta') return 'plant-back';
  return null;
}

function remainingText(run: RunState): string {
  const est = estimateRemaining(run.plant);
  if (!est) return '<span class="parada">Línea parada: falta un operador o una máquina</span>';
  const real =
    est.realSeconds === null
      ? 'en pausa'
      : est.realSeconds < 60
        ? `menos de 1 min real a ×${run.plant.speed}`
        : `≈ ${formatDuration(est.realSeconds)} reales a ×${run.plant.speed}`;
  return `Faltan ~${esc(formatGameDuration(est.ticks))} <span class="real">· ${esc(real)}</span>`;
}

function plantClock(run: RunState): string {
  const clock = gameClock(plantMonthTicks(run.plant));
  const speeds = PLANT.speeds.map(
    (s) =>
      `<button type="button" class="btn chico vel ${s === run.plant.speed ? 'activa' : ''}" data-action="plant-speed"
        data-speed="${s}" aria-pressed="${s === run.plant.speed}" title="${s === 0 ? 'Pausa (Espacio)' : `Velocidad ${SPEED_LABEL[s]} (tecla ${s})`}">${SPEED_LABEL[s]}</button>`,
  );
  return `
    <span class="reloj ${clock.overtime ? 'extra' : ''}" ${clock.overtime ? `title="Horas extra: ya pasaste del día ${PLANT.monthDays}. No pasa nada, solo se ve."` : ''}>${esc(formatClock(clock))}</span>
    <span class="velocidades" role="group" aria-label="Velocidad de la planta">${speeds.join('')}</span>
    <span class="estimado">${remainingText(run)}</span>`;
}

function rightSide(run: RunState, view: View): string {
  const mes = MESES[run.mes - 1];
  if (view === 'planta' && run.phase === 'planta') return plantClock(run);
  if (view === 'planta' && run.phase === 'cierre') {
    const clock = gameClock(plantMonthTicks(run.plant));
    return `<span class="nota">Todo embarcado (${esc(formatClock(clock))}). La planta espera al cierre.</span>
      <button type="button" class="btn primario pulsa" data-action="plant-back">Cierre listo: ir al cierre de ${mes}</button>`;
  }
  if (view === 'planta' && run.phase === 'tienda') {
    return `<span class="nota">La planta arranca al salir de la tienda.</span>
      <button type="button" class="btn" data-action="plant-back">Volver a la tienda</button>`;
  }
  if (view === 'cierre') {
    return `<button type="button" class="btn chico" data-action="plant-peek" title="La planta queda quieta hasta el siguiente mes">Ver la planta</button>`;
  }
  return `<span class="nota">Al salir arranca la producción de ${mes}.</span>`;
}

export function phaseBar(run: RunState, view: View): string {
  const current = STEPS.findIndex((s) => s.id === run.phase);
  const steps = STEPS.map((s, i) => {
    const state = i < current ? 'hecha' : i === current ? 'actual' : 'pendiente';
    const action = stepAction(run, view, s.id);
    const here = s.id === view;
    const label = `<b>${s.name}</b><small>${s.sub}</small>`;
    const cls = `fase ${state} ${here ? 'aqui' : ''}`;
    const tip =
      state === 'pendiente'
        ? s.id === 'cierre'
          ? 'El cierre se abre cuando embarques todos los pedidos'
          : 'Llega después del cierre'
        : here
          ? 'Estás aquí'
          : '';
    return action
      ? `<li class="${cls}"><button type="button" data-action="${action}" title="Ir a ${s.name}">${label}</button></li>`
      : `<li class="${cls}" ${here ? 'aria-current="step"' : ''} ${tip ? `title="${tip}"` : ''}><span>${label}</span></li>`;
  });
  return `
    <nav class="fases" id="fases" aria-label="Fases del mes">
      <ol>${steps.join('<li class="flecha" aria-hidden="true">→</li>')}</ol>
      <div class="fases-der">${rightSide(run, view)}</div>
    </nav>`;
}

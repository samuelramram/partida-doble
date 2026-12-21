import './ui/styles.css';
import {
  advanceRun,
  endMonth,
  leaveShop,
  nextEjercicio,
  runBuyMachine,
  runDiscard,
  runHireOperator,
  runPlant,
  runPlay,
  runSetSpeed,
  runShop,
  type RunPhase,
  type RunState,
} from './core/run';
import { awaySummary, mergeReports } from './core/progress';
import type { AdvanceReport } from './core/plant/plant';
import type { MachineKind } from './data/machines';
import { MESES } from './data/months';
import { openDialog } from './ui/dialog';
import { esc } from './ui/html';
import {
  buyCapacitacion,
  buyCard,
  buyJoker,
  claimBossReward,
  claimStarter,
  depurar,
  moveJoker,
  rerollShop,
  sellJoker,
  type Wallet,
} from './core/shop';
import type { JokerId } from './data/jokers';
import type { PolizaId } from './data/polizas';
import { closingView, pruneSelection, selection } from './ui/closingView';
import { endView } from './ui/endView';
import { initFavicon, installPanicKeys, isPanic, onPanicLeave, refreshTitleAndPanic } from './ui/panic/panicView';
import { handlePartidaAction } from './ui/partidaMenu';
import { openPolizaHelp } from './ui/polizaHelp';
import { polizaShape } from './core/scoring';
import { PlantScene } from './ui/plant/plantCanvas';
import { plantPanel, plantView } from './ui/plant/plantView';
import { cancelEditing, editor, installPlantEditor, pruneEditor, selectPlant, startPlacing } from './ui/plant/plantEditor';
import { assignPlant, disconnectPlant, storePlantMachine } from './core/plant/edit';
import { siblingIds } from './core/assist';
import { BALANCE, type Speed } from './data/balance';
import { phaseBar } from './ui/phaseBar';
import { shopView } from './ui/shopView';
import { installVersionBadge } from './ui/versionBadge';
import { installSiblingHighlight, reapplySiblingHighlight } from './ui/siblings';
import { dispatch, getRun, initStore, notify, onChange } from './ui/store';

const app = document.querySelector<HTMLDivElement>('#app')!;

let scene: PlantScene | null = null;
/** Botón de regreso con el que se montó la vista de planta (null en la fase planta). */
let mountedBack: string | null | undefined;
/** Viendo la planta desde la tienda o el cierre (no se guarda: es solo de la pantalla). */
let peek = false;
let lastPhase: RunPhase | null = null;

function showsPlant(run: RunState): boolean {
  return run.phase === 'planta' || (peek && (run.phase === 'tienda' || run.phase === 'cierre'));
}

function backLabel(run: RunState): string | null {
  if (run.phase === 'planta') return null;
  return run.phase === 'tienda' ? '← Volver a la tienda' : `Ir al cierre de ${MESES[run.mes - 1]}`;
}

/** La planta: el canvas se monta una vez y luego solo se le pasa el estado nuevo (y se repinta el panel). */
function renderPlant(run: RunState): void {
  const panel = app.querySelector<HTMLElement>('#planta-panel');
  const back = backLabel(run);
  pruneEditor(run);
  if (scene?.alive && panel && back === mountedBack) {
    scene.setPlant(run.plant);
    // reloj, velocidad y estimado: la barra de fases se repinta en cada tick
    const bar = app.querySelector<HTMLElement>('#fases');
    if (bar) bar.outerHTML = phaseBar(run, 'planta');
    // no repintar el panel mientras eliges operador (se cerraría el menú desplegable)
    if (!panel.contains(document.activeElement) || !(document.activeElement instanceof HTMLSelectElement)) {
      panel.innerHTML = plantPanel(run, editor.selection, editor.placing);
    }
    return;
  }
  scene?.destroy();
  app.innerHTML = plantView(run);
  mountedBack = back;
  const canvas = app.querySelector<HTMLCanvasElement>('#nave')!;
  scene = new PlantScene(canvas, run.plant);
  scene.overlay = editor;
  installPlantEditor(canvas, () => render(getRun()));
  app.querySelector<HTMLElement>('#planta-panel')!.innerHTML = plantPanel(run, editor.selection, editor.placing);
}

function render(run: RunState): void {
  pruneSelection(run.closing);
  if (run.phase !== lastPhase) {
    // si la planta termina con la pantalla abierta, te quedas viéndola y tú decides cuándo ir al cierre
    peek = lastPhase === 'planta' && run.phase === 'cierre';
    lastPhase = run.phase;
  }
  refreshTitleAndPanic(run);
  if (!showsPlant(run) && scene) {
    scene.destroy();
    scene = null;
  }
  if (showsPlant(run)) {
    renderPlant(run);
    return;
  }
  switch (run.phase) {
    case 'cierre':
      app.innerHTML = closingView(run);
      break;
    case 'tienda':
      app.innerHTML = shopView(run);
      break;
    default:
      app.innerHTML = endView(run);
  }
  reapplySiblingHighlight(app);
}

/** Al seleccionar una carta entran también sus hermanas del folio (hasta el máximo); se pueden quitar una por una. */
function toggleCard(id: string): void {
  if (selection.has(id)) selection.delete(id);
  else {
    selection.add(id);
    for (const sib of siblingIds(getRun().closing?.hand ?? [], id)) {
      if (selection.size >= BALANCE.playMax) break;
      selection.add(sib);
    }
  }
  render(getRun());
}

function selectedIds(): string[] {
  const hand = getRun().closing?.hand ?? [];
  return hand.filter((c) => selection.has(c.id)).map((c) => c.id);
}

function play(): void {
  const ids = selectedIds();
  if (dispatch((r) => runPlay(r, ids))) selection.clear();
  render(getRun());
}

function discard(): void {
  const ids = selectedIds();
  if (dispatch((r) => runDiscard(r, ids))) selection.clear();
  render(getRun());
}

function showHelp(): void {
  const run = getRun();
  const hand = run.closing?.hand ?? [];
  openPolizaHelp(run.closing?.polizaLevels ?? run.wallet.polizaLevels, polizaShape(hand.filter((c) => selection.has(c.id))));
}

/** Acción de tienda que solo toca la cartera. */
function walletOnly(f: (w: Wallet) => Wallet): void {
  dispatch((r) => runShop(r, (shop, wallet) => ({ shop, wallet: f(wallet) })));
}

installSiblingHighlight(app);

app.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const card = target.closest<HTMLElement>('[data-card]');
  if (card) return toggleCard(card.dataset.card!);
  const el = target.closest<HTMLElement>('[data-action]');
  const action = el?.dataset.action;
  const arg = el?.dataset.arg ?? '';
  if (handlePartidaAction(action)) return;
  switch (action) {
    case 'plant-peek':
      peek = true;
      return render(getRun());
    case 'plant-back':
      peek = false;
      cancelEditing();
      return render(getRun());
    case 'plant-speed':
      return setSpeed(Number(el!.dataset.speed) as Speed);
    case 'buy-machine':
      dispatch((r) => runBuyMachine(r, arg as MachineKind));
      return;
    case 'hire-operator':
      dispatch(runHireOperator);
      return;
    case 'plant-deselect':
      return selectPlant(null);
    case 'plant-cancel':
      return cancelEditing();
    case 'plant-place':
      return startPlacing(Number(arg));
    case 'plant-store':
      if (dispatch((r) => runPlant(r, (p) => storePlantMachine(p, arg)))) {
        notify('Máquina guardada en bodega. La puedes volver a colocar desde "Por colocar".');
      }
      return;
    case 'plant-unbelt':
      dispatch((r) => runPlant(r, (p) => disconnectPlant(p, arg)));
      return;
    case 'help-polizas':
      return showHelp();
    case 'buy-joker':
      dispatch((r) => runShop(r, (s, w) => buyJoker(s, w, Number(arg))));
      return;
    case 'claim-starter':
      dispatch((r) => runShop(r, (shop, wallet) => claimStarter(shop, wallet, arg as JokerId)));
      return;
    case 'claim-boss':
      dispatch((r) => runShop(r, claimBossReward));
      return;
    case 'reroll':
      dispatch((r) => runShop(r, rerollShop));
      return;
    case 'buy-card':
      dispatch((r) => runShop(r, (s, w) => buyCard(s, w, Number(arg))));
      return;
    case 'capacitar':
      return walletOnly((w) => buyCapacitacion(w, arg as PolizaId));
    case 'depurar':
      return walletOnly((w) => depurar(w, arg));
    case 'sell-joker':
      return walletOnly((w) => sellJoker(w, arg));
    case 'move-joker':
      return walletOnly((w) => moveJoker(w, arg, el!.dataset.dir === '1' ? 1 : -1));
    case 'play':
      return play();
    case 'discard':
      return discard();
    case 'end-month':
      dispatch(endMonth);
      return;
    case 'leave-shop':
      dispatch((r) => leaveShop(r, Date.now()));
      return;
    case 'next-ejercicio':
      dispatch(nextEjercicio);
      return;
  }
});

app.addEventListener('change', (e) => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-plant-op]');
  if (!sel) return;
  const machine = sel.dataset.plantOp!;
  const opId = sel.value;
  dispatch((r) =>
    runPlant(r, (p) => {
      if (opId) return assignPlant(p, opId, machine);
      const current = p.operators.find((o) => o.machine === machine);
      return current ? assignPlant(p, current.id, null) : p;
    }),
  );
  sel.blur();
  render(getRun());
});

document.addEventListener('keydown', (e) => {
  const run = getRun();
  if (showsPlant(run)) {
    if (e.key === 'Escape') cancelEditing();
    const typing = e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement;
    if (run.phase !== 'planta' || typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') {
      e.preventDefault();
      setSpeed(run.plant.speed === 0 ? lastSpeed : 0);
    } else if (/^[0-3]$/.test(e.key)) setSpeed(Number(e.key) as Speed);
    return;
  }
  if (run.phase !== 'cierre' || !run.closing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-8]$/.test(e.key)) {
    const card = run.closing.hand[Number(e.key) - 1];
    if (card) toggleCard(card.id);
  } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    if (run.closing.status === 'jugando') play();
    else dispatch(endMonth); // en el cobro, Enter cobra
  } else if (e.key === '?') {
    showHelp();
  } else if (e.key === 'd' || e.key === 'D') {
    discard();
  } else if (e.key === 'Escape') {
    selection.clear();
    render(run);
  }
});

installPanicKeys();
initFavicon();
onChange(render);
installVersionBadge();
render(initStore());

/** Última velocidad distinta de pausa, para que Espacio vuelva a ella. */
let lastSpeed: Exclude<Speed, 0> = getRun().plant.speed || 1;

function setSpeed(speed: Speed): void {
  if (speed !== 0) lastSpeed = speed;
  dispatch((r) => runSetSpeed(r, speed, Date.now()).run);
}

// Reloj de la planta (GDD §3.6): corre por timestamps mientras la pestaña esté abierta, aunque esté en segundo plano;
// al cerrarla se congela (al abrir, `resumeRun` descarta el tiempo cerrado).
function tickPlant(): { report: AdvanceReport; before: RunState } | null {
  const before = getRun();
  if (before.phase !== 'planta') return null;
  const x = advanceRun(before, Date.now());
  // sin tick completo no se guarda ni se repinta: lo que sobra se cobra en el siguiente paso desde `updatedAt`
  if (x.report.ticks === 0 && x.run.phase === before.phase) return null;
  const report: AdvanceReport = x.report;
  dispatch(() => x.run);
  if (getRun().phase === 'cierre' && !document.hidden && !away) {
    notify('¡Pedidos completos! Cuando quieras, ve al cierre.', 5000);
  }
  return { report, before };
}

/** Lo que pasó mientras la pestaña estuvo en segundo plano (la planta sigue corriendo), para el resumen al volver. */
let away: { report: AdvanceReport; before: RunState } | null = null;
let pendingSummary: { report: AdvanceReport; before: RunState } | null = null;

function showAwaySummary(a: { report: AdvanceReport; before: RunState }): void {
  if (isPanic()) {
    pendingSummary = a;
    return;
  }
  const run = getRun();
  const s = awaySummary(a.report, a.before, run);
  if (!s) return;
  const d = openDialog(
    `<h2>${esc(s.title)}</h2>
     <ul class="lista-resumen">${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
     <div class="botones">
       ${run.phase === 'cierre' ? `<button type="button" class="btn primario" data-away="cierre">Ir al cierre de ${MESES[run.mes - 1]}</button>` : ''}
       <button type="button" class="btn ${run.phase === 'cierre' ? '' : 'primario'}" data-away="ok">Va</button>
     </div>`,
    'mientras',
  );
  d.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-away]');
    if (!b) return;
    if (b.dataset.away === 'cierre') {
      peek = false;
      render(getRun());
    }
    d.close();
  });
}

onPanicLeave(() => {
  if (!pendingSummary) return;
  const a = pendingSummary;
  pendingSummary = null;
  showAwaySummary(a);
});

function tickWhileAway(): void {
  const t = tickPlant();
  if (t && away) away = { before: away.before, report: mergeReports(away.report, t.report) };
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    away = { before: getRun(), report: { ticks: 0, lotes: 0, compras: 0, mermas: 0, completed: [] } };
    return;
  }
  tickWhileAway();
  const a = away;
  away = null;
  if (a) showAwaySummary(a);
});

// cada 250 ms para que ×2/×3 se vean fluidos; en segundo plano el navegador lo frena y los timestamps compensan
window.setInterval(tickWhileAway, 250);

import './ui/styles.css';
import { advanceRun, endMonth, leaveShop, nextEjercicio, runDiscard, runPlant, runPlay, runShop, type RunState } from './core/run';
import {
  buyCapacitacion,
  buyCard,
  buyJoker,
  claimBossReward,
  depurar,
  moveJoker,
  rerollShop,
  sellJoker,
  type Wallet,
} from './core/shop';
import type { PolizaId } from './data/polizas';
import { closingView, pruneSelection, selection } from './ui/closingView';
import { endView } from './ui/endView';
import { initFavicon, installPanicKeys } from './ui/panic/panicView';
import { handlePartidaAction } from './ui/partidaMenu';
import { openPolizaHelp } from './ui/polizaHelp';
import { polizaShape } from './core/scoring';
import { PlantScene } from './ui/plant/plantCanvas';
import { plantPanel, plantView } from './ui/plant/plantView';
import { cancelEditing, editor, installPlantEditor, pruneEditor, selectPlant, startPlacing } from './ui/plant/plantEditor';
import { assignPlant, disconnectPlant, storePlantMachine } from './core/plant/edit';
import { shopView } from './ui/shopView';
import { installVersionBadge } from './ui/versionBadge';
import { installSiblingHighlight, reapplySiblingHighlight } from './ui/siblings';
import { dispatch, getRun, initStore, notify, onChange } from './ui/store';

const app = document.querySelector<HTMLDivElement>('#app')!;

let scene: PlantScene | null = null;

/** La planta: el canvas se monta una vez y luego solo se le pasa el estado nuevo (y se repinta el panel). */
function renderPlant(run: RunState): void {
  const panel = app.querySelector<HTMLElement>('#planta-panel');
  pruneEditor(run);
  if (scene?.alive && panel) {
    scene.setPlant(run.plant);
    // no repintar el panel mientras eliges operador (se cerraría el menú desplegable)
    if (!panel.contains(document.activeElement) || !(document.activeElement instanceof HTMLSelectElement)) {
      panel.innerHTML = plantPanel(run, editor.selection, editor.placing);
    }
    return;
  }
  scene?.destroy();
  app.innerHTML = plantView(run);
  const canvas = app.querySelector<HTMLCanvasElement>('#nave')!;
  scene = new PlantScene(canvas, run.plant);
  scene.overlay = editor;
  installPlantEditor(canvas, () => render(getRun()));
  app.querySelector<HTMLElement>('#planta-panel')!.innerHTML = plantPanel(run, editor.selection, editor.placing);
}

function render(run: RunState): void {
  pruneSelection(run.closing);
  if (run.phase !== 'planta' && scene) {
    scene.destroy();
    scene = null;
  }
  switch (run.phase) {
    case 'cierre':
      app.innerHTML = closingView(run);
      break;
    case 'tienda':
      app.innerHTML = shopView(run);
      break;
    case 'planta':
      renderPlant(run);
      break;
    default:
      app.innerHTML = endView(run);
  }
  reapplySiblingHighlight(app);
}

function toggleCard(id: string): void {
  if (selection.has(id)) selection.delete(id);
  else selection.add(id);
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
  if (run.phase === 'planta' && e.key === 'Escape') {
    cancelEditing();
    return;
  }
  if (run.phase !== 'cierre' || !run.closing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-8]$/.test(e.key)) {
    const card = run.closing.hand[Number(e.key) - 1];
    if (card) toggleCard(card.id);
  } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    play();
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

// Reloj de la planta: avanza en vivo y, al abrir, se pone al corriente con el tiempo offline.
function tickPlant(): void {
  const run = getRun();
  if (run.phase !== 'planta') return;
  dispatch((r) => advanceRun(r, Date.now()).run);
}
tickPlant();
window.setInterval(tickPlant, 1000);

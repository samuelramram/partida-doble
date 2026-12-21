import './ui/styles.css';
import { endMonth, leaveShop, nextEjercicio, runDiscard, runPlay, type RunState } from './core/run';
import { closingView, pruneSelection, selection } from './ui/closingView';
import { endEjercicioView, shopPlaceholderView } from './ui/otherViews';
import { dispatch, getRun, initStore, onChange } from './ui/store';

const app = document.querySelector<HTMLDivElement>('#app')!;

function render(run: RunState): void {
  pruneSelection(run.closing);
  switch (run.phase) {
    case 'cierre':
      app.innerHTML = closingView(run);
      break;
    case 'tienda':
      app.innerHTML = shopPlaceholderView(run);
      break;
    default:
      app.innerHTML = endEjercicioView(run);
  }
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

app.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const card = target.closest<HTMLElement>('[data-card]');
  if (card) return toggleCard(card.dataset.card!);
  const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
  switch (action) {
    case 'play':
      return play();
    case 'discard':
      return discard();
    case 'end-month':
      dispatch(endMonth);
      return;
    case 'leave-shop':
      dispatch(leaveShop);
      return;
    case 'next-ejercicio':
      dispatch(nextEjercicio);
      return;
  }
});

document.addEventListener('keydown', (e) => {
  const run = getRun();
  if (run.phase !== 'cierre' || !run.closing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-8]$/.test(e.key)) {
    const card = run.closing.hand[Number(e.key) - 1];
    if (card) toggleCard(card.id);
  } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    play();
  } else if (e.key === 'd' || e.key === 'D') {
    discard();
  } else if (e.key === 'Escape') {
    selection.clear();
    render(run);
  }
});

onChange(render);
render(initStore());

import './ui/styles.css';
import { endMonth, leaveShop, nextEjercicio, runDiscard, runPlay, runShop, type RunState } from './core/run';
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
import { initFavicon, installPanicKeys } from './ui/panic/panicView';
import { handlePartidaAction } from './ui/partidaMenu';
import { openPolizaHelp } from './ui/polizaHelp';
import { polizaShape } from './core/scoring';
import { siblingIds } from './core/assist';
import { BALANCE } from './data/balance';
import { shopView } from './ui/shopView';
import { installVersionBadge } from './ui/versionBadge';
import { installSiblingHighlight, reapplySiblingHighlight } from './ui/siblings';
import { dispatch, getRun, initStore, onChange } from './ui/store';

const app = document.querySelector<HTMLDivElement>('#app')!;

function render(run: RunState): void {
  pruneSelection(run.closing);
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

// Una carta del cierre: ficha contable con cuenta, lado (C/A) y monto grande.
import { isPendiente, isPuente, type Card } from '../core/cards';
import { ACCOUNTS } from '../data/accounts';
import { BALANCE } from '../data/balance';
import { esc } from './html';

export function sideClass(card: Card): 'c' | 'a' | 'p' {
  if (isPuente(card)) return 'p';
  return card.side === 'C' ? 'c' : 'a';
}

export function sideLabel(card: Card): string {
  if (isPuente(card)) return `Ajusta hasta ${BALANCE.puenteCap}`;
  return card.side === 'C' ? 'Cargo' : 'Abono';
}

export function cardView(card: Card, opts: { selected: boolean; hidden: boolean; key?: number }): string {
  const classes = ['carta', sideClass(card)];
  if (opts.selected) classes.push('sel');
  if (isPendiente(card)) classes.push('pendiente');
  if (card.origin === 'aclarar') classes.push('aclarar');

  const amount = isPuente(card) ? '±' : opts.hidden ? '?' : String(card.amount);
  let marca = '';
  if (isPendiente(card)) marca = `Pendiente (${card.pendingAge} ${card.pendingAge === 1 ? 'mes' : 'meses'})`;
  else if (card.origin === 'aclarar') marca = 'Estorba';
  else if (card.origin === 'base') marca = 'Mazo base';

  const name = isPuente(card) ? 'Cuenta puente' : ACCOUNTS[card.account].name;
  const label = `${name}, ${sideLabel(card)}${isPuente(card) || opts.hidden ? '' : ` ${card.amount}`}`;
  return `
    <button type="button" class="${classes.join(' ')}" data-card="${esc(card.id)}"
      aria-pressed="${opts.selected}" aria-label="${esc(label)}">
      <span class="cuenta">${esc(name)}</span>
      <span class="lado">${esc(sideLabel(card))}</span>
      ${marca ? `<span class="marca">${esc(marca)}</span>` : ''}
      <span class="monto">${esc(amount)}</span>
      ${opts.key ? `<span class="tecla">${opts.key}</span>` : ''}
    </button>`;
}

// Ayudas del cierre (pedido de Samuel: "se siente muy de sumar"): hermanas de folio y cartas que cuadran la póliza.
import { BALANCE } from '../data/balance';
import { isPuente, type Card } from './cards';

/** Las otras cartas en mano de la misma transacción. */
export function siblingIds(hand: readonly Card[], cardId: string): string[] {
  const card = hand.find((c) => c.id === cardId);
  if (!card?.txId) return [];
  return hand.filter((c) => c.id !== cardId && c.txId === card.txId).map((c) => c.id);
}

/** Cargo suma, abono resta; la puente no mueve la diferencia. */
const effect = (c: Card) => (c.side === 'C' ? c.amount : c.side === 'A' ? -c.amount : 0);

/**
 * Cartas no seleccionadas que dejarían cuadrada la póliza: primero las que lo logran solas;
 * si ninguna, las que lo logran en pareja. Vacío si no hay selección o ya cuadra.
 */
export function closers(hand: readonly Card[], selectedIds: readonly string[], puenteCap: number = BALANCE.puenteCap): string[] {
  const sel = hand.filter((c) => selectedIds.includes(c.id));
  if (!sel.length) return [];
  const diff = sel.reduce((a, c) => a + effect(c), 0);
  const hasPuente = sel.some(isPuente);
  const squares = (d: number, puente: boolean) => d === 0 || (puente && Math.abs(d) <= puenteCap);
  if (squares(diff, hasPuente)) return [];

  const rest = hand.filter((c) => !selectedIds.includes(c.id));
  const room = BALANCE.playMax - sel.length;
  const fits = (group: Card[]) => {
    const puentes = group.filter(isPuente).length + (hasPuente ? 1 : 0);
    return puentes <= 1 && squares(diff + group.reduce((a, c) => a + effect(c), 0), puentes === 1);
  };

  if (room >= 1) {
    const singles = rest.filter((c) => fits([c])).map((c) => c.id);
    if (singles.length) return singles;
  }
  if (room >= 2) {
    const out = new Set<string>();
    for (let i = 0; i < rest.length; i++) {
      for (let j = i + 1; j < rest.length; j++) {
        if (fits([rest[i], rest[j]])) {
          out.add(rest[i].id);
          out.add(rest[j].id);
        }
      }
    }
    return [...out];
  }
  return [];
}

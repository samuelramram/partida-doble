// Bot "humano" para las simulaciones de balance: juega folios completos, dos folios juntos, un folio con la
// cuenta puente o dos cartas sueltas iguales; descarta lo que estorba. No busca combinaciones raras.
import { BALANCE } from '../src/data/balance';
import { isPuente, type Card } from '../src/core/cards';
import { previewHand, type ClosingState } from '../src/core/closing';

/** Lo que vería una persona: folios completos, dos folios juntos, un folio con la puente, o dos cartas sueltas iguales. */
export function humanCandidates(s: ClosingState): string[][] {
  const groups = new Map<string, Card[]>();
  const loose: Card[] = [];
  for (const c of s.hand) {
    if (c.txId) groups.set(c.txId, [...(groups.get(c.txId) ?? []), c]);
    else if (!isPuente(c)) loose.push(c);
  }
  const folios = [...groups.values()];
  const puente = s.hand.find(isPuente);
  const out: Card[][] = [];
  folios.forEach((g, i) => {
    out.push(g);
    if (puente) out.push([...g, puente]);
    for (const h of folios.slice(i + 1)) out.push([...g, ...h]);
  });
  for (let i = 0; i < loose.length; i++) {
    for (let j = i + 1; j < loose.length; j++) {
      const [a, b] = [loose[i], loose[j]];
      if (a.side !== b.side && a.amount === b.amount) out.push([a, b]);
    }
  }
  return out.filter((h) => h.length >= BALANCE.playMin && h.length <= BALANCE.playMax).map((h) => h.map((c) => c.id));
}

/** Turno del bot humano: la mejor jugada que vería, o descartar lo que estorba, o jugar lo que sea. */
export function humanTurn(s: ClosingState): { play: string[] } | { discard: string[] } {
  let best: string[] | null = null;
  let bp = -1;
  for (const ids of humanCandidates(s)) {
    const pv = previewHand(s, ids);
    if (!pv.eval.ok || !pv.eval.balanced || pv.annulled) continue;
    if (pv.score.points > bp) {
      bp = pv.score.points;
      best = ids;
    }
  }
  if (best) return { play: best };
  if (s.discardsLeft > 0) {
    const counts = new Map<string, number>();
    for (const c of s.hand) if (c.txId) counts.set(c.txId, (counts.get(c.txId) ?? 0) + 1);
    const junk = s.hand
      .filter((c) => !isPuente(c) && (!c.txId || counts.get(c.txId) === 1))
      .slice(0, BALANCE.discardMax)
      .map((c) => c.id);
    if (junk.length) return { discard: junk };
  }
  const any = s.hand.filter((c) => !isPuente(c)).slice(0, 2).map((c) => c.id);
  return { play: any.length >= 2 ? any : s.hand.slice(0, 2).map((c) => c.id) };
}


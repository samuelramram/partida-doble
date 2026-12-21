// Mazo base inicial del ejercicio (GDD §4, §6.2). Regresa completo cada mes.
import { makeCard, makePuente, type Card } from '../core/cards';
// Montos en múltiplos de 5 (los ids viejos se quedan igual para no romper partidas guardadas).

export function initialBaseDeck(): Card[] {
  return [
    makePuente('base-puente-1'),
    makePuente('base-puente-2'),
    makeCard('base-capital', 'capitalSocial', 'A', 10, { origin: 'base' }),
    makeCard('base-socios', 'prestamoSocios', 'A', 5, { origin: 'base' }),
    makeCard('base-bancos-10', 'bancos', 'C', 10, { origin: 'base' }),
    makeCard('base-bancos-6', 'bancos', 'C', 5, { origin: 'base' }),
  ];
}

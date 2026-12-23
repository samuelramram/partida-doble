// PROTOTIPO DESECHABLE: las cartas del día y cuánto paga una póliza. Usa el cuadre y los tipos de póliza del juego real.
import { makeCard, uglyAmount, type Card } from '../src/core/cards';
import { evaluateHand } from '../src/core/hand';
import { polizaShape, scoreHand } from '../src/core/scoring';
import { sumSide } from '../src/core/transactions';
import type { PolizaId } from '../src/data/polizas';

export type { Card, PolizaId };
export { makeCard, uglyAmount, polizaShape, sumSide };

/** Puntos que valen $1. */
export const RATE = 5;
export const CHAROLA = 12;
export const ACLARAR = 10;
/** Aquí la perfecta sale con una venta y una compra completas; con ×8 siempre ganaría. El ciclo sube porque hay que esperarlo un día. */
export const MULT: Partial<Record<PolizaId, number>> = { perfecta: 4, ciclo: 6 };

interface Hand { cards: readonly Card[]; poliza: PolizaId; quedan: number; racha: number }
interface Tally { chips: number; mult: number }
export interface PoliticaDef { name: string; carta: string; nave: string; fx?: (h: Hand, t: Tally) => boolean }
const count = (h: Hand, f: (c: Card) => boolean) => h.cards.filter(f).length;
const add = (n: number, f: (n: number) => void) => { if (n > 0) f(n); return n > 0; };
export const POLITICAS = {
  cobrador: { name: 'Cobrador implacable', carta: 'Cada Bancos en cargo da +15 fichas', nave: 'pegadoras con 25 % más fuerza', fx: (h, t) => add(count(h, (c) => c.account === 'bancos' && c.side === 'C'), (n) => { t.chips += 15 * n; }) },
  cfdi: { name: 'CFDI al día', carta: 'Cada carta de IVA da +10 fichas', nave: 'impresoras con 25 % más fuerza', fx: (h, t) => add(count(h, (c) => c.account === 'ivaAcreditable' || c.account === 'ivaTrasladado'), (n) => { t.chips += 10 * n; }) },
  filo: { name: 'Suaje alemán', carta: 'Pólizas de 5 o 6 cartas valen ×1.5', nave: 'suajadoras con 25 % más fuerza', fx: (h, t) => add(h.cards.length >= 5 ? 1 : 0, () => { t.mult *= 1.5; }) },
  proveedor: { name: 'Compadre proveedor', carta: 'Las pólizas con Proveedores valen ×1.5', nave: 'máquinas y niveles 15 % más baratos', fx: (h, t) => add(count(h, (c) => c.account === 'proveedores'), () => { t.mult *= 1.5; }) },
  vendedor: { name: 'Vendedor estrella', carta: 'Las pólizas con Ventas ganan +2 mult', nave: 'cada caja lista paga $1 más', fx: (h, t) => add(count(h, (c) => c.account === 'ventas'), () => { t.mult += 2; }) },
  banda: { name: 'Con calmita', carta: '+1 mult por cada 2 cartas que te guardes', nave: 'la banda va 10 % más lenta', fx: (h, t) => add(Math.floor(h.quedan / 2), (n) => { t.mult += n; }) },
  extension: { name: 'Extensiones de tianguis', carta: '+25 fichas si usas 4 cuentas distintas o más', nave: 'todas las máquinas alcanzan más lejos', fx: (h, t) => add(new Set(h.cards.map((c) => c.account)).size >= 4 ? 1 : 0, () => { t.chips += 25; }) },
  union: { name: 'Trabajo en equipo', carta: '×1.5 si juntas dos folios o más', nave: 'máquina junto a otra distinta va 15 % más rápida', fx: (h, t) => add(new Set(h.cards.map((c) => c.txId)).size >= 2 ? 1 : 0, () => { t.mult *= 1.5; }) },
  godin: { name: 'Godín de 20 años', carta: '+1 mult por cada día seguido sin reclamos', nave: 'contadores con 50 % más fuerza', fx: (h, t) => add(h.racha, (n) => { t.mult += n; }) },
  quincena: { name: 'Viernes de quincena', carta: 'Las pólizas con Sueldos valen ×2', nave: 'recuperas 1 de reputación al día', fx: (h, t) => add(count(h, (c) => c.account === 'sueldos'), () => { t.mult *= 2; }) },
  caja: { name: 'Anticipo', carta: '$60 ahorita', nave: 'nada más, pero son $60' },
  disculpa: { name: 'Canasta navideña', carta: 'Recuperas 5 de reputación', nave: 'nada más, pero sabe a pavo' },
} satisfies Record<string, PoliticaDef>;
export type Politica = keyof typeof POLITICAS;

export interface Valor { cuadra: boolean; sumC: number; sumA: number; poliza: PolizaId | null; chips: number; mult: number; pts: number; money: number; activas: Politica[] }
export function valor(cards: readonly Card[], ctx: { mejoras: readonly Politica[]; enMano: number; racha: number; extra?: number }): Valor {
  const ev = evaluateHand(cards);
  const base = scoreHand(ev), sumC = sumSide(cards, 'C'), sumA = sumSide(cards, 'A');
  if (!base.poliza) return { cuadra: false, sumC, sumA, poliza: polizaShape(cards), chips: 0, mult: 0, pts: 0, money: 0, activas: [] };
  const t: Tally = { chips: base.chips, mult: MULT[base.poliza] ?? base.mult };
  const h: Hand = { cards, poliza: base.poliza, quedan: ctx.enMano - cards.length, racha: ctx.racha };
  // Primero lo que suma y luego lo que multiplica, para que el orden en que las compraste no te perjudique
  const activas: Politica[] = [];
  const isX = (m: Politica) => ['filo', 'proveedor', 'union', 'quincena'].includes(m);
  for (const m of [...ctx.mejoras].sort((a, b) => Number(isX(a)) - Number(isX(b)))) if ((POLITICAS[m] as PoliticaDef).fx?.(h, t)) activas.push(m);
  const pts = Math.floor((sumC + t.chips) * t.mult);
  return { cuadra: true, sumC, sumA, poliza: base.poliza, chips: t.chips, mult: t.mult, pts, money: Math.round((pts / RATE) * (ctx.extra ?? 1)), activas };
}

// PROTOTIPO DESECHABLE: dominó de partida doble. Cada movimiento es una ficha: de dónde sale (abono) y a dónde entra (cargo).
// Se conectan cuando el lado que sale de una es el que entra de la anterior. Nada que sumar: más larga la cadena, más paga.
export const LADOS = {
  proveedores: { name: 'Proveedores', color: '#8f5c10' },
  inventario: { name: 'Inventario', color: '#5a3e8a' },
  clientes: { name: 'Clientes', color: '#1f4e8c' },
  bancos: { name: 'Bancos', color: '#2f6b3a' },
  sueldos: { name: 'Sueldos', color: '#56636b' },
  socios: { name: 'Socios', color: '#a33a6b' },
} as const;
export type Lado = keyof typeof LADOS;
export const FICHAS = {
  compra: { name: 'Compra', de: 'proveedores', a: 'inventario' },
  venta: { name: 'Venta', de: 'inventario', a: 'clientes' },
  cobranza: { name: 'Cobranza', de: 'clientes', a: 'bancos' },
  pago: { name: 'Pago', de: 'bancos', a: 'proveedores' },
  nomina: { name: 'Nómina', de: 'bancos', a: 'sueldos' },
  prestamo: { name: 'Préstamo', de: 'socios', a: 'bancos' },
} as const satisfies Record<string, { name: string; de: Lado; a: Lado }>;
export type Tipo = keyof typeof FICHAS;
export interface Ficha { id: string; tipo: Tipo | 'reclamo'; val: number }

export const CABEN = 7;
export const MAX = 5;
export const ACLARAR = 10;
/** Multiplicador según cuántas fichas conectaste. */
export const POR = [0, 1, 1.5, 2, 3, 4];
/** Si la cadena regresa a donde empezó, se suma esto al multiplicador. */
export const VUELTA = 2;
export const de = (f: Ficha): Lado | null => (f.tipo === 'reclamo' ? null : FICHAS[f.tipo].de);
export const a = (f: Ficha): Lado | null => (f.tipo === 'reclamo' ? null : FICHAS[f.tipo].a);
export const conecta = (x: Ficha, y: Ficha) => a(x) !== null && a(x) === de(y);
export const daVuelta = (c: readonly Ficha[]) => c.length >= 3 && conecta(c[c.length - 1], c[0]);

export interface Ctx { mejoras: readonly Politica[]; enMano: number; racha: number; extra: number }
export interface PoliticaDef { name: string; carta: string; nave: string; val?: (f: Ficha, c: Ctx) => number; mas?: (c: readonly Ficha[], x: Ctx) => number; por?: (c: readonly Ficha[]) => number }
const si = (f: Ficha, ...t: Tipo[]) => (t as string[]).includes(f.tipo);
export const POLITICAS = {
  cobrador: { name: 'Cobrador implacable', carta: 'Cada cobranza vale $15 más', nave: 'pegadoras con 25 % más fuerza', val: (f) => (si(f, 'cobranza') ? 15 : 0) },
  cfdi: { name: 'Compras a crédito', carta: 'Cada compra vale $15 más', nave: 'impresoras con 25 % más fuerza', val: (f) => (si(f, 'compra') ? 15 : 0) },
  filo: { name: 'Suaje alemán', carta: 'Cadenas de 3 fichas o más suman ×0.5', nave: 'suajadoras con 25 % más fuerza', por: (c) => (c.length >= 3 ? 0.5 : 0) },
  proveedor: { name: 'Compadre proveedor', carta: 'Cada pago vale $15 más', nave: 'máquinas y niveles 15 % más baratos', val: (f) => (si(f, 'pago') ? 15 : 0) },
  vendedor: { name: 'Vendedor estrella', carta: 'Cada venta vale $10 más', nave: 'cada caja lista paga $1 más', val: (f) => (si(f, 'venta') ? 10 : 0) },
  banda: { name: 'Con calmita', carta: '$6 por cada ficha que te guardes', nave: 'la banda va 10 % más lenta', mas: (c, x) => (x.enMano - c.length) * 6 },
  extension: { name: 'Extensiones de tianguis', carta: 'Te caben 2 fichas más', nave: 'todas las máquinas alcanzan más lejos' },
  union: { name: 'Dar la vuelta', carta: 'Cerrar el círculo suma otro ×1', nave: 'máquina junto a otra distinta va 15 % más rápida', por: (c) => (daVuelta(c) ? 1 : 0) },
  godin: { name: 'Godín de 20 años', carta: '$6 por cada día seguido sin reclamos', nave: 'contadores con 50 % más fuerza', mas: (_c, x) => x.racha * 6 },
  quincena: { name: 'Viernes de quincena', carta: 'Cada nómina vale $25 más', nave: 'recuperas 1 de reputación al día', val: (f) => (si(f, 'nomina') ? 25 : 0) },
  caja: { name: 'Anticipo', carta: '$60 ahorita', nave: '' },
  disculpa: { name: 'Canasta navideña', carta: 'Recuperas 5 de reputación', nave: '' },
} satisfies Record<string, PoliticaDef>;
export type Politica = keyof typeof POLITICAS;

const defs = (c: Ctx) => c.mejoras.map((m) => POLITICAS[m] as PoliticaDef);
export const valeFicha = (f: Ficha, c: Ctx) => f.val + defs(c).reduce((n, p) => n + (p.val?.(f, c) ?? 0), 0);
export interface Pago { ok: boolean; suma: number; por: number; vuelta: boolean; money: number }
export function paga(c: readonly Ficha[], x: Ctx): Pago {
  const ok = c.length >= 1 && c.length <= MAX && c.every((f, i) => f.tipo !== 'reclamo' && (i === 0 || conecta(c[i - 1], f)));
  if (!ok) return { ok, suma: 0, por: 0, vuelta: false, money: 0 };
  const suma = c.reduce((n, f) => n + valeFicha(f, x), 0) + defs(x).reduce((n, p) => n + (p.mas?.(c, x) ?? 0), 0), vuelta = daVuelta(c);
  const por = POR[c.length] + (vuelta ? VUELTA : 0) + defs(x).reduce((n, p) => n + (p.por?.(c) ?? 0), 0);
  return { ok, suma, por, vuelta, money: Math.round(suma * por * x.extra) };
}

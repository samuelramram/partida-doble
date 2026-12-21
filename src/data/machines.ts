// Catálogo de máquinas de la planta (GDD §3.2). Los números de balance viven en balance.ts (PLANT).

/** Lo que fluye por las bandas. Todo se cuenta en lotes (1 lote = 1,000 cajas equivalentes). */
export const ITEMS = ['pliego', 'impreso', 'suajado', 'caja'] as const;
export type Item = (typeof ITEMS)[number];

export const ITEM_NAMES: Record<Item, string> = {
  pliego: 'Pliegos de cartón',
  impreso: 'Pliegos impresos',
  suajado: 'Piezas suajadas',
  caja: 'Cajas pegadas',
};

export const MACHINE_KINDS = ['almacen', 'impresora', 'suajadora', 'pegadora', 'embarque'] as const;
export type MachineKind = (typeof MACHINE_KINDS)[number];

export interface MachineDef {
  name: string;
  /** Ancho y alto en celdas. */
  w: number;
  h: number;
  /** null: no recibe nada por banda (el almacén compra su cartón). */
  input: Item | null;
  /** null: no entrega nada por banda (el embarque surte pedidos). */
  output: Item | null;
  needsOperator: boolean;
  text: string;
}

export const MACHINES: Record<MachineKind, MachineDef> = {
  almacen: {
    name: 'Almacén MP',
    w: 2,
    h: 2,
    input: null,
    output: 'pliego',
    needsOperator: false,
    text: 'Compra cartón cuando se le acaba y lo manda a la línea.',
  },
  impresora: {
    name: 'Impresora offset',
    w: 3,
    h: 2,
    input: 'pliego',
    output: 'impreso',
    needsOperator: true,
    text: 'Imprime los pliegos. Rápida, pero tira algo de merma.',
  },
  suajadora: {
    name: 'Suajadora',
    w: 2,
    h: 2,
    input: 'impreso',
    output: 'suajado',
    needsOperator: true,
    text: 'Corta y marca los pliegos impresos en piezas.',
  },
  pegadora: {
    name: 'Pegadora',
    w: 3,
    h: 1,
    input: 'suajado',
    output: 'caja',
    needsOperator: true,
    text: 'Pega las piezas y saca cajas. Suele ser el cuello de botella.',
  },
  embarque: {
    name: 'Embarque',
    w: 2,
    h: 2,
    input: 'caja',
    output: null,
    needsOperator: false,
    text: 'Surte los pedidos con las cajas que llegan.',
  },
};

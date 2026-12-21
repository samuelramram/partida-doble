// Línea inicial gratis (llamada del builder, PLAN-fase2): Almacén → Impresora → Suajadora → Pegadora → Embarque.
import { connect, emptyLayout, placeMachine, type Layout } from './layout';

export function startingLayout(): Layout {
  let l = emptyLayout();
  const uids: string[] = [];
  for (const [kind, x] of [
    ['almacen', 0],
    ['impresora', 3],
    ['suajadora', 7],
    ['pegadora', 10],
    ['embarque', 14],
  ] as const) {
    const r = placeMachine(l, kind, x, 4);
    l = r.layout;
    uids.push(r.uid);
  }
  for (let i = 0; i < uids.length - 1; i++) l = connect(l, uids[i], uids[i + 1]);
  return l;
}

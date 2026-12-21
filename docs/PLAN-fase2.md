# Plan — Fase 2: la planta mínima

Objetivo (GDD §9): la planta corre sola, en vivo y offline, y **el mazo del cierre sale de lo que de verdad pasó en piso**. Reemplaza al generador falso de la Fase 1.

Prueba de éxito: dejas la planta corriendo mientras trabajas, regresas, ves que avanzó, y el cierre de ese mes trae las cartas de lo que produjiste (si mermaste mucho, se nota en el mazo).

Mismas reglas que la Fase 1: prueba primero (Vitest), `src/core/` puro y con semilla, constantes en `balance.ts`, commits chicos.

## Decisiones de Samuel para esta fase (GDD §11.5)
- **Bandas = conexiones dibujadas:** arrastras de la salida de una máquina a la entrada de otra y la ruta se traza sola por la cuadrícula. La distancia cuenta (tiempo de tránsito) y las bandas no se cruzan.
- **Ritmo:** el primer mes con la línea inicial tarda ~1.5 h reales de planta corriendo; una planta optimizada baja a ~30 min.
- **La operación no gasta $:** comprar cartón, nómina, etc. solo generan cartas. El $ entra por cierres aprobados y se gasta en la tienda.
- **Solo PC:** diseño para 1366×768; en el celular se puede ver, sin pulir el táctil.

## Nuevo loop del mes
```
Tienda ──► Planta (llegan pedidos, produce en vivo/offline) ──► todos los pedidos embarcados ──► Cierre ──► Tienda …
```
Al embarcar el último pedido, la planta se detiene y espera el cierre (no castiga por no estar viendo).

## Bloques de trabajo (en orden)

| # | Bloque | Dónde | Hecho cuando… |
|---|---|---|---|
| 0 | Decisiones en GDD v0.4 + este plan | `docs/` | Samuel lo revisa |
| 1 | Catálogo de máquinas y productos (Almacén MP, Impresora, Suajadora, Pegadora, Embarque; tamaños, ciclos, merma) | `data/machines.ts` | datos tipados, todo en `balance.ts` |
| 2 | Cuadrícula 16×10: colocar, mover y quitar máquinas con su tamaño, sin encimarse | `core/plant/grid.ts` | casos de borde y choques probados |
| 3 | Conexiones: ruteo automático (BFS), compatibilidad salida→entrada, sin cruces, longitud = tránsito | `core/plant/belts.ts` | rutas deterministas, rechazos claros |
| 4 | Simulación por tick: buffers, ciclos, merma con semilla, bandas con tránsito, pliego → impreso → suajado → caja | `core/plant/sim.ts` | una línea mínima produce cajas a ritmo esperado |
| 5 | Operadores: contratar, asignar, máquina sin operador se para | `core/plant/operators.ts` | probado |
| 6 | Pedidos: 2–4 por mes (clientes ficticios, cantidad, precio), embarque surte el más viejo, mes completo | `data/clients.ts`, `core/plant/orders.ts` | mes termina por producción |
| 7 | Libro de la planta: compras, ventas, merma, nómina, cobranza, pago a proveedor → transacciones (montos 1–40) | `core/plant/ledger.ts` | cada transacción cuadra; el mazo refleja lo producido |
| 8 | Avance offline: `advance(estado, ms)` con tope 16 h, por lotes, determinista | `core/plant/advance.ts` | un salto grande = muchos saltos chicos |
| 9 | Integración con la run: fase `planta`, mazo real en el cierre, planta persistente entre ejercicios, embargo de la máquina más cara tras clausura | `core/run.ts` | run completa simulada en prueba |
| 10 | Tienda: comprar máquinas y contratar operadores | `core/shop.ts`, `data/` | compra determinista |
| 11 | Guardado v2 + migración de partidas de la Fase 1 (reciben la línea inicial) | `core/save.ts` | ida y vuelta; un save v1 carga |
| 12 | Balance: bot de planta mide el tiempo del mes 1 (~1.5 h) y `npm run sim` con mazo real | `scripts/` | curva documentada |
| 13 | UI planta (Canvas 2D): cuadrícula, máquinas con barra de estado, cajitas avanzando por bandas, barra de pedidos | `ui/plant/` | fluido en PC modesta |
| 14 | UI construir: colocar/mover/quitar, conectar arrastrando, asignar operador, panel de máquina | `ui/plant/` | todo con mouse |
| 15 | Integración UI: navegación planta ↔ cierre ↔ tienda, resumen "Mientras no estabas…", progreso en el título de la pestaña, hoja "Producción" en modo pánico | `ui/` | run completa jugable de punta a punta |

## Estado
- ✅ Bloques 0–11: núcleo de la planta (catálogo, cuadrícula, bandas con ruteo, simulación, operadores, pedidos, libro, avance offline), integración con la run (fase `planta`, mazo real, planta persistente, embargo), tienda de máquinas y operadores, guardado v2 con migración.
- ✅ Extra (pedido de Samuel): en el cierre, el tipo de póliza y lo que falta se ven en vivo; botón "?" con los 7 tipos y un ejemplo de cada uno.
- ⏳ Bloque 12 (balance con mazo real) y bloques 13–15 (UI de la planta). Mientras, la fase `planta` tiene una vista provisional con el avance de pedidos.

## Llamadas del builder (corregibles, en `balance.ts`)
- **Línea inicial** gratis: Almacén MP → Impresora → Suajadora → Pegadora → Embarque, ya conectada, con 3 operadores.
- **Almacén MP y Embarque no llevan operador** (son puntos de entrada y salida); Impresora, Suajadora y Pegadora sí.
- **Unidad de producción = lote de 1,000 cajas** para que la simulación sea barata; los montos contables se escalan a 1–40.
- El Almacén compra cartón solo cuando baja de un mínimo (cada compra = una transacción de compra).
- Nómina: una transacción por quincena con el total de operadores. Cobranza: cada venta se cobra un rato después (cartas ligadas, como en la Fase 1).
- **Embargo tras clausura:** se llevan la máquina más cara **que tenga repuesto**; si no hay repetidas, se aplica el castigo de $2 de la Fase 1 (quitar la única impresora dejaría la planta sin poder terminar meses). Por lo mismo, no se puede quitar la única máquina de un tipo.
- Sincronización en la nube (Supabase, GDD §8) queda **fuera** de esta fase; sigue Copiar/Pegar partida.

## Fuera de la Fase 2 (Fase 3)
Fallas, eventos con 🔴, niveles de máquina, caja premium y barnizadora, rasgos de operador, crédito con intereses.

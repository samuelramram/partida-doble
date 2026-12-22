# Plan — Fase 2: la planta mínima

Objetivo (GDD §9): la planta corre en vivo como automatización activa (con la pestaña abierta; ver GDD §3), y **el mazo del cierre sale de lo que de verdad pasó en piso**. Reemplaza al generador falso de la Fase 1.

Prueba de éxito: dejas la planta corriendo mientras trabajas, regresas, ves que avanzó, y el cierre de ese mes trae las cartas de lo que produjiste (si mermaste mucho, se nota en el mazo).

Mismas reglas que la Fase 1: prueba primero (Vitest), `src/core/` puro y con semilla, constantes en `balance.ts`, commits chicos.

## Decisiones de Samuel para esta fase (GDD §11.5)
- **Bandas = conexiones dibujadas:** arrastras de la salida de una máquina a la entrada de otra y la ruta se traza sola por la cuadrícula. La distancia cuenta (tiempo de tránsito) y las bandas no se cruzan.
- **Ritmo:** el primer mes con la línea inicial tarda ~1.5 h reales de planta corriendo; una planta optimizada baja a ~30 min.
- **La operación no gasta $:** comprar cartón, nómina, etc. solo generan cartas. El $ entra por cierres aprobados y se gasta en la tienda.
- **Solo PC:** diseño para 1366×768; en el celular se puede ver, sin pulir el táctil.

## Nuevo loop del mes
```
Tienda ──► Planta (llegan pedidos, produce en vivo) ──► todos los pedidos embarcados ──► Cierre ──► Tienda …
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
- ✅ Extra (pedido de Samuel): rebalanceo del cierre (robo parejo, sesgo de contrapartes, metas por jefe) y folios por transacción. Salió antes a main (PR #3).
- ✅ Bloque 12: `scripts/plant.sim.ts` (corre con `npm run sim`) juega ejercicios completos por el flujo real con la línea inicial. Con compras de 10 lotes el mazo del mes 1 traía ~55 cartas (6 compras + 5 pagos); se cambió a compras de 20 lotes con 1 de cartón por lote (mismos montos, la mitad de compras y pagos). Curva con 200 ejercicios, mediana:

  | Mes | 1 | 2 | 3 | 6 (IMSS) | 9 (Auditor) | 12 (Dueño) |
  |---|---|---|---|---|---|---|
  | Minutos de planta | 88 | 87 | 93 | 110 | 127 | 144 |
  | Cartas en el mazo | 42 | 45 | 49 | 63 | 69 | 74 |
  | Aprobados (bot) | 89 % | 81 % | 73 % | 61 % | 57 % | 72 % |

  Los minutos suben porque los pedidos crecen +2 lotes por mes y el bot no amplía la planta: un jugador que agrega máquinas los baja. Las cartas por aclarar se acumulan (~23 en el mes 12) igual que con el generador falso de la Fase 1 (~20): el bot nunca las juega. Samuel decidió dejarlo así.
- ✅ Bloque 13: la nave en Canvas 2D (máquinas con estado, buffers y barra de ciclo; lotes que avanzan por las bandas, interpolados entre ticks; topado a 30 fps y en pausa con la pestaña oculta) con panel de pedidos y operadores.
- ✅ Bloque 14: construir con el mouse. Clic selecciona máquina o banda (panel con estado, ciclo, merma, operador y bandas); arrastrar mueve, con sombra verde o roja; jalar el triángulo de salida hasta otra máquina conecta; "Guardar en bodega" regresa la máquina a "Por colocar" (bloqueado si es la única de su tipo); colocar desde bodega con sombra; Esc cancela.
- ✅ Bloque 15: la tienda vende máquinas y contrata operadores; "Ver planta" desde la tienda y el cierre (ahí colocas lo comprado; la planta no corre fuera de su fase); al embarcar el último lote te quedas viendo la planta con "Ir al cierre"; resumen "Mientras no estabas…" al abrir o volver a la pestaña (desde 5 min fuera; con el pánico puesto espera a que lo quites); título `63 % · Partida Doble` / `🔴 1 · Partida Doble`; hoja "Producción" en el pánico, que se refresca sola.
- ✅ Integración de main (PR #7): comodín de arranque, meta del mes 1 en 250, montos redondos, hermanas del folio, marca "cuadra" y pantalla de cobro. La planta ya genera montos redondos: pedidos, compras, merma y nómina van en múltiplos de 5 entre 5 y 30, y el IVA de 1 a 3; pagos y cobranzas llevan el total exacto de su compra o venta. Bot humano compartido en `scripts/bots.ts` (`SIM_BOT=humano npm run sim`); con planta: [79,73,69,81,78,59,82,83,47,89,91,65] % aprobados por mes. Dueño subido a ×6 (de ×4) porque con planta llegaba a 63–65 %: ahora 50 %.
- ✅ Tiempo estilo tycoon (pedido de Samuel, GDD §3.6): reloj de juego de 30 días (1 tick = 8 min), Pausa/×1/×2/×3 guardada en la partida, avance por timestamps aunque la pestaña esté en segundo plano (huecos de más de 15 min se recortan), congelado al cerrar (se quitó el progreso offline), estimado de lo que falta en tiempo de juego y real, y barra de fases Tienda → Planta → Cierre para ir y volver entre modos. Guardado v4.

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

## Planta activa (v0.7, GDD §3) — aprobada por Samuel: Nota de Crédito por retraso, traslado de 1 h, sin pausa automática, orden por dependencias

El orden va por dependencias: primero el ritmo, porque todo lo demás se afina sobre él; luego lo rápido que ya da algo que hacer; al final lo más grande (cola con setups).

| # | Bloque | Qué entra | Prueba clave |
|---|---|---|---|
| 16 | Ritmo ÷3 | Ciclos, bandas y tiempos de la planta a un tercio; 1 tick = 24 min de juego; la simulación de balance reporta minutos a ×3 | Línea inicial: mes 1 en ~1,800 ticks (≈10 min a ×3); el mazo no cambia de tamaño |
| 17 | Comprar y contratar en caliente | `runBuyMachine` / `runHireOperator` en planta (y al verla desde tienda o cierre); sección "Comprar" en el panel de la planta | Comprar en planta descuenta $ y deja la máquina por colocar; sin $ no deja |
| 18 | Traslado de operadores | Reasignar tarda 1 h de juego, sin operador en ninguna de las dos máquinas | Durante el traslado las dos máquinas se paran; después trabaja la nueva |
| 19 | Perilla de ritmo | Cuidadoso / Normal / Forzado por máquina (ciclo, merma, desgaste); selector en el panel de la máquina y marca en la nave | Forzado termina antes y merma más (con semilla fija); el mazo trae más cartas de merma |
| 20 | Desgaste y mantenimiento preventivo | Desgaste 0–100 % que sube la merma; botón "Mantenimiento" (para ~4 h de juego y genera carta chica) | Con mantenimiento a tiempo, menos merma en el mes; la carta aparece en el mazo |
| 21 | Fallas | Atasco, tinta mal, descalibrada según desgaste; atender con clic dispara el correctivo (más largo, carta más grande); 🔴 en título, aviso y marca en la nave | Ignorar una falla no rompe nada al instante; atenderla la quita; determinista con semilla |
| 22 | Tipos de caja, fechas y cola | 3 tipos de caja, fecha compromiso, cola reordenable (arrastrar y ↑/↓), setups por cambio de pedido o tipo; lotes etiquetados con su pedido | Agrupar por tipo ahorra setups; entregar tarde genera una Nota de Crédito ligada a su venta |
| 23 | Eventos | Pedido urgente (aceptar/rechazar), cartón más caro, falta un operador; 2–3 por mes | Aceptar el urgente suma un pedido; rechazarlo no; cada evento cambia sus cartas |
| 24 | Balance y bot de planta | El bot de la simulación usa perillas y mantenimiento de forma simple; se revisa el % de aprobación del cierre con el mazo nuevo y la duración por mes | Mes 1 ≈10 min a ×3; jefes ~50 % con bot humano |

**Estado:** ✅ 16 (mes 1 en 9.7 min a ×3 con bot humano; mes 6: 12.3, mes 12: 16.0; mazo igual, ~42 cartas en el mes 1; aprobados [79,72,64,74,80,58,86,83,44,90,88,46] %).

Cada bloque trae sus pruebas primero, su migración de guardado cuando cambia la forma del estado, una revisión en Playwright a 1366×768 y su commit.

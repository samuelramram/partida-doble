# Plan — Fase 1: el cierre jugable

Objetivo (GDD §9): una run completa de 12 meses se juega en sesiones cortas y dan ganas de otra. Sin planta: el mazo sale de un generador falso de transacciones.

Cada bloque: prueba primero (Vitest), luego lógica. Todo `src/core/` es puro y con semilla.

## Bloques de trabajo (en orden)

| # | Bloque | Dónde | Hecho cuando… |
|---|---|---|---|
| 0 | Andamiaje: Vite + TS + Vitest + singlefile, `base: '/partida-doble/'`, workflow de Pages | raíz, `.github/` | `npm test` y `npm run build` dan un solo `dist/index.html` |
| 1 | RNG con semilla (mulberry32 o similar) + barajar | `core/rng.ts` | misma semilla ⇒ mismo orden |
| 2 | Modelo de cartas y cuentas (cuenta, C/A, monto, familia, id de transacción, estado Pendiente/edad) | `core/cards.ts`, `data/accounts.ts` | tipos + catálogo de cuentas |
| 3 | Plantillas de transacción (compra, venta, merma, nómina, mantenimiento, cobranza, pago) que siempre cuadran | `data/transactions.ts`, `core/transactions.ts` | cada transacción generada cuadra sola, montos 1–40 |
| 4 | Generador falso de mes (N transacciones con semilla, escala con mes/ejercicio) | `core/fakeMonth.ts` | mazo de ~25–35 cartas determinista |
| 5 | Validación de mano: 2–6 cartas, Σ C = Σ A, carta puente con tope 10 | `core/hand.ts` | casos: cuadra, no cuadra, puente dentro/fuera de tope |
| 6 | Tipos de póliza + puntaje (solo el mejor) | `core/scoring.ts`, `data/polizas.ts` | tabla §5.2 cubierta con pruebas |
| 7 | Flujo del cierre: robar 8, jugar, descartar, 4 manos / 3 descartes, meta del mes | `core/closing.ts` | un mes completo simulable sin UI |
| 8 | Fin de mes: arrastre de Pendientes (edad, tope 6), Partidas/Diferencias por aclarar, Utilidad, multa, deuda, clausura | `core/monthEnd.ts` | reglas de GDD §11.1 probadas |
| 9 | Comodines (8 de §5.4) como hooks de datos | `data/jokers.ts`, `core/jokers.ts` | cada comodín con su prueba |
| 10 | Jefes (SAT, IMSS, Auditor, El Dueño) | `data/bosses.ts`, `core/bosses.ts` | cada regla especial probada |
| 11 | Tienda simple: 3 comodines al azar + re-roll, cartas permanentes, depuración | `core/shop.ts` | compra/venta deterministas |
| 12 | Ejercicio: 12 meses, metas escaladas (300 ×1.35, escala por ejercicio), 3 reformas fiscales, encadenar ejercicios | `core/run.ts`, `data/reforms.ts` | run completa simulada en prueba |
| 13 | Guardado: `localStorage` por acción, `saveVersion`, copiar/pegar partida comprimida, export/import JSON | `core/save.ts`, `ui/` | ida y vuelta sin pérdida |
| 14 | UI del cierre: mano, zona de juego con Σ C vs Σ A en vivo, meta, comodines, manos/descartes | `ui/closing/` | jugable con mouse, cabe en 1366×768 |
| 15 | UI tienda + pantallas de fin de mes / clausura | `ui/` | run completa jugable |
| 16 | Modo pánico (F9 / doble Esc): skin Excel con datos reales, título y favicon | `ui/panic/` | cambio instantáneo ida y vuelta |

## Estado
- ✅ Bloques 0–13 (núcleo del cierre, comodines, Capacitación, jefes, tienda, ejercicio encadenado y guardado). 
- ✅ Bloque 14: UI del cierre jugable (póliza con cuadre en vivo, teclado 1–8/Enter/D/Esc, autoguardado). `npm run sim` para checar balance.
- ✅ Bloque 15: tienda completa (comprar, reclamar premio del jefe, re-roll, Capacitación, cartas, depuración, vender y reordenar comodines), estados financieros con dictamen y récord, y controles de partida (copiar/pegar código, exportar/importar archivo, partida nueva).
- ✅ Bloque 16: modo pánico. F9 o Esc dos veces cambia al instante a una hoja de cálculo con datos reales (Conciliación, Resumen, Personal), título `Conciliación_mes.xlsx` y favicon propio; ninguna tecla llega al juego mientras está activo.

## Llamadas del builder (todas en `balance.ts`, corregibles)
- Utilidad al aprobar: base $6 + $2 por mano sin usar + $1 por cada 25 % de excedente sobre la meta (tope +$5). $6 iniciales y tienda de arranque.
- Multa al no llegar: $5 + $1 por cada 20 % que faltó. Umbral de clausura: deuda > $25.
- Mazo base inicial: 2 cartas puente + ~4 cartas neutras ("Capital social", etc.).
- Monto de "Diferencia por aclarar" / "Partida por aclarar": el monto original redondeado a un número "feo" (primo entre 7 y 37).
- Generador falso: 8–11 transacciones por mes, sube 1 cada 3 meses.
- Tienda: 3 comodines (común ×3 de peso, rara ×1), 2 cartas permanentes, re-roll $2 (+$1 cada uno), Capacitación $3, depuración $3, vender comodín = mitad de precio. Premio de jefe: comodín raro gratis.

## Lo que necesita Samuel (fuera del código)
- En GitHub: Settings → Pages → Source: **GitHub Actions** (una vez) para que el workflow publique.

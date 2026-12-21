# PARTIDA DOBLE — Documento de diseño (GDD)

> Nombre de trabajo. Versión 0.7 (planta activa estilo Factorio) — 21 dic 2026.
> Juego personal de Samuel para tiempos muertos en la oficina. Se construye con Claude Code.
> Repo: https://github.com/samuelramram/partida-doble · Juego publicado (GitHub Pages): https://samuelramram.github.io/partida-doble/

---

## 1. Visión

Diriges una planta de cajas plegadizas y llevas su contabilidad. La planta es **automatización de fábrica activa**, un Factorio de bolsillo: construyes, conectas, balanceas ratios, ajustas perillas de velocidad contra merma, acomodas la cola de producción y mueves operadores mientras la línea corre. Siempre hay algo que optimizar. Cuando la planta completa los pedidos del mes, llega el **cierre**: un deckbuilder estilo Balatro donde tus cartas son los movimientos contables que la planta generó, y cada mano tiene que **cuadrar** (cargos = abonos).

Si operaste bien, llegas al cierre con un mazo sano. Si la operaste a lo loco, te toca cuadrar un desmadre.

### Pilares
1. **Dos modos, los dos activos.** La planta es automatización activa: con la línea inicial, un mes dura ~10 min reales a ×3 y en todo momento hay algo que mejorar (cuellos de botella, ratios, ritmo contra merma, setups, operadores, mantenimiento). El cierre es un puzzle de cartas de 5–15 min. Que la planta siga corriendo en segundo plano es una comodidad, no el centro del juego.
2. **La planta fabrica tu mazo.** Todo lo que pasa en piso se vuelve carta.
3. **La partida doble es la regla madre.** Una mano vale solo si cuadra.
4. **Respeta tu chamba.** La pausa está siempre a una tecla, nada se pierde por ausencia (al cerrar, la planta se congela), todo se guarda solo y una tecla lo convierte en Excel.
5. **Humor godín.** SAT, IMSS, el auditor, el dueño y la merma como personajes.

### Objetivos
- Engancharse en sesiones cortas e impredecibles.
- Profundidad real en la planta: cuellos de botella, ratios entre etapas, ritmo contra merma, setups, desgaste y capacidad.
- Un puzzle de puntaje adictivo en el cierre.
- Correr en la PC del trabajo: navegador, sin instalar nada, un solo archivo.

### No-objetivos (por ahora)
- Multijugador (posible después con un amigo: el guardado debe ser serializable para permitir ranking/async más adelante).
- IA en tiempo de ejecución (sin API keys en la PC del trabajo).
- Mapas grandes, 3D o pixel art (la capa visual se puede cambiar después sin tocar la lógica).

### Anti-objetivos (si pasa esto, fracasó aunque funcione)
- Que en la planta no haya nada que hacer mientras corre (ver la barra llenarse no es jugar).
- Que distraerse castigue de golpe: una falla o un evento ignorados acumulan daño poco a poco, y la pausa siempre está a la mano.
- Que una sesión corta termine sin poder guardar o a media acción perdida.
- Que el cierre se vuelva aritmética tediosa: los montos se mantienen chicos (enteros de 1 a ~40, en "miles").
- Que se vea sospechoso en pantalla sin forma rápida de ocultarlo.

---

## 2. Loop principal

```
        ┌───────────── EJERCICIO FISCAL (run) = 12 meses ─────────────┐
        │                                                             │
 Inicio de mes ──► Llegan pedidos ──► PLANTA (automatización activa) │
        ▲                                   │                         │
        │                     Pedidos completos                       │
        │                                   ▼                         │
        │        CIERRE MENSUAL (deckbuilder, cartas = movimientos)   │
        │                                   │                         │
        │          ¿Llegaste a la meta de cuadre?                     │
        │            sí ─► Utilidad ($) ─► Tienda: máquinas, mejoras, │
        │            │                     comodines                  │
        │            no ─► Multa / recargos / crédito caro            │
        └────────────┴── siguiente mes ────────────────────────────────┘
   Cada trimestre (meses 3, 6, 9, 12): el cierre es contra un JEFE.
```

- **El mes termina cuando se embarcan todos los pedidos del mes** (decisión: "por producción"). Un modo "tú decides cuándo cerrar" queda para después.
- Mejorar la planta hace que los meses se completen más rápido en tiempo real: más cierres, más juego.

---

## 3. La planta (capa Factorio de bolsillo)

> **v0.7 — Planta activa (decisión de Samuel).** Género: **automatización de fábrica activa estilo Factorio**. Mientras la línea corre siempre hay algo que optimizar: construir, mover y conectar máquinas, balancear ratios entre etapas, perilla de velocidad contra merma, cola de producción con setups y operadores. Que corra en segundo plano es solo comodidad. Regla de diseño: cada minuto de planta ofrece al menos una decisión con consecuencia. Casi todas las decisiones de planta se pagan en el **mazo del cierre** (más merma, más mantenimiento, descuentos), no en tiempo perdido. Así las dos capas siguen amarradas.

### 3.1 Espacio
- Nave en cuadrícula **16 × 10** celdas (ampliable con mejoras de "renta de bodega").
- Cada máquina ocupa 1×1 a 3×2 celdas. Las **bandas** se dibujan de la salida de una máquina a la entrada de otra y se trazan solas, sin cruzarse (§11.5).
- Todo cabe en una pantalla de 1366×768 sin scroll.

### 3.2 Construir en caliente
- **En cualquier momento** (planta corriendo, en pausa o viéndola desde la tienda o el cierre): **comprar** máquinas con $, **colocar**, **mover**, **guardar en bodega** y **conectar o desconectar** bandas.
- Se compra desde el panel de la planta, al mismo precio que en la tienda. La tienda sigue vendiendo máquinas.
- Mover una máquina la para mientras la reacomodas. Los lotes que tenía adentro vuelven al buffer de la máquina anterior: no se pierden.
- Nunca se puede dejar el juego sin línea: no se guarda la última máquina de un tipo (regla actual).

### 3.3 Proceso, máquinas y perilla de ritmo
Flujo de una caja plegadiza:

```
Almacén MP (cartón) → Impresora offset → [Barnizadora/Laminadora] → Suajadora → Pegadora → Embarque
```

| Máquina | Entrada → Salida | Stats clave |
|---|---|---|
| Almacén MP | compras → pliegos | capacidad |
| Impresora offset | pliego → pliego impreso | velocidad, merma %, **setup por cambio de pedido** (placas) |
| Barnizadora | impreso → impreso barnizado | velocidad, merma % (solo cajas premium, Fase 3) |
| Suajadora | impreso → piezas suajadas | velocidad, merma %, **setup por cambio de tipo de caja** (suaje) |
| Pegadora | suajada → caja pegada | velocidad (suele ser cuello de botella), merma %, setup corto por tipo |
| Embarque | cajas → pedido entregado | — |

- **Perilla de ritmo por máquina** (impresora, suajadora y pegadora). Se cambia en caliente y sin costo:

  | Ritmo | Ciclo | Merma | Desgaste |
  |---|---|---|---|
  | Cuidadoso | ×1.35 | ×0.5 | ×0.7 |
  | Normal | ×1 | ×1 | ×1 |
  | Forzado | ×0.7 | ×2 | ×1.6 |

  Forzar la pegadora acelera el mes, pero cada lote mermado es una carta de merma en el cierre y el desgaste acerca la siguiente falla.
- Cada máquina tiene **niveles** (1–3) que mejoran velocidad, merma o confiabilidad (Fase 3). Puede haber varias del mismo tipo en paralelo.

### 3.4 Operadores en caliente
- Cada máquina que lo requiere necesita 1 operador asignado para correr. Sin operador, se para.
- **Contratar** desde el panel de la planta en cualquier momento, con $ (mismo precio que en la tienda).
- **Reasignar** en cualquier momento. El operador tarda **1 h de juego** en llegar a la otra máquina, y mientras tanto ninguna de las dos tiene operador (decisión de Samuel). Mover gente tiene precio, pero chico.
- La nómina se vuelve carta en el cierre: cuenta a quien esté contratado al cerrar el mes.
- Rasgos ("rápido", "cuidadoso", "faltista"): Fase 3.

### 3.5 Pedidos y cola de producción
- Al iniciar el mes llegan **2–4 pedidos**. Cada uno trae cliente ficticio, lotes, **tipo de caja**, precio, IVA y **fecha compromiso** (día del mes).
- **Tipos de caja** (todos usan la misma línea): **recta**, **fondo automático** y **exhibidor**. La premium con barniz llega en Fase 3 con la barnizadora.
- **Cola reordenable:** los pedidos se acomodan arrastrando o con ↑/↓. La línea surte en ese orden, y cada lote en tránsito lleva su pedido.
- **Tiempos de setup:** la máquina no produce mientras dura su setup.

  | Máquina | Cambio | Setup |
  |---|---|---|
  | Impresora | de pedido (placas) | ~2 h de juego |
  | Suajadora | de tipo de caja (suaje) | ~6 h de juego |
  | Pegadora | de tipo de caja | ~2 h de juego |

  Juntar en la cola los pedidos del mismo tipo ahorra setups, pero puede hacer que otro pedido llegue tarde.
- **Entregar tarde** no castiga en el momento: el pedido genera una **Nota de Crédito** en el cierre (descuento por retraso, con su IVA), ligada a su venta.
- Durante el mes pueden llegar pedidos extra por evento (§3.8).

### 3.6 Simulación y tiempo
- **Determinista con semilla.** Tick fijo: 1 tick = 1 s real a ×1.
- **Tiempo estilo tycoon (decisión de Samuel, v0.6):**
  - **Reloj de juego visible:** "Día 12 · 14:24". Un mes de 30 días equivale al tiempo que tarda la línea inicial en surtir el mes 1. El reloj arranca el día 1 a las 00:00 cuando llegan los pedidos. Pasado el día 30 se pone en rojo (horas extra), sin castigo.
  - **Velocidad:** Pausa / ×1 / ×2 / ×3, sin penalización: se produce lo mismo, solo más rápido. Se guarda con la partida. Teclas en la planta: Espacio pausa y reanuda, 0–3 eligen velocidad.
  - **Corre mientras la pestaña esté abierta, aunque esté en segundo plano.** El avance va por timestamps, así que los timers lentos de las pestañas inactivas no frenan la planta. Si entre dos pasos pasan más de 15 min (la compu se durmió), solo cuentan 15. Al volver sale "Mientras estabas en otra pestaña…".
  - **Al cerrar la pestaña se congela.** No hay progreso offline: al abrir, la planta sigue donde se quedó.
  - **Estimado de lo que falta**, en tiempo de juego y en tiempo real a la velocidad actual ("Faltan ~9 días 4 h · ≈ 3 min reales a ×3"). Si una etapa no tiene máquina trabajando, avisa "Línea parada".
- **Barra de fases (guía entre modos):** siempre arriba, Tienda → Planta (tycoon) → Cierre (roguelike). Marca la fase en curso, la que estás viendo y las ya hechas. Al embarcar todo, un botón pulsante lleva al cierre. Desde el cierre, "Ver la planta" regresa a la nave.
- **Ritmo (v0.7):** con la línea inicial, el **mes 1 dura ~10 min reales a ×3** (~30 min a ×1) mientras aprendes. Para lograrlo, los tiempos de la planta (ciclos, bandas, setups) bajan a un tercio. El mazo no cambia: los lotes del mes siguen igual. Con 1,800 ticks por mes, cada tick vale 24 min de juego. Los meses siguientes crecen en lotes, y ampliar la planta los regresa a ~10 min.

### 3.7 Desgaste y mantenimiento
- Cada máquina acumula **desgaste** de 0 a 100 % al producir (más rápido en Forzado). Con más desgaste sube su merma y la probabilidad de falla.
- **Mantenimiento preventivo:** botón por máquina. La para **~4 h de juego**, regresa el desgaste a 0 y genera una carta chica de **mantenimiento** en el cierre (el tipo `mantenimiento` ya existe). La operación sigue sin gastar $ (§11.5).
- **Correctivo** (tras una falla): para más tiempo (~10 h de juego) y su carta de mantenimiento es más grande. Prevenir sale más barato que reparar.

### 3.8 Fallas y eventos (adelantados de la Fase 3)
- Son más cosas que optimizar, no un reloj que te persigue: el mantenimiento y la perilla de ritmo deciden cuántas fallas te tocan.
- **Fallas** (probabilidad según el desgaste):
  - **Atasco de suajadora:** la para.
  - **Tinta mal en la impresora:** merma ×3.
  - **Pegadora descalibrada:** ciclo ×1.5.

  Siguen así hasta que la atiendes con un clic, que dispara el correctivo. Ignorarlas nunca es desastre instantáneo: el daño se acumula.
- **Eventos** (2–3 por mes con la línea inicial):
  - **"Cliente pide 20 mil cajas urgentes":** aceptar o rechazar. Si aceptas, es un pedido extra con fecha corta: más venta y más presión.
  - **"Proveedor de cartón sube precio":** la siguiente compra sale más cara, así que su carta es más grande.
  - **"Falta un operador hoy":** una máquina se queda sin operador 1 día de juego; reasigna a alguien o espera.
- Lo pendiente (fallas sin atender, eventos por decidir) se ve en el **título de la pestaña** (`🔴 2 · Partida Doble`, o en modo pánico `(2) Conciliación_dic.xlsx`), en un aviso y marcado en la nave. **El juego no se pausa solo** (como en Factorio, la alerta no detiene la fábrica). La pausa está siempre a una tecla.

---

## 4. Cómo la planta fabrica el mazo

Cada transacción de la planta genera **movimientos**. Cada movimiento es una carta con: cuenta, naturaleza (cargo/abono), monto entero, familia de cuenta.

| Lo que pasó en la planta | Cartas que genera (ejemplo con montos chicos) |
|---|---|
| Compra de cartón | Inventario MP **C** 10 · IVA acreditable **C** 2 · Proveedores **A** 12 |
| Embarque de pedido | Clientes **C** 23 · Ventas **A** 20 · IVA trasladado **A** 3 |
| Merma | Costo de merma **C** 4 · Inventario MP **A** 4 |
| Nómina de operadores | Sueldos **C** 8 · Bancos **A** 8 |
| Mantenimiento preventivo (v0.7) | Mantenimiento **C** 5 · Bancos **A** 5 |
| Reparación de falla (correctivo) | Mantenimiento **C** 10 · Bancos **A** 10 |
| Pedido entregado tarde: Nota de Crédito (v0.7) | Descuentos sobre ventas **C** 5 · IVA trasladado **C** 1 · Clientes **A** 6 |
| Cobranza | Bancos **C** 23 · Clientes **A** 23 |
| Pago a proveedor | Proveedores **C** 12 · Bancos **A** 12 |

- Los montos se escalan para quedar en enteros de 1 a ~40. El IVA se redondea y el monto de la contraparte se calcula para que cada transacción cuadre por sí sola.
- **Mazo del cierre** = movimientos del mes + mazo base (cartas permanentes compradas) + cartas de atraso/diferencias pendientes.
- Las cartas de una misma transacción quedan separadas en el mazo: el reto es reunir combinaciones que cuadren.

---

## 5. El cierre (capa Balatro con partida doble)

### 5.1 Reglas de una mano
- Robas **8 cartas**. Por mes tienes **4 manos** y **3 descartes** (afinable; comodines los cambian).
- Juegas de **2 a 6 cartas**.
- **La mano es válida si Σ cargos = Σ abonos.**
- **Cuentas puente** (Deudores diversos / Acreedores diversos): comodín de monto variable que absorbe la diferencia, pero deja una carta **"Partida por aclarar"** en el mazo para meses siguientes.
- Mano descuadrada: puntúa 0 y mete una carta **"Diferencia por aclarar"** al mazo (estorba, monto feo).

### 5.2 Puntaje
```
Puntos = (Σ cargos de la mano + fichas de bonos) × Multiplicador
```
El multiplicador base sale del **tipo de póliza** que formaste (los "pokers" del juego):

| Tipo de póliza | Condición | Fichas | Mult |
|---|---|---|---|
| Asiento simple | cualquier mano válida | +0 | ×1 |
| Póliza de egresos | incluye Bancos en abono | +5 | ×2 |
| Póliza de ingresos | incluye Bancos en cargo | +5 | ×2 |
| Póliza de compras | Inventario + IVA acreditable + Proveedores | +10 | ×3 |
| Póliza de ventas | Clientes + Ventas + IVA trasladado | +15 | ×3 |
| Ciclo completo | venta y su cobranza en la misma mano | +25 | ×5 |
| Póliza perfecta | 6 cartas, 6 cuentas distintas, cuadre exacto sin puente | +40 | ×8 |

(Tabla inicial, afinable. El builder puede agregar tipos si mantienen la lógica contable.)

### 5.3 Meta del mes
- Cada mes tiene una **meta de cuadre** (puntos). Sube mes a mes (curva afinable; inicial: 300, ×1.35 por mes).
- Llegas a la meta → el cierre termina solo, el mes se aprueba y sale la **pantalla de cobro** con el desglose de la **Utilidad ($)**: base $6, +$1 por mano sin usar, +$1 por descarte sin usar, +$1 por cada 25 % arriba de la meta (tope $5) e intereses de +$1 por cada $5 ahorrados (tope $5). Si hay deuda, la utilidad la abona primero. Valores en `balance.ts`.
- No llegas → **multa** ($ negativo). Si el saldo de $ queda negativo, entra **crédito bancario** con interés que genera cartas de "Intereses" en meses siguientes. Si la deuda pasa un umbral, **clausura**: termina la run.

### 5.4 Comodines ("Políticas y personal")
Máximo **5** activos. Ejemplos iniciales:
- **Auxiliar meticuloso:** ×1.5 mult si la mano cuadra sin cuenta puente.
- **Contralor:** +1 descarte por mes.
- **CFDI 4.0 al día:** las cartas de IVA dan +5 fichas cada una.
- **Proveedor de confianza:** las pólizas de compras dan ×2 mult extra.
- **Cobrador implacable:** cada carta de Bancos en cargo da +8 fichas.
- **Becario:** al inicio del cierre, convierte 1 carta de "Diferencia por aclarar" en Asiento simple.
- **Software de contabilidad:** ves las 3 siguientes cartas del mazo.
- **Licenciado fiscalista:** ignora la regla del jefe en la primera mano.

### 5.5 Tienda (entre meses)
Una sola moneda: **$ Utilidad**. Se gasta en:
- Máquinas nuevas o mejoras de nivel (planta).
- Operadores (contratar).
- Comodines (3 ofrecidos al azar, re-roll con costo).
- Cartas permanentes para el mazo base (ej. "Capital social", "Préstamo de socios" — montos útiles para cuadrar).
- Quitar cartas malas del mazo ("Depuración de cuentas").
- **Capacitación**: sube de nivel un tipo de póliza (ver §11.2).

### 5.6 Jefes trimestrales
| Mes | Jefe | Regla especial del cierre |
|---|---|---|
| 3 | **SAT – Vigilancia profunda** | Las cartas de IVA sin su contraparte en la misma mano anulan la mano. |
| 6 | **IMSS – Revisión de SBC** | Cada mano debe incluir al menos una carta de Sueldos. |
| 9 | **Auditor externo** | Solo valen manos con 3+ cuentas distintas; las cuentas puente están prohibidas. |
| 12 | **El Dueño** | Meta ×2 y los montos de las cartas se ven hasta que las seleccionas. |

Vencer a un jefe da un premio grande (comodín raro o máquina gratis).

---

## 6. Ejercicio fiscal y progresión

### 6.1 Dos capas de progreso (decisión de Samuel)
- **La planta es tycoon persistente.** Crece para siempre: máquinas, niveles, operadores y layout se conservan entre ejercicios.
- **El cierre es roguelike infinito.** Cada ejercicio fiscal (12 meses) es una run. Al terminar uno empieza el siguiente (2027, 2028, 2029…) sin fin, y cada run debe sentirse distinta.

### 6.2 Qué se conserva y qué se reinicia en cada ejercicio
| Se conserva | Se reinicia |
|---|---|
| Planta completa (máquinas, layout, operadores) | Comodines activos |
| Desbloqueos (comodines, cartas, jefes nuevos en el pool) | Mazo base comprado (vuelve al mazo inicial del régimen) |
| Historial y récords | Deuda y multas del ejercicio |
| Capital base según régimen | $ Utilidad acumulada (se convierte en "reinversión" para la planta al cierre del ejercicio) |

### 6.3 Escalamiento infinito: el régimen fiscal
Para que una planta poderosa no vuelva triviales los cierres, la dificultad escala con el tamaño de la empresa:
- **Régimen** según capacidad instalada: RESICO → Persona moral → Mediana empresa → Gran contribuyente → Grupo corporativo → (niveles infinitos: "Gran contribuyente II, III…").
- Cada régimen sube metas, agrega reglas permanentes ("Gran contribuyente: dictamen fiscal obligatorio, el mes 12 tiene jefe doble") y desbloquea comodines y cartas más potentes.
- Las metas mensuales escalan con el número de ejercicio y con el régimen (fórmula en `balance.ts`, sin tope).

### 6.4 Variedad por run
- **Reforma fiscal del ejercicio:** cada run arranca con 1–2 modificadores al azar de un pool (ej. "IVA al 18%: las cartas de IVA valen más pero cuestan cuadrar", "Deducción inmediata: las compras de maquinaria dan fichas extra", "Año electoral: el SAT relajado los primeros 6 meses", "Inflación: todos los montos +20%").
- **Pool de jefes:** cada trimestre sale uno al azar de un pool que crece con desbloqueos (SAT, IMSS, Auditor externo, El Dueño, INFONAVIT, Cliente moroso, Banco, Sindicato, Protección Civil, Proveedor único…). Fin de ejercicio siempre tiene un jefe mayor.
- **Mazo inicial según régimen** y, más adelante, "giros" opcionales del ejercicio (exportación, alimentos, farmacéutica) con cartas propias.
- **Semilla visible** para repetir o compartir un ejercicio.
- Al terminar: pantalla de **estados financieros del ejercicio** con los números de la run, calificación y récord.

### 6.5 Perder
- Clausura (deuda sobre el umbral o jefe mayor no vencido): termina el ejercicio. La planta sobrevive pero **embargan la máquina más cara** y el siguiente ejercicio arranca con capital reducido. Duele sin borrar el progreso tycoon.

---

## 7. Interfaz y estilo

### 7.1 Estilo principal: diagrama limpio y animado
- Máquinas como bloques con ícono y barra de estado (velocidad, merma, falla).
- El flujo se ve como cajitas o puntos que avanzan por las bandas.
- Paleta sobria, tipografía clara, nada chillón. Referencia de vibra: *shapez*, *Mini Metro*.
- Cartas del cierre: rectángulos tipo ficha contable con cuenta, C/A y monto grande y legible. C en un color, A en otro.

### 7.2 Pantallas
1. **Planta**: cuadrícula, panel lateral de máquina seleccionada, barra superior ($, mes, pedidos y progreso, eventos 🔴).
2. **Cierre**: mano, zona de juego con indicador de cuadre (Σ C vs Σ A en vivo), meta del mes, comodines arriba, manos/descartes restantes.
3. **Tienda**: entre meses.
4. **Estados financieros**: fin de ejercicio.

### 7.3 Modo pánico (skin de Excel)
- Tecla rápida (**F9** o **Esc** dos veces) que cambia **instantáneamente** a una vista que parece hoja de cálculo: cuadrícula con columnas A, B, C…, barra de fórmulas, pestañas de hojas abajo.
- Muestra datos reales del estado del juego en formato tabla (pedidos, saldos), así que se puede seguir viendo sin delatarse.
- El título de la pestaña cambia a algo tipo `Conciliación_dic.xlsx`. El favicon también.
- La simulación sigue corriendo. Misma tecla para regresar.

---

## 8. Técnica (decisiones de construcción)

- **Stack:** TypeScript + Vite. Sin framework pesado; DOM/CSS para UI y cartas, **Canvas 2D** para la planta.
- **Entrega:** build a **un solo `index.html`** autocontenido (`vite-plugin-singlefile`). Se abre desde USB, carpeta local o GitHub Pages. Cero instalación en la PC del trabajo.
- **Arquitectura:** lógica separada del render.
  - `src/core/` — reglas puras y deterministas (simulación de planta, generación de cartas, validación de cuadre, puntaje, jefes). Sin DOM. Con semilla de RNG.
  - `src/ui/` — render y entrada.
  - `src/data/` — definiciones de máquinas, cartas, comodines, jefes y eventos en archivos de datos, para agregar contenido sin tocar lógica.
- **Pruebas:** Vitest sobre `core/` (cuadre, puntaje por tipo de póliza, generación de cartas por transacción, simulación determinista por tramos y a cualquier velocidad).
- **Guardado:** `localStorage` con autoguardado en cada acción + exportar/importar JSON (respaldo y portabilidad entre PCs). Estado versionado (`saveVersion`) con migraciones.
- **Jugar en dos PCs (casa y oficina):**
  - Hosting en **GitHub Pages** desde el repo `samuelramram/partida-doble`, publicado en `https://samuelramram.github.io/partida-doble/`. La misma URL en ambas PCs; un workflow de GitHub Actions hace el build y publica en cada push a `main`. Respaldo: el `index.html` en USB.
  - Vite debe usar `base: '/partida-doble/'` para que las rutas funcionen en Pages.
  - **Fase 1:** botones "Copiar partida" / "Pegar partida" que exportan el guardado como un texto corto comprimido (pegable en un chat, correo o nota) + exportar/importar archivo JSON.
  - **Fase 2+:** sincronización automática en la nube (Supabase plan gratis con login por enlace al correo). Al abrir, el juego baja la partida más reciente; al guardar, la sube. Regla de conflicto: gana el guardado con timestamp más nuevo, y se avisa si las dos PCs tienen cambios sin sincronizar.
  - La planta no avanza con el juego cerrado (§3.6), así que da igual en qué PC abras: sigue donde se quedó en el último guardado.
- **Rendimiento:** debe correr fluido en una PC de oficina modesta. El reloj de la planta da un paso cada 250 ms y solo guarda y repinta cuando avanza un tick.
- **Constantes de balance** en un solo archivo (`src/data/balance.ts`) para afinar sin buscar números regados.

---

## 9. Fases de construcción

### Fase 1 — El cierre jugable (MVP del puzzle)
- Mazo generado por un **generador falso de transacciones** (sin planta todavía) a partir de un mes simulado.
- Reglas de mano, cuadre en vivo, tipos de póliza, puntaje, meta del mes.
- 8 comodines, tienda simple, 12 meses, 4 jefes.
- Ejercicios encadenados sin fin con metas escalando y 3 reformas fiscales en el pool (el sistema de régimen completo llega en Fase 4).
- Guardado y modo pánico básico.
- **Prueba de éxito:** una run completa se juega en sesiones cortas y dan ganas de otra.

### Fase 2 — La planta mínima
- Cuadrícula, bandas, 5 tipos de máquina nivel 1, operadores, pedidos, embarque.
- Simulación en vivo con reloj de juego y velocidad (sin progreso offline, §3.6).
- La planta reemplaza al generador falso: el mazo sale de lo que realmente pasó.

### Fase 3 — Vida y profundidad
- Fallas, eventos con 🔴 en pestaña, niveles de máquina, caja premium y barnizadora, rasgos de operador, crédito bancario e intereses.

### Fase 4 — Pulido y ejercicio completo
- Estados financieros de fin de ejercicio, sistema de régimen fiscal infinito, pool amplio de jefes y reformas, desbloqueos, más contenido (comodines, pedidos, eventos), animaciones y sonido opcional (apagado por default: es oficina).

### Futuro (fuera de alcance)
- Modo "tú decides cuándo cerrar".
- Ranking o reto async con un amigo.
- Capa visual pixel art.

---

## 10. Llamadas del builder (decididas por Claude, corregibles)
- Montos en enteros chicos ("miles") para no hacer aritmética pesada.
- 8 cartas en mano, 4 manos, 3 descartes por mes.
- Una sola moneda ($ Utilidad).
- Curva de meta inicial 300 ×1.35 mensual.
- Tecla de pánico F9 / doble Esc.
- Nombre de trabajo "Partida Doble".

## 11. Decisiones de Samuel
- Juego solo (posible amigo después), en la PC de la oficina.
- Híbrido: planta + cierre.
- Cierre con partida doble como regla (base Balatro).
- Planta tipo Factorio de bolsillo: automatización activa con fallas y eventos.
- El mes termina por producción.
- Estilo diagrama limpio + skin de pánico tipo Excel.
- Planta tycoon persistente; cierre roguelike infinito con muchas runs distintas (§6).

### 11.1 Reglas del cierre aclaradas (v0.2)
- **Arrastre de cartas (Fase 1):** al terminar el mes solo se arrastran las cartas no jugadas de transacciones **incompletas** (jugaste parte de sus cartas, no todas). Se marcan como **"Pendiente"** (borde de otro color). Las transacciones completas o que no tocaste se van.
  - Una Pendiente que lleva **2 meses** arrastrándose se convierte en **"Partida por aclarar"** (monto feo, estorba).
  - Tope: **máximo 6 Pendientes** en el mazo; si hay más, las más viejas pasan a Partida por aclarar.
  - Las "cartas de atraso" de §4 pertenecen al modo futuro "tú decides cuándo cerrar"; en Fase 1 este es el mecanismo de arrastre.
- **Cuenta puente:** es una **carta** que viene en el mazo (no un botón). Absorbe **máximo 10** de diferencia (los comodines suben el tope) y deja en el mazo una **"Partida por aclarar"** por el monto que absorbió.
- **No llegar a la meta (Fase 1):** multa en $. Si el $ queda negativo se acumula **deuda simple sin intereses**; si la deuda pasa un umbral → **clausura** y termina el ejercicio. No vencer al jefe del mes 12 también es clausura. (Crédito con intereses llega en Fase 3.)
- **Puntaje con varios tipos de póliza:** cuenta **solo el de mayor rango**, como Balatro.

### 11.2 Escalamiento del puntaje (v0.3)
Una simulación con bot mostró que, sin ayuda, el puntaje por mes se queda en ~300 mientras la meta sube ×1.35 mensual (mes 12 ≈ 8,100). Decisión: **la meta se queda; el jugador escala con comodines y capacitación**, como en Balatro.
- **Pool de comodines de Fase 1:** los 8 de §5.4 (con números ajustados) + **~6 escalables** que crecen durante el ejercicio. Con rarezas (común / rara).
- Los comodines se aplican **en orden de izquierda a derecha** (el orden importa): fichas, +mult y ×mult en secuencia.
- **Capacitación** (nuevo artículo de tienda, §5.5): sube de nivel un tipo de póliza; cada nivel da +fichas y +mult permanentes **durante el ejercicio** (se reinicia con la run).
- **Tienda de arranque** (llamada del builder): antes del mes 1 hay una tienda con $6 iniciales, para no empezar el ejercicio en seco. Sin ella, la simulación muestra un espiral de muerte temprano (fallas → sin $ → sin comodines).
- Los valores finos viven en `balance.ts`, `data/jokers.ts` y `data/polizas.ts`; `npm run sim` corre un bot que juega ejercicios completos para checar la curva.

### 11.3 Jefes: interpretación de reglas (v0.3, llamada del builder)
- **Mano anulada por un jefe:** vale 0 y gasta la mano, pero no deja Diferencia por aclarar (no descuadró, la rechazaron).
- **SAT:** una carta de IVA solo vale si en la mano va otra carta **de su misma transacción** (en el juego: "cada IVA necesita otra carta de su mismo folio").
- **IMSS (decisión de Samuel):** una mano sin Sueldos **vale la mitad** en vez de anularse, y el mes trae **3 nóminas extra**. Anularla era un muro: obligaba a jugar puras pólizas de nómina chicas.
- **Auditor:** una mano con cuenta puente se anula.
- **Licenciado fiscalista:** ignora la regla de mano del jefe en la primera mano (no la meta ×2 del Dueño).
- **Premio por vencer a un jefe (Fase 1):** un comodín raro gratis en la siguiente tienda.
- **Vender comodines** en la tienda por la mitad de su precio (si no, con 5 espacios llenos no hay forma de cambiar).

### 11.4 Ejercicio en Fase 1 (v0.3, llamada del builder)
- **Reformas fiscales (pool de 3, se sortean 1–2 por ejercicio):** *IVA al 18 %* (el IVA sale más alto y cada carta de IVA da +5 fichas), *Deducción inmediata* (póliza de compras +20 fichas; adaptada porque aún no hay maquinaria) y *Año electoral* (sin jefe en el mes 3).
- **Al pasar de ejercicio** (Fase 1, sin planta): $ vuelve a $6, comodines, niveles de Capacitación, mazo base, arrastre y deuda se reinician. Tras una **clausura**, el siguiente ejercicio arranca con **$2 menos** (en Fase 2 será "embargan la máquina más cara").
- Se guarda el **historial** de ejercicios (cómo terminó, mes alcanzado, meses aprobados, puntos) para la pantalla de estados financieros.

### 11.5 Planta en Fase 2 (v0.4, decisiones de Samuel)
- **Bandas = conexiones dibujadas:** se arrastra de la salida de una máquina a la entrada de otra y la ruta se traza sola por la cuadrícula. La distancia cuenta como tiempo de tránsito y las bandas no se cruzan. (Reemplaza "banda celda por celda" de §3.1.)
- **Ritmo:** el primer mes con la línea inicial tarda **~1.5 h** reales; una planta optimizada baja a ~30 min. *(Reemplazado en v0.7: ~10 min reales a ×3, ver §3.6.)*
- **La operación no gasta $:** compras, nómina y demás solo generan cartas para el cierre. El $ entra por cierres aprobados y se gasta en la tienda.
- **Solo PC:** se diseña para 1366×768; en el celular se puede abrir y ver, sin pulir el táctil.
- **Loop del mes:** Tienda → Planta → (último pedido embarcado) → Cierre → Tienda. La planta espera quieta al cierre.
- Plan de trabajo: `docs/PLAN-fase2.md`.

### 11.6 Rebalanceo del cierre (v0.5, pedido de Samuel tras probar)
- **Robo con lados parejos:** al robar, ningún lado pasa del 60 % de la mano (en 8 cartas, de 3 a 5 cargos). Si la carta de arriba rompería el tope, se toma la primera del otro lado; la cuenta puente no cuenta para ningún lado. `handSideMax`.
- **Barajado con sesgo de contrapartes:** cada transacción viaja junta en el mazo con probabilidad `partnerBias` (0.33). Así ~50 % de las transacciones quedan completas en 6 cartas seguidas (sin sesgo, ~23 %).
- **Metas:** `targetBase` pasa de 300 a 320 y los jefes tienen su propio multiplicador de meta en `BALANCE.bossTargetMult` (SAT ×1.3, IMSS ×1.45, Auditor ×1.6, Dueño ×3). Las fichas base siguen siendo Σ cargos: con el robo nuevo el bot ya rebasaba el objetivo, y Σ cargos + Σ abonos (que es 2 × Σ cargos en una mano cuadrada) solo lo habría hecho más fácil.
- **Simulación (`npm run sim`, 200 ejercicios, bot que juega la mejor mano posible sin descartar):** con el robo viejo el SAT del mes 3 se aprobaba 38 % y la mejor mano era 21 % de la meta. Con el rebalanceo: meses 1–2 ~90 %, jefes 55–65 %, mejor mano típica 32–37 % de la meta en meses normales. El bot es perfecto (revisa todas las combinaciones), así que una persona queda abajo de eso.

- **Folios (pedido de Samuel):** cada carta de un movimiento lleva el folio de su transacción (C compra, V venta, N nómina, M merma, MT mantenimiento, CB cobranza, P pago; numerado por tipo en el orden del mes: C-01, V-03…). Las hermanas comparten el color de los bordes (el izquierdo sigue siendo el lado), sin repetir color dentro de la mano. Al pasar el mouse o el foco por una carta se resaltan sus hermanas.
- **Arranque más suave (pedido de Samuel, quedó 281/320 sin comodines):** al iniciar cada ejercicio eliges 1 de 3 comodines comunes gratis (`starterPicks`); mientras no eliges, las demás ofertas de personal esperan. La meta del mes 1 baja a 250 (`firstMonthTarget`); del mes 2 en adelante la curva no cambia. El bot perfecto (revisa todas las combinaciones) aprueba casi todo, así que no sirve para afinar a una persona.
- **Cierre menos de sumar (pedido de Samuel):** montos base en múltiplos de 5 entre 5 y 30 (`amountStep`); cartas de IVA de 1 a 3 (IVA = ⌈base × tasa ÷ 1.6⌉: al 16 % es ⌈base ÷ 10⌉, al 18 % sube un escalón antes). Mazo base y cartas de tienda también redondos (6→5, 12→10). Al elegir una carta entran sus hermanas del folio (se quitan una por una), y si la póliza descuadra se marcan con "cuadra" las cartas que la cierran solas o en pareja (no con el Auditor, que oculta montos).
- **Bot humano (`SIM_BOT=humano npm run sim`):** juega solo folios completos, dos folios juntos, un folio con la cuenta puente o dos cartas sueltas iguales; descarta estorbos. Con él se afinaron los jefes: `bossTargetMult` SAT ×1.5, IMSS ×1.8, Auditor ×1.45, Dueño ×4. Aprobación con 400 ejercicios: meses normales 70–82 %, SAT 53 %, IMSS 54 %, Auditor 48 % (su regla pesa más que la meta: no sube de ~46 % ni bajándola a ×1.25), Dueño 54 %. Con el cobro nuevo (descartes e intereses) los jefes quedan en 50–58 %. **Fase 2:** con la planta el mazo del mes 12 trae ~62 cartas y el Dueño subía a 63 %; con Dueño ×6 queda en 50 % (bot humano, 300 ejercicios con planta).

### 11.7 Balance con el mazo real de la planta (v0.5, llamada del builder, bloque 12)
- El almacén compra **20 lotes** a la vez con **1 de cartón por lote** (antes 10 y 2): mismos montos por carta, la mitad de compras y pagos. Así el mazo del mes 1 queda en ~42 cartas en lugar de ~55.
- Con la línea inicial, el mes 1 tarda ~88 min y el 12 ~144 min (los pedidos crecen); ampliar la planta lo baja. Detalle en `docs/PLAN-fase2.md`.
- **Cartas por aclarar (decisión de Samuel):** se quedan como están. Solo salen del mazo al jugarlas; que se acumulen (~20 en el mes 12 si nunca las juegas) es el castigo por dejar transacciones a medias.

## 12. Lo que queda al builder
- Íconos y paleta exacta dentro del estilo descrito.
- Fórmulas de velocidad/merma y valores finos de balance (en `balance.ts`).
- Nombres de clientes y proveedores ficticios, textos de eventos y chistes (tono godín mexicano, sin nombres de empresas o personas reales).

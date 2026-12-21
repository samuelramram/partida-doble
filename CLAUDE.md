# Partida Doble — instrucciones para Claude Code

Juego de navegador: planta de cajas plegadizas (Factorio de bolsillo) + cierre mensual tipo Balatro con partida doble.
El diseño completo está en `docs/GDD.md`. Léelo antes de cualquier tarea y respétalo; si algo no cuadra con el GDD, pregunta antes de inventar.

## Repo y publicación
- Repo: https://github.com/samuelramram/partida-doble (rama principal `main`).
- Se publica en GitHub Pages: https://samuelramram.github.io/partida-doble/
- Workflow de GitHub Actions: en cada push a `main`, `npm ci`, `npm test`, `npm run build` y deploy de `dist/` a Pages. Si las pruebas fallan, no se publica.
- En `vite.config.ts` usa `base: '/partida-doble/'`.
- Haz commits pequeños con mensajes en español. Push solo cuando Samuel lo pida.

## Reglas del proyecto
- TypeScript + Vite. Build final: un solo `dist/index.html` autocontenido (vite-plugin-singlefile).
- Lógica pura y determinista en `src/core/` (sin DOM, RNG con semilla). Render y entrada en `src/ui/`. Contenido en `src/data/`.
- Todas las constantes de balance viven en `src/data/balance.ts`.
- Pruebas con Vitest para todo `src/core/`. Escribe la prueba antes que la lógica.
- Autoguardado en `localStorage` en cada acción; estado versionado con `saveVersion`.
- Debe correr fluido en una PC de oficina modesta y caber en 1366×768.
- Textos del juego en español de México, tono godín con humor. Nada de nombres reales de empresas o personas.
- Sonido apagado por default.

## Comandos
- `npm run dev` — desarrollo
- `npm test` — pruebas
- `npm run build` — genera `dist/index.html`

## Fase actual
Fase 1 (ver GDD §9): el cierre jugable con un generador falso de transacciones.

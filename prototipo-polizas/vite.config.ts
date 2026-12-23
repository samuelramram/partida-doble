import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// npx vite build prototipo-polizas  →  prototipo-polizas/dist/index.html (ignorado por git; no entra al deploy)
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { target: 'es2020' } });

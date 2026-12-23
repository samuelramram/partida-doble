import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// npx vite build prototipo-torres  →  prototipo-torres/dist/index.html (ignorado por git; no entra al deploy)
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { target: 'es2020' } });

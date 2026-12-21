import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: '/partida-doble/',
  plugins: [viteSingleFile()],
  build: { target: 'es2020' },
});

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Hash del commit: en GitHub Actions viene en GITHUB_SHA; en local, de git. Vacío si no hay git. */
function commitHash(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base: '/partida-doble/',
  plugins: [viteSingleFile()],
  build: { target: 'es2020' },
  define: {
    __BUILD_INFO__: JSON.stringify({ version: pkg.version, commit: commitHash(), builtAt: new Date().toISOString() }),
  },
});

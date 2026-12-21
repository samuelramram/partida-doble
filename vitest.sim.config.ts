import { defineConfig } from 'vitest/config';

// Solo para `npm run sim` (no corre con `npm test`).
export default defineConfig({
  test: { include: ['scripts/**/*.sim.ts'], silent: false, testTimeout: 600000 },
});

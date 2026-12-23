import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['prototipo-polizas/**/*.sim.ts'], testTimeout: 600000 } });

import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['prototipo-torres/**/*.sim.ts'], testTimeout: 600000 } });

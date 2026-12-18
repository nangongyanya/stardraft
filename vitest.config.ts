import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@core': resolve('src/core'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    pool: 'threads',
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/core/**/*.ts',
        'src/main/services/**/*.ts',
        'src/main/db/{client,repositories}.ts',
        'src/main/ipc/{envelope,handlers}.ts',
        'src/shared/{schemas,defaults}.ts',
      ],
      exclude: ['**/*.d.ts'],
      thresholds: { lines: 80 },
    },
  },
})

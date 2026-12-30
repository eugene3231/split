import { defineConfig, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { assetCacheHeaders } from './scripts/assetCacheHeaders.ts';
import { currencyFont } from './scripts/currencyFont.ts';
import { iconFont } from './scripts/iconFont.ts';
import { inlineWorkers } from './scripts/inlineWorkers.ts';
import { ICON_NAMES } from './src/features/split-workspace/components/shared/iconNames.ts';

// Several checkouts share one machine, and past two workers a run mostly gains memory and CPU use.
// CI has its machine to itself, so it uses every core; Vitest's own default leaves one free.
// Setting `test.maxWorkers` instead would make Vitest ignore the --maxWorkers flag.
const testWorkers: Plugin = {
  name: 'test-workers',
  configureVitest({ vitest }) {
    vitest.config.maxWorkers ??= process.env.CI ? availableParallelism() : 2;
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    iconFont(ICON_NAMES),
    currencyFont(),
    assetCacheHeaders,
    inlineWorkers,
    testWorkers,
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(import.meta.dirname, 'src/shared'),
      '@features': path.resolve(import.meta.dirname, 'src/features'),
      '@pages': path.resolve(import.meta.dirname, 'src/pages'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // A deploy that only changes app code leaves this file in the browser cache.
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] },
      },
    },
  },
  test: {
    // Only to catch a hang. The default 5s fails good tests while other checkouts use the CPU.
    testTimeout: 30_000,
    setupFiles: ['./src/tests/setup.ts'],
    // The CI workflow keeps the compiled files between runs. Not used locally, where a renamed file
    // would leave its importers pointing at the old path.
    experimental: { fsModuleCache: Boolean(process.env.CI) },
    // No test imports the setup files, so `--changed` would not see an edit to them.
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, '**/src/tests/setup*.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: {
            label: 'unit',
            color: 'green',
          },
          environment: 'node',
          // Each file still gets its own globals and modules, without booting a process for them.
          pool: 'vmThreads',
          include: ['src/**/logic/**/*.test.ts', '{scripts,evals}/**/*.test.mjs'],
          exclude: ['src/tests/integration/**'],
        },
      },
      {
        extends: true,
        test: {
          name: {
            label: 'dom',
            color: 'yellow',
          },
          environment: 'jsdom',
          pool: 'vmThreads',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/**/logic/**/*.test.ts', 'src/tests/integration/**'],
        },
      },
      {
        extends: true,
        test: {
          name: {
            label: 'integration',
            color: 'blue',
          },
          environment: 'jsdom',
          include: ['src/tests/integration/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      // v8 also records jsdom and every other script a test loads, which made the run a fifth slower.
      provider: 'istanbul',
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/index.ts',
        '**/personBreakdownImage.ts',
        '**/overviewImage.ts',
        '**/canvas/draw.ts',
        '**/types.ts',
        '**/constants.ts',
        'src/tests/**',
        'src/main.tsx',
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});

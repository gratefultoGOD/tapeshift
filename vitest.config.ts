import { defineConfig } from 'vitest/config';

// Two projects so hooks can run the quick suite on every codec edit
// and leave the slower signal-impairment sweeps for milestone checks.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'fast',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.slow.test.ts'],
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'slow',
          environment: 'node',
          include: ['src/**/*.slow.test.ts'],
          testTimeout: 300_000,
        },
      },
    ],
  },
});

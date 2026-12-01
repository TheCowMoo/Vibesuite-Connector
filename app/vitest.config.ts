import { defineConfig, configDefaults } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['tests/setup.ts'],
    // Browser tests run under Playwright (see e2e/), not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});

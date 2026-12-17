import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/*
 * A deliberately small rule set: things that are bugs or dead code, not style. The server and
 * its tests are checked; the panel (public/, panel/) is plain browser script built by
 * concatenation and is covered by the Playwright tests instead.
 */
export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'public/**', 'panel/**', 'e2e/**', 'scripts/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'off',
      // Intentional in this codebase: control characters are matched on purpose when cleaning
      // input, and the remaining two are style.
      'no-control-regex': 'off',
      'no-regex-spaces': 'off',
      'preserve-caught-error': 'off',
      'no-useless-assignment': 'off',
    },
  },
);

import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// final/ has its own ESLint config and CI job (the ported legacy UI is non-strict TS).
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'legacy/**', 'final/**', 'docs/**', 'scratch/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);

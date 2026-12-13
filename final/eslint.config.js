import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Server code is strict TypeScript. The client is the old React app converted from JavaScript,
// so a few rules that would need a full rewrite there are relaxed (see docs/PORTING.md).
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'server/uploads/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['client/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-unused-expressions': 'off',
      'no-empty': 'warn',
      'no-useless-escape': 'off',
      'no-case-declarations': 'off',
      'prefer-const': 'warn',
    },
  },
  {
    files: ['server/**/*.ts'],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] },
  },
);

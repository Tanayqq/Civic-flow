import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';

// Only rules that find likely mistakes; layout and naming are left alone.
export default tseslint.config(
  { ignores: ['dist', 'coverage', 'test-results', 'playwright-report'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.base],
    plugins: { 'react-hooks': hooks },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'no-debugger': 'error', 'no-dupe-else-if': 'error', 'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-self-assign': 'error', 'no-self-compare': 'error',
      'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error', 'no-unsafe-optional-chaining': 'error', 'no-constant-binary-expression': 'error',
      'no-fallthrough': 'error', 'no-loss-of-precision': 'error', 'no-sparse-arrays': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', eqeqeq: ['error', 'smart'],
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^(_|React$)', ignoreRestSiblings: true }],
    },
  },
  { files: ['e2e/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } }, // Playwright's use() is not a React hook
  // A forgotten ".only" would silently switch off every other test.
  { files: ['**/*.{test,spec}.{ts,tsx}'], rules: { 'no-restricted-syntax': ['error', { selector: "MemberExpression[property.name='only'][object.name=/^(it|test|describe)$/]", message: 'Remove .only: it skips every other test.' }] } },
);

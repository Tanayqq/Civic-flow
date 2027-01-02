const tseslint = require('typescript-eslint');

// Only rules that find likely mistakes; layout and naming are left alone.
module.exports = tseslint.config(
  { ignores: ['dist', 'coverage'] },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.base],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-debugger': 'error', 'no-dupe-else-if': 'error', 'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-self-assign': 'error', 'no-self-compare': 'error',
      'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error', 'no-unsafe-optional-chaining': 'error', 'no-constant-binary-expression': 'error',
      'no-fallthrough': 'error', 'no-loss-of-precision': 'error', 'no-sparse-arrays': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', eqeqeq: ['error', 'smart'],
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  // A forgotten ".only" would silently switch off every other test.
  { files: ['**/*.test.ts'], rules: { 'no-restricted-syntax': ['error', { selector: "MemberExpression[property.name='only'][object.name=/^(it|test|describe)$/]", message: 'Remove .only: it skips every other test.' }] } },
);

import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// TypeScript and Vite read `for (const of of …)`, but Node's type stripping refuses the whole
// file, so the scripts that run our packages with plain `node` stop (#1312).
const NO_OF_VARIABLE = {
  selector: "ForOfStatement > VariableDeclaration.left > VariableDeclarator[id.name='of']",
  message: "Node can't read a loop variable called `of` in a .ts file. Give it another name.",
};

// Report a problem leaves films out, so what it's told is a fixed sentence and an error, whose own
// words it doesn't keep (packages/diagnostics/README.md).
const FIXED_PROBLEMS = [
  {
    selector: "CallExpression[callee.name='logProblem']:not([arguments.0.type='Literal'])",
    message:
      'Write the sentence out in full: a value in it could put a film’s words in a problem report.',
  },
  {
    selector: "MemberExpression[object.name='console'][property.name=/^(error|warn)$/]",
    message: 'Use logProblem from @storystage/diagnostics, so that a problem report can say it.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-harness/**',
      '**/coverage/**',
      'apps/desktop/src-tauri/**',
      'playwright-report/**',
      'test-results/**',
      'spikes/**',
      // Design references (HTML prototypes and their generated runtime), not app code.
      'docs/design/**',
      // Vendored as published (packages/speech/src/speak-line/vendor/headtts/README.md).
      'packages/*/src/**/vendor/**',
      // Fetched by the speech scripts for the browser tests (git ignores them too).
      'packages/speech/browser/harness/public/**',
      '.speech/**',
      '.speech-cache/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-restricted-syntax': ['error', NO_OF_VARIABLE],
    },
  },
  {
    files: ['apps/studio/**/*.{ts,tsx}', 'packages/{blocks,tiles}/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['apps/studio/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', 'packages/diagnostics/src/log.ts'],
    rules: { 'no-restricted-syntax': ['error', NO_OF_VARIABLE, ...FIXED_PROBLEMS] },
  },
);

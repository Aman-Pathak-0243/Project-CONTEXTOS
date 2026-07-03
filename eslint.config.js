// ESLint flat config for ContextOS (ADR-0009: ESLint owns correctness + architecture rules;
// Prettier owns formatting). The load-bearing rule here is the four-layer Dependency Rule
// (ADR-0001 / CODING_STANDARDS.md), enforced mechanically via import/no-restricted-paths
// plus per-layer no-restricted-imports for framework/library isolation.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'spike/**',
      'scripts/**',
      '**/*.d.ts',
      // Root JS config files are not part of the app TS project graph.
      'eslint.config.js',
      'postcss.config.js',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { import: importPlugin },
    settings: {
      'import/resolver': {
        typescript: { project: './tsconfig.json' },
        node: true,
      },
    },
    rules: {
      // Type discipline (CODING_STANDARDS.md §type-discipline)
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',

      // Empty catches are allowed only when they carry a comment explaining the ignore
      // (CODING_STANDARDS.md §error-handling) — used for defensive, non-fatal storage access.
      'no-empty': ['error', { allowEmptyCatch: true }],

      // The Dependency Rule, enforced by real path resolution.
      // target = the layer doing the importing; from = the layer(s) it may not import.
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './src/domain',
              from: ['./src/application', './src/infrastructure', './src/presentation'],
            },
            { target: './src/application', from: ['./src/infrastructure', './src/presentation'] },
            { target: './src/infrastructure', from: ['./src/presentation'] },
            { target: './src/presentation', from: ['./src/infrastructure'] },
          ],
        },
      ],
    },
  },

  // Domain: pure TypeScript. No frameworks, no I/O libraries, nothing outward.
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
              message: 'Domain is framework-free (ADR-0001): no React in the domain layer.',
            },
            {
              group: ['dexie', '@radix-ui/*', 'lucide-react', '@sqlite.org/*'],
              message: 'Domain must not depend on infrastructure/UI libraries (ADR-0001).',
            },
            {
              group: ['@application/*', '@infrastructure/*', '@presentation/*'],
              message: 'Domain imports nothing outward (Dependency Rule).',
            },
          ],
        },
      ],
    },
  },

  // Application: use cases + ports. May import Domain only. No frameworks/providers.
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'react/*',
                'react-dom/*',
                'dexie',
                '@radix-ui/*',
                'lucide-react',
                '@sqlite.org/*',
              ],
              message:
                'Application talks to ports, never concrete frameworks/providers (ADR-0001).',
            },
            {
              group: ['@infrastructure/*', '@presentation/*'],
              message: 'Application may import Domain only (Dependency Rule).',
            },
          ],
        },
      ],
    },
  },

  // Presentation: React. react-hooks rules + browser globals.
  {
    files: ['src/presentation/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },

  // The composition root is the ONE place Infrastructure may be wired into Presentation.
  {
    files: ['src/presentation/composition-root.ts'],
    rules: { 'import/no-restricted-paths': 'off' },
  },

  // Tests: relax return-type/any strictness; test doubles live here too.
  {
    files: [
      'src/**/*.{test,contract.test}.{ts,tsx}',
      'src/test-support/**/*.{ts,tsx}',
      'e2e/**/*.spec.ts',
    ],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/require-await': 'off',
      // Tests may wire real infrastructure adapters/fakes (they build their own composition root).
      'import/no-restricted-paths': 'off',
      'no-restricted-imports': 'off',
    },
  },

  // Build/config TS files use Node APIs and are not part of the app graph.
  {
    files: ['*.config.ts', 'playwright.config.ts', 'vite.config.ts', 'tailwind.config.ts'],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
);

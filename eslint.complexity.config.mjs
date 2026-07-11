// SonarCloud cognitive-complexity parity for paths the main ESLint config
// ignores (extension JS + DB migrations). SonarCloud enforces
// cognitive-complexity ≤ 15 on these files, but the main `eslint.config.js`
// ignores them entirely — so the wall was only ever hit post-hoc in
// SonarCloud's PR analysis. This standalone config runs as a separate pass
// (invoke with `--no-config-lookup --config eslint.complexity.config.mjs`)
// so it enforces ONLY the one rule on ONLY these paths, inheriting none of
// the main config's ignores or unrelated rules.
import sonarjs from 'eslint-plugin-sonarjs';
import typescriptParser from '@typescript-eslint/parser';

const COGNITIVE_COMPLEXITY_MAX = 15; // must match SonarCloud's threshold

// This config defines only `cognitive-complexity`, so inline eslint-disable
// directives for other rules (e.g. no-console) would be flagged as "unused".
// Silence that — this pass is intentionally single-rule.
const linterOptions = { reportUnusedDisableDirectives: 'off' };

export default [
  {
    files: ['extensions/**/*.js'],
    linterOptions,
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['error', COGNITIVE_COMPLEXITY_MAX],
    },
  },
  {
    files: ['src/database/migrations/**/*.ts'],
    linterOptions,
    languageOptions: { parser: typescriptParser },
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['error', COGNITIVE_COMPLEXITY_MAX],
    },
  },
];

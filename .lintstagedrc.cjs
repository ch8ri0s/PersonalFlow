/**
 * Lint-staged configuration with enhanced error handling
 *
 * This configuration ensures proper cleanup and prevents index.lock issues
 */

// SonarCloud cognitive-complexity parity for paths the main ESLint config
// ignores (extension JS + DB migrations). See eslint.complexity.config.mjs.
const COMPLEXITY_LINT =
  'eslint --no-config-lookup --config eslint.complexity.config.mjs' +
  ' --suppressions-location eslint-suppressions.complexity.json' +
  ' --pass-on-unpruned-suppressions';

module.exports = {
  // TypeScript files - run ESLint and Prettier (exclude apps/ which have their own tooling)
  '*.{ts,tsx}': async (files) => {
    const lintFiles = files.filter((f) => !f.includes('/apps/'));
    const filePaths = files.join(' ');
    const commands = [`prettier --write ${filePaths}`];
    if (lintFiles.length > 0) {
      commands.unshift(
        `eslint --fix --max-warnings 0 --no-warn-ignored --pass-on-unpruned-suppressions ${lintFiles.join(' ')}`
      );
    }
    return commands;
  },

  // JSON, Markdown, YAML files - run Prettier only
  '*.{json,md,yml,yaml}': async (files) => {
    const filePaths = files.join(' ');
    return `prettier --write ${filePaths}`;
  },

  // Extension JS is ignored by the main ESLint config — enforce SonarCloud's
  // cognitive-complexity bar here so it is caught at commit, not post-hoc.
  'extensions/**/*.js': async (files) => `${COMPLEXITY_LINT} ${files.join(' ')}`,

  // Database migrations - validate structure + cognitive-complexity (migrations
  // are also ignored by the main ESLint config).
  'src/database/migrations/*.ts': async (files) => {
    const filePaths = files.join(' ');
    return [
      `node scripts/validate-migration.cjs ${filePaths}`,
      `${COMPLEXITY_LINT} ${filePaths}`,
    ];
  },

  // i18n locale files - validate structure
  'src/renderer/src/i18n/locales/*.json': async (files) => {
    const filePaths = files.join(' ');
    return `node scripts/validate-i18n.cjs ${filePaths}`;
  },

  // Package.json - just format it
  'package.json': async (files) => {
    const filePaths = files.join(' ');
    return `prettier --write ${filePaths}`;
  },
};
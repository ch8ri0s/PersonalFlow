/**
 * Lint-staged configuration with enhanced error handling
 *
 * This configuration ensures proper cleanup and prevents index.lock issues
 */

module.exports = {
  // TypeScript files - run ESLint and Prettier (exclude apps/ which have their own tooling)
  '*.{ts,tsx}': async (files) => {
    const lintFiles = files.filter((f) => !f.includes('/apps/'));
    const filePaths = files.join(' ');
    const commands = [`prettier --write ${filePaths}`];
    if (lintFiles.length > 0) {
      commands.unshift(`eslint --fix --max-warnings 0 --no-warn-ignored ${lintFiles.join(' ')}`);
    }
    return commands;
  },

  // JSON, Markdown, YAML files - run Prettier only
  '*.{json,md,yml,yaml}': async (files) => {
    const filePaths = files.join(' ');
    return `prettier --write ${filePaths}`;
  },

  // Database migrations - validate structure
  'src/database/migrations/*.ts': async (files) => {
    const filePaths = files.join(' ');
    return `node scripts/validate-migration.cjs ${filePaths}`;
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
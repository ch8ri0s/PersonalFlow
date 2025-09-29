#!/usr/bin/env node

/**
 * Security audit script for PersonalFlow CRM
 * Runs comprehensive security checks on the codebase
 */

const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);
const chalk = require('chalk');

// ASCII art banner
console.log(chalk.cyan(`
╔═══════════════════════════════════════╗
║  PersonalFlow Security Audit Tool     ║
║  Automated Security & Quality Checks  ║
╚═══════════════════════════════════════╝
`));

class SecurityAuditor {
  constructor() {
    this.results = {
      passed: [],
      failed: [],
      warnings: []
    };
  }

  async runCheck(name, command, isWarning = false) {
    process.stdout.write(chalk.yellow(`⏳ Running ${name}...`));

    try {
      const { stdout, stderr } = await execAsync(command);

      // Clear the line and show success
      process.stdout.write('\r' + ' '.repeat(50) + '\r');

      if (isWarning && stderr) {
        console.log(chalk.yellow(`⚠️  ${name}: Warning`));
        this.results.warnings.push({ name, output: stderr });
      } else {
        console.log(chalk.green(`✅ ${name}: Passed`));
        this.results.passed.push(name);
      }

      return { success: true, output: stdout };
    } catch (error) {
      // Clear the line and show failure
      process.stdout.write('\r' + ' '.repeat(50) + '\r');
      console.log(chalk.red(`❌ ${name}: Failed`));

      this.results.failed.push({
        name,
        error: error.message || error.stdout || error.stderr
      });

      return { success: false, error };
    }
  }

  async runAudit() {
    console.log(chalk.blue('\n🔍 Starting security audit...\n'));

    // 1. NPM Security Audit
    await this.runCheck(
      'NPM Security Audit',
      'npm audit --json',
      true // Warnings are acceptable
    );

    // 2. TypeScript Type Checking - Main Process
    await this.runCheck(
      'TypeScript Main Process',
      'npm run typecheck:main'
    );

    // 3. TypeScript Type Checking - Renderer Process
    await this.runCheck(
      'TypeScript Renderer Process',
      'npm run typecheck:renderer'
    );

    // 4. ESLint Security Plugin Checks
    await this.runCheck(
      'ESLint Security Rules',
      'npx eslint src --ext .ts,.tsx --max-warnings=0 --no-error-on-unmatched-pattern'
    );

    // 5. Check for exposed secrets
    await this.runCheck(
      'Secret Detection',
      'npx eslint src --ext .ts,.tsx --rule "no-secrets/no-secrets: error" --no-error-on-unmatched-pattern'
    );

    // 6. Check for vulnerable dependencies
    await this.runCheck(
      'Outdated Dependencies',
      'npm outdated --json',
      true // Outdated deps are warnings, not failures
    );

    // 7. License compliance check
    await this.runCheck(
      'License Check',
      'npx license-checker --production --summary --excludePrivatePackages',
      true
    );

    // 8. Check for unused dependencies
    await this.runCheck(
      'Unused Dependencies',
      'npx depcheck --json',
      true
    );

    // 9. SonarJS code quality
    await this.runCheck(
      'Code Quality (SonarJS)',
      'npx eslint src --ext .ts,.tsx --plugin sonarjs --no-error-on-unmatched-pattern'
    );

    // 10. Check for circular dependencies
    await this.runCheck(
      'Circular Dependencies',
      'npx madge --circular src',
      true
    );

    // Print summary
    this.printSummary();
  }

  printSummary() {
    console.log(chalk.blue('\n📊 Security Audit Summary\n'));
    console.log('═'.repeat(40));

    // Passed checks
    if (this.results.passed.length > 0) {
      console.log(chalk.green(`\n✅ Passed (${this.results.passed.length}):`));
      this.results.passed.forEach(check => {
        console.log(chalk.green(`   • ${check}`));
      });
    }

    // Warnings
    if (this.results.warnings.length > 0) {
      console.log(chalk.yellow(`\n⚠️  Warnings (${this.results.warnings.length}):`));
      this.results.warnings.forEach(warning => {
        console.log(chalk.yellow(`   • ${warning.name}`));
      });
    }

    // Failed checks
    if (this.results.failed.length > 0) {
      console.log(chalk.red(`\n❌ Failed (${this.results.failed.length}):`));
      this.results.failed.forEach(failure => {
        console.log(chalk.red(`   • ${failure.name}`));
        if (failure.error) {
          console.log(chalk.gray(`     ${failure.error.substring(0, 100)}...`));
        }
      });
    }

    console.log('\n' + '═'.repeat(40));

    // Overall status
    const totalChecks = this.results.passed.length + this.results.failed.length + this.results.warnings.length;
    const score = Math.round((this.results.passed.length / totalChecks) * 100);

    if (this.results.failed.length === 0) {
      console.log(chalk.green.bold(`\n🎉 All security checks passed! Score: ${score}%`));
      process.exit(0);
    } else {
      console.log(chalk.red.bold(`\n⚠️  Security audit failed with ${this.results.failed.length} issues. Score: ${score}%`));
      console.log(chalk.yellow('\nPlease fix the issues above before proceeding.'));
      process.exit(1);
    }
  }
}

// Run the audit
const auditor = new SecurityAuditor();
auditor.runAudit().catch(error => {
  console.error(chalk.red('Fatal error during audit:'), error);
  process.exit(1);
});
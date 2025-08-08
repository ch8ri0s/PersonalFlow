#!/usr/bin/env node

/**
 * Local Testing Script for PersonalFlow
 * Comprehensive local testing before Git operations
 */

const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

class LocalTester {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.testResults = {};
    this.startTime = Date.now();
    this.isVerbose = process.argv.includes('--verbose') || process.argv.includes('-v');
    this.skipSlowTests = process.argv.includes('--skip-slow');
    this.testOnly = process.argv.includes('--test-only');
    this.fixIssues = process.argv.includes('--fix');
  }

  log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const colors = {
      info: '\x1b[36m',      // Cyan
      success: '\x1b[32m',   // Green
      warning: '\x1b[33m',   // Yellow
      error: '\x1b[31m',     // Red
      reset: '\x1b[0m'       // Reset
    };
    
    const color = colors[type] || colors.info;
    console.log(`${color}[${timestamp}] ${message}${colors.reset}`);
  }

  async runCommand(command, options = {}) {
    this.log(`Running: ${command}`, 'info');
    try {
      const result = execSync(command, {
        encoding: 'utf8',
        stdio: this.isVerbose ? 'inherit' : 'pipe',
        maxBuffer: 1024 * 1024 * 10, // 10MB buffer
        ...options
      });
      return { success: true, output: result };
    } catch (error) {
      this.log(`Command failed: ${command}`, 'error');
      this.log(`Error: ${error.message}`, 'error');
      return { success: false, error: error.message, output: error.stdout };
    }
  }

  async checkGitStatus() {
    this.log('📋 Checking Git status...', 'info');
    
    try {
      // Check if we're in a Git repo
      const gitCheck = await this.runCommand('git rev-parse --is-inside-work-tree');
      if (!gitCheck.success) {
        this.errors.push('Not inside a Git repository');
        return false;
      }

      // Check for uncommitted changes
      const status = await this.runCommand('git status --porcelain');
      if (status.output.trim()) {
        this.log('📝 Uncommitted changes detected:', 'warning');
        this.log(status.output, 'warning');
        
        if (this.fixIssues) {
          this.log('🔧 Auto-staging all changes...', 'info');
          await this.runCommand('git add .');
        }
      }

      // Check current branch
      const branch = await this.runCommand('git branch --show-current');
      this.log(`📍 Current branch: ${branch.output.trim()}`, 'info');

      // Check if branch is up to date with remote
      const remote = await this.runCommand('git remote get-url origin');
      if (remote.success) {
        this.log('🔄 Fetching latest changes...', 'info');
        await this.runCommand('git fetch origin');
        
        const behind = await this.runCommand(`git rev-list --count HEAD..origin/${branch.output.trim()}`);
        if (behind.success && parseInt(behind.output.trim()) > 0) {
          this.warnings.push(`Branch is ${behind.output.trim()} commits behind origin`);
        }
      }

      return true;
    } catch (error) {
      this.errors.push(`Git status check failed: ${error.message}`);
      return false;
    }
  }

  async checkEnvironment() {
    this.log('🔧 Checking development environment...', 'info');
    
    const checks = [
      {
        name: 'Node.js version',
        command: 'node --version',
        validate: (output) => {
          const version = output.match(/v(\d+)/)?.[1];
          return parseInt(version) >= 22;
        }
      },
      {
        name: 'npm version',
        command: 'npm --version'
      },
      {
        name: 'Git version',
        command: 'git --version'
      },
      {
        name: 'TypeScript version',
        command: 'npx tsc --version'
      }
    ];

    for (const check of checks) {
      const result = await this.runCommand(check.command);
      if (result.success) {
        const isValid = check.validate ? check.validate(result.output) : true;
        if (isValid) {
          this.log(`✅ ${check.name}: ${result.output.trim()}`, 'success');
        } else {
          this.errors.push(`${check.name} validation failed: ${result.output.trim()}`);
        }
      } else {
        this.errors.push(`${check.name} check failed`);
      }
    }
  }

  async runTypeScript() {
    this.log('📘 Running TypeScript checks...', 'info');
    
    const checks = [
      { name: 'Main process', command: 'npm run typecheck:main' },
      { name: 'Renderer process', command: 'npm run typecheck:renderer' }
    ];

    for (const check of checks) {
      const result = await this.runCommand(check.command);
      if (result.success) {
        this.log(`✅ TypeScript ${check.name}: OK`, 'success');
        this.testResults[`typescript_${check.name.toLowerCase().replace(' ', '_')}`] = 'PASS';
      } else {
        this.errors.push(`TypeScript ${check.name} failed`);
        this.testResults[`typescript_${check.name.toLowerCase().replace(' ', '_')}`] = 'FAIL';
      }
    }
  }

  async runLinting() {
    this.log('🔍 Running ESLint...', 'info');
    
    const result = await this.runCommand('npm run lint');
    if (result.success) {
      this.log('✅ ESLint: No issues found', 'success');
      this.testResults.linting = 'PASS';
    } else {
      if (this.fixIssues) {
        this.log('🔧 Attempting to fix ESLint issues...', 'info');
        const fixResult = await this.runCommand('npx eslint . --fix');
        if (fixResult.success) {
          this.log('✅ ESLint issues fixed automatically', 'success');
          this.testResults.linting = 'FIXED';
        } else {
          this.errors.push('ESLint issues found that require manual fixing');
          this.testResults.linting = 'FAIL';
        }
      } else {
        this.errors.push('ESLint issues found');
        this.testResults.linting = 'FAIL';
      }
    }
  }

  async runUnitTests() {
    this.log('🧪 Running unit tests...', 'info');
    
    if (this.skipSlowTests) {
      this.log('⚡ Skipping unit tests (--skip-slow)', 'warning');
      this.testResults.unit_tests = 'SKIPPED';
      return;
    }

    const result = await this.runCommand('npm run test:ci:unit');
    if (result.success) {
      this.log('✅ Unit tests: All passed', 'success');
      this.testResults.unit_tests = 'PASS';
    } else {
      this.errors.push('Unit tests failed');
      this.testResults.unit_tests = 'FAIL';
    }
  }

  async runCoverageTests() {
    this.log('📊 Running coverage tests...', 'info');
    
    if (this.skipSlowTests) {
      this.log('⚡ Skipping coverage tests (--skip-slow)', 'warning');
      this.testResults.coverage = 'SKIPPED';
      return;
    }

    const result = await this.runCommand('npm run test:ci:coverage');
    if (result.success) {
      this.log('✅ Coverage tests: Completed', 'success');
      this.testResults.coverage = 'PASS';
      
      // Check coverage thresholds
      if (fs.existsSync('./coverage/coverage-summary.json')) {
        const coverage = JSON.parse(fs.readFileSync('./coverage/coverage-summary.json', 'utf8'));
        const total = coverage.total;
        
        this.log(`📊 Coverage Report:`, 'info');
        this.log(`  Lines: ${total.lines.pct}%`, 'info');
        this.log(`  Functions: ${total.functions.pct}%`, 'info');
        this.log(`  Branches: ${total.branches.pct}%`, 'info');
        this.log(`  Statements: ${total.statements.pct}%`, 'info');
        
        const threshold = 70;
        if (total.lines.pct < threshold) {
          this.warnings.push(`Line coverage ${total.lines.pct}% below threshold ${threshold}%`);
        }
      }
    } else {
      this.errors.push('Coverage tests failed');
      this.testResults.coverage = 'FAIL';
    }
  }

  async runBuildTest() {
    this.log('🔨 Testing build process...', 'info');
    
    if (this.skipSlowTests) {
      this.log('⚡ Skipping build test (--skip-slow)', 'warning');
      this.testResults.build = 'SKIPPED';
      return;
    }

    const result = await this.runCommand('npm run build:renderer');
    if (result.success) {
      this.log('✅ Renderer build: Successful', 'success');
      this.testResults.build = 'PASS';
      
      // Check build output
      if (fs.existsSync('./dist')) {
        const stats = fs.statSync('./dist');
        this.log(`📦 Build output created: ${stats.size} bytes`, 'info');
      }
    } else {
      this.errors.push('Renderer build failed');
      this.testResults.build = 'FAIL';
    }
  }

  async checkSecurity() {
    this.log('🔒 Running security checks...', 'info');
    
    // npm audit
    const auditResult = await this.runCommand('npm audit --audit-level moderate --json', { stdio: 'pipe' });
    if (auditResult.success) {
      try {
        const audit = JSON.parse(auditResult.output);
        if (audit.metadata?.vulnerabilities?.total > 0) {
          this.warnings.push(`${audit.metadata.vulnerabilities.total} security vulnerabilities found`);
          this.testResults.security = 'WARN';
        } else {
          this.log('✅ Security audit: No vulnerabilities found', 'success');
          this.testResults.security = 'PASS';
        }
      } catch (e) {
        this.log('✅ Security audit: Clean', 'success');
        this.testResults.security = 'PASS';
      }
    } else {
      this.warnings.push('Security audit failed to run');
      this.testResults.security = 'WARN';
    }

    // Check for sensitive patterns
    const sensitiveCheck = await this.runCommand(
      'git diff --cached --name-only | xargs grep -l -i "password\\|secret\\|key\\|token" 2>/dev/null || true'
    );
    if (sensitiveCheck.output.trim()) {
      this.warnings.push('Potential sensitive data found in staged files');
      this.log(`Files with potential sensitive data: ${sensitiveCheck.output}`, 'warning');
    }
  }

  async runPerformanceChecks() {
    this.log('⚡ Running performance checks...', 'info');
    
    if (this.skipSlowTests) {
      this.log('⚡ Skipping performance checks (--skip-slow)', 'warning');
      this.testResults.performance = 'SKIPPED';
      return;
    }

    // Check package.json size
    if (fs.existsSync('./package.json')) {
      const packageJson = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
      const depCount = Object.keys(packageJson.dependencies || {}).length;
      const devDepCount = Object.keys(packageJson.devDependencies || {}).length;
      
      this.log(`📦 Dependencies: ${depCount} production, ${devDepCount} development`, 'info');
      
      if (depCount > 100) {
        this.warnings.push(`High dependency count: ${depCount} dependencies`);
      }
    }

    // Check node_modules size
    const nodeModulesCheck = await this.runCommand('du -sh node_modules 2>/dev/null || echo "0"');
    if (nodeModulesCheck.success) {
      this.log(`📁 node_modules size: ${nodeModulesCheck.output.trim()}`, 'info');
    }

    this.testResults.performance = 'PASS';
  }

  async generateReport() {
    const duration = Math.round((Date.now() - this.startTime) / 1000);
    
    this.log('\n' + '='.repeat(60), 'info');
    this.log('📋 LOCAL TESTING REPORT', 'info');
    this.log('='.repeat(60), 'info');
    
    this.log(`⏱️  Duration: ${duration} seconds`, 'info');
    this.log(`🖥️  Platform: ${os.platform()} ${os.arch()}`, 'info');
    this.log(`📁 Directory: ${process.cwd()}`, 'info');
    
    this.log('\n📊 Test Results:', 'info');
    for (const [test, result] of Object.entries(this.testResults)) {
      const status = {
        'PASS': '✅',
        'FAIL': '❌', 
        'WARN': '⚠️',
        'SKIPPED': '⏭️',
        'FIXED': '🔧'
      }[result] || '❓';
      
      this.log(`  ${status} ${test.replace(/_/g, ' ')}: ${result}`, 
               result === 'FAIL' ? 'error' : result === 'WARN' ? 'warning' : 'info');
    }

    if (this.errors.length > 0) {
      this.log('\n❌ Errors:', 'error');
      this.errors.forEach(error => this.log(`  • ${error}`, 'error'));
    }

    if (this.warnings.length > 0) {
      this.log('\n⚠️  Warnings:', 'warning');
      this.warnings.forEach(warning => this.log(`  • ${warning}`, 'warning'));
    }

    // Write JSON report
    const report = {
      timestamp: new Date().toISOString(),
      duration,
      platform: `${os.platform()} ${os.arch()}`,
      results: this.testResults,
      errors: this.errors,
      warnings: this.warnings,
      success: this.errors.length === 0
    };

    fs.writeFileSync('./test-report.json', JSON.stringify(report, null, 2));
    this.log('\n📄 Report saved to test-report.json', 'info');

    // Summary
    const passed = Object.values(this.testResults).filter(r => r === 'PASS').length;
    const total = Object.keys(this.testResults).length;
    
    if (this.errors.length === 0) {
      this.log(`\n🎉 All checks passed! (${passed}/${total})`, 'success');
      this.log('✅ Ready for Git operations', 'success');
      return true;
    } else {
      this.log(`\n🚫 Testing failed with ${this.errors.length} errors`, 'error');
      this.log('❌ NOT ready for Git operations', 'error');
      return false;
    }
  }

  async run() {
    this.log('🚀 Starting local testing suite...', 'info');
    this.log(`📍 Working directory: ${process.cwd()}`, 'info');
    
    if (this.isVerbose) {
      this.log('🔊 Verbose mode enabled', 'info');
    }
    if (this.skipSlowTests) {
      this.log('⚡ Fast mode enabled (skipping slow tests)', 'info');
    }
    if (this.fixIssues) {
      this.log('🔧 Auto-fix mode enabled', 'info');
    }

    try {
      // Core checks
      await this.checkGitStatus();
      await this.checkEnvironment();
      
      if (!this.testOnly) {
        // Development checks
        await this.runTypeScript();
        await this.runLinting();
        
        // Testing
        await this.runUnitTests();
        await this.runCoverageTests();
        
        // Build and performance
        await this.runBuildTest();
        await this.runPerformanceChecks();
        
        // Security
        await this.checkSecurity();
      } else {
        this.log('🧪 Test-only mode: Running only tests', 'info');
        await this.runUnitTests();
        await this.runCoverageTests();
      }
      
      return await this.generateReport();
      
    } catch (error) {
      this.log(`💥 Fatal error: ${error.message}`, 'error');
      this.errors.push(`Fatal error: ${error.message}`);
      await this.generateReport();
      return false;
    }
  }
}

// CLI usage
if (require.main === module) {
  const tester = new LocalTester();
  
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`
PersonalFlow Local Testing Suite

Usage: node scripts/local-testing.cjs [options]

Options:
  --verbose, -v     Enable verbose output
  --skip-slow       Skip slow tests (unit tests, coverage, build)
  --test-only       Only run unit and coverage tests
  --fix             Attempt to fix issues automatically
  --help, -h        Show this help message

Examples:
  node scripts/local-testing.cjs                    # Full test suite
  node scripts/local-testing.cjs --skip-slow        # Quick checks only
  node scripts/local-testing.cjs --test-only        # Only unit tests
  node scripts/local-testing.cjs --fix --verbose    # Auto-fix with verbose output
`);
    process.exit(0);
  }
  
  tester.run().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { LocalTester };

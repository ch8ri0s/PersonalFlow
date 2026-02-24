#!/usr/bin/env node

/**
 * Setup Git Hooks for PersonalFlow
 * Installs and configures Git hooks for development workflow
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

class GitHookSetup {
  constructor() {
    this.projectRoot = process.cwd();
    this.gitHooksDir = path.join(this.projectRoot, '.githooks');
    this.gitDir = path.join(this.projectRoot, '.git');
    this.gitHooksPath = path.join(this.gitDir, 'hooks');
  }

  log(message, type = 'info') {
    const colors = {
      info: '\x1b[36m',      // Cyan
      success: '\x1b[32m',   // Green
      warning: '\x1b[33m',   // Yellow
      error: '\x1b[31m',     // Red
      reset: '\x1b[0m'       // Reset
    };
    
    const color = colors[type] || colors.info;
    console.log(`${color}${message}${colors.reset}`);
  }

  checkPrerequisites() {
    this.log('🔍 Checking prerequisites...', 'info');
    
    // Check if we're in a Git repository
    if (!fs.existsSync(this.gitDir)) {
      this.log('❌ Not a Git repository', 'error');
      return false;
    }
    
    // Check if .githooks directory exists
    if (!fs.existsSync(this.gitHooksDir)) {
      this.log('❌ .githooks directory not found', 'error');
      return false;
    }
    
    // Check if Git hooks directory exists
    if (!fs.existsSync(this.gitHooksPath)) {
      this.log('📁 Creating Git hooks directory...', 'info');
      fs.mkdirSync(this.gitHooksPath, { recursive: true });
    }
    
    this.log('✅ Prerequisites check passed', 'success');
    return true;
  }

  installHook(hookName) {
    const sourcePath = path.join(this.gitHooksDir, hookName);
    const targetPath = path.join(this.gitHooksPath, hookName);
    
    if (!fs.existsSync(sourcePath)) {
      this.log(`⚠️  Hook source not found: ${hookName}`, 'warning');
      return false;
    }
    
    try {
      // Copy hook file
      fs.copyFileSync(sourcePath, targetPath);
      
      // Make executable (Unix-like systems)
      if (process.platform !== 'win32') {
        fs.chmodSync(targetPath, '755');
      }
      
      this.log(`✅ Installed hook: ${hookName}`, 'success');
      return true;
    } catch (error) {
      this.log(`❌ Failed to install hook ${hookName}: ${error.message}`, 'error');
      return false;
    }
  }

  setupGitConfig() {
    this.log('⚙️  Configuring Git settings...', 'info');
    
    try {
      // Configure Git to use our hooks directory
      execSync('git config core.hooksPath .githooks', { stdio: 'pipe' });
      this.log('✅ Git hooks path configured', 'success');
      
      // Set up other useful Git configurations for the project
      const configs = [
        ['push.default', 'simple'],
        ['pull.rebase', 'true'],
        ['branch.autosetuprebase', 'always'],
        ['core.autocrlf', process.platform === 'win32' ? 'true' : 'input']
      ];
      
      for (const [key, value] of configs) {
        try {
          execSync(`git config ${key} ${value}`, { stdio: 'pipe' });
          this.log(`✅ Set ${key} = ${value}`, 'success');
        } catch (error) {
          this.log(`⚠️  Could not set ${key}: ${error.message}`, 'warning');
        }
      }
      
      return true;
    } catch (error) {
      this.log(`❌ Git configuration failed: ${error.message}`, 'error');
      return false;
    }
  }

  createPackageScripts() {
    this.log('📝 Adding package.json scripts...', 'info');
    
    const packageJsonPath = path.join(this.projectRoot, 'package.json');
    
    if (!fs.existsSync(packageJsonPath)) {
      this.log('⚠️  package.json not found', 'warning');
      return false;
    }
    
    try {
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
      
      // Add our Git workflow scripts
      const newScripts = {
        'hooks:install': 'node scripts/setup-git-hooks.cjs',
        'hooks:uninstall': 'git config --unset core.hooksPath || true',
        'git:test': 'node scripts/local-testing.cjs',
        'git:test-fast': 'node scripts/local-testing.cjs --skip-slow',
        'git:commit': 'node scripts/git-workflow.cjs commit',
        'git:feature': 'node scripts/git-workflow.cjs feature',
        'git:hotfix': 'node scripts/git-workflow.cjs hotfix',
        'git:release': 'node scripts/git-workflow.cjs release'
      };
      
      // Merge with existing scripts
      packageJson.scripts = { ...packageJson.scripts, ...newScripts };
      
      // Write back to package.json
      fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
      
      this.log('✅ Package.json scripts added', 'success');
      return true;
    } catch (error) {
      this.log(`❌ Failed to update package.json: ${error.message}`, 'error');
      return false;
    }
  }

  createHookHelpers() {
    this.log('🛠️  Creating hook helper files...', 'info');
    
    // Create a script to run local tests
    const testRunnerPath = path.join(this.gitHooksDir, 'run-tests.sh');
    const testRunnerContent = `#!/bin/bash
# Quick test runner for Git hooks

set -e

echo "🧪 Running quick tests for Git hook..."

# Run TypeScript checks
echo "📘 TypeScript checks..."
npm run typecheck:main > /dev/null 2>&1
npm run typecheck:renderer > /dev/null 2>&1

# Run ESLint
echo "🔍 ESLint checks..."
npm run lint > /dev/null 2>&1

echo "✅ Quick tests passed!"
`;
    
    try {
      fs.writeFileSync(testRunnerPath, testRunnerContent);
      if (process.platform !== 'win32') {
        fs.chmodSync(testRunnerPath, '755');
      }
      this.log('✅ Test runner helper created', 'success');
    } catch (error) {
      this.log(`⚠️  Could not create test runner: ${error.message}`, 'warning');
    }
    
    // Create environment detection script
    const envDetectPath = path.join(this.gitHooksDir, 'detect-env.sh');
    const envDetectContent = `#!/bin/bash
# Environment detection for Git hooks

# Check if running in CI
if [ "$CI" = "true" ] || [ "$GITHUB_ACTIONS" = "true" ]; then
    echo "ci"
    exit 0
fi

# Check if running in development
if [ -f ".env.local" ] || [ -f "node_modules/.bin/electron" ]; then
    echo "development"
    exit 0
fi

echo "unknown"
`;
    
    try {
      fs.writeFileSync(envDetectPath, envDetectContent);
      if (process.platform !== 'win32') {
        fs.chmodSync(envDetectPath, '755');
      }
      this.log('✅ Environment detection helper created', 'success');
    } catch (error) {
      this.log(`⚠️  Could not create environment detector: ${error.message}`, 'warning');
    }
  }

  showUsageInstructions() {
    this.log('\n' + '='.repeat(60), 'info');
    this.log('📚 GIT HOOKS SETUP COMPLETE', 'success');
    this.log('='.repeat(60), 'info');
    
    this.log('\n🎯 Available Commands:', 'info');
    this.log('  npm run git:test           # Run full local testing suite', 'info');
    this.log('  npm run git:test-fast      # Run quick tests only', 'info');
    this.log('  npm run git:commit "msg"   # Quick commit with testing', 'info');
    this.log('  npm run git:feature name   # Create feature branch', 'info');
    this.log('  npm run git:hotfix name    # Create hotfix branch', 'info');
    this.log('  npm run git:release ver    # Create release', 'info');
    
    this.log('\n🔧 Direct Script Usage:', 'info');
    this.log('  node scripts/local-testing.cjs --verbose', 'info');
    this.log('  node scripts/git-workflow.cjs commit "Fix bug"', 'info');
    this.log('  node scripts/git-workflow.cjs feature contact-fix "Add validation"', 'info');
    
    this.log('\n⚡ Hook Behavior:', 'info');
    this.log('  • Pre-commit: TypeScript, ESLint, Prettier, Security checks', 'info');
    this.log('  • Auto-fixes: ESLint issues and Prettier formatting', 'info');
    this.log('  • Warnings: console.log, TODO comments, large files', 'info');
    this.log('  • Skip hooks: git commit --no-verify', 'info');
    this.log('  • Skip tests: SKIP_TESTS=true git commit', 'info');
    
    this.log('\n🛡️  Security Features:', 'info');
    this.log('  • Detects potential secrets in commits', 'info');
    this.log('  • Validates JSON files', 'info');
    this.log('  • Checks file sizes', 'info');
    this.log('  • Validates commit message length', 'info');
    
    this.log('\n💡 Tips:', 'info');
    this.log('  • Use "npm run git:test" before major commits', 'info');
    this.log('  • Hooks run automatically on git commit', 'info');
    this.log('  • Check test-report.json for detailed results', 'info');
    this.log('  • Use --dry-run flag to preview Git operations', 'info');
  }

  async run() {
    this.log('🚀 Setting up Git hooks for PersonalFlow...', 'info');
    
    if (!this.checkPrerequisites()) {
      return false;
    }
    
    // Install available hooks
    const hookFiles = fs.readdirSync(this.gitHooksDir)
      .filter(file => !file.includes('.') && !file.endsWith('.sh'));
    
    let installedCount = 0;
    for (const hookFile of hookFiles) {
      if (this.installHook(hookFile)) {
        installedCount++;
      }
    }
    
    this.log(`📋 Installed ${installedCount}/${hookFiles.length} hooks`, 'info');
    
    // Configure Git
    this.setupGitConfig();
    
    // Create package scripts
    this.createPackageScripts();
    
    // Create helper files
    this.createHookHelpers();
    
    // Show usage instructions
    this.showUsageInstructions();
    
    return true;
  }
}

// CLI usage
if (require.main === module) {
  const setup = new GitHookSetup();
  
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`
PersonalFlow Git Hooks Setup

Usage: node scripts/setup-git-hooks.cjs [options]

Options:
  --help, -h        Show this help message

This script will:
  • Install Git hooks from .githooks/ directory
  • Configure Git to use the hooks
  • Add npm scripts for Git workflow
  • Create helper files for hooks
`);
    process.exit(0);
  }
  
  setup.run().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { GitHookSetup };

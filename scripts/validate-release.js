#!/usr/bin/env node

/**
 * Release Validation Script
 * Validates that the project is ready for release
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(title, 'cyan');
  console.log('='.repeat(60) + '\n');
}

function logSuccess(message) {
  log(`✅ ${message}`, 'green');
}

function logError(message) {
  log(`❌ ${message}`, 'red');
}

function logWarning(message) {
  log(`⚠️  ${message}`, 'yellow');
}

function logInfo(message) {
  log(`ℹ️  ${message}`, 'blue');
}

// Validation functions
const validations = {
  /**
   * Check package.json version
   */
  checkPackageVersion: () => {
    logSection('Package Version Validation');

    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const version = packageJson.version;

    if (!version) {
      logError('No version found in package.json');
      return false;
    }

    const versionPattern = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
    if (!versionPattern.test(version)) {
      logError(`Invalid version format: ${version}`);
      logInfo('Expected format: MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-prerelease');
      return false;
    }

    logSuccess(`Package version: ${version}`);
    return true;
  },

  /**
   * Check for uncommitted changes
   */
  checkGitStatus: () => {
    logSection('Git Status Check');

    try {
      const status = execSync('git status --porcelain', { encoding: 'utf8' });

      if (status.trim()) {
        logWarning('Uncommitted changes detected:');
        console.log(status);
        logInfo('Consider committing changes before release');
        return true; // Warning, not error
      }

      logSuccess('Working directory clean');
      return true;
    } catch (error) {
      logError('Failed to check git status');
      return false;
    }
  },

  /**
   * Verify dependencies are installed
   */
  checkDependencies: () => {
    logSection('Dependencies Check');

    if (!fs.existsSync('node_modules')) {
      logError('node_modules not found. Run npm install');
      return false;
    }

    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const requiredDeps = [
      'electron',
      'electron-builder',
      'electron-updater',
      'react',
      'better-sqlite3'
    ];

    const missing = requiredDeps.filter(
      (dep) => !packageJson.dependencies[dep] && !packageJson.devDependencies[dep]
    );

    if (missing.length > 0) {
      logError(`Missing required dependencies: ${missing.join(', ')}`);
      return false;
    }

    logSuccess('All required dependencies present');
    return true;
  },

  /**
   * Check for required files
   */
  checkRequiredFiles: () => {
    logSection('Required Files Check');

    const requiredFiles = [
      'package.json',
      'electron-builder.yml',
      'src/electron/main.ts',
      'src/electron/preload.ts',
      'assets/icon.icns',
      'assets/icon.png',
      'assets/entitlements.plist'
    ];

    const missing = requiredFiles.filter((file) => !fs.existsSync(file));

    if (missing.length > 0) {
      logError('Missing required files:');
      missing.forEach((file) => logError(`  - ${file}`));
      return false;
    }

    logSuccess('All required files present');
    return true;
  },

  /**
   * Validate build configuration
   */
  checkBuildConfig: () => {
    logSection('Build Configuration Check');

    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const buildConfig = packageJson.build;

    if (!buildConfig) {
      logError('No build configuration found in package.json');
      return false;
    }

    // Check required build fields
    const requiredFields = ['appId', 'productName'];
    const missing = requiredFields.filter((field) => !buildConfig[field]);

    if (missing.length > 0) {
      logError(`Missing required build fields: ${missing.join(', ')}`);
      return false;
    }

    // Check platform configs
    if (!buildConfig.mac && !buildConfig.win && !buildConfig.linux) {
      logError('No platform build configurations found');
      return false;
    }

    // Check macOS notarization config
    if (buildConfig.mac) {
      if (!buildConfig.mac.entitlements || !buildConfig.mac.entitlementsInherit) {
        logWarning('macOS entitlements not configured');
      }
      if (!buildConfig.mac.hardenedRuntime) {
        logWarning('macOS hardened runtime not enabled');
      }
    }

    logSuccess('Build configuration valid');
    return true;
  },

  /**
   * Check environment variables for code signing
   */
  checkCodeSigningEnv: () => {
    logSection('Code Signing Environment Check');

    const macOSSecrets = ['APPLE_ID', 'APPLE_TEAM_ID', 'MACOS_CERTIFICATE'];
    const windowsSecrets = ['WINDOWS_CERTIFICATE_P12', 'WINDOWS_CERTIFICATE_PASSWORD'];

    let allPresent = true;

    logInfo('Checking macOS code signing secrets:');
    macOSSecrets.forEach((secret) => {
      if (process.env[secret]) {
        logSuccess(`  ${secret} configured`);
      } else {
        logWarning(`  ${secret} not set (required for macOS signing)`);
      }
    });

    logInfo('\nChecking Windows code signing secrets:');
    windowsSecrets.forEach((secret) => {
      if (process.env[secret]) {
        logSuccess(`  ${secret} configured`);
      } else {
        logWarning(`  ${secret} not set (required for Windows signing)`);
      }
    });

    logInfo('\nNote: Secrets are typically set in CI/CD environment');
    return true; // Don't fail on missing secrets in local environment
  },

  /**
   * Validate CHANGELOG
   */
  checkChangelog: () => {
    logSection('CHANGELOG Check');

    if (!fs.existsSync('CHANGELOG.md')) {
      logWarning('CHANGELOG.md not found');
      logInfo('Consider maintaining a CHANGELOG for release notes');
      return true; // Warning, not error
    }

    const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const version = packageJson.version;

    if (!changelog.includes(version)) {
      logWarning(`Version ${version} not found in CHANGELOG.md`);
      logInfo('Consider updating CHANGELOG before release');
      return true; // Warning, not error
    }

    logSuccess('CHANGELOG up to date');
    return true;
  },

  /**
   * Check for security vulnerabilities
   */
  checkSecurity: () => {
    logSection('Security Audit');

    try {
      logInfo('Running npm audit...');
      execSync('npm audit --audit-level=moderate', { stdio: 'inherit' });
      logSuccess('No moderate or higher vulnerabilities found');
      return true;
    } catch (error) {
      logWarning('Security vulnerabilities detected');
      logInfo('Run "npm audit fix" to address vulnerabilities');
      return true; // Warning, not error for release
    }
  },

  /**
   * Validate release notes
   */
  checkReleaseNotes: () => {
    logSection('Release Notes Check');

    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const version = packageJson.version;
    const releaseNotesPath = `releases/v${version}.md`;

    if (!fs.existsSync(releaseNotesPath)) {
      logWarning(`Release notes not found: ${releaseNotesPath}`);
      logInfo('GitHub Actions will generate release notes from commits');
      return true; // Warning, not error
    }

    logSuccess('Release notes found');
    return true;
  }
};

// Run all validations
async function runValidations() {
  log('\n🚀 PersonalFlow CRM Release Validation', 'cyan');
  log('='.repeat(60) + '\n', 'cyan');

  const results = [];

  for (const [name, validation] of Object.entries(validations)) {
    try {
      const result = await validation();
      results.push({ name, success: result });
    } catch (error) {
      logError(`Validation ${name} failed with error: ${error.message}`);
      results.push({ name, success: false });
    }
  }

  // Summary
  logSection('Validation Summary');

  const passed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;
  const total = results.length;

  if (failed === 0) {
    logSuccess(`All ${total} validations passed ✨`);
    logInfo('\n✅ Release is ready to proceed!\n');
    process.exit(0);
  } else {
    logError(`${failed} of ${total} validations failed`);
    logInfo(`${passed} validations passed\n`);

    log('Failed validations:', 'red');
    results
      .filter((r) => !r.success)
      .forEach((r) => {
        logError(`  - ${r.name}`);
      });

    logInfo('\n❌ Please fix the issues before proceeding with release\n');
    process.exit(1);
  }
}

// Run validations
runValidations().catch((error) => {
  logError(`Validation script failed: ${error.message}`);
  process.exit(1);
});
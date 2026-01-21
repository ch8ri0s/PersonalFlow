#!/usr/bin/env node

/**
 * Validate package.json changes
 * Ensures critical fields are not accidentally broken
 */

const fs = require('fs');
const path = require('path');

const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  reset: '\x1b[0m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function validatePackageJson(filePath) {
  let hasErrors = false;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const pkg = JSON.parse(content);

    // Check 1: Required fields
    const requiredFields = ['name', 'version', 'description', 'main', 'scripts'];
    requiredFields.forEach((field) => {
      if (!pkg[field]) {
        log(`❌ Missing required field: ${field}`, 'red');
        hasErrors = true;
      }
    });

    // Check 2: Version format
    if (pkg.version && !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(pkg.version)) {
      log(`❌ Invalid version format: ${pkg.version}`, 'red');
      log('   Expected: MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-prerelease', 'yellow');
      hasErrors = true;
    }

    // Check 3: Critical scripts
    const criticalScripts = ['dev', 'build', 'test', 'typecheck'];
    criticalScripts.forEach((script) => {
      if (!pkg.scripts?.[script]) {
        log(`⚠️  Warning: Missing critical script: ${script}`, 'yellow');
      }
    });

    // Check 4: Electron-builder config
    if (pkg.build) {
      if (!pkg.build.appId) {
        log(`❌ Missing build.appId`, 'red');
        hasErrors = true;
      }
      if (!pkg.build.mac && !pkg.build.win) {
        log(`⚠️  Warning: No platform build configs (mac/win)`, 'yellow');
      }
    }

    // Check 5: Critical dependencies
    const criticalDeps = ['electron', 'react', 'better-sqlite3'];
    criticalDeps.forEach((dep) => {
      const hasDep =
        pkg.dependencies?.[dep] || pkg.devDependencies?.[dep];
      if (!hasDep) {
        log(`⚠️  Warning: Missing critical dependency: ${dep}`, 'yellow');
      }
    });

    // Check 6: Lint-staged config
    if (!pkg['lint-staged']) {
      log(`⚠️  Warning: lint-staged config missing`, 'yellow');
    }

    // Success
    if (!hasErrors) {
      log('✅ package.json validation passed', 'green');
    }

    return !hasErrors;
  } catch (error) {
    if (error instanceof SyntaxError) {
      log(`❌ Invalid JSON syntax in package.json`, 'red');
      log(`   ${error.message}`, 'red');
    } else {
      log(`❌ Error validating package.json: ${error.message}`, 'red');
    }
    return false;
  }
}

// Main execution
const args = process.argv.slice(2);

if (args.length === 0) {
  log('❌ No package.json file provided', 'red');
  process.exit(1);
}

const packageJsonPath = args[0];

if (!fs.existsSync(packageJsonPath)) {
  log(`❌ File not found: ${packageJsonPath}`, 'red');
  process.exit(1);
}

const isValid = validatePackageJson(packageJsonPath);
process.exit(isValid ? 0 : 1);
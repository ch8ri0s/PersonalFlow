#!/usr/bin/env node

/**
 * PersonalFlow CRM - Environment Validation Script
 * Validates that required secrets are present and properly configured
 */

const fs = require('fs');
const path = require('path');

const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  RESET: '\x1b[0m',
  BOLD: '\x1b[1m'
};

function log(color, message) {
  console.log(`${color}${message}${COLORS.RESET}`);
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const env = {};
  
  content.split('\n').forEach(line => {
    line = line.trim();
    if (line && !line.startsWith('#')) {
      const [key, ...valueParts] = line.split('=');
      if (key && valueParts.length > 0) {
        env[key] = valueParts.join('=').replace(/^"(.*)"$/, '$1');
      }
    }
  });
  
  return env;
}

function validateEnvironment() {
  const isDev = process.env.NODE_ENV === 'development';
  const envFile = isDev ? '.env.development.local' : '.env.production.local';
  
  log(COLORS.BLUE + COLORS.BOLD, `\n🔍 PersonalFlow Environment Validation`);
  log(COLORS.BLUE, `Environment: ${isDev ? 'Development' : 'Production'}`);
  log(COLORS.BLUE, `Checking: ${envFile}\n`);

  const env = loadEnvFile(envFile);
  
  if (!env) {
    log(COLORS.RED, `❌ Environment file ${envFile} not found!`);
    log(COLORS.YELLOW, `💡 Run: ./scripts/setup-dev-env.sh to create it`);
    return false;
  }

  const requiredSecrets = [
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'POSTHOG_API_KEY',
    'POSTHOG_PROJECT_ID',
  ];

  const productionSecrets = [
    'APPLE_ID',
    'APPLE_APP_SPECIFIC_PASSWORD',
    'APPLE_TEAM_ID',
    'SENTRY_URL'
  ];

  const optionalSecrets = [
    'OPIK_API_KEY',
    'OPIK_WORKSPACE'
  ];

  let hasErrors = false;
  let hasWarnings = false;

  // Check required secrets
  log(COLORS.BOLD, 'Required Secrets:');
  requiredSecrets.forEach(key => {
    if (!env[key] || env[key].includes('your-') || env[key].includes('example')) {
      log(COLORS.RED, `  ❌ ${key} - Missing or using placeholder value`);
      hasErrors = true;
    } else {
      log(COLORS.GREEN, `  ✅ ${key} - Configured`);
    }
  });

  // Check production-specific secrets (only for production)
  if (!isDev) {
    log(COLORS.BOLD, '\nProduction Secrets:');
    productionSecrets.forEach(key => {
      if (!env[key] || env[key].includes('your-') || env[key].includes('example')) {
        log(COLORS.RED, `  ❌ ${key} - Missing or using placeholder value`);
        hasErrors = true;
      } else {
        log(COLORS.GREEN, `  ✅ ${key} - Configured`);
      }
    });
  }

  // Check optional secrets
  log(COLORS.BOLD, '\nOptional Secrets:');
  optionalSecrets.forEach(key => {
    if (!env[key] || env[key].includes('your-') || env[key].includes('example')) {
      log(COLORS.YELLOW, `  ⚠️  ${key} - Using placeholder (some features may be disabled)`);
      hasWarnings = true;
    } else {
      log(COLORS.GREEN, `  ✅ ${key} - Configured`);
    }
  });

  // Security checks
  log(COLORS.BOLD, '\nSecurity Checks:');
  
  // Check if production secrets are in development
  if (isDev) {
    productionSecrets.forEach(key => {
      if (env[key] && !env[key].includes('your-') && !env[key].includes('example')) {
        log(COLORS.RED, `  ❌ ${key} - Production secret found in development environment!`);
        hasErrors = true;
      }
    });
  }

  // Check if files are properly ignored by git
  try {
    const { execSync } = require('child_process');
    execSync(`git check-ignore ${envFile}`, { stdio: 'ignore' });
    log(COLORS.GREEN, `  ✅ ${envFile} is properly ignored by git`);
  } catch (error) {
    log(COLORS.RED, `  ❌ ${envFile} is NOT ignored by git - SECURITY RISK!`);
    hasErrors = true;
  }

  // Summary
  log(COLORS.BOLD, '\n📊 Validation Summary:');
  if (hasErrors) {
    log(COLORS.RED, '❌ Environment validation FAILED - Please fix the errors above');
    return false;
  } else if (hasWarnings) {
    log(COLORS.YELLOW, '⚠️  Environment validation passed with warnings');
    log(COLORS.BLUE, '💡 Consider configuring optional services for full functionality');
    return true;
  } else {
    log(COLORS.GREEN, '✅ Environment validation PASSED - All secrets properly configured');
    return true;
  }
}

// Run validation
if (require.main === module) {
  const isValid = validateEnvironment();
  process.exit(isValid ? 0 : 1);
}

module.exports = { validateEnvironment };
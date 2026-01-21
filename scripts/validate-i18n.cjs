#!/usr/bin/env node

/**
 * i18n Translation Validation Script
 *
 * This script validates that all translation files have complete and consistent keys.
 * It checks for:
 * - Missing translations in any language
 * - Extra keys that don't exist in the base language (English)
 * - Structural consistency across all language files
 *
 * Usage:
 *   node scripts/validate-i18n.js
 *
 * Exit codes:
 *   0 - All translations are complete and valid
 *   1 - Translation errors found
 */

const fs = require('fs');
const path = require('path');

// Configuration
const LOCALES_DIR = path.join(__dirname, '../src/renderer/src/i18n/locales');
const BASE_LANGUAGE = 'en';

// ANSI color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

/**
 * Recursively extract all keys from a nested object
 * @param {Object} obj - Translation object
 * @param {string} prefix - Key prefix for nested objects
 * @returns {string[]} Array of dot-notation keys
 */
function getAllKeys(obj, prefix = '') {
  let keys = [];

  for (const key in obj) {
    if (!obj.hasOwnProperty(key)) continue;

    const fullKey = prefix ? `${prefix}.${key}` : key;

    if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
      // Recursively get keys from nested objects
      keys = keys.concat(getAllKeys(obj[key], fullKey));
    } else {
      // Leaf node - add the key
      keys.push(fullKey);
    }
  }

  return keys;
}

/**
 * Load and parse a JSON translation file
 * @param {string} language - Language code (e.g., 'en', 'fr')
 * @returns {Object|null} Parsed JSON object or null if file doesn't exist
 */
function loadTranslationFile(language) {
  const filePath = path.join(LOCALES_DIR, `${language}.json`);

  if (!fs.existsSync(filePath)) {
    console.error(`${colors.red}✗${colors.reset} Translation file not found: ${filePath}`);
    return null;
  }

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content);
  } catch (error) {
    console.error(`${colors.red}✗${colors.reset} Error parsing ${language}.json: ${error.message}`);
    return null;
  }
}

/**
 * Get all available language codes from the locales directory
 * @returns {string[]} Array of language codes
 */
function getAvailableLanguages() {
  if (!fs.existsSync(LOCALES_DIR)) {
    console.error(`${colors.red}✗${colors.reset} Locales directory not found: ${LOCALES_DIR}`);
    return [];
  }

  return fs.readdirSync(LOCALES_DIR)
    .filter(file => file.endsWith('.json'))
    .map(file => file.replace('.json', ''));
}

/**
 * Main validation logic
 */
function validateTranslations() {
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.cyan}   i18n Translation Validation${colors.reset}`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);

  // Get all available languages
  const languages = getAvailableLanguages();

  if (languages.length === 0) {
    console.error(`${colors.red}✗ No translation files found${colors.reset}\n`);
    return false;
  }

  console.log(`${colors.blue}ℹ${colors.reset} Found languages: ${languages.join(', ')}\n`);

  // Load base language (English)
  const baseTranslations = loadTranslationFile(BASE_LANGUAGE);
  if (!baseTranslations) {
    return false;
  }

  const baseKeys = new Set(getAllKeys(baseTranslations));
  console.log(`${colors.blue}ℹ${colors.reset} Base language (${BASE_LANGUAGE}) has ${baseKeys.size} keys\n`);

  let hasErrors = false;

  // Validate each language against the base language
  for (const lang of languages) {
    if (lang === BASE_LANGUAGE) continue; // Skip base language

    console.log(`${colors.yellow}▸${colors.reset} Validating ${lang}.json...`);

    const translations = loadTranslationFile(lang);
    if (!translations) {
      hasErrors = true;
      continue;
    }

    const langKeys = new Set(getAllKeys(translations));

    // Find missing keys (in base but not in current language)
    const missingKeys = [...baseKeys].filter(key => !langKeys.has(key));

    // Find extra keys (in current language but not in base)
    const extraKeys = [...langKeys].filter(key => !baseKeys.has(key));

    if (missingKeys.length === 0 && extraKeys.length === 0) {
      console.log(`  ${colors.green}✓${colors.reset} Complete (${langKeys.size} keys)\n`);
    } else {
      hasErrors = true;

      if (missingKeys.length > 0) {
        console.log(`  ${colors.red}✗ Missing ${missingKeys.length} translation(s):${colors.reset}`);
        missingKeys.forEach(key => {
          console.log(`    ${colors.red}−${colors.reset} ${key}`);
        });
      }

      if (extraKeys.length > 0) {
        console.log(`  ${colors.yellow}⚠ Extra ${extraKeys.length} key(s) not in base language:${colors.reset}`);
        extraKeys.forEach(key => {
          console.log(`    ${colors.yellow}+${colors.reset} ${key}`);
        });
      }

      console.log('');
    }
  }

  // Print summary
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);

  if (hasErrors) {
    console.log(`${colors.red}✗ Translation validation FAILED${colors.reset}`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return false;
  } else {
    console.log(`${colors.green}✓ All translations are complete and valid!${colors.reset}`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return true;
  }
}

// Run validation
const success = validateTranslations();
process.exit(success ? 0 : 1);

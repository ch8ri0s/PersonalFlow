#!/usr/bin/env node

/**
 * i18n Translation Validation Script
 *
 * This script validates that all translation files have complete and consistent keys.
 * It checks for:
 * - Missing translations in any language
 * - Extra keys that don't exist in the base language (English)
 * - Structural consistency across all language files
 * - Keys used in source code (via t(), tSettings(), etc.) that are missing from JSON
 *
 * Usage:
 *   node scripts/validate-i18n.js
 *   node scripts/validate-i18n.js --scan-source   (also scan source for used keys)
 *
 * Exit codes:
 *   0 - All translations are complete and valid
 *   1 - Translation errors found
 */

const fs = require('fs');
const path = require('path');

// Configuration
const LOCALES_DIR = path.join(__dirname, '../src/renderer/src/i18n/locales');
const SOURCE_DIR = path.join(__dirname, '../src/renderer/src');
const BASE_LANGUAGE = 'en';

// Namespace prefix map: function name → JSON key prefix
const NAMESPACE_PREFIXES = {
  tSettings: 'settings',
  tCommon: 'common',
  tNavigation: 'navigation',
  tDashboard: 'dashboard',
  tContacts: 'contacts',
  tCompanies: 'companies',
  tForms: 'forms',
  tMessages: 'messages',
  tTooltips: 'tooltips',
  tTheme: 'theme',
};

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
 * Check if a full key exists in the translation object.
 * Handles two storage patterns:
 *   1. Flat dot-notation keys: { "foo.bar.baz": "value" }  (legacy pattern in en.json)
 *   2. Nested objects:         { "foo": { "bar": { "baz": "value" } } }
 * Also checks all prefixes for flat keys so t('settings.privacy.commitments.title')
 * matches the flat key "settings.privacy.commitments.title" stored under "settings".
 */
function keyExistsInTranslation(translations, fullKey) {
  // Strategy 1: walk the tree using dot-split parts (handles nested objects)
  const parts = fullKey.split('.');
  let current = translations;
  let nestedOk = true;
  for (const part of parts) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      nestedOk = false;
      break;
    }
    current = current[part];
  }
  if (nestedOk) return true;

  // Strategy 2: for keys like "settings.privacy.commitments.title",
  // the JSON may store them as flat strings within a namespace object.
  // Try all splits: namespace = parts[0], remainder = rest joined.
  // e.g. top-level "settings" object might contain key "privacy.commitments.title"
  for (let i = 1; i < parts.length; i++) {
    const nsPath = parts.slice(0, i);
    const remainder = parts.slice(i).join('.');

    // Walk to the namespace object
    let nsObj = translations;
    let nsOk = true;
    for (const p of nsPath) {
      if (typeof nsObj !== 'object' || nsObj === null || !(p in nsObj)) {
        nsOk = false;
        break;
      }
      nsObj = nsObj[p];
    }
    if (!nsOk) continue;

    // Check if the remainder exists as a flat key in that namespace object
    if (typeof nsObj === 'object' && nsObj !== null && remainder in nsObj) {
      return true;
    }
  }

  return false;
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
 * Recursively collect all .ts/.tsx files under a directory.
 */
function collectSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip node_modules and test setup dirs
      if (entry.name === 'node_modules' || entry.name === '__snapshots__') continue;
      results.push(...collectSourceFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Scan source files and extract all statically-used i18n keys.
 * Handles:
 *   tSettings('items.theme.title')         → settings.items.theme.title
 *   t('settings.items.theme.title')        → settings.items.theme.title
 *   tCommon('save')                        → common.save
 *
 * Dynamic keys (template literals, variables) are skipped with a warning.
 *
 * @returns {{ key: string, file: string, line: number }[]}
 */
function scanSourceForUsedKeys() {
  const usedKeys = [];
  const sourceFiles = collectSourceFiles(SOURCE_DIR);

  // Build a regex that matches any known namespace function OR the raw t() call
  const namespaceFns = Object.keys(NAMESPACE_PREFIXES).join('|');
  // Matches: tSettings('foo.bar'), tCommon("foo"), t('foo.bar'), t("foo.bar")
  const keyPattern = new RegExp(
    `(?:(?<ns>${namespaceFns})\\(\\s*['"\`](?<nsKey>[^'"\`]+)['"\`])|(?:\\bt\\(\\s*['"\`](?<tKey>[^'"\`]+)['"\`])`,
    'g'
  );

  for (const filePath of sourceFiles) {
    const relPath = path.relative(path.join(__dirname, '..'), filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n');

    let match;
    keyPattern.lastIndex = 0;

    while ((match = keyPattern.exec(content)) !== null) {
      const lineNumber = content.substring(0, match.index).split('\n').length;

      if (match.groups.ns && match.groups.nsKey) {
        const prefix = NAMESPACE_PREFIXES[match.groups.ns];
        const rawKey = match.groups.nsKey;
        // Skip dynamic keys (containing ${...})
        if (rawKey.includes('${')) continue;
        usedKeys.push({ key: `${prefix}.${rawKey}`, file: relPath, line: lineNumber });
      } else if (match.groups.tKey) {
        const rawKey = match.groups.tKey;
        if (rawKey.includes('${')) continue;
        usedKeys.push({ key: rawKey, file: relPath, line: lineNumber });
      }
    }
  }

  return usedKeys;
}

/**
 * Main validation logic
 */
function validateTranslations() {
  const scanSource = process.argv.includes('--scan-source');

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

  // Source code scan: detect keys used in code but missing from en.json
  // Only runs with --scan-source flag (opt-in, not part of commit hook)
  if (scanSource) {
    console.log(`${colors.yellow}▸${colors.reset} Scanning source code for used keys...`);
    const usedKeys = scanSourceForUsedKeys();
    const missingFromBase = [];
    const seen = new Set();

    for (const { key, file, line } of usedKeys) {
      if (seen.has(key)) continue;
      seen.add(key);

      if (!keyExistsInTranslation(baseTranslations, key)) {
        missingFromBase.push({ key, file, line });
      }
    }

    if (missingFromBase.length === 0) {
      console.log(`  ${colors.green}✓${colors.reset} All source-code keys exist in ${BASE_LANGUAGE}.json (${seen.size} unique keys found)\n`);
    } else {
      hasErrors = true;
      console.log(`  ${colors.red}✗ ${missingFromBase.length} key(s) used in source but missing from ${BASE_LANGUAGE}.json:${colors.reset}`);
      missingFromBase.forEach(({ key, file, line }) => {
        console.log(`    ${colors.red}−${colors.reset} ${key}  ${colors.yellow}(${file}:${line})${colors.reset}`);
      });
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

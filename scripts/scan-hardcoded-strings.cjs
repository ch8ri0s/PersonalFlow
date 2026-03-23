#!/usr/bin/env node

/**
 * Hardcoded String Scanner
 *
 * Scans .tsx files for hardcoded user-facing strings that should use i18n.
 * Detects strings that are NOT using the useTranslation() hook.
 *
 * Epic 3 Retrospective Action Item #4 (CRITICAL)
 *
 * Usage:
 *   npm run scan:hardcoded-strings
 *
 * Exit codes:
 *   0 - No hardcoded strings found
 *   1 - Hardcoded strings detected
 */

const fs = require('fs');
const path = require('path');
const { glob } = require('glob');

// ANSI colors
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

// Directories to scan
const SRC_DIR = path.join(__dirname, '../src/renderer/src');

// Patterns to ignore (not user-facing)
const IGNORE_PATTERNS = [
  /^(className|style|data-testid|aria-.*|id|name|type|role|key)=/,  // HTML attributes
  /console\.(log|warn|error)/,  // Console output
  /\.test\.(tsx?|jsx?)$/,  // Test files
  /\/\/ |\/\*/,  // Comments
  /import .* from/,  // Import statements
  /export /,  // Export statements
  /^\w+:/,  // Object keys like "foo: 'bar'"
];

// Common false positives (technical strings, not user-facing)
const ALLOWED_STRINGS = new Set([
  'true', 'false', 'null', 'undefined',
  'en', 'fr', 'es', 'de',  // Language codes
  'px', 'rem', 'em', '%',  // CSS units
  'button', 'submit', 'text', 'email', 'password',  // HTML types
  'light', 'dark', 'auto',  // Theme values
  'sm', 'md', 'lg', 'xl',  // Size variants
  'start', 'end', 'center',  // Alignment
  '',  // Empty strings
]);

/**
 * Extract string literals from JSX content
 */
function extractStringLiterals(content, filePath) {
  const violations = [];

  // Pattern 1: JSX text content between tags
  // Example: <div>Hardcoded text</div>
  const jsxTextPattern = />([^<>{}\n]+)</g;
  let match;

  while ((match = jsxTextPattern.exec(content)) !== null) {
    const text = match[1].trim();

    // Skip if empty, whitespace, or just punctuation
    if (!text || /^[\s\.,;:\-!?()]+$/.test(text)) continue;

    // Skip if it's a variable reference {foo}
    if (text.startsWith('{') && text.endsWith('}')) continue;

    // Skip allowed strings
    if (ALLOWED_STRINGS.has(text)) continue;

    // Skip if it's camelCase (likely a variable name)
    if (/^[a-z]+[A-Z]/.test(text)) continue;

    const lineNum = content.substring(0, match.index).split('\n').length;

    violations.push({
      file: filePath,
      line: lineNum,
      text: text,
      type: 'JSX content'
    });
  }

  // Pattern 2: String literals in attributes
  // Example: placeholder="Hardcoded placeholder"
  const attrPattern = /(\w+)=["']([^"']+)["']/g;

  while ((match = attrPattern.exec(content)) !== null) {
    const attrName = match[1];
    const attrValue = match[2];

    // Skip HTML/React attributes
    if (IGNORE_PATTERNS.some(pattern => pattern.test(match[0]))) continue;

    // Skip allowed strings
    if (ALLOWED_STRINGS.has(attrValue)) continue;

    // Skip if it's clearly a path or URL
    if (attrValue.includes('/') || attrValue.includes('.')) continue;

    // Focus on user-facing attributes
    const userFacingAttrs = ['placeholder', 'title', 'alt', 'label'];
    if (!userFacingAttrs.includes(attrName)) continue;

    const lineNum = content.substring(0, match.index).split('\n').length;

    violations.push({
      file: filePath,
      line: lineNum,
      text: attrValue,
      type: `${attrName} attribute`
    });
  }

  return violations;
}

/**
 * Scan directory for hardcoded strings
 */
async function scanHardcodedStrings() {
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.cyan}   Hardcoded String Scanner${colors.reset}`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);

  // Find all .tsx files
  const files = await glob(`${SRC_DIR}/**/*.tsx`, {
    ignore: ['**/*.test.tsx', '**/*.spec.tsx', '**/node_modules/**']
  });

  console.log(`${colors.cyan}ℹ${colors.reset} Scanning ${files.length} .tsx files...\n`);

  let totalViolations = 0;
  const fileViolations = new Map();

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const violations = extractStringLiterals(content, file);

    if (violations.length > 0) {
      const relPath = path.relative(process.cwd(), file);
      fileViolations.set(relPath, violations);
      totalViolations += violations.length;
    }
  }

  // Report findings
  if (fileViolations.size > 0) {
    console.log(`${colors.red}✗ Found ${totalViolations} potential hardcoded string(s) in ${fileViolations.size} file(s):${colors.reset}\n`);

    for (const [file, violations] of fileViolations) {
      console.log(`  ${colors.yellow}${file}${colors.reset}`);
      for (const v of violations) {
        console.log(`    Line ${v.line}: "${v.text}" (${v.type})`);
      }
      console.log('');
    }
  }

  // Summary
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);

  if (totalViolations > 0) {
    console.log(`${colors.red}✗ Hardcoded string scan FAILED${colors.reset}`);
    console.log(`${colors.yellow}ℹ${colors.reset} Use useTranslation() hook and translation keys instead`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return false;
  } else {
    console.log(`${colors.green}✓ No hardcoded strings detected!${colors.reset}`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return true;
  }
}

// Run scanner
scanHardcodedStrings().then(success => {
  process.exit(success ? 0 : 1);
}).catch(err => {
  console.error(`${colors.red}Error:${colors.reset}`, err);
  process.exit(1);
});

#!/usr/bin/env node

/**
 * Component Size Checker
 * Prevents components from exceeding size limits
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const LIMITS = {
  MAX_LINES: 500,
  MAX_FUNCTION_LINES: 100,
  MAX_JSX_DEPTH: 6,
  MAX_PROPS: 10,
};

// Function-size ratchet. The 500-line FILE limit is enforced outright, but the
// 100-line FUNCTION limit has ~50 pre-existing violations (median 180, max 556)
// -- this codebase's hooks are simply built that way. Rather than block every PR
// on a renderer-wide refactor, the existing set is frozen in a baseline: CI fails
// on a NEW over-limit function or on a baselined one GROWING, never on the
// legacy set standing still. Burn the baseline down; it may only shrink.
const BASELINE_PATH = path.join(__dirname, '../.component-size-baseline.json');

/**
 * Load the ratchet baseline. Fails CLOSED: a missing or unparseable baseline is
 * an error, never an implicit "everything passes" -- a gate that silently
 * degrades to a no-op is how this limit drifted unenforced in the first place.
 */
function loadBaseline() {
  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(
      `${COLORS.RED}Missing baseline: ${path.relative(process.cwd(), BASELINE_PATH)}${COLORS.RESET}`
    );
    console.error('Regenerate it with: npm run check:components -- --update-baseline');
    process.exit(1);
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf-8'));
    return parsed.functionSize || {};
  } catch (error) {
    console.error(
      `${COLORS.RED}Unreadable baseline ${path.relative(process.cwd(), BASELINE_PATH)}: ${error.message}${COLORS.RESET}`
    );
    process.exit(1);
  }
}

function writeBaseline(functionSize) {
  const payload = {
    _comment:
      'Ratchet baseline for check:components function-size violations. Entries may '
      + 'only shrink or disappear -- never grow, never gain new files. Regenerate '
      + 'after reducing a function with: npm run check:components -- --update-baseline',
    _limit: LIMITS.MAX_FUNCTION_LINES,
    functionSize,
  };
  fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(payload, null, 2)}\n`);
}

const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  RESET: '\x1b[0m',
  BOLD: '\x1b[1m'
};

function findComponents(dir) {
  const components = [];
  
  function walk(currentDir) {
    const files = fs.readdirSync(currentDir);
    
    for (const file of files) {
      const filePath = path.join(currentDir, file);
      const stat = fs.statSync(filePath);
      
      if (stat.isDirectory() && !file.startsWith('.') && file !== 'node_modules' &&
          !file.includes('dist') && !file.includes('build') && !file.includes('coverage') &&
          !file.includes('__stories__') && !file.includes('stories')) {
        walk(filePath);
      } else if (file.match(/\.(tsx|ts|jsx|js)$/) && 
                 !file.includes('.test.') && 
                 !file.includes('.spec.') &&
                 !file.includes('.d.ts') &&
                 !filePath.includes('dist') &&
                 !filePath.includes('build') &&
                 !filePath.includes('coverage')) {
        components.push(filePath);
      }
    }
  }
  
  walk(dir);
  return components;
}

/**
 * Blank lines and comments are not code. Applied to BOTH the file and function
 * counters so the two limits measure the same thing -- counting comments toward
 * function size penalised documenting a function, which is the opposite of what
 * this gate is for.
 */
function isCodeLine(line) {
  const trimmed = line.trim();
  return (
    trimmed.length > 0 &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/*') &&
    !trimmed.startsWith('*')
  );
}

function analyzeFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  
  // Count non-empty, non-comment lines
  const codeLines = lines.filter(isCodeLine);
  
  // Analyze functions
  const functions = analyzeFunctions(content);
  
  // Analyze JSX depth (simplified)
  const maxJsxDepth = analyzeJsxDepth(content);
  
  return {
    totalLines: lines.length,
    codeLines: codeLines.length,
    functions,
    maxJsxDepth,
    isComponent: isReactComponent(content),
  };
}

function analyzeFunctions(content) {
  const functionRegex = /(?:function\s+\w+|const\s+\w+\s*=.*?(?:=>|\bfunction\b))/g;
  const functions = [];
  const lines = content.split('\n');
  
  let match;
  while ((match = functionRegex.exec(content)) !== null) {
    const startIndex = match.index;
    const lineStart = content.substring(0, startIndex).split('\n').length;
    
    // Simple heuristic: count lines until matching brace
    let braceCount = 0;
    let lineEnd = lineStart;
    let started = false;
    
    for (let i = lineStart - 1; i < lines.length; i++) {
      const line = lines[i];
      
      for (const char of line) {
        if (char === '{') {
          braceCount++;
          started = true;
        } else if (char === '}') {
          braceCount--;
        }
      }
      
      if (started && braceCount === 0) {
        lineEnd = i + 1;
        break;
      }
    }
    
    // Group 1 is the `function NAME` branch, group 2 the `const NAME =` branch.
    // Reading only group 1 reported every arrow function assigned to a const as
    // 'anonymous', which is most of this codebase's hooks.
    const nameMatch = match[0].match(/(?:function\s+(\w+)|const\s+(\w+))/);

    functions.push({
      name: nameMatch?.[1] || nameMatch?.[2] || 'anonymous',
      lines: lines.slice(lineStart - 1, lineEnd).filter(isCodeLine).length,
    });
  }
  
  return functions;
}

function analyzeJsxDepth(content) {
  // Simple JSX depth analysis
  const jsxRegex = /<[A-Z][A-Za-z0-9]*|<[a-z][a-z0-9-]*/g;
  const lines = content.split('\n');
  let maxDepth = 0;
  
  for (const line of lines) {
    let depth = 0;
    const matches = line.match(/</g) || [];
    const closingMatches = line.match(/\//g) || [];
    depth = matches.length - closingMatches.length;
    maxDepth = Math.max(maxDepth, depth);
  }
  
  return maxDepth;
}

function isReactComponent(content) {
  return content.includes('import React') || 
         content.includes('from \'react\'') ||
         content.includes('from "react"') ||
         content.includes('export') && (content.includes('FC<') || content.includes('React.'));
}

function checkComponentSizes(updateBaseline = false) {
  console.log(`${COLORS.BOLD}${COLORS.BLUE}🔍 Component Size Analysis${COLORS.RESET}\n`);
  
  const srcDir = path.join(__dirname, '../src');
  const components = findComponents(srcDir);
  
  let violations = [];
  let warnings = [];
  let analyzed = 0;
  const currentFunctionSizes = {};
  
  for (const filePath of components) {
    const analysis = analyzeFile(filePath);
    const relativePath = path.relative(process.cwd(), filePath);
    
    if (!analysis.isComponent) continue;
    analyzed++;
    
    // Check file size
    if (analysis.codeLines > LIMITS.MAX_LINES) {
      violations.push({
        file: relativePath,
        type: 'FILE_SIZE',
        current: analysis.codeLines,
        limit: LIMITS.MAX_LINES,
        severity: 'error'
      });
    } else if (analysis.codeLines > LIMITS.MAX_LINES * 0.8) {
      warnings.push({
        file: relativePath,
        type: 'FILE_SIZE',
        current: analysis.codeLines,
        limit: LIMITS.MAX_LINES,
        severity: 'warning'
      });
    }
    
    // Check function sizes -- collected per file, then reconciled against the
    // ratchet baseline below rather than failing outright.
    const overLimit = analysis.functions
      .filter((func) => func.lines > LIMITS.MAX_FUNCTION_LINES)
      .map((func) => ({ name: func.name, lines: func.lines }))
      .sort((a, b) => b.lines - a.lines);

    if (overLimit.length > 0) {
      currentFunctionSizes[relativePath] = overLimit;
    }
    
    // Check JSX depth
    if (analysis.maxJsxDepth > LIMITS.MAX_JSX_DEPTH) {
      violations.push({
        file: relativePath,
        type: 'JSX_DEPTH',
        current: analysis.maxJsxDepth,
        limit: LIMITS.MAX_JSX_DEPTH,
        severity: 'error'
      });
    }
  }
  
  // --- Function-size ratchet -------------------------------------------------
  if (updateBaseline) {
    writeBaseline(currentFunctionSizes);
    const total = Object.values(currentFunctionSizes).reduce(
      (sum, entries) => sum + entries.length,
      0
    );
    console.log(
      `${COLORS.GREEN}Baseline written: ${total} function-size entries across `
      + `${Object.keys(currentFunctionSizes).length} files.${COLORS.RESET}`
    );
    return;
  }

  const baseline = loadBaseline();
  const tightenable = [];

  for (const [file, entries] of Object.entries(currentFunctionSizes)) {
    const allowed = baseline[file] || [];

    // More over-limit functions in this file than the baseline permits.
    if (entries.length > allowed.length) {
      for (const entry of entries.slice(allowed.length)) {
        violations.push({
          file,
          type: 'FUNCTION_SIZE',
          current: entry.lines,
          limit: LIMITS.MAX_FUNCTION_LINES,
          details: `Function: ${entry.name} (new over-limit function -- not in baseline)`,
          severity: 'error',
        });
      }
    }

    // Compared position-by-position on the descending size lists, so shrinking
    // one function in a file cannot mask another one growing.
    for (let i = 0; i < Math.min(entries.length, allowed.length); i++) {
      if (entries[i].lines > allowed[i].lines) {
        violations.push({
          file,
          type: 'FUNCTION_SIZE',
          current: entries[i].lines,
          limit: allowed[i].lines,
          details: `Function: ${entries[i].name} grew past its baseline of ${allowed[i].lines} lines`,
          severity: 'error',
        });
      }
    }
  }

  // Improvements -- the baseline may only shrink, so surface when it is stale.
  for (const [file, allowed] of Object.entries(baseline)) {
    const entries = currentFunctionSizes[file] || [];
    if (entries.length < allowed.length) {
      tightenable.push(`${file} (${allowed.length} -> ${entries.length} over-limit functions)`);
      continue;
    }
    for (let i = 0; i < allowed.length; i++) {
      if (entries[i] && entries[i].lines < allowed[i].lines) {
        tightenable.push(`${file} :: ${entries[i].name} (${allowed[i].lines} -> ${entries[i].lines})`);
      }
    }
  }

  // Report results
  console.log(`📊 Analyzed ${analyzed} components\n`);

  if (tightenable.length > 0) {
    console.log(
      `${COLORS.GREEN}📉 Baseline can be tightened (${tightenable.length}):${COLORS.RESET}`
    );
    for (const item of tightenable.slice(0, 20)) {
      console.log(`  ${COLORS.GREEN}▼${COLORS.RESET} ${item}`);
    }
    if (tightenable.length > 20) {
      console.log(`  ... and ${tightenable.length - 20} more`);
    }
    console.log('  Run: npm run check:components -- --update-baseline\n');
  }
  
  if (warnings.length > 0) {
    console.log(`${COLORS.YELLOW}⚠️  Warnings (${warnings.length}):${COLORS.RESET}`);
    for (const warning of warnings) {
      console.log(`  ${COLORS.YELLOW}▶${COLORS.RESET} ${warning.file}`);
      console.log(`    ${warning.type}: ${warning.current}/${warning.limit} lines`);
    }
    console.log();
  }
  
  if (violations.length > 0) {
    console.log(`${COLORS.RED}❌ Violations (${violations.length}):${COLORS.RESET}`);
    for (const violation of violations) {
      console.log(`  ${COLORS.RED}▶${COLORS.RESET} ${violation.file}`);
      console.log(`    ${violation.type}: ${violation.current}/${violation.limit}`);
      if (violation.details) console.log(`    ${violation.details}`);
    }
    console.log();
    
    console.log(`${COLORS.RED}${COLORS.BOLD}Build failed: Component size violations detected${COLORS.RESET}`);
    process.exit(1);
  } else {
    console.log(`${COLORS.GREEN}✅ All components are within size limits!${COLORS.RESET}`);
  }
}

// CLI support
if (require.main === module) {
  checkComponentSizes(process.argv.includes('--update-baseline'));
}

module.exports = { checkComponentSizes, analyzeFile };
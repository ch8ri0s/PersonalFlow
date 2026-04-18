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

function analyzeFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  
  // Count non-empty, non-comment lines
  const codeLines = lines.filter(line => {
    const trimmed = line.trim();
    return trimmed.length > 0 && 
           !trimmed.startsWith('//') && 
           !trimmed.startsWith('/*') &&
           !trimmed.startsWith('*');
  });
  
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
    
    functions.push({
      name: match[0].match(/(?:function\s+(\w+)|const\s+(\w+))/)?.[1] || 'anonymous',
      lines: lineEnd - lineStart + 1,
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

function checkComponentSizes() {
  console.log(`${COLORS.BOLD}${COLORS.BLUE}🔍 Component Size Analysis${COLORS.RESET}\n`);
  
  const srcDir = path.join(__dirname, '../src');
  const components = findComponents(srcDir);
  
  let violations = [];
  let warnings = [];
  let analyzed = 0;
  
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
    
    // Check function sizes
    for (const func of analysis.functions) {
      if (func.lines > LIMITS.MAX_FUNCTION_LINES) {
        violations.push({
          file: relativePath,
          type: 'FUNCTION_SIZE',
          current: func.lines,
          limit: LIMITS.MAX_FUNCTION_LINES,
          details: `Function: ${func.name}`,
          severity: 'error'
        });
      }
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
  
  // Report results
  console.log(`📊 Analyzed ${analyzed} components\n`);
  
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
  checkComponentSizes();
}

module.exports = { checkComponentSizes, analyzeFile };
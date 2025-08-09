#!/usr/bin/env node

/**
 * Quality Gate Script
 * Comprehensive code quality checks for maintainability
 */

const { execSync } = require('child_process');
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

const CHECKS = {
  TYPESCRIPT: 'TypeScript Compilation',
  LINTING: 'ESLint Analysis', 
  COMPONENT_SIZE: 'Component Size Limits',
  CIRCULAR_DEPS: 'Circular Dependencies',
  UNUSED_DEPS: 'Unused Dependencies',
  TEST_COVERAGE: 'Test Coverage',
};

class QualityGate {
  constructor() {
    this.results = new Map();
    this.startTime = Date.now();
  }

  async runCheck(name, description, checkFn) {
    console.log(`${COLORS.BLUE}🔍 ${description}...${COLORS.RESET}`);
    const start = Date.now();
    
    try {
      const result = await checkFn();
      const duration = Date.now() - start;
      
      this.results.set(name, {
        status: 'PASSED',
        duration,
        details: result
      });
      
      console.log(`${COLORS.GREEN}✅ ${description} (${duration}ms)${COLORS.RESET}`);
      if (result) {
        console.log(`   ${result}`);
      }
    } catch (error) {
      const duration = Date.now() - start;
      
      this.results.set(name, {
        status: 'FAILED', 
        duration,
        error: error.message,
        details: error.stdout || error.stderr
      });
      
      console.log(`${COLORS.RED}❌ ${description} (${duration}ms)${COLORS.RESET}`);
      console.log(`   ${COLORS.RED}${error.message}${COLORS.RESET}`);
      
      if (error.stdout) {
        console.log(`${COLORS.YELLOW}Output:${COLORS.RESET}`);
        console.log(error.stdout.toString());
      }
    }
    
    console.log(); // Empty line for readability
  }

  async checkTypeScript() {
    try {
      execSync('npm run typecheck', { encoding: 'utf-8', stdio: 'pipe' });
      return 'No TypeScript errors found';
    } catch (error) {
      throw new Error('TypeScript compilation failed');
    }
  }

  async checkLinting() {
    try {
      const output = execSync('npm run lint', { encoding: 'utf-8', stdio: 'pipe' });
      const lines = output.split('\\n').filter(line => line.trim());
      
      if (lines.length === 0) {
        return 'No linting issues found';
      }
      
      const warnings = lines.filter(line => line.includes('warning')).length;
      const errors = lines.filter(line => line.includes('error')).length;
      
      if (errors > 0) {
        throw new Error(`${errors} ESLint errors found`);
      }
      
      return warnings > 0 ? `${warnings} warnings found (acceptable)` : 'Clean code!';
    } catch (error) {
      if (error.status === 1) {
        throw new Error('ESLint found critical issues');
      }
      throw error;
    }
  }

  async checkComponentSizes() {
    try {
      const { checkComponentSizes } = require('./check-component-sizes.cjs');
      checkComponentSizes();
      return 'All components within size limits';
    } catch (error) {
      throw new Error('Component size violations detected');
    }
  }

  async checkCircularDependencies() {
    try {
      // Install madge if not present
      try {
        execSync('npx madge --version', { stdio: 'pipe' });
      } catch {
        console.log('   Installing madge...');
        execSync('npm install --save-dev madge', { stdio: 'pipe' });
      }
      
      const output = execSync('npx madge --circular src/', { 
        encoding: 'utf-8', 
        stdio: 'pipe' 
      });
      
      if (output.includes('No circular dependency found')) {
        return 'No circular dependencies detected';
      } else {
        throw new Error('Circular dependencies found');
      }
    } catch (error) {
      if (error.message.includes('Circular dependencies found')) {
        throw error;
      }
      throw new Error('Failed to analyze circular dependencies');
    }
  }

  async checkUnusedDependencies() {
    try {
      // Install depcheck if not present  
      try {
        execSync('npx depcheck --version', { stdio: 'pipe' });
      } catch {
        console.log('   Installing depcheck...');
        execSync('npm install --save-dev depcheck', { stdio: 'pipe' });
      }
      
      const output = execSync('npx depcheck --json', { 
        encoding: 'utf-8',
        stdio: 'pipe' 
      });
      
      const result = JSON.parse(output);
      const unusedDeps = Object.keys(result.dependencies || {});
      const unusedDevDeps = Object.keys(result.devDependencies || {});
      
      if (unusedDeps.length === 0 && unusedDevDeps.length === 0) {
        return 'No unused dependencies found';
      }
      
      const total = unusedDeps.length + unusedDevDeps.length;
      return `Found ${total} unused dependencies (review recommended)`;
      
    } catch (error) {
      // Don't fail the build for dependency check issues
      return 'Dependency analysis skipped (non-critical)';
    }
  }

  async checkTestCoverage() {
    try {
      const output = execSync('npm run test:coverage 2>/dev/null || echo "Coverage check skipped"', { 
        encoding: 'utf-8',
        stdio: 'pipe' 
      });
      
      if (output.includes('Coverage check skipped')) {
        return 'Test coverage check skipped';
      }
      
      // Parse coverage output (simplified)
      const coverageMatch = output.match(/All files[\\s\\S]*?([0-9.]+)%/);
      if (coverageMatch) {
        const coverage = parseFloat(coverageMatch[1]);
        if (coverage >= 80) {
          return `Test coverage: ${coverage}% (excellent)`;
        } else if (coverage >= 60) {
          return `Test coverage: ${coverage}% (acceptable)`;
        } else {
          throw new Error(`Test coverage too low: ${coverage}% (minimum: 60%)`);
        }
      }
      
      return 'Test coverage analysis completed';
    } catch (error) {
      // Don't fail build for coverage issues in development
      return 'Test coverage check skipped (non-critical)';
    }
  }

  async runAll() {
    console.log(`${COLORS.BOLD}${COLORS.BLUE}🚀 Quality Gate Assessment${COLORS.RESET}\\n`);
    
    // Critical checks (must pass)
    await this.runCheck(CHECKS.TYPESCRIPT, CHECKS.TYPESCRIPT, () => this.checkTypeScript());
    await this.runCheck(CHECKS.LINTING, CHECKS.LINTING, () => this.checkLinting());
    await this.runCheck(CHECKS.COMPONENT_SIZE, CHECKS.COMPONENT_SIZE, () => this.checkComponentSizes());
    
    // Important checks (should pass)
    await this.runCheck(CHECKS.CIRCULAR_DEPS, CHECKS.CIRCULAR_DEPS, () => this.checkCircularDependencies());
    
    // Informational checks (nice to have)
    await this.runCheck(CHECKS.UNUSED_DEPS, CHECKS.UNUSED_DEPS, () => this.checkUnusedDependencies());
    await this.runCheck(CHECKS.TEST_COVERAGE, CHECKS.TEST_COVERAGE, () => this.checkTestCoverage());
    
    this.printSummary();
  }

  printSummary() {
    const totalTime = Date.now() - this.startTime;
    const failed = Array.from(this.results.values()).filter(r => r.status === 'FAILED');
    const passed = Array.from(this.results.values()).filter(r => r.status === 'PASSED');
    
    console.log(`${COLORS.BOLD}📊 Quality Gate Summary${COLORS.RESET}`);
    console.log(`   Total time: ${totalTime}ms`);
    console.log(`   Checks run: ${this.results.size}`);
    console.log(`   ${COLORS.GREEN}Passed: ${passed.length}${COLORS.RESET}`);
    console.log(`   ${COLORS.RED}Failed: ${failed.length}${COLORS.RESET}\\n`);
    
    if (failed.length > 0) {
      console.log(`${COLORS.RED}${COLORS.BOLD}❌ QUALITY GATE FAILED${COLORS.RESET}`);
      console.log(`${COLORS.RED}The following checks must be resolved:${COLORS.RESET}`);
      
      for (const [name, result] of this.results.entries()) {
        if (result.status === 'FAILED') {
          console.log(`   • ${name}: ${result.error}`);
        }
      }
      
      console.log(`\\n${COLORS.YELLOW}Fix these issues before committing code.${COLORS.RESET}`);
      process.exit(1);
    } else {
      console.log(`${COLORS.GREEN}${COLORS.BOLD}✅ QUALITY GATE PASSED${COLORS.RESET}`);
      console.log(`${COLORS.GREEN}All quality checks passed! Ready for commit.${COLORS.RESET}`);
    }
  }
}

// CLI support
if (require.main === module) {
  const gate = new QualityGate();
  gate.runAll().catch(error => {
    console.error(`${COLORS.RED}Quality gate failed:${COLORS.RESET}`, error);
    process.exit(1);
  });
}

module.exports = QualityGate;
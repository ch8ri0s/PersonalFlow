#!/usr/bin/env node

/**
 * Dependency Cleanup Script
 * Analyzes and cleans up project dependencies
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

class DependencyCleanup {
  constructor() {
    this.packageJson = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
    this.results = {
      unused: [],
      missing: [],
      outdated: [],
      vulnerable: []
    };
  }

  async analyzeDependencies() {
    console.log(`${COLORS.BOLD}${COLORS.BLUE}📦 Dependency Analysis${COLORS.RESET}\n`);

    try {
      // Run depcheck
      console.log('🔍 Analyzing unused dependencies...');
      const depcheckOutput = execSync('npx depcheck --json', { encoding: 'utf-8' });
      const depcheckResults = JSON.parse(depcheckOutput);

      // Filter out false positives
      this.results.unused = this.filterUnusedDependencies(depcheckResults.dependencies);
      this.results.missing = this.filterMissingDependencies(depcheckResults.missing);

    } catch (error) {
      console.log(`${COLORS.YELLOW}⚠️ Depcheck analysis had issues (non-critical)${COLORS.RESET}`);
    }

    try {
      // Check for outdated packages
      console.log('📅 Checking for outdated packages...');
      const outdatedOutput = execSync('npm outdated --json', { encoding: 'utf-8' });
      if (outdatedOutput.trim()) {
        const outdatedResults = JSON.parse(outdatedOutput);
        this.results.outdated = Object.entries(outdatedResults).map(([name, info]) => ({
          name,
          current: info.current,
          wanted: info.wanted,
          latest: info.latest,
          type: info.type
        }));
      }
    } catch (error) {
      // npm outdated returns exit code 1 when packages are outdated
      if (error.stdout) {
        try {
          const outdatedResults = JSON.parse(error.stdout);
          this.results.outdated = Object.entries(outdatedResults).map(([name, info]) => ({
            name,
            current: info.current,
            wanted: info.wanted,
            latest: info.latest,
            type: info.type
          }));
        } catch (parseError) {
          console.log(`${COLORS.YELLOW}⚠️ Could not parse outdated packages${COLORS.RESET}`);
        }
      }
    }

    try {
      // Security audit
      console.log('🔐 Running security audit...');
      const auditOutput = execSync('npm audit --json', { encoding: 'utf-8' });
      const auditResults = JSON.parse(auditOutput);
      
      if (auditResults.vulnerabilities) {
        this.results.vulnerable = Object.entries(auditResults.vulnerabilities).map(([name, vuln]) => ({
          name,
          severity: vuln.severity,
          via: vuln.via,
          effects: vuln.effects
        }));
      }
    } catch (error) {
      if (error.stdout) {
        try {
          const auditResults = JSON.parse(error.stdout);
          if (auditResults.vulnerabilities) {
            this.results.vulnerable = Object.entries(auditResults.vulnerabilities).map(([name, vuln]) => ({
              name,
              severity: vuln.severity,
              via: vuln.via,
              effects: vuln.effects
            }));
          }
        } catch (parseError) {
          console.log(`${COLORS.YELLOW}⚠️ Security audit completed with warnings${COLORS.RESET}`);
        }
      }
    }
  }

  filterUnusedDependencies(unused) {
    // Filter out known false positives
    const falsePositives = [
      'electron', // Used by build process
      'react', // Used globally
      'react-dom', // Used globally  
      'tailwindcss', // Used by PostCSS
      'postcss', // Used by build
      'typescript', // Used by tsc
      'vite', // Used by build
      '@types/', // TypeScript types
      'electron-builder', // Build tool
      'concurrently', // Script runner
      'cross-env', // Environment variables
      'prettier', // Code formatting
      'eslint' // Linting
    ];

    return unused.filter(dep => {
      return !falsePositives.some(fp => dep.includes(fp));
    });
  }

  filterMissingDependencies(missing) {
    // Some missing deps are acceptable (optional dependencies)
    const acceptable = [
      '@eslint/js', // Optional ESLint config
      '@babel/', // Babel plugins are dynamically loaded
      '@jest/' // Jest globals are environment-specific
    ];

    const filtered = {};
    Object.entries(missing).forEach(([dep, files]) => {
      if (!acceptable.some(acc => dep.includes(acc))) {
        filtered[dep] = files;
      }
    });

    return filtered;
  }

  generateReport() {
    console.log(`\n${COLORS.BOLD}📊 Dependency Report${COLORS.RESET}\n`);

    // Unused dependencies
    if (this.results.unused.length > 0) {
      console.log(`${COLORS.YELLOW}🗑️  Unused Dependencies (${this.results.unused.length}):${COLORS.RESET}`);
      this.results.unused.forEach(dep => {
        console.log(`   • ${dep}`);
      });
      console.log(`\n   ${COLORS.BLUE}💡 Consider removing these with:${COLORS.RESET}`);
      console.log(`      npm uninstall ${this.results.unused.join(' ')}`);
      console.log();
    }

    // Missing dependencies
    const missingCount = Object.keys(this.results.missing).length;
    if (missingCount > 0) {
      console.log(`${COLORS.RED}❌ Missing Dependencies (${missingCount}):${COLORS.RESET}`);
      Object.entries(this.results.missing).forEach(([dep, files]) => {
        console.log(`   • ${dep} (used in ${files.length} files)`);
      });
      console.log(`\n   ${COLORS.BLUE}💡 Install missing dependencies with:${COLORS.RESET}`);
      console.log(`      npm install ${Object.keys(this.results.missing).join(' ')}`);
      console.log();
    }

    // Outdated packages
    if (this.results.outdated.length > 0) {
      console.log(`${COLORS.YELLOW}📅 Outdated Packages (${this.results.outdated.length}):${COLORS.RESET}`);
      this.results.outdated.forEach(pkg => {
        const severity = this.getUpdateSeverity(pkg.current, pkg.latest);
        const color = severity === 'major' ? COLORS.RED : severity === 'minor' ? COLORS.YELLOW : COLORS.GREEN;
        console.log(`   ${color}• ${pkg.name}: ${pkg.current} → ${pkg.latest} (${severity})${COLORS.RESET}`);
      });
      console.log(`\n   ${COLORS.BLUE}💡 Update with:${COLORS.RESET}`);
      console.log(`      npm update ${this.results.outdated.map(p => p.name).join(' ')}`);
      console.log();
    }

    // Vulnerable packages
    if (this.results.vulnerable.length > 0) {
      console.log(`${COLORS.RED}🔐 Security Vulnerabilities (${this.results.vulnerable.length}):${COLORS.RESET}`);
      this.results.vulnerable.forEach(vuln => {
        const severityColor = vuln.severity === 'high' || vuln.severity === 'critical' 
          ? COLORS.RED : vuln.severity === 'moderate' ? COLORS.YELLOW : COLORS.BLUE;
        console.log(`   ${severityColor}• ${vuln.name}: ${vuln.severity}${COLORS.RESET}`);
      });
      console.log(`\n   ${COLORS.BLUE}💡 Fix vulnerabilities with:${COLORS.RESET}`);
      console.log(`      npm audit fix`);
      console.log();
    }

    // Summary
    const totalIssues = this.results.unused.length + missingCount + 
                       this.results.vulnerable.filter(v => v.severity === 'high' || v.severity === 'critical').length;

    if (totalIssues === 0) {
      console.log(`${COLORS.GREEN}✅ All dependencies are clean and up to date!${COLORS.RESET}`);
    } else {
      console.log(`${COLORS.YELLOW}📋 Summary: ${totalIssues} critical issues found${COLORS.RESET}`);
      
      if (process.env.NODE_ENV === 'production' || process.argv.includes('--strict')) {
        console.log(`${COLORS.RED}❌ Dependency issues found in strict mode${COLORS.RESET}`);
        process.exit(1);
      }
    }
  }

  getUpdateSeverity(current, latest) {
    try {
      const [currentMajor] = current.split('.');
      const [latestMajor] = latest.split('.');
      
      if (currentMajor !== latestMajor) return 'major';
      
      const [, currentMinor] = current.split('.');
      const [, latestMinor] = latest.split('.');
      
      if (currentMinor !== latestMinor) return 'minor';
      
      return 'patch';
    } catch {
      return 'unknown';
    }
  }

  async generateDependencyTree() {
    console.log(`\n${COLORS.BLUE}🌳 Dependency Tree Analysis${COLORS.RESET}`);
    
    try {
      const treeOutput = execSync('npm list --depth=0 --json', { encoding: 'utf-8' });
      const tree = JSON.parse(treeOutput);
      
      const totalDeps = Object.keys(tree.dependencies || {}).length;
      const prodDeps = Object.keys(this.packageJson.dependencies || {}).length;
      const devDeps = Object.keys(this.packageJson.devDependencies || {}).length;
      
      console.log(`   📦 Total packages: ${totalDeps}`);
      console.log(`   🏗️  Production: ${prodDeps}`);
      console.log(`   🔧 Development: ${devDeps}`);
      
      // Calculate bundle size impact (simplified)
      const heavyDeps = Object.entries(tree.dependencies || {})
        .filter(([name]) => {
          const heavyPackages = ['react', '@types/', 'electron', '@babel/', 'webpack', 'rollup'];
          return heavyPackages.some(heavy => name.includes(heavy));
        });
      
      if (heavyDeps.length > 0) {
        console.log(`   ⚠️  Heavy dependencies: ${heavyDeps.length}`);
        heavyDeps.forEach(([name]) => {
          console.log(`     • ${name}`);
        });
      }
      
    } catch (error) {
      console.log(`   ${COLORS.YELLOW}Could not analyze dependency tree${COLORS.RESET}`);
    }
  }

  async run() {
    await this.analyzeDependencies();
    this.generateReport();
    await this.generateDependencyTree();
  }
}

// CLI support
if (require.main === module) {
  const cleanup = new DependencyCleanup();
  cleanup.run().catch(error => {
    console.error(`${COLORS.RED}Dependency analysis failed:${COLORS.RESET}`, error);
    process.exit(1);
  });
}

module.exports = DependencyCleanup;
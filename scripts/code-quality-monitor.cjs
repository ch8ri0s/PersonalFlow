#!/usr/bin/env node

/**
 * Code Quality Monitoring Dashboard
 * Provides comprehensive code quality metrics and trends
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  MAGENTA: '\x1b[35m',
  CYAN: '\x1b[36m',
  RESET: '\x1b[0m',
  BOLD: '\x1b[1m',
  DIM: '\x1b[2m'
};

const THRESHOLDS = {
  TEST_COVERAGE: 80,
  MAX_COMPLEXITY: 10,
  MAX_COMPONENT_SIZE: 500,
  MAX_TECH_DEBT_RATIO: 20,
  MIN_MAINTAINABILITY_INDEX: 70
};

class CodeQualityMonitor {
  constructor() {
    this.metrics = {
      codebase: {},
      components: {},
      tests: {},
      dependencies: {},
      security: {},
      performance: {},
      trends: {}
    };
    this.outputDir = path.join(process.cwd(), 'quality-reports');
    this.ensureOutputDirectory();
  }

  ensureOutputDirectory() {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  async generateMetrics() {
    console.log(`${COLORS.BOLD}${COLORS.BLUE}📊 Code Quality Analysis${COLORS.RESET}\n`);

    await this.analyzeCodebase();
    await this.analyzeComponents();
    await this.analyzeTests();
    await this.analyzeDependencies();
    await this.analyzeSecurity();
    await this.analyzePerformance();
    await this.generateTrendAnalysis();
  }

  async analyzeCodebase() {
    console.log('🔍 Analyzing codebase metrics...');

    try {
      // Lines of code analysis
      const srcFiles = execSync('find src -name "*.ts" -o -name "*.tsx" | wc -l', { encoding: 'utf-8' });
      const totalLines = execSync('find src -name "*.ts" -o -name "*.tsx" -exec wc -l {} + | tail -1', { encoding: 'utf-8' });
      
      // TypeScript errors
      let tsErrors = 0;
      try {
        execSync('npm run typecheck', { stdio: 'pipe' });
      } catch (error) {
        const output = error.stdout || error.stderr;
        const errorMatches = output.match(/error TS\d+/g);
        tsErrors = errorMatches ? errorMatches.length : 0;
      }

      // ESLint warnings and errors
      let lintIssues = { errors: 0, warnings: 0 };
      try {
        const lintOutput = execSync('npm run lint -- --format json', { encoding: 'utf-8' });
        const results = JSON.parse(lintOutput);
        lintIssues = results.reduce((acc, file) => ({
          errors: acc.errors + file.errorCount,
          warnings: acc.warnings + file.warningCount
        }), { errors: 0, warnings: 0 });
      } catch (error) {
        // ESLint might exit with non-zero code if issues found
        if (error.stdout) {
          try {
            const results = JSON.parse(error.stdout);
            lintIssues = results.reduce((acc, file) => ({
              errors: acc.errors + file.errorCount,
              warnings: acc.warnings + file.warningCount
            }), { errors: 0, warnings: 0 });
          } catch (parseError) {
            console.log('  Could not parse ESLint results');
          }
        }
      }

      this.metrics.codebase = {
        totalFiles: parseInt(srcFiles.trim()),
        totalLines: parseInt(totalLines.trim().split(' ')[0]) || 0,
        typeScriptErrors: tsErrors,
        lintErrors: lintIssues.errors,
        lintWarnings: lintIssues.warnings,
        healthScore: this.calculateCodebaseHealth(tsErrors, lintIssues)
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze codebase metrics');
      this.metrics.codebase = { error: 'Analysis failed' };
    }
  }

  async analyzeComponents() {
    console.log('🧩 Analyzing component metrics...');

    try {
      // Use our existing component checker
      const { checkComponentSizes, analyzeFile } = require('./check-component-sizes.cjs');
      
      const componentFiles = [];
      const walkDir = (dir) => {
        const files = fs.readdirSync(dir);
        files.forEach(file => {
          const filePath = path.join(dir, file);
          const stat = fs.statSync(filePath);
          
          if (stat.isDirectory() && !file.includes('node_modules') && !file.includes('dist')) {
            walkDir(filePath);
          } else if (file.match(/\.(tsx|jsx)$/)) {
            componentFiles.push(filePath);
          }
        });
      };

      const srcDir = path.join(process.cwd(), 'src');
      if (fs.existsSync(srcDir)) {
        walkDir(srcDir);
      }

      let largeComponents = 0;
      let totalComplexity = 0;
      let componentsAnalyzed = 0;

      for (const file of componentFiles) {
        try {
          const analysis = analyzeFile(file);
          if (analysis.isComponent) {
            componentsAnalyzed++;
            if (analysis.codeLines > THRESHOLDS.MAX_COMPONENT_SIZE) {
              largeComponents++;
            }
            totalComplexity += analysis.functions.length;
          }
        } catch (error) {
          // Skip files that can't be analyzed
        }
      }

      this.metrics.components = {
        totalComponents: componentsAnalyzed,
        largeComponents,
        averageComplexity: componentsAnalyzed > 0 ? (totalComplexity / componentsAnalyzed).toFixed(2) : 0,
        componentHealth: this.calculateComponentHealth(largeComponents, componentsAnalyzed)
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze component metrics');
      this.metrics.components = { error: 'Analysis failed' };
    }
  }

  async analyzeTests() {
    console.log('🧪 Analyzing test metrics...');

    try {
      // Test coverage
      let coverage = { lines: 0, branches: 0, functions: 0, statements: 0 };
      try {
        const coverageOutput = execSync('npm run test:coverage -- --silent', { encoding: 'utf-8' });
        const coverageMatch = coverageOutput.match(/All files\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)\s+\|\s+([\d.]+)/);
        if (coverageMatch) {
          coverage = {
            statements: parseFloat(coverageMatch[1]),
            branches: parseFloat(coverageMatch[2]),
            functions: parseFloat(coverageMatch[3]),
            lines: parseFloat(coverageMatch[4])
          };
        }
      } catch (error) {
        console.log('  Could not generate coverage report');
      }

      // Test file counts
      const testFiles = execSync('find . -name "*.test.*" -o -name "*.spec.*" | wc -l', { encoding: 'utf-8' });
      const srcFiles = execSync('find src -name "*.ts" -o -name "*.tsx" | wc -l', { encoding: 'utf-8' });
      const testRatio = (parseInt(testFiles.trim()) / parseInt(srcFiles.trim()) * 100).toFixed(1);

      this.metrics.tests = {
        coverage,
        testFiles: parseInt(testFiles.trim()),
        testRatio: parseFloat(testRatio),
        testHealth: this.calculateTestHealth(coverage.lines, parseFloat(testRatio))
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze test metrics');
      this.metrics.tests = { error: 'Analysis failed' };
    }
  }

  async analyzeDependencies() {
    console.log('📦 Analyzing dependency metrics...');

    try {
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
      const prodDeps = Object.keys(packageJson.dependencies || {}).length;
      const devDeps = Object.keys(packageJson.devDependencies || {}).length;

      // Check for outdated packages
      let outdated = 0;
      let vulnerable = 0;
      
      try {
        const outdatedOutput = execSync('npm outdated --json', { encoding: 'utf-8' });
        outdated = Object.keys(JSON.parse(outdatedOutput)).length;
      } catch (error) {
        if (error.stdout) {
          try {
            outdated = Object.keys(JSON.parse(error.stdout)).length;
          } catch (parseError) {
            // Continue without outdated count
          }
        }
      }

      try {
        const auditOutput = execSync('npm audit --json', { encoding: 'utf-8' });
        const audit = JSON.parse(auditOutput);
        vulnerable = audit.metadata.vulnerabilities.total || 0;
      } catch (error) {
        if (error.stdout) {
          try {
            const audit = JSON.parse(error.stdout);
            vulnerable = audit.metadata.vulnerabilities.total || 0;
          } catch (parseError) {
            // Continue without vulnerability count
          }
        }
      }

      this.metrics.dependencies = {
        production: prodDeps,
        development: devDeps,
        total: prodDeps + devDeps,
        outdated,
        vulnerable,
        dependencyHealth: this.calculateDependencyHealth(outdated, vulnerable, prodDeps + devDeps)
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze dependency metrics');
      this.metrics.dependencies = { error: 'Analysis failed' };
    }
  }

  async analyzeSecurity() {
    console.log('🔒 Analyzing security metrics...');

    try {
      // Basic security checks
      let securityIssues = 0;
      const securityPatterns = [
        /console\.log\(/g,     // Potential information leakage
        /eval\(/g,            // Dangerous eval usage
        /innerHTML\s*=/g,     // XSS vulnerability
        /document\.write\(/g, // XSS vulnerability
        /localStorage\./g,    // Unencrypted storage usage
      ];

      const files = execSync('find src -name "*.ts" -o -name "*.tsx"', { encoding: 'utf-8' }).trim().split('\n');
      
      for (const file of files) {
        if (!file || !fs.existsSync(file)) continue;
        
        try {
          const content = fs.readFileSync(file, 'utf-8');
          securityPatterns.forEach(pattern => {
            const matches = content.match(pattern);
            if (matches) {
              securityIssues += matches.length;
            }
          });
        } catch (error) {
          // Skip files that can't be read
        }
      }

      this.metrics.security = {
        potentialIssues: securityIssues,
        securityScore: Math.max(0, 100 - (securityIssues * 5))
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze security metrics');
      this.metrics.security = { error: 'Analysis failed' };
    }
  }

  async analyzePerformance() {
    console.log('⚡ Analyzing performance indicators...');

    try {
      // Build size analysis
      let bundleSize = 0;
      const distDir = path.join(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        const files = execSync(`find ${distDir} -name "*.js" -type f`, { encoding: 'utf-8' }).trim().split('\n');
        bundleSize = files.reduce((total, file) => {
          if (file && fs.existsSync(file)) {
            const stats = fs.statSync(file);
            return total + stats.size;
          }
          return total;
        }, 0);
      }

      // Import analysis (potential circular dependencies)
      let circularDeps = 0;
      try {
        const madgeOutput = execSync('npx madge --circular --json src/', { encoding: 'utf-8' });
        circularDeps = JSON.parse(madgeOutput).length;
      } catch (error) {
        // No circular dependencies or madge not available
      }

      this.metrics.performance = {
        bundleSize: Math.round(bundleSize / 1024), // KB
        circularDependencies: circularDeps,
        performanceScore: this.calculatePerformanceScore(bundleSize, circularDeps)
      };
    } catch (error) {
      console.log('  ⚠️ Could not analyze performance metrics');
      this.metrics.performance = { error: 'Analysis failed' };
    }
  }

  async generateTrendAnalysis() {
    console.log('📈 Generating trend analysis...');

    const historyFile = path.join(this.outputDir, 'quality-history.json');
    let history = [];
    
    if (fs.existsSync(historyFile)) {
      try {
        history = JSON.parse(fs.readFileSync(historyFile, 'utf-8'));
      } catch (error) {
        console.log('  Could not read quality history');
      }
    }

    // Add current metrics to history
    const currentEntry = {
      timestamp: new Date().toISOString(),
      metrics: { ...this.metrics }
    };
    
    history.push(currentEntry);
    
    // Keep only last 30 entries
    if (history.length > 30) {
      history = history.slice(-30);
    }

    // Calculate trends
    if (history.length >= 2) {
      const previous = history[history.length - 2];
      const current = history[history.length - 1];
      
      this.metrics.trends = {
        codebaseHealth: this.calculateTrend(previous.metrics.codebase?.healthScore, current.metrics.codebase?.healthScore),
        testCoverage: this.calculateTrend(previous.metrics.tests?.coverage?.lines, current.metrics.tests?.coverage?.lines),
        componentHealth: this.calculateTrend(previous.metrics.components?.componentHealth, current.metrics.components?.componentHealth),
        securityScore: this.calculateTrend(previous.metrics.security?.securityScore, current.metrics.security?.securityScore)
      };
    }

    // Save updated history
    fs.writeFileSync(historyFile, JSON.stringify(history, null, 2));
  }

  calculateCodebaseHealth(tsErrors, lintIssues) {
    const totalIssues = tsErrors + lintIssues.errors + (lintIssues.warnings * 0.5);
    return Math.max(0, 100 - (totalIssues * 2));
  }

  calculateComponentHealth(largeComponents, totalComponents) {
    if (totalComponents === 0) return 100;
    const largeRatio = (largeComponents / totalComponents) * 100;
    return Math.max(0, 100 - largeRatio);
  }

  calculateTestHealth(coverage, testRatio) {
    const coverageScore = coverage || 0;
    const ratioScore = Math.min(testRatio * 2, 100); // Max 50% test ratio gives full score
    return (coverageScore * 0.7) + (ratioScore * 0.3);
  }

  calculateDependencyHealth(outdated, vulnerable, total) {
    const outdatedRatio = (outdated / total) * 100;
    const vulnerableRatio = (vulnerable / total) * 100;
    return Math.max(0, 100 - (outdatedRatio * 1.5) - (vulnerableRatio * 3));
  }

  calculatePerformanceScore(bundleSize, circularDeps) {
    const sizeScore = Math.max(0, 100 - (bundleSize / 1024 / 10)); // Penalty after 10MB
    const circularScore = Math.max(0, 100 - (circularDeps * 10));
    return (sizeScore * 0.6) + (circularScore * 0.4);
  }

  calculateTrend(previous, current) {
    if (previous === undefined || current === undefined) return 'stable';
    const change = current - previous;
    if (change > 2) return 'improving';
    if (change < -2) return 'declining';
    return 'stable';
  }

  generateDashboard() {
    console.log(`\n${COLORS.BOLD}${COLORS.CYAN}📊 CODE QUALITY DASHBOARD${COLORS.RESET}\n`);
    
    this.printSection('Codebase Health', this.metrics.codebase);
    this.printSection('Component Quality', this.metrics.components);
    this.printSection('Test Coverage', this.metrics.tests);
    this.printSection('Dependencies', this.metrics.dependencies);
    this.printSection('Security', this.metrics.security);
    this.printSection('Performance', this.metrics.performance);
    
    if (Object.keys(this.metrics.trends).length > 0) {
      this.printTrends();
    }

    this.printOverallScore();
  }

  printSection(title, metrics) {
    if (metrics.error) {
      console.log(`${COLORS.YELLOW}${title}: Analysis failed${COLORS.RESET}`);
      return;
    }

    console.log(`${COLORS.BOLD}${title}:${COLORS.RESET}`);
    
    switch (title) {
      case 'Codebase Health':
        console.log(`  Files: ${metrics.totalFiles || 0}`);
        console.log(`  Lines: ${metrics.totalLines || 0}`);
        console.log(`  TypeScript Errors: ${this.colorizeMetric(metrics.typeScriptErrors, 0, 'errors')}`);
        console.log(`  Lint Errors: ${this.colorizeMetric(metrics.lintErrors, 0, 'errors')}`);
        console.log(`  Lint Warnings: ${this.colorizeMetric(metrics.lintWarnings, 5, 'warnings')}`);
        console.log(`  Health Score: ${this.colorizeScore(metrics.healthScore)}%`);
        break;
        
      case 'Component Quality':
        console.log(`  Total Components: ${metrics.totalComponents || 0}`);
        console.log(`  Large Components: ${this.colorizeMetric(metrics.largeComponents, 0, 'errors')}`);
        console.log(`  Average Complexity: ${metrics.averageComplexity || 0}`);
        console.log(`  Component Health: ${this.colorizeScore(metrics.componentHealth)}%`);
        break;
        
      case 'Test Coverage':
        if (metrics.coverage) {
          console.log(`  Line Coverage: ${this.colorizeScore(metrics.coverage.lines, THRESHOLDS.TEST_COVERAGE)}%`);
          console.log(`  Branch Coverage: ${this.colorizeScore(metrics.coverage.branches, THRESHOLDS.TEST_COVERAGE)}%`);
          console.log(`  Function Coverage: ${this.colorizeScore(metrics.coverage.functions, THRESHOLDS.TEST_COVERAGE)}%`);
        }
        console.log(`  Test Files: ${metrics.testFiles || 0}`);
        console.log(`  Test Ratio: ${metrics.testRatio || 0}%`);
        console.log(`  Test Health: ${this.colorizeScore(metrics.testHealth)}%`);
        break;
        
      case 'Dependencies':
        console.log(`  Production: ${metrics.production || 0}`);
        console.log(`  Development: ${metrics.development || 0}`);
        console.log(`  Outdated: ${this.colorizeMetric(metrics.outdated, 0, 'warnings')}`);
        console.log(`  Vulnerable: ${this.colorizeMetric(metrics.vulnerable, 0, 'errors')}`);
        console.log(`  Dependency Health: ${this.colorizeScore(metrics.dependencyHealth)}%`);
        break;
        
      case 'Security':
        console.log(`  Potential Issues: ${this.colorizeMetric(metrics.potentialIssues, 0, 'warnings')}`);
        console.log(`  Security Score: ${this.colorizeScore(metrics.securityScore)}%`);
        break;
        
      case 'Performance':
        console.log(`  Bundle Size: ${metrics.bundleSize || 0} KB`);
        console.log(`  Circular Dependencies: ${this.colorizeMetric(metrics.circularDependencies, 0, 'errors')}`);
        console.log(`  Performance Score: ${this.colorizeScore(metrics.performanceScore)}%`);
        break;
    }
    console.log();
  }

  printTrends() {
    console.log(`${COLORS.BOLD}Trends:${COLORS.RESET}`);
    Object.entries(this.metrics.trends).forEach(([metric, trend]) => {
      const arrow = trend === 'improving' ? '📈' : trend === 'declining' ? '📉' : '➖';
      const color = trend === 'improving' ? COLORS.GREEN : trend === 'declining' ? COLORS.RED : COLORS.YELLOW;
      console.log(`  ${metric}: ${color}${arrow} ${trend}${COLORS.RESET}`);
    });
    console.log();
  }

  printOverallScore() {
    const scores = [
      this.metrics.codebase?.healthScore || 0,
      this.metrics.components?.componentHealth || 0,
      this.metrics.tests?.testHealth || 0,
      this.metrics.dependencies?.dependencyHealth || 0,
      this.metrics.security?.securityScore || 0,
      this.metrics.performance?.performanceScore || 0
    ];
    
    const validScores = scores.filter(score => !isNaN(score) && score > 0);
    const overallScore = validScores.length > 0 
      ? validScores.reduce((sum, score) => sum + score, 0) / validScores.length 
      : 0;
    
    console.log(`${COLORS.BOLD}${COLORS.CYAN}Overall Quality Score: ${this.colorizeScore(overallScore)}%${COLORS.RESET}\n`);
    
    // Recommendations
    if (overallScore < 70) {
      console.log(`${COLORS.YELLOW}${COLORS.BOLD}🚨 Recommendations:${COLORS.RESET}`);
      if ((this.metrics.codebase?.healthScore || 100) < 70) {
        console.log(`  • Fix TypeScript errors and lint issues`);
      }
      if ((this.metrics.tests?.testHealth || 100) < 70) {
        console.log(`  • Improve test coverage (target: ${THRESHOLDS.TEST_COVERAGE}%+)`);
      }
      if ((this.metrics.components?.componentHealth || 100) < 70) {
        console.log(`  • Decompose large components (target: <${THRESHOLDS.MAX_COMPONENT_SIZE} lines)`);
      }
      if ((this.metrics.security?.securityScore || 100) < 70) {
        console.log(`  • Address security issues in codebase`);
      }
      if ((this.metrics.dependencies?.dependencyHealth || 100) < 70) {
        console.log(`  • Update outdated packages and fix vulnerabilities`);
      }
      console.log();
    }
  }

  colorizeMetric(value, threshold, type) {
    if (value === undefined || value === null) return '0';
    
    let color;
    if (type === 'errors' && value === 0) color = COLORS.GREEN;
    else if (type === 'errors' && value > 0) color = COLORS.RED;
    else if (type === 'warnings' && value <= threshold) color = COLORS.GREEN;
    else if (type === 'warnings' && value > threshold) color = COLORS.YELLOW;
    else color = COLORS.RESET;
    
    return `${color}${value}${COLORS.RESET}`;
  }

  colorizeScore(score, threshold = 70) {
    if (score === undefined || score === null || isNaN(score)) return `${COLORS.DIM}N/A${COLORS.RESET}`;
    
    const numScore = parseFloat(score);
    let color;
    if (numScore >= threshold + 20) color = COLORS.GREEN;
    else if (numScore >= threshold) color = COLORS.YELLOW;
    else color = COLORS.RED;
    
    return `${color}${numScore.toFixed(1)}${COLORS.RESET}`;
  }

  async saveReport() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportFile = path.join(this.outputDir, `quality-report-${timestamp}.json`);
    
    const report = {
      timestamp: new Date().toISOString(),
      metrics: this.metrics,
      thresholds: THRESHOLDS
    };
    
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    console.log(`${COLORS.BLUE}📄 Report saved to: ${reportFile}${COLORS.RESET}`);
  }

  async run() {
    await this.generateMetrics();
    this.generateDashboard();
    await this.saveReport();
  }
}

// CLI support
if (require.main === module) {
  const monitor = new CodeQualityMonitor();
  monitor.run().catch(error => {
    console.error(`${COLORS.RED}Quality monitoring failed:${COLORS.RESET}`, error);
    process.exit(1);
  });
}

module.exports = CodeQualityMonitor;
#!/usr/bin/env node

/**
 * Debug Workflow Tool for PersonalFlow
 * Comprehensive debugging and diagnostics for development workflow
 */

const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

class WorkflowDebugger {
  constructor() {
    this.isVerbose = process.argv.includes('--verbose') || process.argv.includes('-v');
    this.saveReport = process.argv.includes('--save-report');
    this.checkOnly = process.argv.includes('--check-only');
    this.fixIssues = process.argv.includes('--fix');
    this.debugInfo = {};
  }

  log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const colors = {
      info: '\x1b[36m',      // Cyan
      success: '\x1b[32m',   // Green
      warning: '\x1b[33m',   // Yellow
      error: '\x1b[31m',     // Red
      debug: '\x1b[35m',     // Magenta
      reset: '\x1b[0m'       // Reset
    };
    
    const color = colors[type] || colors.info;
    console.log(`${color}[${timestamp}] ${message}${colors.reset}`);
  }

  async runCommand(command, options = {}) {
    this.log(`Running: ${command}`, 'debug');
    try {
      const result = execSync(command, {
        encoding: 'utf8',
        stdio: this.isVerbose ? 'inherit' : 'pipe',
        maxBuffer: 1024 * 1024 * 10, // 10MB buffer
        ...options
      });
      return { success: true, output: result };
    } catch (error) {
      return { success: false, error: error.message, output: error.stdout || '' };
    }
  }

  async checkSystemInfo() {
    this.log('🖥️  Collecting system information...', 'info');
    
    const info = {
      platform: os.platform(),
      arch: os.arch(),
      release: os.release(),
      totalMemory: Math.round(os.totalmem() / 1024 / 1024 / 1024) + ' GB',
      freeMemory: Math.round(os.freemem() / 1024 / 1024 / 1024) + ' GB',
      cpus: os.cpus().length + ' cores',
      homeDir: os.homedir(),
      tmpDir: os.tmpdir(),
      hostname: os.hostname(),
      uptime: Math.round(os.uptime() / 3600) + ' hours'
    };

    // Node.js info
    const nodeInfo = await this.runCommand('node --version');
    if (nodeInfo.success) {
      info.nodeVersion = nodeInfo.output.trim();
    }

    const npmInfo = await this.runCommand('npm --version');
    if (npmInfo.success) {
      info.npmVersion = npmInfo.output.trim();
    }

    // Git info
    const gitInfo = await this.runCommand('git --version');
    if (gitInfo.success) {
      info.gitVersion = gitInfo.output.trim();
    }

    this.debugInfo.system = info;
    
    this.log('✅ System information collected', 'success');
    return info;
  }

  async checkProjectStructure() {
    this.log('📁 Analyzing project structure...', 'info');
    
    const structure = {
      root: process.cwd(),
      hasPackageJson: fs.existsSync('./package.json'),
      hasNodeModules: fs.existsSync('./node_modules'),
      hasGitRepo: fs.existsSync('./.git'),
      hasTypeScript: fs.existsSync('./tsconfig.json'),
      hasElectron: fs.existsSync('./electron.vite.config.js'),
      directories: {}
    };

    // Check key directories
    const keyDirs = [
      'src', 'src/main', 'src/renderer', 'src/services',
      'tests', 'scripts', 'docs', '.github', '.githooks',
      'dist', 'dist-electron', 'node_modules', 'coverage'
    ];

    for (const dir of keyDirs) {
      if (fs.existsSync(dir)) {
        const stats = fs.statSync(dir);
        structure.directories[dir] = {
          exists: true,
          isDirectory: stats.isDirectory(),
          size: stats.size,
          modified: stats.mtime
        };
      } else {
        structure.directories[dir] = { exists: false };
      }
    }

    // Package.json analysis
    if (structure.hasPackageJson) {
      try {
        const packageJson = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
        structure.packageInfo = {
          name: packageJson.name,
          version: packageJson.version,
          dependencies: Object.keys(packageJson.dependencies || {}).length,
          devDependencies: Object.keys(packageJson.devDependencies || {}).length,
          scripts: Object.keys(packageJson.scripts || {}).length
        };
      } catch (error) {
        structure.packageError = error.message;
      }
    }

    this.debugInfo.project = structure;
    
    this.log('✅ Project structure analyzed', 'success');
    return structure;
  }

  async checkGitStatus() {
    this.log('🔍 Checking Git status...', 'info');
    
    const gitStatus = {
      isRepo: false,
      branch: null,
      status: null,
      remote: null,
      commits: {}
    };

    // Check if Git repo
    const isRepo = await this.runCommand('git rev-parse --is-inside-work-tree');
    if (!isRepo.success) {
      this.log('⚠️  Not a Git repository', 'warning');
      this.debugInfo.git = gitStatus;
      return gitStatus;
    }
    
    gitStatus.isRepo = true;

    // Current branch
    const branch = await this.runCommand('git branch --show-current');
    if (branch.success) {
      gitStatus.branch = branch.output.trim();
    }

    // Git status
    const status = await this.runCommand('git status --porcelain');
    if (status.success) {
      gitStatus.status = status.output.trim();
      gitStatus.hasUncommittedChanges = status.output.trim().length > 0;
    }

    // Remote info
    const remote = await this.runCommand('git remote get-url origin');
    if (remote.success) {
      gitStatus.remote = remote.output.trim();
    }

    // Commit info
    const lastCommit = await this.runCommand('git log -1 --pretty=format:"%H|%an|%ad|%s" --date=iso');
    if (lastCommit.success) {
      const [hash, author, date, message] = lastCommit.output.split('|');
      gitStatus.commits.last = { hash, author, date, message };
    }

    // Check if ahead/behind
    if (gitStatus.branch) {
      const ahead = await this.runCommand(`git rev-list --count origin/${gitStatus.branch}..HEAD 2>/dev/null`);
      const behind = await this.runCommand(`git rev-list --count HEAD..origin/${gitStatus.branch} 2>/dev/null`);
      
      if (ahead.success) gitStatus.commits.ahead = parseInt(ahead.output.trim()) || 0;
      if (behind.success) gitStatus.commits.behind = parseInt(behind.output.trim()) || 0;
    }

    this.debugInfo.git = gitStatus;
    
    this.log('✅ Git status checked', 'success');
    return gitStatus;
  }

  async checkDependencies() {
    this.log('📦 Checking dependencies...', 'info');
    
    const deps = {
      installed: false,
      outdated: [],
      vulnerabilities: [],
      diskUsage: null
    };

    // Check if node_modules exists and has content
    if (fs.existsSync('./node_modules')) {
      const nodeModulesStats = await this.runCommand('du -sh node_modules 2>/dev/null || echo "unknown"');
      if (nodeModulesStats.success) {
        deps.diskUsage = nodeModulesStats.output.trim();
      }
      deps.installed = true;
    }

    // Check for outdated packages
    if (deps.installed) {
      const outdated = await this.runCommand('npm outdated --json', { stdio: 'pipe' });
      if (outdated.success && outdated.output.trim()) {
        try {
          const outdatedData = JSON.parse(outdated.output);
          deps.outdated = Object.keys(outdatedData);
        } catch (e) {
          // Non-JSON output means no outdated packages
        }
      }

      // Security audit
      const audit = await this.runCommand('npm audit --json', { stdio: 'pipe' });
      if (audit.success && audit.output.trim()) {
        try {
          const auditData = JSON.parse(audit.output);
          if (auditData.metadata && auditData.metadata.vulnerabilities) {
            const vulns = auditData.metadata.vulnerabilities;
            deps.vulnerabilities = {
              info: vulns.info || 0,
              low: vulns.low || 0,
              moderate: vulns.moderate || 0,
              high: vulns.high || 0,
              critical: vulns.critical || 0,
              total: vulns.total || 0
            };
          }
        } catch (e) {
          // Ignore JSON parse errors
        }
      }
    }

    this.debugInfo.dependencies = deps;
    
    this.log('✅ Dependencies checked', 'success');
    return deps;
  }

  async checkBuildEnvironment() {
    this.log('🔧 Checking build environment...', 'info');
    
    const build = {
      typescript: false,
      eslint: false,
      prettier: false,
      electron: false,
      vite: false,
      lastBuild: null
    };

    // TypeScript
    const tsc = await this.runCommand('npx tsc --version');
    if (tsc.success) {
      build.typescript = tsc.output.trim();
    }

    // ESLint
    const eslint = await this.runCommand('npx eslint --version');
    if (eslint.success) {
      build.eslint = eslint.output.trim();
    }

    // Prettier
    const prettier = await this.runCommand('npx prettier --version');
    if (prettier.success) {
      build.prettier = prettier.output.trim();
    }

    // Electron
    const electron = await this.runCommand('npx electron --version');
    if (electron.success) {
      build.electron = electron.output.trim();
    }

    // Vite
    const vite = await this.runCommand('npx vite --version');
    if (vite.success) {
      build.vite = vite.output.trim();
    }

    // Check last build
    if (fs.existsSync('./dist')) {
      const distStats = fs.statSync('./dist');
      build.lastBuild = {
        exists: true,
        modified: distStats.mtime,
        age: Math.round((Date.now() - distStats.mtime.getTime()) / 1000 / 60) + ' minutes ago'
      };
    }

    this.debugInfo.build = build;
    
    this.log('✅ Build environment checked', 'success');
    return build;
  }

  async checkWorkflowFiles() {
    this.log('⚙️  Checking workflow files...', 'info');
    
    const workflow = {
      githubActions: [],
      scripts: [],
      hooks: [],
      configs: []
    };

    // GitHub Actions
    if (fs.existsSync('./.github/workflows')) {
      const workflowFiles = fs.readdirSync('./.github/workflows')
        .filter(file => file.endsWith('.yml') || file.endsWith('.yaml'));
      
      for (const file of workflowFiles) {
        const filePath = `./.github/workflows/${file}`;
        const stats = fs.statSync(filePath);
        workflow.githubActions.push({
          name: file,
          size: stats.size,
          modified: stats.mtime
        });
      }
    }

    // Scripts
    if (fs.existsSync('./scripts')) {
      const scriptFiles = fs.readdirSync('./scripts')
        .filter(file => file.endsWith('.js') || file.endsWith('.cjs') || file.endsWith('.ts'));
      
      for (const file of scriptFiles) {
        const filePath = `./scripts/${file}`;
        const stats = fs.statSync(filePath);
        workflow.scripts.push({
          name: file,
          size: stats.size,
          modified: stats.mtime
        });
      }
    }

    // Git hooks
    if (fs.existsSync('./.githooks')) {
      const hookFiles = fs.readdirSync('./.githooks');
      
      for (const file of hookFiles) {
        const filePath = `./.githooks/${file}`;
        if (fs.statSync(filePath).isFile()) {
          const stats = fs.statSync(filePath);
          workflow.hooks.push({
            name: file,
            size: stats.size,
            modified: stats.mtime,
            executable: (stats.mode & parseInt('111', 8)) !== 0
          });
        }
      }
    }

    // Config files
    const configFiles = [
      'tsconfig.json', 'eslint.config.js', '.eslintrc.cjs', 
      'prettier.config.js', '.prettierrc.json',
      'jest.config.js', 'playwright.config.ts',
      'electron.vite.config.js', 'vite.config.js'
    ];

    for (const file of configFiles) {
      if (fs.existsSync(file)) {
        const stats = fs.statSync(file);
        workflow.configs.push({
          name: file,
          size: stats.size,
          modified: stats.mtime
        });
      }
    }

    this.debugInfo.workflow = workflow;
    
    this.log('✅ Workflow files checked', 'success');
    return workflow;
  }

  async runQuickTests() {
    this.log('🧪 Running quick diagnostic tests...', 'info');
    
    if (this.checkOnly) {
      this.log('⏭️  Skipping tests (--check-only mode)', 'warning');
      return { skipped: true };
    }

    const tests = {
      typescript: false,
      eslint: false,
      build: false,
      errors: []
    };

    // TypeScript check
    this.log('Checking TypeScript...', 'info');
    const tscMain = await this.runCommand('npm run typecheck:main');
    const tscRenderer = await this.runCommand('npm run typecheck:renderer');
    
    if (tscMain.success && tscRenderer.success) {
      tests.typescript = true;
      this.log('✅ TypeScript OK', 'success');
    } else {
      tests.errors.push('TypeScript compilation errors');
      this.log('❌ TypeScript errors found', 'error');
    }

    // ESLint check
    this.log('Checking ESLint...', 'info');
    const eslint = await this.runCommand('npm run lint');
    
    if (eslint.success) {
      tests.eslint = true;
      this.log('✅ ESLint OK', 'success');
    } else {
      tests.errors.push('ESLint issues found');
      this.log('❌ ESLint issues found', 'error');
      
      if (this.fixIssues) {
        this.log('🔧 Attempting to fix ESLint issues...', 'info');
        const eslintFix = await this.runCommand('npx eslint . --fix');
        if (eslintFix.success) {
          this.log('✅ ESLint issues fixed', 'success');
          tests.eslint = true;
        }
      }
    }

    // Quick build test
    this.log('Testing renderer build...', 'info');
    const build = await this.runCommand('npm run build:renderer');
    
    if (build.success) {
      tests.build = true;
      this.log('✅ Build OK', 'success');
    } else {
      tests.errors.push('Build failed');
      this.log('❌ Build failed', 'error');
    }

    this.debugInfo.tests = tests;
    
    return tests;
  }

  generateReport() {
    const report = {
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      platform: `${os.platform()} ${os.arch()}`,
      summary: {
        issues: [],
        warnings: [],
        recommendations: []
      },
      ...this.debugInfo
    };

    // Analyze issues
    if (!report.project?.hasPackageJson) {
      report.summary.issues.push('Missing package.json');
    }
    
    if (!report.project?.hasNodeModules) {
      report.summary.issues.push('Missing node_modules - run npm install');
    }
    
    if (report.git?.hasUncommittedChanges) {
      report.summary.warnings.push('Uncommitted changes in working directory');
    }
    
    if (report.dependencies?.vulnerabilities?.total > 0) {
      const vulns = report.dependencies.vulnerabilities;
      if (vulns.high > 0 || vulns.critical > 0) {
        report.summary.issues.push(`${vulns.high + vulns.critical} high/critical security vulnerabilities`);
      } else {
        report.summary.warnings.push(`${vulns.total} security vulnerabilities (low/moderate)`);
      }
    }
    
    if (report.dependencies?.outdated?.length > 0) {
      report.summary.warnings.push(`${report.dependencies.outdated.length} outdated packages`);
    }
    
    if (report.tests?.errors?.length > 0) {
      report.summary.issues.push(...report.tests.errors);
    }

    // Recommendations
    if (!report.workflow?.githubActions?.length) {
      report.summary.recommendations.push('Consider setting up GitHub Actions for CI/CD');
    }
    
    if (!report.workflow?.hooks?.length) {
      report.summary.recommendations.push('Consider setting up Git hooks with npm run hooks:install');
    }

    return report;
  }

  showSummary(report) {
    this.log('\n' + '='.repeat(60), 'info');
    this.log('📊 WORKFLOW DEBUG REPORT', 'info');
    this.log('='.repeat(60), 'info');
    
    // System summary
    this.log(`🖥️  System: ${report.system?.platform} ${report.system?.arch}`, 'info');
    this.log(`📦 Node.js: ${report.system?.nodeVersion}`, 'info');
    this.log(`🗂️  Project: ${report.project?.packageInfo?.name} v${report.project?.packageInfo?.version}`, 'info');
    this.log(`🌿 Git: ${report.git?.branch} (${report.git?.hasUncommittedChanges ? 'dirty' : 'clean'})`, 'info');
    
    // Issues
    if (report.summary.issues.length > 0) {
      this.log('\n❌ Issues Found:', 'error');
      report.summary.issues.forEach(issue => this.log(`  • ${issue}`, 'error'));
    }
    
    // Warnings
    if (report.summary.warnings.length > 0) {
      this.log('\n⚠️  Warnings:', 'warning');
      report.summary.warnings.forEach(warning => this.log(`  • ${warning}`, 'warning'));
    }
    
    // Recommendations
    if (report.summary.recommendations.length > 0) {
      this.log('\n💡 Recommendations:', 'info');
      report.summary.recommendations.forEach(rec => this.log(`  • ${rec}`, 'info'));
    }
    
    // Status
    if (report.summary.issues.length === 0) {
      this.log('\n🎉 All systems operational!', 'success');
    } else {
      this.log(`\n🔧 ${report.summary.issues.length} issue(s) need attention`, 'warning');
    }
    
    this.log('\n💡 Available tools:', 'info');
    this.log('  • npm run git:test          # Full testing suite', 'info');
    this.log('  • npm run hooks:install     # Setup Git hooks', 'info');
    this.log('  • node scripts/local-testing.cjs --fix  # Auto-fix issues', 'info');
    this.log('  • node scripts/debug-workflow.cjs --save-report  # Save detailed report', 'info');
  }

  async run() {
    this.log('🔍 Starting workflow debugging...', 'info');
    
    try {
      await this.checkSystemInfo();
      await this.checkProjectStructure();
      await this.checkGitStatus();
      await this.checkDependencies();
      await this.checkBuildEnvironment();
      await this.checkWorkflowFiles();
      await this.runQuickTests();
      
      const report = this.generateReport();
      
      if (this.saveReport) {
        const reportPath = `debug-report-${Date.now()}.json`;
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
        this.log(`📄 Detailed report saved to: ${reportPath}`, 'success');
      }
      
      this.showSummary(report);
      
      return report.summary.issues.length === 0;
      
    } catch (error) {
      this.log(`💥 Debug failed: ${error.message}`, 'error');
      return false;
    }
  }
}

// CLI usage
if (require.main === module) {
  const workflowDebugger = new WorkflowDebugger();
  
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`
PersonalFlow Workflow Debugger

Usage: node scripts/debug-workflow.cjs [options]

Options:
  --verbose, -v        Enable verbose output
  --save-report        Save detailed JSON report
  --check-only         Skip running tests
  --fix                Attempt to fix issues automatically
  --help, -h           Show this help message

Examples:
  node scripts/debug-workflow.cjs                    # Quick debug
  node scripts/debug-workflow.cjs --verbose          # Detailed debug
  node scripts/debug-workflow.cjs --save-report      # Save report
  node scripts/debug-workflow.cjs --check-only       # Fast check
`);
    process.exit(0);
  }
  
  workflowDebugger.run().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { WorkflowDebugger };

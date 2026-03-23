#!/usr/bin/env node

/**
 * Git Workflow Automation for PersonalFlow
 * Comprehensive Git operations with integrated testing
 */

const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { LocalTester } = require('./local-testing.cjs');

class GitWorkflow {
  constructor() {
    this.isVerbose = process.argv.includes('--verbose') || process.argv.includes('-v');
    this.skipTests = process.argv.includes('--skip-tests');
    this.force = process.argv.includes('--force');
    this.dryRun = process.argv.includes('--dry-run');
  }

  log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const colors = {
      info: '\x1b[36m',      // Cyan
      success: '\x1b[32m',   // Green
      warning: '\x1b[33m',   // Yellow
      error: '\x1b[31m',     // Red
      reset: '\x1b[0m'       // Reset
    };
    
    const color = colors[type] || colors.info;
    console.log(`${color}[${timestamp}] ${message}${colors.reset}`);
  }

  async runCommand(command, options = {}) {
    this.log(`${this.dryRun ? '[DRY RUN] ' : ''}Running: ${command}`, 'info');
    
    if (this.dryRun) {
      return { success: true, output: '[DRY RUN] Command skipped' };
    }

    try {
      const result = execSync(command, {
        encoding: 'utf8',
        stdio: this.isVerbose ? 'inherit' : 'pipe',
        maxBuffer: 1024 * 1024 * 10, // 10MB buffer
        ...options
      });
      return { success: true, output: result };
    } catch (error) {
      this.log(`Command failed: ${command}`, 'error');
      this.log(`Error: ${error.message}`, 'error');
      return { success: false, error: error.message, output: error.stdout };
    }
  }

  async getCurrentBranch() {
    const result = await this.runCommand('git branch --show-current');
    return result.success ? result.output.trim() : null;
  }

  async getGitStatus() {
    const result = await this.runCommand('git status --porcelain');
    return result.success ? result.output.trim() : '';
  }

  async hasUncommittedChanges() {
    const status = await this.getGitStatus();
    return status.length > 0;
  }

  async createBranch(branchName, baseBranch = null) {
    this.log(`🌿 Creating new branch: ${branchName}`, 'info');
    
    if (baseBranch) {
      await this.runCommand(`git checkout ${baseBranch}`);
      await this.runCommand('git pull origin ${baseBranch}');
    }
    
    const result = await this.runCommand(`git checkout -b ${branchName}`);
    if (result.success) {
      this.log(`✅ Branch '${branchName}' created successfully`, 'success');
      return true;
    } else {
      this.log(`❌ Failed to create branch '${branchName}'`, 'error');
      return false;
    }
  }

  async switchBranch(branchName) {
    this.log(`🔀 Switching to branch: ${branchName}`, 'info');
    
    // Check if branch exists locally
    const localBranches = await this.runCommand('git branch --list');
    const branchExists = localBranches.output.includes(branchName);
    
    if (!branchExists) {
      // Try to check out from origin
      const result = await this.runCommand(`git checkout -b ${branchName} origin/${branchName}`);
      if (!result.success) {
        this.log(`❌ Branch '${branchName}' not found locally or on origin`, 'error');
        return false;
      }
    } else {
      const result = await this.runCommand(`git checkout ${branchName}`);
      if (!result.success) {
        this.log(`❌ Failed to switch to branch '${branchName}'`, 'error');
        return false;
      }
    }
    
    this.log(`✅ Switched to branch '${branchName}'`, 'success');
    return true;
  }

  async stageChanges(files = []) {
    this.log('📝 Staging changes...', 'info');
    
    if (files.length === 0) {
      // Stage all changes
      const result = await this.runCommand('git add .');
      if (result.success) {
        this.log('✅ All changes staged', 'success');
        return true;
      }
    } else {
      // Stage specific files
      for (const file of files) {
        const result = await this.runCommand(`git add "${file}"`);
        if (!result.success) {
          this.log(`❌ Failed to stage file: ${file}`, 'error');
          return false;
        }
      }
      this.log(`✅ Staged ${files.length} files`, 'success');
      return true;
    }
    
    return false;
  }

  async commit(message, options = {}) {
    this.log(`💾 Committing changes: ${message}`, 'info');
    
    const hasChanges = await this.hasUncommittedChanges();
    if (!hasChanges) {
      this.log('ℹ️  No changes to commit', 'warning');
      return true;
    }

    // Check if we have staged changes
    const stagedCheck = await this.runCommand('git diff --cached --name-only');
    if (!stagedCheck.output.trim()) {
      this.log('📝 No staged changes, staging all...', 'info');
      await this.stageChanges();
    }
    
    let commitCommand = `git commit -m "${message}"`;
    
    if (options.amendLast) {
      commitCommand = `git commit --amend -m "${message}"`;
    }
    if (options.allowEmpty) {
      commitCommand += ' --allow-empty';
    }
    if (options.signOff) {
      commitCommand += ' --signoff';
    }
    
    const result = await this.runCommand(commitCommand);
    if (result.success) {
      this.log('✅ Changes committed successfully', 'success');
      return true;
    } else {
      this.log('❌ Commit failed', 'error');
      return false;
    }
  }

  async push(remoteName = 'origin', branchName = null, options = {}) {
    if (!branchName) {
      branchName = await this.getCurrentBranch();
    }
    
    this.log(`⬆️  Pushing to ${remoteName}/${branchName}`, 'info');
    
    let pushCommand = `git push ${remoteName} ${branchName}`;
    
    if (options.setUpstream) {
      pushCommand = `git push --set-upstream ${remoteName} ${branchName}`;
    }
    if (options.force) {
      pushCommand += ' --force-with-lease';
    }
    if (options.tags) {
      pushCommand += ' --tags';
    }
    
    const result = await this.runCommand(pushCommand);
    if (result.success) {
      this.log(`✅ Pushed to ${remoteName}/${branchName}`, 'success');
      return true;
    } else {
      this.log(`❌ Push failed to ${remoteName}/${branchName}`, 'error');
      return false;
    }
  }

  async pull(remoteName = 'origin', branchName = null) {
    if (!branchName) {
      branchName = await this.getCurrentBranch();
    }
    
    this.log(`⬇️  Pulling from ${remoteName}/${branchName}`, 'info');
    
    const result = await this.runCommand(`git pull ${remoteName} ${branchName}`);
    if (result.success) {
      this.log(`✅ Pulled from ${remoteName}/${branchName}`, 'success');
      return true;
    } else {
      this.log(`❌ Pull failed from ${remoteName}/${branchName}`, 'error');
      return false;
    }
  }

  async mergeBranch(sourceBranch, targetBranch = null, options = {}) {
    if (!targetBranch) {
      targetBranch = await this.getCurrentBranch();
    }
    
    this.log(`🔀 Merging ${sourceBranch} into ${targetBranch}`, 'info');
    
    // Switch to target branch
    await this.switchBranch(targetBranch);
    
    let mergeCommand = `git merge ${sourceBranch}`;
    
    if (options.noFastForward) {
      mergeCommand += ' --no-ff';
    }
    if (options.squash) {
      mergeCommand += ' --squash';
    }
    if (options.message) {
      mergeCommand += ` -m "${options.message}"`;
    }
    
    const result = await this.runCommand(mergeCommand);
    if (result.success) {
      this.log(`✅ Merged ${sourceBranch} into ${targetBranch}`, 'success');
      return true;
    } else {
      this.log(`❌ Merge failed: ${sourceBranch} into ${targetBranch}`, 'error');
      return false;
    }
  }

  async createTag(tagName, message = null, options = {}) {
    this.log(`🏷️  Creating tag: ${tagName}`, 'info');
    
    let tagCommand = `git tag ${tagName}`;
    
    if (message) {
      tagCommand = `git tag -a ${tagName} -m "${message}"`;
    }
    if (options.sign) {
      tagCommand += ' -s';
    }
    
    const result = await this.runCommand(tagCommand);
    if (result.success) {
      this.log(`✅ Tag '${tagName}' created`, 'success');
      
      if (options.push) {
        await this.push('origin', null, { tags: true });
      }
      
      return true;
    } else {
      this.log(`❌ Failed to create tag '${tagName}'`, 'error');
      return false;
    }
  }

  async runLocalTests() {
    if (this.skipTests) {
      this.log('⏭️  Skipping local tests (--skip-tests)', 'warning');
      return true;
    }

    this.log('🧪 Running local tests before Git operations...', 'info');
    
    const tester = new LocalTester();
    const success = await tester.run();
    
    if (!success && !this.force) {
      this.log('❌ Local tests failed. Use --force to proceed anyway.', 'error');
      return false;
    } else if (!success && this.force) {
      this.log('⚠️  Local tests failed but proceeding due to --force', 'warning');
    }
    
    return true;
  }

  async quickCommitPush(message) {
    this.log('🚀 Quick commit and push workflow', 'info');
    
    // Run tests first
    const testsOk = await this.runLocalTests();
    if (!testsOk) return false;
    
    // Stage, commit, and push
    const stageOk = await this.stageChanges();
    if (!stageOk) return false;
    
    const commitOk = await this.commit(message);
    if (!commitOk) return false;
    
    const pushOk = await this.push('origin', null, { setUpstream: true });
    if (!pushOk) return false;
    
    this.log('🎉 Quick commit and push completed!', 'success');
    return true;
  }

  async featureBranchWorkflow(featureName, message) {
    this.log(`🌟 Feature branch workflow: ${featureName}`, 'info');
    
    // Create feature branch
    const branchName = `feature/${featureName}`;
    const branchOk = await this.createBranch(branchName, 'dev');
    if (!branchOk) return false;
    
    // Run tests
    const testsOk = await this.runLocalTests();
    if (!testsOk) return false;
    
    // Commit and push
    const stageOk = await this.stageChanges();
    if (!stageOk) return false;
    
    const commitOk = await this.commit(message);
    if (!commitOk) return false;
    
    const pushOk = await this.push('origin', branchName, { setUpstream: true });
    if (!pushOk) return false;
    
    this.log(`🎉 Feature branch '${branchName}' created and pushed!`, 'success');
    this.log(`💡 Next: Create a PR to merge into dev branch`, 'info');
    return true;
  }

  async hotfixWorkflow(hotfixName, message) {
    this.log(`🚨 Hotfix workflow: ${hotfixName}`, 'info');
    
    // Create hotfix branch from main
    const branchName = `hotfix/${hotfixName}`;
    const branchOk = await this.createBranch(branchName, 'main');
    if (!branchOk) return false;
    
    // Run tests
    const testsOk = await this.runLocalTests();
    if (!testsOk) return false;
    
    // Commit and push
    const stageOk = await this.stageChanges();
    if (!stageOk) return false;
    
    const commitOk = await this.commit(message);
    if (!commitOk) return false;
    
    const pushOk = await this.push('origin', branchName, { setUpstream: true });
    if (!pushOk) return false;
    
    this.log(`🎉 Hotfix branch '${branchName}' created and pushed!`, 'success');
    this.log(`💡 Next: Create PRs to merge into both main and dev`, 'info');
    return true;
  }

  async releaseWorkflow(version, releaseNotes) {
    this.log(`🎯 Release workflow: v${version}`, 'info');
    
    // Switch to main and pull latest
    await this.switchBranch('main');
    await this.pull('origin', 'main');
    
    // Merge dev into main
    const mergeOk = await this.mergeBranch('dev', 'main', { 
      noFastForward: true, 
      message: `Merge dev into main for release v${version}` 
    });
    if (!mergeOk) return false;
    
    // Run tests
    const testsOk = await this.runLocalTests();
    if (!testsOk) return false;
    
    // Create release tag
    const tagOk = await this.createTag(`v${version}`, releaseNotes, { 
      sign: true, 
      push: true 
    });
    if (!tagOk) return false;
    
    // Push main
    const pushOk = await this.push('origin', 'main');
    if (!pushOk) return false;
    
    this.log(`🎉 Release v${version} completed!`, 'success');
    this.log(`💡 GitHub Actions will build and publish the release`, 'info');
    return true;
  }

  showHelp() {
    console.log(`
PersonalFlow Git Workflow Automation

Usage: node scripts/git-workflow.cjs <command> [options]

Commands:
  commit <message>                     Quick commit and push
  feature <name> <message>             Create feature branch workflow
  hotfix <name> <message>              Create hotfix branch workflow  
  release <version> <notes>            Release workflow
  switch <branch>                      Switch to branch
  merge <source> [target]              Merge branches
  tag <name> [message]                 Create tag

Options:
  --verbose, -v                        Enable verbose output
  --skip-tests                         Skip local testing
  --force                              Force operation even if tests fail
  --dry-run                            Show what would be done without executing
  --help, -h                           Show this help message

Examples:
  node scripts/git-workflow.cjs commit "Fix duplicate detection"
  node scripts/git-workflow.cjs feature contact-deduplication "Add fuzzy matching"
  node scripts/git-workflow.cjs hotfix critical-bug "Fix security vulnerability"
  node scripts/git-workflow.cjs release 1.0.6 "Bug fixes and improvements"
  node scripts/git-workflow.cjs switch dev
  node scripts/git-workflow.cjs tag v1.0.6 "Release version 1.0.6"
`);
  }

  async run() {
    const args = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
    const command = args[0];
    
    if (!command || command === 'help' || process.argv.includes('--help') || process.argv.includes('-h')) {
      this.showHelp();
      return;
    }

    this.log(`🔧 Git Workflow: ${command}`, 'info');
    if (this.dryRun) {
      this.log('🔍 DRY RUN MODE - No actual Git operations will be performed', 'warning');
    }

    try {
      switch (command) {
        case 'commit':
          const message = args[1];
          if (!message) {
            this.log('❌ Commit message required', 'error');
            return false;
          }
          return await this.quickCommitPush(message);

        case 'feature':
          const featureName = args[1];
          const featureMessage = args[2];
          if (!featureName || !featureMessage) {
            this.log('❌ Feature name and message required', 'error');
            return false;
          }
          return await this.featureBranchWorkflow(featureName, featureMessage);

        case 'hotfix':
          const hotfixName = args[1];
          const hotfixMessage = args[2];
          if (!hotfixName || !hotfixMessage) {
            this.log('❌ Hotfix name and message required', 'error');
            return false;
          }
          return await this.hotfixWorkflow(hotfixName, hotfixMessage);

        case 'release':
          const version = args[1];
          const releaseNotes = args[2] || `Release version ${version}`;
          if (!version) {
            this.log('❌ Version required', 'error');
            return false;
          }
          return await this.releaseWorkflow(version, releaseNotes);

        case 'switch':
          const branchName = args[1];
          if (!branchName) {
            this.log('❌ Branch name required', 'error');
            return false;
          }
          return await this.switchBranch(branchName);

        case 'merge':
          const sourceBranch = args[1];
          const targetBranch = args[2] || null;
          if (!sourceBranch) {
            this.log('❌ Source branch required', 'error');
            return false;
          }
          return await this.mergeBranch(sourceBranch, targetBranch);

        case 'tag':
          const tagName = args[1];
          const tagMessage = args[2];
          if (!tagName) {
            this.log('❌ Tag name required', 'error');
            return false;
          }
          return await this.createTag(tagName, tagMessage, { push: true });

        default:
          this.log(`❌ Unknown command: ${command}`, 'error');
          this.showHelp();
          return false;
      }
    } catch (error) {
      this.log(`💥 Workflow failed: ${error.message}`, 'error');
      return false;
    }
  }
}

// CLI usage
if (require.main === module) {
  const workflow = new GitWorkflow();
  
  workflow.run().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { GitWorkflow };

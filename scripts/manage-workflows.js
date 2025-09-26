#!/usr/bin/env node
/**
 * Workflow Management Script
 * Enables/disables GitHub workflows to prevent conflicts
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const WORKFLOWS_DIR = path.join(__dirname, '..', '.github', 'workflows');
const CONFIG_FILE = path.join(
  __dirname,
  '..',
  '.github',
  'workflow-config.yml'
);

// Workflows to keep active
const ACTIVE_WORKFLOWS = [
  'optimized-unified-ci-cd.yml',
  'legacy-check.yml',
  'quality-gate.yml',
  'streamlined-coverage.yml',
  'release.yml',
  'optimized-pr-checks.yml',
  'claude-code-review.yml',
];

// Workflows to disable
const DISABLE_WORKFLOWS = [
  'ci.yml',
  'enhanced-ci.yml',
  'unified-ci-cd.yml',
  'ci-cd.yml',
  'pr-checks.yml',
  'claude.yml',
  'coverage-report.yml',
  'streamlined-ci-cd.yml', // Disable this one too to prevent conflicts
];

function disableWorkflow(filename) {
  const sourcePath = path.join(WORKFLOWS_DIR, filename);
  const targetPath = path.join(WORKFLOWS_DIR, `DISABLED-${filename}.bak`);

  if (fs.existsSync(sourcePath)) {
    try {
      fs.renameSync(sourcePath, targetPath);
      process.stdout.write(
        `✅ Disabled: ${filename} → DISABLED-${filename}.bak\n`
      );
      return true;
    } catch (error) {
      process.stderr.write(
        `❌ Failed to disable ${filename}: ${error.message}\n`
      );
      return false;
    }
  } else if (fs.existsSync(targetPath)) {
    process.stdout.write(`⏭️  Already disabled: ${filename}\n`);
    return true;
  } else {
    process.stdout.write(`⚠️  Not found: ${filename}\n`);
    return false;
  }
}

function enableWorkflow(filename) {
  const disabledPath = path.join(WORKFLOWS_DIR, `DISABLED-${filename}.bak`);
  const activePath = path.join(WORKFLOWS_DIR, filename);

  if (fs.existsSync(disabledPath)) {
    try {
      fs.renameSync(disabledPath, activePath);
      process.stdout.write(
        `✅ Enabled: DISABLED-${filename}.bak → ${filename}\n`
      );
      return true;
    } catch (error) {
      process.stderr.write(
        `❌ Failed to enable ${filename}: ${error.message}\n`
      );
      return false;
    }
  } else if (fs.existsSync(activePath)) {
    process.stdout.write(`✅ Already active: ${filename}\n`);
    return true;
  } else {
    process.stdout.write(`⚠️  Cannot enable ${filename} - file not found\n`);
    return false;
  }
}

function listWorkflows() {
  process.stdout.write('\n📋 Current Workflow Status:\n\n');

  const files = fs.readdirSync(WORKFLOWS_DIR);
  const active = [];
  const disabled = [];

  files.forEach((file) => {
    if (file.endsWith('.yml') || file.endsWith('.yaml')) {
      if (file.startsWith('DISABLED-')) {
        disabled.push(file.replace('DISABLED-', '').replace('.bak', ''));
      } else {
        active.push(file);
      }
    }
  });

  process.stdout.write('✅ Active Workflows:\n');
  active.forEach((w) => process.stdout.write(`   - ${w}\n`));

  process.stdout.write('\n❌ Disabled Workflows:\n');
  disabled.forEach((w) => process.stdout.write(`   - ${w}\n`));

  return { active, disabled };
}

function applyConfiguration() {
  process.stdout.write(
    '\n🔧 Applying PersonalFlow Workflow Configuration...\n\n'
  );

  // Disable conflicting workflows
  process.stdout.write('📛 Disabling conflicting workflows:\n');
  DISABLE_WORKFLOWS.forEach((workflow) => {
    disableWorkflow(workflow);
  });

  process.stdout.write('\n✅ Ensuring active workflows:\n');
  ACTIVE_WORKFLOWS.forEach((workflow) => {
    const workflowPath = path.join(WORKFLOWS_DIR, workflow);
    if (fs.existsSync(workflowPath)) {
      process.stdout.write(`   ✓ ${workflow} is active\n`);
    } else {
      // Try to enable if it was disabled
      enableWorkflow(workflow);
    }
  });

  process.stdout.write('\n✨ Workflow configuration applied successfully!\n');
}

// Main execution
const command = process.argv[2];

switch (command) {
  case 'apply':
    applyConfiguration();
    listWorkflows();
    break;
  case 'list':
    listWorkflows();
    break;
  case 'enable':
    const toEnable = process.argv[3];
    if (toEnable) {
      enableWorkflow(toEnable);
    } else {
      process.stderr.write('Please specify a workflow to enable\n');
    }
    break;
  case 'disable':
    const toDisable = process.argv[3];
    if (toDisable) {
      disableWorkflow(toDisable);
    } else {
      process.stderr.write('Please specify a workflow to disable\n');
    }
    break;
  default:
    process.stdout.write(`
PersonalFlow Workflow Manager

Usage:
  node scripts/manage-workflows.js <command>

Commands:
  apply    - Apply the recommended configuration
  list     - List all workflows and their status
  enable   - Enable a specific workflow
  disable  - Disable a specific workflow

Examples:
  npm run workflows:apply     # Apply recommended config
  npm run workflows:list      # Show current status
    `);
}

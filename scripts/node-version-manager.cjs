#!/usr/bin/env node

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function log(message, type = 'info') {
  const colors = {
    info: '\x1b[36m',    // cyan
    success: '\x1b[32m', // green
    warning: '\x1b[33m', // yellow
    error: '\x1b[31m',   // red
    reset: '\x1b[0m'     // reset
  };
  console.log(`${colors[type]}[node-version-manager] ${message}${colors.reset}`);
}

function getCurrentNodeVersion() {
  try {
    return execSync('node --version', { encoding: 'utf8' }).trim();
  } catch (error) {
    return null;
  }
}

function getElectronNodeVersion() {
  try {
    const electronVersion = execSync('npx electron --version', { encoding: 'utf8' }).trim();
    // Electron v27.x uses Node.js 18.x
    // You might want to maintain a mapping or get it dynamically
    const versionMap = {
      'v27': 'v18.x',
      'v26': 'v18.x',
      'v25': 'v18.x'
    };
    
    const majorVersion = electronVersion.split('.')[0];
    return versionMap[majorVersion] || 'v18.x (estimated)';
  } catch (error) {
    return 'v18.x (default)';
  }
}

function checkNVMAvailable() {
  try {
    execSync('command -v nvm', { stdio: 'ignore' });
    return true;
  } catch (error) {
    return false;
  }
}

function checkVoltaAvailable() {
  try {
    execSync('command -v volta', { stdio: 'ignore' });
    return true;
  } catch (error) {
    return false;
  }
}

function checkNVMRC() {
  const nvmrcPath = path.join(process.cwd(), '.nvmrc');
  return fs.existsSync(nvmrcPath) ? fs.readFileSync(nvmrcPath, 'utf8').trim() : null;
}

function displayStatus() {
  log('Node.js Version Management Status', 'info');
  log('=====================================', 'info');
  
  const currentNode = getCurrentNodeVersion();
  const electronNode = getElectronNodeVersion();
  const nvmrcVersion = checkNVMRC();
  const hasNVM = checkNVMAvailable();
  const hasVolta = checkVoltaAvailable();
  
  log(`Current Node.js version: ${currentNode}`, currentNode ? 'success' : 'error');
  log(`Electron requires Node.js: ${electronNode}`, 'info');
  log(`Project .nvmrc specifies: ${nvmrcVersion || 'Not found'}`, nvmrcVersion ? 'success' : 'warning');
  
  log('', 'info');
  log('Version Managers Available:', 'info');
  log(`  NVM: ${hasNVM ? '✓ Available' : '✗ Not found'}`, hasNVM ? 'success' : 'warning');
  log(`  Volta: ${hasVolta ? '✓ Available' : '✗ Not found'}`, hasVolta ? 'success' : 'warning');
  
  // Check if current version is compatible
  if (currentNode && nvmrcVersion) {
    const currentMajor = parseInt(currentNode.replace('v', '').split('.')[0]);
    const nvmrcMajor = parseInt(nvmrcVersion.split('.')[0]);
    
    if (currentMajor !== nvmrcMajor) {
      log('', 'info');
      log('⚠ Version Mismatch Detected!', 'warning');
      log(`Current: ${currentNode}, Project expects: v${nvmrcVersion}`, 'warning');
    }
  }
}

function showRecommendations() {
  log('', 'info');
  log('Recommendations:', 'info');
  log('================', 'info');
  
  const hasNVM = checkNVMAvailable();
  const hasVolta = checkVoltaAvailable();
  
  if (!hasNVM && !hasVolta) {
    log('1. Install a Node.js version manager:', 'warning');
    log('   • NVM: https://github.com/nvm-sh/nvm', 'info');
    log('   • Volta: https://volta.sh/', 'info');
  }
  
  log('2. For Electron development:', 'info');
  if (hasNVM) {
    log('   nvm use 18        # Switch to Node.js 18', 'success');
    log('   npm run dev       # Will rebuild for Electron', 'success');
  } else {
    log('   npm run rebuild-electron  # Manual rebuild for Electron', 'success');
  }
  
  log('3. For running tests with current Node.js:', 'info');
  log('   npm test          # Will rebuild for Node.js automatically', 'success');
  
  log('4. Manual rebuild commands:', 'info');
  log('   npm run rebuild-electron   # For Electron (Node.js 18)', 'info');
  log('   npm run rebuild-node      # For current Node.js', 'info');
  log('   npm run rebuild-all       # For both environments', 'info');
}

function switchToElectronNode() {
  const hasNVM = checkNVMAvailable();
  const nvmrcVersion = checkNVMRC();
  
  if (!hasNVM) {
    log('NVM not available. Please install NVM first.', 'error');
    return false;
  }
  
  if (!nvmrcVersion) {
    log('No .nvmrc file found. Creating one...', 'warning');
    fs.writeFileSync('.nvmrc', '18.20.4');
    log('Created .nvmrc with Node.js 18.20.4', 'success');
  }
  
  try {
    log('Switching to Node.js version specified in .nvmrc...', 'info');
    execSync('nvm use', { stdio: 'inherit' });
    log('✓ Switched to Electron-compatible Node.js version', 'success');
    return true;
  } catch (error) {
    log('Failed to switch Node.js version. Try: nvm install 18', 'error');
    return false;
  }
}

function main() {
  const command = process.argv[2];
  
  switch (command) {
    case 'status':
    case 's':
      displayStatus();
      showRecommendations();
      break;
    case 'switch':
    case 'sw':
      if (switchToElectronNode()) {
        displayStatus();
      }
      break;
    case 'help':
    case 'h':
    default:
      log('Node.js Version Manager for PersonalFlow CRM', 'info');
      log('==========================================', 'info');
      log('', 'info');
      log('Commands:', 'info');
      log('  status (s)   - Show current version status', 'info');
      log('  switch (sw)  - Switch to Electron-compatible Node.js', 'info');
      log('  help (h)     - Show this help', 'info');
      log('', 'info');
      log('The project automatically rebuilds native modules:', 'info');
      log('  • Before Electron dev: rebuilds for Node.js 18', 'success');
      log('  • Before tests: rebuilds for current Node.js', 'success');
      break;
  }
}

if (require.main === module) {
  main();
} 
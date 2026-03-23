#!/usr/bin/env node

/**
 * Script to backup databases (both production and development)
 * 
 * Usage: 
 *   npm run db:backup       - Backup both databases
 *   npm run db:backup prod  - Backup production database only
 *   npm run db:backup dev   - Backup development database only
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// Color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

// Determine the userData path based on platform
function getUserDataPath() {
  const platform = process.platform;
  const homeDir = os.homedir();
  const appName = 'personalflow';
  
  switch (platform) {
    case 'darwin': // macOS
      return path.join(homeDir, 'Library', 'Application Support', appName);
    case 'win32': // Windows
      return path.join(process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), appName);
    case 'linux':
      return path.join(homeDir, '.config', appName);
    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

function backupDatabase(dbType) {
  const userDataPath = getUserDataPath();
  const backupsDir = path.join(userDataPath, 'backups');
  
  // Create backups directory if it doesn't exist
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
    console.log(`${colors.green}✓ Created backups directory${colors.reset}`);
  }
  
  const dbName = dbType === 'prod' ? 'database.db' : 'database-dev.db';
  const dbPath = path.join(userDataPath, dbName);
  const label = dbType === 'prod' ? 'Production' : 'Development';
  
  console.log(`\n${colors.cyan}Backing up ${label} database...${colors.reset}`);
  
  if (!fs.existsSync(dbPath)) {
    console.log(`${colors.yellow}⚠ ${label} database not found, skipping${colors.reset}`);
    return false;
  }
  
  const stats = fs.statSync(dbPath);
  const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
  
  const timestamp = formatDate(new Date());
  const backupName = `${dbType}-${timestamp}.db`;
  const backupPath = path.join(backupsDir, backupName);
  
  try {
    fs.copyFileSync(dbPath, backupPath);
    console.log(`${colors.green}✓ ${label} database backed up${colors.reset}`);
    console.log(`  ${colors.blue}File:${colors.reset} ${backupName}`);
    console.log(`  ${colors.blue}Size:${colors.reset} ${sizeMB} MB`);
    console.log(`  ${colors.blue}Location:${colors.reset} ${backupsDir}`);
    
    // Also backup related files if they exist
    const relatedFiles = ['-shm', '-wal'];
    for (const ext of relatedFiles) {
      const srcFile = dbPath + ext;
      if (fs.existsSync(srcFile)) {
        const destFile = backupPath + ext;
        fs.copyFileSync(srcFile, destFile);
        console.log(`  ${colors.green}✓ Also backed up ${path.basename(srcFile)}${colors.reset}`);
      }
    }
    
    return true;
  } catch (error) {
    console.error(`${colors.red}✗ Failed to backup ${label} database: ${error.message}${colors.reset}`);
    return false;
  }
}

function listBackups() {
  const userDataPath = getUserDataPath();
  const backupsDir = path.join(userDataPath, 'backups');
  
  if (!fs.existsSync(backupsDir)) {
    return;
  }
  
  const files = fs.readdirSync(backupsDir)
    .filter(f => f.endsWith('.db'))
    .sort()
    .reverse();
  
  if (files.length > 0) {
    console.log(`\n${colors.cyan}Existing backups:${colors.reset}`);
    files.slice(0, 10).forEach(file => {
      const filePath = path.join(backupsDir, file);
      const stats = fs.statSync(filePath);
      const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
      const type = file.startsWith('prod') ? '[PROD]' : '[DEV] ';
      console.log(`  ${colors.blue}${type}${colors.reset} ${file} (${sizeMB} MB)`);
    });
    
    if (files.length > 10) {
      console.log(`  ${colors.yellow}... and ${files.length - 10} more${colors.reset}`);
    }
  }
}

async function main() {
  console.log(`${colors.cyan}${colors.bright}=== Database Backup Tool ===${colors.reset}\n`);
  
  const arg = process.argv[2];
  let backupProd = true;
  let backupDev = true;
  
  if (arg === 'prod') {
    backupDev = false;
    console.log(`${colors.blue}Mode: Production only${colors.reset}`);
  } else if (arg === 'dev') {
    backupProd = false;
    console.log(`${colors.blue}Mode: Development only${colors.reset}`);
  } else {
    console.log(`${colors.blue}Mode: Both databases${colors.reset}`);
  }
  
  const userDataPath = getUserDataPath();
  console.log(`${colors.blue}User Data Path:${colors.reset} ${userDataPath}`);
  
  let success = false;
  
  if (backupProd) {
    success = backupDatabase('prod') || success;
  }
  
  if (backupDev) {
    success = backupDatabase('dev') || success;
  }
  
  if (success) {
    listBackups();
    console.log(`\n${colors.green}${colors.bright}✓ Backup complete!${colors.reset}`);
  } else {
    console.log(`\n${colors.yellow}No databases were backed up${colors.reset}`);
  }
}

// Run the backup
main();
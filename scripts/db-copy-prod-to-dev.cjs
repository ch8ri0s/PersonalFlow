#!/usr/bin/env node

/**
 * Script to copy production database to development database
 * Use this for testing with real data in development environment
 * 
 * Usage: npm run db:copy-to-dev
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
  
  // Use the production app name for the source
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

async function copyDatabase() {
  try {
    console.log(`${colors.cyan}${colors.bright}=== Database Copy Tool ===${colors.reset}\n`);
    
    const userDataPath = getUserDataPath();
    const prodDbPath = path.join(userDataPath, 'database.db');
    const devDbPath = path.join(userDataPath, 'database-dev.db');
    
    console.log(`${colors.blue}Platform:${colors.reset} ${process.platform}`);
    console.log(`${colors.blue}User Data Path:${colors.reset} ${userDataPath}`);
    console.log(`${colors.blue}Production DB:${colors.reset} ${prodDbPath}`);
    console.log(`${colors.blue}Development DB:${colors.reset} ${devDbPath}\n`);
    
    // Check if production database exists
    if (!fs.existsSync(prodDbPath)) {
      console.error(`${colors.red}✗ Production database not found at: ${prodDbPath}${colors.reset}`);
      console.log(`${colors.yellow}Please run the production app at least once to create the database.${colors.reset}`);
      process.exit(1);
    }
    
    // Get file sizes
    const prodStats = fs.statSync(prodDbPath);
    const prodSizeMB = (prodStats.size / (1024 * 1024)).toFixed(2);
    console.log(`${colors.green}✓ Found production database (${prodSizeMB} MB)${colors.reset}`);
    
    // Check if dev database already exists
    if (fs.existsSync(devDbPath)) {
      const devStats = fs.statSync(devDbPath);
      const devSizeMB = (devStats.size / (1024 * 1024)).toFixed(2);
      console.log(`${colors.yellow}⚠ Development database already exists (${devSizeMB} MB)${colors.reset}`);
      
      // Create backup
      const backupPath = `${devDbPath}.backup-${Date.now()}`;
      console.log(`${colors.blue}Creating backup: ${path.basename(backupPath)}${colors.reset}`);
      fs.copyFileSync(devDbPath, backupPath);
      console.log(`${colors.green}✓ Backup created${colors.reset}`);
    }
    
    // Copy production to development
    console.log(`\n${colors.cyan}Copying production database to development...${colors.reset}`);
    fs.copyFileSync(prodDbPath, devDbPath);
    
    // Verify the copy
    const newDevStats = fs.statSync(devDbPath);
    const newDevSizeMB = (newDevStats.size / (1024 * 1024)).toFixed(2);
    
    if (newDevStats.size === prodStats.size) {
      console.log(`${colors.green}${colors.bright}✓ Successfully copied production database to development!${colors.reset}`);
      console.log(`${colors.green}  Size: ${newDevSizeMB} MB${colors.reset}`);
      console.log(`\n${colors.cyan}You can now run the app in development mode with production data.${colors.reset}`);
      console.log(`${colors.cyan}Use: npm run dev${colors.reset}`);
    } else {
      console.error(`${colors.red}✗ Copy verification failed - file sizes don't match${colors.reset}`);
      process.exit(1);
    }
    
    // Also copy related files if they exist
    const relatedFiles = [
      'database.db-shm',
      'database.db-wal'
    ];
    
    for (const file of relatedFiles) {
      const srcFile = path.join(userDataPath, file);
      if (fs.existsSync(srcFile)) {
        const destFile = path.join(userDataPath, file.replace('database.db', 'database-dev.db'));
        fs.copyFileSync(srcFile, destFile);
        console.log(`${colors.green}✓ Also copied ${file}${colors.reset}`);
      }
    }
    
  } catch (error) {
    console.error(`${colors.red}${colors.bright}Error:${colors.reset} ${colors.red}${error.message}${colors.reset}`);
    process.exit(1);
  }
}

// Run the copy
copyDatabase();
#!/usr/bin/env node

/**
 * Script to display information about production and development databases
 * 
 * Usage: npm run db:info
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

// Color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m'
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

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleString();
}

function getDatabaseInfo(dbPath, label) {
  console.log(`\n${colors.cyan}${colors.bright}═══ ${label} Database ═══${colors.reset}`);
  
  if (!fs.existsSync(dbPath)) {
    console.log(`${colors.yellow}  ⚠ Database not found${colors.reset}`);
    console.log(`${colors.dim}  Path: ${dbPath}${colors.reset}`);
    return null;
  }
  
  const stats = fs.statSync(dbPath);
  console.log(`${colors.green}  ✓ Database exists${colors.reset}`);
  console.log(`${colors.blue}  Path:${colors.reset} ${dbPath}`);
  console.log(`${colors.blue}  Size:${colors.reset} ${formatBytes(stats.size)}`);
  console.log(`${colors.blue}  Modified:${colors.reset} ${formatDate(stats.mtime)}`);
  
  try {
    // Open database in readonly mode to get more info
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    
    // Get table counts
    const tables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name NOT LIKE 'sqlite_%'
      ORDER BY name
    `).all();
    
    console.log(`${colors.blue}  Tables:${colors.reset} ${tables.length}`);
    
    // Get record counts for key tables
    const tableCounts = {};
    let totalRecords = 0;
    
    for (const table of tables) {
      try {
        const count = db.prepare(`SELECT COUNT(*) as count FROM "${table.name}"`).get().count;
        tableCounts[table.name] = count;
        totalRecords += count;
      } catch (e) {
        tableCounts[table.name] = 'error';
      }
    }
    
    // Show main table counts
    const mainTables = ['contacts', 'companies', 'reminders', 'activities'];
    console.log(`${colors.magenta}  Record Counts:${colors.reset}`);
    
    for (const tableName of mainTables) {
      if (tableCounts[tableName] !== undefined) {
        const count = tableCounts[tableName];
        const countStr = count === 'error' ? 'Error' : count.toString();
        console.log(`    • ${tableName}: ${colors.bright}${countStr}${colors.reset}`);
      }
    }
    
    // Show other tables with records
    const otherTables = Object.entries(tableCounts)
      .filter(([name, count]) => !mainTables.includes(name) && count > 0 && count !== 'error')
      .sort((a, b) => b[1] - a[1]);
    
    if (otherTables.length > 0) {
      console.log(`${colors.dim}  Other tables with data:${colors.reset}`);
      otherTables.slice(0, 5).forEach(([name, count]) => {
        console.log(`${colors.dim}    • ${name}: ${count}${colors.reset}`);
      });
      if (otherTables.length > 5) {
        console.log(`${colors.dim}    ... and ${otherTables.length - 5} more${colors.reset}`);
      }
    }
    
    console.log(`${colors.blue}  Total Records:${colors.reset} ${colors.bright}${totalRecords}${colors.reset}`);
    
    // Get database version if available
    try {
      const version = db.prepare('PRAGMA user_version').get()['user_version'];
      if (version > 0) {
        console.log(`${colors.blue}  Schema Version:${colors.reset} ${version}`);
      }
    } catch (e) {
      // Ignore version errors
    }
    
    db.close();
    
    return {
      exists: true,
      size: stats.size,
      modified: stats.mtime,
      tables: tables.length,
      totalRecords,
      tableCounts
    };
    
  } catch (error) {
    console.log(`${colors.red}  ✗ Error reading database: ${error.message}${colors.reset}`);
    return null;
  }
}

async function main() {
  console.log(`${colors.cyan}${colors.bright}=== Database Information Tool ===${colors.reset}`);
  
  const userDataPath = getUserDataPath();
  console.log(`\n${colors.blue}Platform:${colors.reset} ${process.platform}`);
  console.log(`${colors.blue}User Data:${colors.reset} ${userDataPath}`);
  
  const prodDbPath = path.join(userDataPath, 'database.db');
  const devDbPath = path.join(userDataPath, 'database-dev.db');
  
  const prodInfo = getDatabaseInfo(prodDbPath, 'PRODUCTION');
  const devInfo = getDatabaseInfo(devDbPath, 'DEVELOPMENT');
  
  // Show backups info
  const backupsDir = path.join(userDataPath, 'backups');
  if (fs.existsSync(backupsDir)) {
    const backupFiles = fs.readdirSync(backupsDir).filter(f => f.endsWith('.db'));
    if (backupFiles.length > 0) {
      console.log(`\n${colors.cyan}${colors.bright}═══ Backups ═══${colors.reset}`);
      console.log(`${colors.blue}  Count:${colors.reset} ${backupFiles.length} backup(s)`);
      console.log(`${colors.blue}  Location:${colors.reset} ${backupsDir}`);
      
      // Show recent backups
      const recent = backupFiles.sort().reverse().slice(0, 3);
      if (recent.length > 0) {
        console.log(`${colors.magenta}  Recent:${colors.reset}`);
        recent.forEach(file => {
          const type = file.startsWith('prod') ? '[PROD]' : '[DEV] ';
          const filePath = path.join(backupsDir, file);
          const size = fs.statSync(filePath).size;
          console.log(`    ${colors.blue}${type}${colors.reset} ${file} (${formatBytes(size)})`);
        });
      }
    }
  }
  
  // Summary
  console.log(`\n${colors.cyan}${colors.bright}═══ Summary ═══${colors.reset}`);
  
  if (!prodInfo && !devInfo) {
    console.log(`${colors.yellow}  No databases found. Run the application to create them.${colors.reset}`);
  } else {
    if (prodInfo) {
      console.log(`${colors.green}  ✓ Production database is active${colors.reset}`);
    }
    if (devInfo) {
      console.log(`${colors.green}  ✓ Development database is active${colors.reset}`);
    }
    
    console.log(`\n${colors.dim}  Commands:${colors.reset}`);
    console.log(`${colors.dim}    • npm run db:copy-to-dev  - Copy production to development${colors.reset}`);
    console.log(`${colors.dim}    • npm run db:backup        - Backup both databases${colors.reset}`);
    console.log(`${colors.dim}    • npm run dev              - Run with development database${colors.reset}`);
    console.log(`${colors.dim}    • npm run build && open... - Run with production database${colors.reset}`);
  }
}

// Run the info tool
main();
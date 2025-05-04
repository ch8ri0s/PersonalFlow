/**
 * TypeScript Migration Helper
 * 
 * This script helps automate common TypeScript conversion tasks:
 * 1. Fix import paths (.jsx -> .tsx or removing extensions)
 * 2. Add basic interface definitions
 * 3. Apply common type fixes
 * 
 * Usage: node ts-migration-helper.js [command] [options]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RENDERER_DIR = 'src/renderer/src';

// Command: Fix import paths in all TSX files
function fixImportPaths() {
  console.log('🔍 Fixing import paths in all TypeScript files...');
  
  // Find all .tsx files
  const tsxFiles = findTsxFiles(RENDERER_DIR);
  
  let fixedCount = 0;
  
  tsxFiles.forEach(filePath => {
    let content = fs.readFileSync(filePath, 'utf8');
    
    // Replace import paths ending with .jsx with either .tsx or nothing
    const oldContent = content;
    content = content.replace(/from ['"](.*?)\.jsx['"]/g, 'from \'$1\'');
    
    if (oldContent !== content) {
      fs.writeFileSync(filePath, content, 'utf8');
      fixedCount++;
      console.log(`✓ Fixed imports in: ${filePath}`);
    }
  });
  
  console.log(`\n✅ Fixed imports in ${fixedCount} files\n`);
}

// Command: Add window.api types to global.d.ts
function updateGlobalTypes() {
  console.log('🔧 Updating TypeScript global type definitions...');
  
  // Define content for global.d.ts
  const globalDtsContent = `/**
 * Global type definitions for the application
 */

interface Window {
  api: {
    // System & Settings
    saveSettings: (settings: Record<string, any>) => Promise<void>;
    getSettings: () => Promise<Record<string, any>>;
    resetDatabase: () => Promise<void>;
    getAppVersion: () => Promise<string>;
    log: (level: string, message: string, meta?: any) => Promise<void>;
    
    // Organizations
    'organization:create': (data: any) => Promise<any>;
    'organization:update': (id: string, data: any) => Promise<any>;
    'organization:delete': (id: string) => Promise<any>;
    'organization:getAll': (params?: any) => Promise<any>;
    'organization:getById': (id: string) => Promise<any>;
    'organization:getByUser': (userId: string) => Promise<any>;
    'organization:search': (query: string) => Promise<any>;
    getOrganizations: () => Promise<any>;
    
    // Contacts
    'contact:create': (data: any) => Promise<any>;
    'contact:update': (id: string, data: any) => Promise<any>;
    'contact:delete': (id: string) => Promise<any>;
    'contact:getAll': (params?: any) => Promise<any>;
    'contact:getById': (id: string) => Promise<any>;
    'contact:getByUser': (userId: string) => Promise<any>;
    'contact:getByOrg': (orgId: string) => Promise<any>;
    'contact:search': (query: string) => Promise<any>;
    'contact:addTag': (contactId: string, tagId: string) => Promise<any>;
    'contact:removeTag': (contactId: string, tagId: string) => Promise<any>;
    'contact:getTags': (contactId: string) => Promise<any>;
    'contact:updateLastContacted': (contactId: string, timestamp: number) => Promise<any>;
    getContacts: () => Promise<any>;
    getContactById: (id: string) => Promise<any>;
    getNotesByContactId: (contactId: string) => Promise<any>;
    getRemindersByContactId: (contactId: string) => Promise<any>;
    deleteContact: (id: string) => Promise<any>;
    
    // Reminders
    completeReminder: (id: string) => Promise<any>;
    getUpcomingReminders: () => Promise<any>;
    
    // Sync
    startSync: () => Promise<any>;
    
    // Other services as needed
  };
}`;

  // Create or update global.d.ts
  const globalDtsPath = path.join(RENDERER_DIR, 'types', 'global.d.ts');
  
  // Ensure directory exists
  const dir = path.dirname(globalDtsPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  fs.writeFileSync(globalDtsPath, globalDtsContent, 'utf8');
  console.log(`✓ Created/updated: ${globalDtsPath}`);
}

// Command: Add basic prop interfaces to a component
function addBasicInterfaces(filePath) {
  console.log(`🔧 Adding basic interfaces to: ${filePath}`);
  
  if (!fs.existsSync(filePath)) {
    console.error(`❌ File not found: ${filePath}`);
    return;
  }
  
  let content = fs.readFileSync(filePath, 'utf8');
  const componentName = path.basename(filePath, '.tsx');
  
  // Check if file already has interfaces
  if (content.includes('interface ')) {
    console.log(`⚠️ File already contains interfaces, skipping: ${filePath}`);
    return;
  }
  
  // Add import for React.FC
  if (!content.includes('React.FC')) {
    content = content.replace(
      /import React([^;]*);/,
      `import React, { FC }$1;`
    );
  }
  
  // Try to detect props
  const propsMatch = content.match(/const\s+(\w+)\s*=\s*\(\s*\{\s*([^}]*)\}\s*\)/);
  
  if (propsMatch) {
    const props = propsMatch[2].split(',')
      .map(prop => prop.trim())
      .filter(prop => prop.length > 0);
    
    // Generate interface
    const interfaceName = `${componentName}Props`;
    const interfaceContent = `interface ${interfaceName} {\n  ${props.map(prop => `${prop}: any;`).join('\n  ')}\n}\n\n`;
    
    // Insert interface before component declaration
    content = content.replace(
      /const\s+(\w+)\s*=\s*\(\s*\{/,
      `${interfaceContent}const $1: React.FC<${interfaceName}> = ({`
    );
    
    // Write updated content
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`✓ Added ${interfaceName} to: ${filePath}`);
  } else {
    console.log(`⚠️ Could not detect props pattern in: ${filePath}`);
  }
}

// Helper to find all .tsx files in a directory
function findTsxFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  
  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      findTsxFiles(filePath, fileList);
    } else if (file.endsWith('.tsx')) {
      fileList.push(filePath);
    }
  });
  
  return fileList;
}

// Command: run TypeScript check and report errors
function runTypeCheck() {
  console.log('🔍 Running TypeScript check on renderer...');
  
  try {
    const output = execSync('npm run typecheck:renderer', { encoding: 'utf8' });
    console.log('✅ TypeScript check completed with no errors');
    return [];
  } catch (error) {
    console.log('⚠️ TypeScript check found errors:');
    
    // Parse errors from output
    const errors = error.stdout.match(/src\/.*?\.tsx:\d+:\d+[\s\S]*?(?=src\/|$)/g) || [];
    
    // Group errors by file
    const errorsByFile = {};
    errors.forEach(error => {
      const fileMatch = error.match(/src\/(.*?\.tsx):/);
      if (fileMatch) {
        const file = fileMatch[1];
        if (!errorsByFile[file]) {
          errorsByFile[file] = [];
        }
        errorsByFile[file].push(error.trim());
      }
    });
    
    // Display summary
    console.log(`\nFound errors in ${Object.keys(errorsByFile).length} files:`);
    Object.keys(errorsByFile).forEach(file => {
      console.log(`\n${file}: ${errorsByFile[file].length} errors`);
    });
    
    return errorsByFile;
  }
}

// Main function
function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  
  switch(command) {
    case 'fix-imports':
      fixImportPaths();
      break;
    case 'update-globals':
      updateGlobalTypes();
      break;
    case 'add-interfaces':
      const filePath = args[1];
      if (!filePath) {
        console.error('❌ Please provide a file path');
        return;
      }
      addBasicInterfaces(filePath);
      break;
    case 'typecheck':
      runTypeCheck();
      break;
    case 'fix-all':
      fixImportPaths();
      updateGlobalTypes();
      // Process all components
      const tsxFiles = findTsxFiles(RENDERER_DIR);
      tsxFiles.forEach(file => {
        if (file.includes('/components/') || file.includes('/pages/')) {
          addBasicInterfaces(file);
        }
      });
      console.log('\n🔍 Running TypeScript check after fixes...');
      runTypeCheck();
      break;
    default:
      console.log(`
TypeScript Migration Helper

Commands:
  fix-imports       - Fix import paths in all TypeScript files
  update-globals    - Update global.d.ts with window.api types
  add-interfaces    - Add basic interfaces to a component (requires file path)
  typecheck         - Run TypeScript check and report errors
  fix-all           - Run all fixes in sequence
      `);
  }
}

main(); 
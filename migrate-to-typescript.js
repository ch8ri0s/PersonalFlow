/**
 * Script to help migrate JSX files to TypeScript by renaming them to TSX
 * 
 * Usage: 
 * node migrate-to-typescript.js
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RENDERER_SRC_DIR = 'src/renderer/src';

// Recursively get all JSX files
function getJsxFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  
  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      getJsxFiles(filePath, fileList);
    } else if (file.endsWith('.jsx')) {
      fileList.push(filePath);
    }
  });
  
  return fileList;
}

// Convert JSX to TSX by renaming
function migrateJsxToTsx(filePath) {
  const tsxPath = filePath.replace('.jsx', '.tsx');
  console.log(`Migrating: ${filePath} → ${tsxPath}`);
  
  try {
    // Copy the file content (we don't modify it yet)
    const content = fs.readFileSync(filePath, 'utf8');
    fs.writeFileSync(tsxPath, content);
    console.log(`✓ Created: ${tsxPath}`);
    
    // Output reminder to convert the file content
    console.log(`  Note: Update ${tsxPath} to use TypeScript features`);
  } catch (error) {
    console.error(`✗ Error migrating ${filePath}: ${error.message}`);
  }
}

// Main function
function main() {
  console.log('Starting JSX → TSX migration in renderer...');
  
  // Get all JSX files
  const jsxFiles = getJsxFiles(RENDERER_SRC_DIR);
  console.log(`Found ${jsxFiles.length} JSX files to migrate`);
  
  // Migrate each file
  jsxFiles.forEach(filePath => {
    migrateJsxToTsx(filePath);
  });
  
  console.log('\nMigration complete!');
  console.log('\nNext steps:');
  console.log('1. Add type annotations to all TSX files');
  console.log('2. Update imports to remove .jsx extensions');
  console.log('3. Run "npm run typecheck:renderer" to verify TypeScript conversion');
}

// Run the script
main(); 
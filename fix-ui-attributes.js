/**
 * Script to fix common TypeScript UI attribute issues
 * - Converts textarea rows="number" from string to numeric value
 *
 * Usage:
 * node fix-ui-attributes.js
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const RENDERER_DIR = 'src/renderer/src';
const EXTENSIONS = ['.tsx', '.jsx'];
const ATTRIBUTE_FIXES = [
  {
    pattern: /rows="(\d+)"/g,
    replacement: (match, rowNum) => `rows={${parseInt(rowNum, 10)}}`
  }
];

// Find all target files recursively
function findTargetFiles(dir, filesList = []) {
  const files = fs.readdirSync(dir);
  
  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      findTargetFiles(filePath, filesList);
    } else if (EXTENSIONS.includes(path.extname(file))) {
      filesList.push(filePath);
    }
  });
  
  return filesList;
}

// Fix attributes in a file
function fixFileAttributes(filePath) {
  console.log(`Processing: ${filePath}`);
  let content = fs.readFileSync(filePath, 'utf8');
  let changes = 0;
  
  ATTRIBUTE_FIXES.forEach(({ pattern, replacement }) => {
    const originalContent = content;
    content = content.replace(pattern, replacement);
    
    if (content !== originalContent) {
      changes += (originalContent.match(pattern) || []).length;
    }
  });
  
  if (changes > 0) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`✓ Fixed ${changes} issue(s) in ${filePath}`);
  }
  
  return changes;
}

// Main function
function main() {
  const targetDir = path.join(__dirname, RENDERER_DIR);
  console.log(`Looking for files in: ${targetDir}`);
  
  const files = findTargetFiles(targetDir);
  console.log(`Found ${files.length} files to process`);
  
  let totalChanges = 0;
  files.forEach(file => {
    totalChanges += fixFileAttributes(file);
  });
  
  console.log(`\nCompleted with ${totalChanges} fixes across ${files.length} files.`);
}

// Run the script
main(); 
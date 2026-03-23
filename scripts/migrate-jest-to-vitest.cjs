#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Find all test files that need migration
const testDirs = ['tests', 'src'];
const testExtensions = ['.test.ts', '.test.tsx', '.test.js', '.test.jsx', '.spec.ts', '.spec.tsx', '.spec.js', '.spec.jsx'];

function findTestFiles(dir) {
  const files = [];
  
  function walkDir(currentDir) {
    if (!fs.existsSync(currentDir)) return;
    
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      
      if (entry.isDirectory() && !['node_modules', 'dist', 'dist-electron', 'coverage', 'build', 'release'].includes(entry.name)) {
        walkDir(fullPath);
      } else if (entry.isFile()) {
        const hasTestExtension = testExtensions.some(ext => entry.name.endsWith(ext));
        if (hasTestExtension) {
          files.push(fullPath);
        }
      }
    }
  }
  
  walkDir(dir);
  return files;
}

function migrateFileContent(content) {
  let migrated = content;
  
  // Replace Jest imports with Vitest imports
  migrated = migrated.replace(/import\s+\{\s*jest\s*\}\s+from\s+['"]@jest\/globals['"];?/g, 'import { vi } from "vitest";');
  migrated = migrated.replace(/import\s+\{\s*([^}]*,\s*)?jest(\s*,\s*[^}]*)?\s*\}\s+from\s+['"]@jest\/globals['"];?/g, (match, before, after) => {
    const parts = [];
    if (before) parts.push(before.replace(/,$/, ''));
    parts.push('vi');
    if (after) parts.push(after.replace(/^,\s*/, ''));
    return `import { ${parts.join(', ')} } from "vitest";`;
  });
  
  // Replace @testing-library/jest-dom with vitest version
  migrated = migrated.replace(/import\s+['"]@testing-library\/jest-dom['"];?/g, 'import "@testing-library/jest-dom/vitest";');
  
  // Replace Jest global functions with Vitest equivalents
  migrated = migrated.replace(/\bjest\.fn\b/g, 'vi.fn');
  migrated = migrated.replace(/\bjest\.mock\b/g, 'vi.mock');
  migrated = migrated.replace(/\bjest\.spyOn\b/g, 'vi.spyOn');
  migrated = migrated.replace(/\bjest\.clearAllMocks\b/g, 'vi.clearAllMocks');
  migrated = migrated.replace(/\bjest\.resetAllMocks\b/g, 'vi.resetAllMocks');
  migrated = migrated.replace(/\bjest\.restoreAllMocks\b/g, 'vi.restoreAllMocks');
  migrated = migrated.replace(/\bjest\.resetModules\b/g, 'vi.resetModules');
  migrated = migrated.replace(/\bjest\.mocked\b/g, 'vi.mocked');
  migrated = migrated.replace(/\bjest\.hoisted\b/g, 'vi.hoisted');
  
  // Replace Jest timer mocks
  migrated = migrated.replace(/\bjest\.useFakeTimers\b/g, 'vi.useFakeTimers');
  migrated = migrated.replace(/\bjest\.useRealTimers\b/g, 'vi.useRealTimers');
  migrated = migrated.replace(/\bjest\.runAllTimers\b/g, 'vi.runAllTimers');
  migrated = migrated.replace(/\bjest\.runOnlyPendingTimers\b/g, 'vi.runOnlyPendingTimers');
  migrated = migrated.replace(/\bjest\.advanceTimersByTime\b/g, 'vi.advanceTimersByTime');
  
  // Replace Jest config references
  migrated = migrated.replace(/\bjest\.config\b/g, 'vitest.config');
  
  return migrated;
}

function migrateFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const migratedContent = migrateFileContent(content);
    
    if (content !== migratedContent) {
      fs.writeFileSync(filePath, migratedContent, 'utf8');
      console.log(`✅ Migrated: ${filePath}`);
      return true;
    } else {
      console.log(`⏭️ No changes needed: ${filePath}`);
      return false;
    }
  } catch (error) {
    console.error(`❌ Error migrating ${filePath}:`, error.message);
    return false;
  }
}

function main() {
  console.log('🔄 Starting Jest to Vitest migration...\n');
  
  let totalFiles = 0;
  let migratedFiles = 0;
  
  for (const dir of testDirs) {
    if (fs.existsSync(dir)) {
      const files = findTestFiles(dir);
      console.log(`📁 Found ${files.length} test files in ${dir}/`);
      
      for (const file of files) {
        totalFiles++;
        if (migrateFile(file)) {
          migratedFiles++;
        }
      }
    }
  }
  
  console.log(`\n✨ Migration complete!`);
  console.log(`📊 Total files processed: ${totalFiles}`);
  console.log(`🔄 Files migrated: ${migratedFiles}`);
  console.log(`⏭️ Files unchanged: ${totalFiles - migratedFiles}`);
  
  if (migratedFiles > 0) {
    console.log('\n📝 Next steps:');
    console.log('1. Run tests with: npm test');
    console.log('2. Check for any remaining Jest references');
    console.log('3. Update any custom Jest configurations');
  }
}

if (require.main === module) {
  main();
}

module.exports = { migrateFileContent, migrateFile };
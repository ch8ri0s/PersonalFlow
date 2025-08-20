#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const glob = require('glob');

/**
 * Migration script to convert Jest test files to Vitest syntax
 */

function migrateFileContent(content) {
  let migrated = content;

  // Replace Jest imports with Vitest imports
  migrated = migrated.replace(
    /import\s+\{\s*jest\s*\}\s+from\s+['"]@jest\/globals['"]/g,
    "import { vi } from 'vitest'"
  );

  // Replace jest.mock with vi.mock
  migrated = migrated.replace(/jest\.mock\(/g, 'vi.mock(');

  // Replace jest.fn() with vi.fn()
  migrated = migrated.replace(/jest\.fn\(/g, 'vi.fn(');

  // Replace jest.spyOn with vi.spyOn
  migrated = migrated.replace(/jest\.spyOn\(/g, 'vi.spyOn(');

  // Replace jest.clearAllMocks with vi.clearAllMocks
  migrated = migrated.replace(/jest\.clearAllMocks\(/g, 'vi.clearAllMocks(');

  // Replace jest.resetAllMocks with vi.resetAllMocks
  migrated = migrated.replace(/jest\.resetAllMocks\(/g, 'vi.resetAllMocks(');

  // Replace jest.restoreAllMocks with vi.restoreAllMocks
  migrated = migrated.replace(/jest\.restoreAllMocks\(/g, 'vi.restoreAllMocks(');

  // Replace jest.mocked with vi.mocked
  migrated = migrated.replace(/jest\.mocked\(/g, 'vi.mocked(');

  // Replace jest.doMock with vi.doMock
  migrated = migrated.replace(/jest\.doMock\(/g, 'vi.doMock(');

  // Replace jest.dontMock with vi.doUnmock
  migrated = migrated.replace(/jest\.dontMock\(/g, 'vi.doUnmock(');

  // Replace jest.unmock with vi.unmock
  migrated = migrated.replace(/jest\.unmock\(/g, 'vi.unmock(');

  // Replace jest.setSystemTime with vi.setSystemTime
  migrated = migrated.replace(/jest\.setSystemTime\(/g, 'vi.setSystemTime(');

  // Replace jest.useFakeTimers with vi.useFakeTimers
  migrated = migrated.replace(/jest\.useFakeTimers\(/g, 'vi.useFakeTimers(');

  // Replace jest.useRealTimers with vi.useRealTimers
  migrated = migrated.replace(/jest\.useRealTimers\(/g, 'vi.useRealTimers(');

  // Replace jest.advanceTimersByTime with vi.advanceTimersByTime
  migrated = migrated.replace(/jest\.advanceTimersByTime\(/g, 'vi.advanceTimersByTime(');

  // Replace jest.runAllTimers with vi.runAllTimers
  migrated = migrated.replace(/jest\.runAllTimers\(/g, 'vi.runAllTimers(');

  // Replace @jest/globals usage
  migrated = migrated.replace(
    /from\s+['"]@jest\/globals['"]/g,
    "from 'vitest'"
  );

  // Add vi import if jest functions are used but no vi import exists
  if (migrated.includes('vi.') && !migrated.includes("import { vi }")) {
    migrated = `import { vi } from 'vitest';\n${migrated}`;
  }

  // Remove testSetup imports that don't exist
  migrated = migrated.replace(/import\s+['"][\.\/]*testSetup['"];?\n?/g, '');

  return migrated;
}

function migrateTestFiles() {
  const testPatterns = [
    'tests/**/*.test.{js,ts,jsx,tsx}',
    'src/**/*.test.{js,ts,jsx,tsx}'
  ];

  let migratedCount = 0;

  testPatterns.forEach(pattern => {
    const files = glob.sync(pattern, { 
      cwd: process.cwd(),
      ignore: ['node_modules/**', 'dist/**', 'coverage/**'] 
    });

    files.forEach(file => {
      const filePath = path.resolve(file);
      
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const migratedContent = migrateFileContent(content);
        
        if (content !== migratedContent) {
          fs.writeFileSync(filePath, migratedContent, 'utf8');
          console.log(`✅ Migrated: ${file}`);
          migratedCount++;
        }
      } catch (error) {
        console.error(`❌ Error migrating ${file}:`, error.message);
      }
    });
  });

  console.log(`\n🎉 Migration complete! Migrated ${migratedCount} files.`);
}

// Run migration
if (require.main === module) {
  console.log('🔄 Starting Jest to Vitest migration...\n');
  migrateTestFiles();
}

module.exports = { migrateFileContent, migrateTestFiles };
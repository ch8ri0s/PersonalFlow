#!/usr/bin/env node

/**
 * Test script to verify native modules are properly built
 */

const path = require('path');

const MODULES_TO_TEST = [
  'better-sqlite3-multiple-ciphers',
  'better-sqlite3',
  'bcrypt'
];

console.log('Testing native modules...\n');
console.log('Node version:', process.version);
console.log('Node ABI:', process.versions.modules);
console.log('Architecture:', process.arch);
console.log('Platform:', process.platform);
console.log('---\n');

let allPass = true;

for (const moduleName of MODULES_TO_TEST) {
  try {
    const module = require(moduleName);
    console.log(`✅ ${moduleName} - loaded successfully`);

    // Test basic functionality
    if (moduleName === 'better-sqlite3-multiple-ciphers' || moduleName === 'better-sqlite3') {
      const Database = module;
      const db = new Database(':memory:');
      db.exec('CREATE TABLE test (id INTEGER)');
      db.close();
      console.log(`   └─ SQLite functionality verified`);
    } else if (moduleName === 'bcrypt') {
      const hash = module.hashSync('test', 10);
      console.log(`   └─ Bcrypt functionality verified`);
    }
  } catch (error) {
    console.error(`❌ ${moduleName} - failed to load`);
    console.error(`   └─ Error: ${error.message}`);
    allPass = false;
  }
}

console.log('\n---');
if (allPass) {
  console.log('✅ All native modules working correctly');
  process.exit(0);
} else {
  console.error('❌ Some modules failed to load');
  console.error('Run: npm run rebuild:electron');
  process.exit(1);
}
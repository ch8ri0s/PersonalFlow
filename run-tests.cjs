#!/usr/bin/env node

const { execSync } = require('child_process');

console.log('Running tests sequentially...');

const testFiles = [
  'src/__tests__/basic.test.js',
  'src/renderer/src/components/__tests__/OrganizationDetail.test.jsx',
  'src/renderer/src/components/__tests__/OrganizationForm.test.jsx',
  'src/renderer/src/components/__tests__/OrganizationList.test.jsx',
];

let success = 0;
let failures = 0;

testFiles.forEach((testFile) => {
  try {
    console.log(`\n\n=== Running test: ${testFile} ===\n`);
    execSync(`npx jest ${testFile} --config=jest.config.cjs --no-cache`, {
      stdio: 'inherit',
    });
    console.log(`\n=== Test passed: ${testFile} ===`);
    success++;
  } catch (error) {
    console.log(`\n=== Test failed: ${testFile} ===`);
    failures++;
  }
});

console.log(`\n\n=== Test summary ===`);
console.log(`Passed: ${success}`);
console.log(`Failed: ${failures}`);

process.exit(failures > 0 ? 1 : 0);

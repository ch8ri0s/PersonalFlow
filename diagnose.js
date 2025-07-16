#!/usr/bin/env node

import { execSync } from 'child_process';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('=== JEST DIAGNOSTIC TOOL ===');
console.log('Node version:', process.version);
console.log('Working directory:', process.cwd());
console.log('\n=== PACKAGE.JSON ===');
const packageJson = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
console.log('Type:', packageJson.type);
console.log('Test script:', packageJson.scripts.test);

try {
  console.log('\n=== TESTING BASIC TEST ===');
  const basicTestResult = execSync('npm run test:basic -- --no-cache', {
    stdio: 'pipe',
  }).toString();
  console.log('Success!');
} catch (error) {
  console.log('Failed to run basic test:', error.message);
  console.log('Error output:', error.stdout?.toString());
}

try {
  console.log('\n=== TESTING SAMPLE COMPONENT TEST ===');
  const result = execSync(
    'jest src/renderer/src/components/__tests__/OrganizationDetail.test.jsx --config=jest.config.cjs --no-cache --detectOpenHandles',
    { stdio: 'pipe' }
  ).toString();
  console.log('Success!');
} catch (error) {
  console.log('Failed to run component test:');
  console.log('Error output:', error.stdout?.toString());
}

try {
  console.log('\n=== CHECKING BABEL PROCESSING ===');
  const babelResult = execSync(
    'npx babel src/renderer/src/components/__tests__/OrganizationDetail.test.jsx --config-file ./babel.config.cjs',
    { stdio: 'pipe' }
  ).toString();
  console.log('Babel can process the file!');
} catch (error) {
  console.log('Failed to process with Babel:');
  console.log('Error output:', error.stdout?.toString());
}

console.log('\n=== CONFIGURATION FILES ===');
console.log('Jest config exists:', fs.existsSync('./jest.config.cjs'));
console.log('Babel config exists:', fs.existsSync('./babel.config.cjs'));
console.log('Jest setup exists:', fs.existsSync('./jest-setup.cjs'));

console.log('\n=== DIAGNOSTICS COMPLETE ===');

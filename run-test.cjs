#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');

console.log('Running OrganizationList test with increased memory...');

try {
  // Increase heap size to 8GB and force garbage collection
  const result = execSync(
    'node --expose-gc --max-old-space-size=8192 ./node_modules/.bin/jest src/renderer/src/components/__tests__/OrganizationList.test.jsx --config=jest.config.cjs --no-cache --runInBand',
    { 
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_OPTIONS: '--max-old-space-size=8192'
      }
    }
  );
  
  console.log('Test passed!');
  process.exit(0);
} catch (error) {
  console.error('Test failed:', error.message);
  process.exit(1);
} 
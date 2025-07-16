const { spawn } = require('child_process');
const path = require('path');

console.log('Attempting to launch Electron app directly...');

const electronPath = path.join(__dirname, 'dist-electron/main/index.cjs');
console.log('Electron path:', electronPath);

const child = spawn('electron', [electronPath], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    TESTING: 'true',
    DISABLE_AI_SERVICES: 'true',
    DISABLE_KNOWLEDGE_GRAPH: 'true',
    SKIP_MIGRATIONS: 'true',
  },
  stdio: 'inherit'
});

child.on('error', (error) => {
  console.error('Failed to start Electron:', error);
});

child.on('exit', (code, signal) => {
  console.log(`Electron exited with code ${code} and signal ${signal}`);
});

// Kill after 10 seconds
setTimeout(() => {
  child.kill();
  console.log('Killed Electron process after 10 seconds');
}, 10000);
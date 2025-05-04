/**
 * Runner script for minimal electron app
 */
import electron from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import http from 'http';

// Path to the minimal main process file
const mainPath = path.join(process.cwd(), 'dist-minimal', 'minimal.cjs');

// Check if the file exists
if (!fs.existsSync(mainPath)) {
  console.error(`ERROR: Minimal main process file not found at ${mainPath}`);
  console.error('You need to run "node scripts/build-minimal.js" first');
  process.exit(1);
}

console.log(`Found minimal main file at ${mainPath}`);
console.log('File contents:');
try {
  const content = fs.readFileSync(mainPath, 'utf8');
  console.log(content.slice(0, 500) + '...');
} catch (err) {
  console.error('Error reading file:', err);
}

// Setup a simple mock server
const server = http.createServer((req, res) => {
  console.log(`HTTP request: ${req.url}`);
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(
    '<html><body><h1>Minimal Electron App</h1><p>If you can see this, it works!</p></body></html>'
  );
});

server.listen(3002, () => {
  console.log('Started mock HTTP server on port 3002');

  // Launch Electron with the minimal main file
  console.log('Launching Electron...');
  const electronProcess = spawn(electron, [mainPath], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: 'http://localhost:3002',
      ELECTRON_DEV: 'true',
    },
  });

  electronProcess.on('close', (code) => {
    console.log(`Electron exited with code ${code}`);
    server.close();
    process.exit(code);
  });
});

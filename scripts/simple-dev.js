/**
 * Simple dev script that only launches Electron without trying to build anything 
 */
import electron from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

// Get path to main file
const mainPath = path.join(process.cwd(), 'dist-electron', 'main', 'index.cjs');

// Check if file exists
if (!fs.existsSync(mainPath)) {
  console.error(`ERROR: Main process file not found at ${mainPath}`);
  console.error('You may need to run npm run build first');
  
  // List what's in the directory
  if (fs.existsSync(path.dirname(mainPath))) {
    console.log('Files in directory:');
    console.log(fs.readdirSync(path.dirname(mainPath)));
  } else {
    console.log(`Directory ${path.dirname(mainPath)} does not exist`);
  }
  
  process.exit(1);
}

console.log(`Found main file at ${mainPath}`);

// Create a simple local server on port 3002 to mock the Vite dev server
import http from 'http';

const server = http.createServer((req, res) => {
  console.log(`HTTP request: ${req.url}`);
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Dev server running');
});

server.listen(3002, () => {
  console.log('Started simple HTTP server on port 3002');
  
  // Launch Electron with the main file
  console.log('Launching Electron...');
  const electronProcess = spawn(electron, [mainPath], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: 'http://localhost:3002',
      ELECTRON_DEV: 'true'
    }
  });
  
  electronProcess.on('close', (code) => {
    console.log(`Electron exited with code ${code}`);
    server.close();
    process.exit(code);
  });
}); 
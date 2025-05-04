import electron from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

// Path to the main file
const mainPath = path.join(process.cwd(), 'dist-electron', 'main', 'index.js');

// Check if the file exists
if (!fs.existsSync(mainPath)) {
  console.error(`ERROR: Main process file not found at ${mainPath}`);
  console.log('Contents of dist-electron/main directory:');
  try {
    if (fs.existsSync(path.dirname(mainPath))) {
      const files = fs.readdirSync(path.dirname(mainPath));
      console.log(files);
    } else {
      console.log('Directory does not exist: ' + path.dirname(mainPath));
    }
  } catch (e) {
    console.error('Failed to read directory:', e);
  }
  process.exit(1);
} else {
  console.log(`Found main process file at ${mainPath}`);
}

// Launch Electron in various ways to see what works
console.log('Attempting to launch Electron with main file...');

// Try with direct file
const electronProcess1 = spawn(electron, [mainPath], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_DEV: 'true',
  },
});

electronProcess1.on('close', (code) => {
  console.log(`Electron exited with code ${code}`);
});

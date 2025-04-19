import { build as viteBuild } from 'vite';
import { mainConfig, preloadConfig } from '../vite.config.js';
import path from 'path';
import fs from 'fs';

// Ensure scripts directory exists
const scriptsDir = path.dirname(new URL(import.meta.url).pathname);
if (!fs.existsSync(scriptsDir)) {
  fs.mkdirSync(scriptsDir);
}

(async () => {
  try {
    // Ensure we're in production mode
    process.env.NODE_ENV = 'production';
    
    console.log('Building main process...');
    await viteBuild({
      // Pass the main config directly
      ...mainConfig, 
      // Ensure mode is set correctly if not already in config
      mode: process.env.NODE_ENV || 'production' 
    });

    // List directory contents after build
    console.log('Main process build completed. Files created:');
    const distElectronPath = path.join(process.cwd(), 'dist-electron');
    const mainPath = path.join(distElectronPath, 'main');
    if (fs.existsSync(mainPath)) {
      const files = fs.readdirSync(mainPath);
      console.log('Main files:', files);
    } else {
      console.log('ERROR: dist-electron/main directory not created!');
    }

    console.log('Building preload script...');
    await viteBuild({
      // Pass the preload config directly
      ...preloadConfig,
      mode: process.env.NODE_ENV || 'production'
    });

    // List updated directory contents after preload build
    console.log('Preload script build completed. Files created:');
    const preloadPath = path.join(distElectronPath, 'preload');
    if (fs.existsSync(preloadPath)) {
      const preloadFiles = fs.readdirSync(preloadPath);
      console.log('Preload files:', preloadFiles);
    } else {
      console.log('ERROR: dist-electron/preload directory not created!');
    }

    console.log('Main and preload builds completed.');

  } catch (e) {
    console.error('Error during build:', e);
    process.exit(1);
  }
})(); 
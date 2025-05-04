import { build as viteBuild, createServer } from 'vite';
import { mainConfig, preloadConfig } from '../vite.config.js';
import electron from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

// 1. Create Vite server for renderer
const createViteServer = async () => {
  return createServer({
    configFile: path.resolve(process.cwd(), 'vite.config.js'),
    mode: 'development',
  });
};

// 2. Build main process - use a custom patched config to avoid conflicts
const buildMainProcess = async () => {
  console.log('Building main process for development...');
  try {
    // Create a copy of mainConfig with an isolated output directory
    const customMainConfig = {
      ...mainConfig,
      build: {
        ...mainConfig.build,
        outDir: 'dist-electron-dev/main',
        emptyOutDir: true,
        watch: {},
      },
    };

    await viteBuild({
      ...customMainConfig,
      mode: 'development',
    });

    console.log('Main process build completed.');

    // Expected main file path
    const mainFilePath = path.join(
      process.cwd(),
      'dist-electron-dev',
      'main',
      'index.cjs'
    );

    // Check if it exists
    if (fs.existsSync(mainFilePath)) {
      console.log(`Found main process file at: ${mainFilePath}`);
      return mainFilePath;
    }

    // If the expected file doesn't exist, list what's there
    console.log('Expected file not found, listing directory contents:');
    const basePath = path.join(process.cwd(), 'dist-electron-dev', 'main');
    if (fs.existsSync(basePath)) {
      const files = fs.readdirSync(basePath);
      console.log('Found files:', files);

      // Try to find any JS file as fallback
      const jsFile = files.find(
        (f) => f.endsWith('.js') || f.endsWith('.cjs') || f.endsWith('.mjs')
      );
      if (jsFile) {
        const fullPath = path.join(basePath, jsFile);
        console.log(`Using fallback file: ${fullPath}`);
        return fullPath;
      }
    } else {
      console.log(`Directory ${basePath} doesn't exist`);
    }

    // Return the expected path anyway - we'll check existence again before launch
    return mainFilePath;
  } catch (e) {
    console.error('Main process build failed:', e);
    process.exit(1);
  }
};

// 3. Build preload script - use a custom patched config to avoid conflicts
const buildPreloadProcess = async () => {
  console.log('Building preload script for development...');
  try {
    // Determine which preload file to use based on env variable
    const preloadFilePath =
      process.env.ELECTRON_PRELOAD_TS === '1'
        ? 'src/preload.ts'
        : 'src/preload.js';
    console.log(`Using preload file: ${preloadFilePath}`);

    // Create a copy of preloadConfig with an isolated output directory
    const customPreloadConfig = {
      ...preloadConfig,
      build: {
        ...preloadConfig.build,
        rollupOptions: {
          ...preloadConfig.build.rollupOptions,
          input: {
            index: path.resolve(process.cwd(), preloadFilePath),
          },
        },
        outDir: 'dist-electron-dev/preload',
        emptyOutDir: true,
        watch: {},
      },
    };

    await viteBuild({
      ...customPreloadConfig,
      mode: 'development',
    });

    console.log('Preload script build completed.');

    // Just for debugging
    const preloadPath = path.join(
      process.cwd(),
      'dist-electron-dev',
      'preload',
      'preload.cjs'
    );
    if (fs.existsSync(preloadPath)) {
      console.log(`Found preload script at: ${preloadPath}`);
    } else {
      console.log(`Preload script not found at expected path: ${preloadPath}`);
      const basePath = path.join(process.cwd(), 'dist-electron-dev', 'preload');
      if (fs.existsSync(basePath)) {
        const files = fs.readdirSync(basePath);
        console.log('Preload directory contents:', files);
      }
    }
  } catch (e) {
    console.error('Preload script build failed:', e);
    process.exit(1);
  }
};

// 4. Launch Electron with the appropriate configuration
const launchElectron = (viteServer, mainPath) => {
  // Add file existence check
  if (!fs.existsSync(mainPath)) {
    console.error(`ERROR: Main process file not found at ${mainPath}`);
    console.log('Listing directory contents:');
    try {
      if (fs.existsSync(path.dirname(mainPath))) {
        const files = fs.readdirSync(path.dirname(mainPath));
        console.log(files);
      } else {
        console.log(`Directory ${path.dirname(mainPath)} doesn't exist!`);
      }
    } catch (e) {
      console.error(`Failed to read directory: ${e.message}`);
    }
    process.exit(1);
  } else {
    console.log(`Found main process file at ${mainPath}`);
  }

  console.log('Launching Electron with path:', mainPath);

  // Update ELECTRON_DEV_APP_DIR environment variable to point to our dev directories
  const electronProcess = spawn(electron, [mainPath], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: `http://localhost:${viteServer.config.server.port}`,
      ELECTRON_DEV: 'true',
      ELECTRON_DEV_APP_DIR: path.join(process.cwd(), 'dist-electron-dev'),
    },
  });

  electronProcess.on('close', () => {
    viteServer.close();
    process.exit();
  });

  return electronProcess;
};

// Main dev script
(async () => {
  try {
    // Start Vite server for renderer
    const viteServer = await createViteServer();
    await viteServer.listen();
    console.log(
      `Vite server started at http://localhost:${viteServer.config.server.port}`
    );

    // Build main process
    const mainPath = await buildMainProcess();

    // Check directory after main process build
    console.log('Directory structure after main build:');
    try {
      const mainDir = path.join(process.cwd(), 'dist-electron-dev', 'main');
      if (fs.existsSync(mainDir)) {
        console.log('Main directory contents:');
        console.log(fs.readdirSync(mainDir));
      }
    } catch (e) {
      console.error('Error checking directories:', e);
    }

    // Build preload process
    await buildPreloadProcess();

    // Check directory after preload build
    console.log('Directory structure after preload build:');
    try {
      const mainDir = path.join(process.cwd(), 'dist-electron-dev', 'main');
      if (fs.existsSync(mainDir)) {
        console.log('Main directory contents:');
        console.log(fs.readdirSync(mainDir));
      }

      const preloadDir = path.join(
        process.cwd(),
        'dist-electron-dev',
        'preload'
      );
      if (fs.existsSync(preloadDir)) {
        console.log('Preload directory contents:');
        console.log(fs.readdirSync(preloadDir));
      }
    } catch (e) {
      console.error('Error checking directories:', e);
    }

    // Launch Electron once builds are complete
    console.log('Starting Electron process...');
    launchElectron(viteServer, mainPath);
  } catch (e) {
    console.error('Development process error:', e);
    process.exit(1);
  }
})();

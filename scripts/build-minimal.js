/**
 * Minimal build script for testing
 */
import { build } from 'vite';
import path from 'path';
import fs from 'fs';

// Set to production mode
process.env.NODE_ENV = 'production';

// Configuration for the minimal build
const minimalConfig = {
  root: process.cwd(),
  mode: 'production',
  build: {
    outDir: 'dist-minimal',
    sourcemap: false,
    minify: false, // Disable minification for easier debugging
    lib: {
      entry: 'src/minimal-main.js',
      formats: ['cjs'],
      fileName: () => 'minimal.cjs',
    },
    rollupOptions: {
      external: [
        'electron',
        'path',
        'url',
        'fs',
        'os',
        /node:.*/
      ],
    },
    emptyOutDir: true,
  },
};

// Build the minimal main process file
(async () => {
  try {
    console.log('Building minimal main process...');
    await build(minimalConfig);
    console.log('Build completed.');
    
    // Check if the file was built
    const outputFile = path.join(process.cwd(), 'dist-minimal', 'minimal.cjs');
    if (fs.existsSync(outputFile)) {
      console.log(`Output file created: ${outputFile}`);
      console.log('Files in directory:');
      console.log(fs.readdirSync(path.dirname(outputFile)));
    } else {
      console.error(`ERROR: Output file not created at ${outputFile}`);
    }
  } catch (error) {
    console.error('Build failed:', error);
  }
})(); 
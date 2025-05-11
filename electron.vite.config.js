import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
        },
        output: {
          format: 'cjs',
          entryFileNames: 'index.cjs',
          chunkFileNames: '[name]-[hash].cjs',
          inlineDynamicImports: false,
        },
        // IMPORTANT: This list must be manually maintained.
        // When adding new native modules or Node.js built-in modules to the project,
        // make sure to add them to this list of externals to prevent bundling issues.
        external: [
          'electron',
          'better-sqlite3', // Native module
          'fsevents',
          // Node.js built-in modules
          'path',
          'url',
          'fs',
          'crypto',
          'os',
          'child_process',
          'events',
          'util',
          'stream',
          'http',
          'https',
          'zlib',
          'assert',
          'dns',
          'net',
          'tls',
          'http2',
          'perf_hooks',
          'querystring',
          'buffer',
          /node:/, // Any Node.js internal modules
          /^electron(\/.+)?$/, // Electron and its modules
          /\.(node|dll)$/i, // Native modules
        ],
      },
      outDir: 'dist-electron/main',
      sourcemap: process.env.NODE_ENV !== 'production',
      minify: process.env.NODE_ENV === 'production',
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(
            __dirname,
            process.env.ELECTRON_PRELOAD_TS === '1'
              ? 'src/main/preload.ts'
              : 'src/main/preload.js'
          ),
        },
        output: {
          format: 'cjs',
          entryFileNames: 'preload.cjs',
        },
        // IMPORTANT: This list must be manually maintained.
        // When adding new native modules or Node.js built-in modules to the project,
        // make sure to add them to this list of externals to prevent bundling issues.
        // This should be kept in sync with the main process externals list above.
        external: [
          'electron',
          // Node.js built-in modules
          'path',
          'url',
          'fs',
          'os',
          'crypto',
          'child_process',
          'events',
          'util',
          'stream',
          'http',
          'https',
          'zlib',
          'assert',
          'dns',
          'net',
          'tls',
          'http2',
          'perf_hooks',
          'querystring',
          'buffer',
          /node:/, // Any Node.js internal modules
          /^electron(\/.+)?$/, // Electron and its modules
          /\.(node|dll)$/i, // Native modules
        ],
      },
      outDir: 'dist-electron/preload',
      sourcemap: false,
      minify: process.env.NODE_ENV === 'production',
    },
  },
  renderer: {
    root: 'src/renderer',
    plugins: [
      react({
        include: /\.(tsx|jsx|ts|js)$/,
      }),
    ],
    build: {
      outDir: resolve(__dirname, 'dist'),
      emptyOutDir: true,
      sourcemap: process.env.NODE_ENV !== 'production',
      base: './',
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
      },
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    },
    server: {
      port: 3004,
      // Allow fallback to an available port if the default port is occupied
      strictPort: false,
      host: true,
      // Add CORS settings to allow Electron to connect
      cors: true,
      // Make sure the server is open to Electron
      origin: 'http://localhost:3004',
      // Force the server to respond to all requests
      middlewareMode: false,
    },
    optimizeDeps: {
      exclude: ['electron', 'better-sqlite3'],
      include: ['@radix-ui/react-avatar', '@radix-ui/react-slot', 'clsx', 'tailwind-merge'],
    },
    css: {
      postcss: './postcss.config.cjs',
    },
  },
});

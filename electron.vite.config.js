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
        external: [
          'electron',
          'better-sqlite3', // Native module
          'fsevents',
          'onnxruntime-node', // ONNX Runtime native module
          '@xenova/transformers', // Transformers.js and its dependencies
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
          /onnxruntime_binding\.node$/, // ONNX Runtime native bindings
        ],
        plugins: [
          {
            name: 'configure-onnx-runtime',
            resolveId(source) {
              if (source.includes('onnxruntime_binding.node')) {
                return { id: source, external: true };
              }
              return null;
            }
          }
        ]
      },
      outDir: 'dist-electron/main',
      sourcemap: true,
      minify: false,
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
        external: [
          'electron',
          'onnxruntime-node', // ONNX Runtime native module
          '@xenova/transformers', // Transformers.js and its dependencies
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
          /onnxruntime_binding\.node$/, // ONNX Runtime native bindings
        ],
        plugins: [
          {
            name: 'configure-onnx-runtime',
            resolveId(source) {
              if (source.includes('onnxruntime_binding.node')) {
                return { id: source, external: true };
              }
              return null;
            }
          }
        ]
      },
      outDir: 'dist-electron/preload',
      sourcemap: true,
      minify: false,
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
      sourcemap: true,
      base: './',
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
      },
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    },
    server: {
      port: 3003,
      strictPort: false,
      host: true,
      cors: true,
      origin: 'http://localhost:3003',
      middlewareMode: false,
    },
    optimizeDeps: {
      exclude: [
        'electron',
        'better-sqlite3',
        'onnxruntime-node',
        '@xenova/transformers'
      ],
      include: ['@radix-ui/react-avatar', '@radix-ui/react-slot', 'clsx', 'tailwind-merge'],
    },
    css: {
      postcss: './postcss.config.cjs',
    },
  },
});

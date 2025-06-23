import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      rollupOptions: {
        external: ['better-sqlite3', 'onnxruntime-node', '@xenova/transformers', 'googleapis', 'google-auth-library', 'gcp-metadata', 'dompurify']
      }
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src')
      }
    }
  },
  preload: {
    build: {
      outDir: 'dist-electron/preload',
      rollupOptions: {
        input: {
          preload: resolve(__dirname, 'src/preload.ts')
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          dir: 'dist-electron/preload'
        }
      }
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src')
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: true
    },
    server: {
      port: 3003,
      strictPort: false,
      host: true
    },
    plugins: [
      react({
        // Configure React Fast Refresh to be more lenient
        fastRefresh: true,
        // Include additional file extensions for React component detection
        include: '**/*.{jsx,tsx,ts,js}',
        // Configure babel to better handle React components
        babel: {
          plugins: [
            // Ensure React Fast Refresh works correctly
            ['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]
          ]
        }
      })
    ],
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@': resolve(__dirname, 'src')
      }
    }
  }
});

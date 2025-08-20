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
      sourcemap: process.env.NODE_ENV === 'development',
      minify: process.env.NODE_ENV !== 'development',
      rollupOptions: {
        input: {
          preload: resolve(__dirname, process.env.NODE_ENV === 'development' 
            ? 'src/preload-optimized.ts'  // Use optimized version in dev for faster builds
            : 'src/preload.ts'            // Use full version in production
          )
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          dir: 'dist-electron/preload'
        },
        external: [
          // Keep heavy dependencies external to speed up preload compilation
          'better-sqlite3',
          'onnxruntime-node', 
          '@xenova/transformers',
          'googleapis',
          'google-auth-library',
          'gcp-metadata',
          'keytar',
          'electron-store'
        ]
      }
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src')
      }
    },
    // Optimize preload compilation
    optimizeDeps: {
      // Exclude heavy deps from preload pre-bundling
      exclude: [
        'electron',
        'better-sqlite3',
        '@xenova/transformers',
        'onnxruntime-node',
        'googleapis',
        'keytar'
      ]
    },
    esbuild: {
      // Faster compilation for preload
      target: 'node18',
      platform: 'node',
      format: 'cjs',
      // Skip minification in dev for faster builds
      minify: process.env.NODE_ENV !== 'development',
      // Keep names for better debugging
      keepNames: true
    },
    define: {
      // Reduce bundle size by defining constants
      __DEV__: JSON.stringify(process.env.NODE_ENV === 'development'),
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development')
    }
  },
  renderer: {
    root: 'src/renderer',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: true,
      // Explicitly disable SSR for Electron app
      ssr: false,
      // Optimize for SPA (Single Page Application)
      rollupOptions: {
        output: {
          manualChunks: undefined
        }
      }
    },
    server: {
      port: 3003,
      strictPort: false,
      host: true,
      // Disable hmr overlay for faster startup
      hmr: {
        port: 3003,
        overlay: false,
        timeout: 10000,
        clientPort: 3003,
        host: 'localhost'
      },
      // Faster file watching with more ignores
      watch: {
        ignored: [
          '!**/node_modules/**',
          '**/node_modules/**',
          '**/.git/**',
          '**/dist/**',
          '**/dist-electron/**',
          '**/coverage/**',
          '**/build/**',
          '**/release/**',
          '**/ai-models-cache/**',
          '**/.logs/**',
          '**/playwright-report/**'
        ],
        usePolling: false,
        // Reduce file change detection delay
        awaitWriteFinish: false
      },
    },
    plugins: [
      react({
        // Configure React Fast Refresh to be more lenient
        fastRefresh: true,
        // Include additional file extensions for React component detection
        include: '**/*.{jsx,tsx,ts,js}',
        // Use ESBuild for JSX transformation instead of Babel
        jsxRuntime: 'automatic',
        // Explicitly disable SSR-related processing
        jsxImportSource: 'react',
        // Optimize for client-side rendering only
        babel: {
          plugins: []
        }
      })
    ],
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@': resolve(__dirname, 'src')
      }
    },
    optimizeDeps: {
      // Force re-optimization on startup to be disabled for faster boot
      force: false,
      // Only include absolutely essential dependencies for initial render
      include: [
        'react', 
        'react-dom', 
        'react-router-dom'
      ],
      exclude: [
        // Heavy native dependencies that should not be pre-bundled
        '@xenova/transformers', 
        'onnxruntime-node',
        'better-sqlite3',
        'electron',
        'googleapis',
        'google-auth-library',
        'gcp-metadata',
        
        // Heavy UI libraries that can slow HMR
        'framer-motion',
        '@tanstack/react-table',
        '@tanstack/react-virtual',
        
        // Development dependencies
        'vitest',
        '@testing-library/react',
        '@testing-library/jest-dom',
        
        // Electron-specific modules
        'keytar',
        'electron-store',
        'electron-updater'
      ]
    },
    css: {
      devSourcemap: true,
      // Optimize CSS processing for Tailwind v4
      preprocessorOptions: {
        css: {
          charset: false
        }
      },
      // Enable CSS caching in development
      postcss: {
        plugins: [
          require('@tailwindcss/postcss')({
            dev: true,
            cache: {
              dir: 'node_modules/.cache/tailwindcss-v4',
              expireAfter: 24 * 60 * 60 * 1000
            }
          }),
          require('autoprefixer')
        ]
      }
    },
    esbuild: {
      // Optimize for faster HMR
      target: 'esnext',
      supported: {
        'top-level-await': true
      },
      // Faster development builds
      minifyIdentifiers: false,
      minifySyntax: false,
      minifyWhitespace: false,
      keepNames: true
    },
    // Additional performance optimizations
    define: {
      __DEV__: JSON.stringify(true),
      // Ensure we're in client-side mode
      'process.env.SSR': JSON.stringify(false),
      'import.meta.env.SSR': JSON.stringify(false)
    },
    clearScreen: false,
    // Explicitly configure as SPA
    appType: 'spa'
  }
});

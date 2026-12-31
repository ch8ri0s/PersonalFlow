import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve, join } from 'path';
import { writeFileSync } from 'fs';
import { config as dotenvConfig } from 'dotenv';
import { chunkModuleMapPlugin } from './scripts/chunk-module-map-plugin.mjs';

// Load .env and .env.local so build-time defines pick up Google OAuth credentials
dotenvConfig({ path: resolve(__dirname, '.env') });
dotenvConfig({ path: resolve(__dirname, '.env.local'), override: true });

/**
 * Custom plugin to inject CJS shims at the very start of files.
 * This fixes a bug in electron-vite's esmShimPlugin where the regex
 * incorrectly identifies property names containing 'import' as import statements.
 */
function fixCjsShimPlugin() {
  const CJSShim = `
// -- CommonJS Shims --
import __cjs_mod__ from 'node:module';
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require = __cjs_mod__.createRequire(import.meta.url);
`;
  const CJSyntaxRe = /__filename|__dirname|require\(|require\.resolve\(/;

  return {
    name: 'fix-cjs-shim',
    apply: 'build',
    enforce: 'post',
    renderChunk(code, _chunk, { format }) {
      if (format === 'es' && CJSyntaxRe.test(code)) {
        // If electron-vite's shim was incorrectly injected mid-code, fix it
        const badShimPattern = /([^;\n])\s*\n\s*\/\/ -- CommonJS Shims --/g;
        if (badShimPattern.test(code)) {
          // Remove the incorrectly placed shim
          let fixedCode = code.replace(
            /\n\s*\/\/ -- CommonJS Shims --\nimport __cjs_mod__ from 'node:module';\nconst __filename = import\.meta\.filename;\nconst __dirname = import\.meta\.dirname;\nconst require = __cjs_mod__\.createRequire\(import\.meta\.url\);\n/g,
            ''
          );
          // Also handle the older format
          fixedCode = fixedCode.replace(
            /\n\s*\/\/ -- CommonJS Shims --\nimport __cjs_url__ from 'node:url';\nimport __cjs_path__ from 'node:path';\nimport __cjs_mod__ from 'node:module';\nconst __filename = __cjs_url__\.fileURLToPath\(import\.meta\.url\);\nconst __dirname = __cjs_path__\.dirname\(__filename\);\nconst require = __cjs_mod__\.createRequire\(import\.meta\.url\);\n/g,
            ''
          );
          // Inject at the very start
          return CJSShim + fixedCode;
        }
      }
      return null;
    },
  };
}

/**
 * Match modules that live in one of the given npm packages, for a rolldown
 * code-splitting group. Escapes regex metacharacters and accepts both path
 * separators.
 */
function vendorPackages(names) {
  const alternatives = names
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', String.raw`[\\/]`))
    .join('|');
  return new RegExp(String.raw`[\\/]node_modules[\\/](?:${alternatives})[\\/]`);
}

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      minify: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          aiProcess: resolve(__dirname, 'src/main/aiProcess.ts'),
        },
        external: [
          'better-sqlite3',
          'better-sqlite3-multiple-ciphers',
          'onnxruntime-node',
          '@huggingface/transformers',
          'googleapis',
          'google-auth-library',
          'gcp-metadata',
          'dompurify',
          'bcrypt',
          'ollama',
        ],
        output: {
          format: 'cjs',
          entryFileNames: '[name].js',
          chunkFileNames: 'chunks/[name].js',
        },
      },
    },
    plugins: [
      fixCjsShimPlugin(),
      // Emit a package.json into dist-electron/main/ that declares CommonJS,
      // overriding the root "type": "module" for the built main-process code.
      {
        name: 'emit-cjs-package-json',
        writeBundle({ dir }) {
          if (dir) {
            writeFileSync(
              join(dir, 'package.json'),
              '{ "type": "commonjs" }\n'
            );
          }
        },
      },
    ],
    define: {
      'process.env.GOOGLE_CLIENT_ID': JSON.stringify(process.env.GOOGLE_CLIENT_ID || ''),
      'process.env.GOOGLE_CLIENT_SECRET': JSON.stringify(process.env.GOOGLE_CLIENT_SECRET || ''),
      'process.env.GOOGLE_REDIRECT_URI': JSON.stringify(process.env.GOOGLE_REDIRECT_URI || ''),
      // Story 54.1 — Outlook (Microsoft 365) public-client OAuth. No secret:
      // the Outlook plugin uses PKCE only.
      'process.env.MICROSOFT_CLIENT_ID': JSON.stringify(process.env.MICROSOFT_CLIENT_ID || ''),
      'process.env.MICROSOFT_TENANT': JSON.stringify(process.env.MICROSOFT_TENANT || ''),
      // PostHog project key is a public, write-only ingestion key (designed to
      // ship in clients). Runtime dotenv only loads from the cwd, which a
      // packaged app does not have — without this define an opted-in user's
      // events are never sent. Capture still requires explicit opt-in.
      'process.env.POSTHOG_API_KEY': JSON.stringify(process.env.POSTHOG_API_KEY || ''),
      'process.env.POSTHOG_HOST': JSON.stringify(process.env.POSTHOG_HOST || ''),
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
  },
  preload: {
    build: {
      outDir: 'dist-electron/preload',
      sourcemap: process.env.NODE_ENV === 'development',
      minify: process.env.NODE_ENV !== 'development',
      rollupOptions: {
        input: {
          preload: resolve(__dirname, 'src/main/preload.ts'),
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          dir: 'dist-electron/preload',
        },
        external: [
          // Keep heavy dependencies external to speed up preload compilation
          'better-sqlite3',
          'better-sqlite3-multiple-ciphers',
          'onnxruntime-node',
          '@huggingface/transformers',
          'googleapis',
          'google-auth-library',
          'gcp-metadata',
          'electron-store',
        ],
      },
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    // Optimize preload compilation
    optimizeDeps: {
      // Exclude heavy deps from preload pre-bundling
      exclude: [
        'electron',
        'better-sqlite3',
        'better-sqlite3-multiple-ciphers',
        '@huggingface/transformers',
        'onnxruntime-node',
        'googleapis',
      ],
    },
    esbuild: {
      // Faster compilation for preload
      target: 'node22',
      platform: 'node',
      // Skip minification in dev for faster builds
      minify: process.env.NODE_ENV !== 'development',
    },
    define: {
      // Reduce bundle size by defining constants
      __DEV__: JSON.stringify(process.env.NODE_ENV === 'development'),
      'process.env.NODE_ENV': JSON.stringify(
        process.env.NODE_ENV || 'development'
      ),
    },
  },
  renderer: {
    root: 'src/renderer',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: process.env.NODE_ENV !== 'production',
      minify: 'terser',
      // Story 86.8: `.vite/manifest.json` (plus the chunk → module map from
      // chunkModuleMapPlugin) lets `npm run check:startup-bundle` prove the
      // entry chunk's static closure stays free of graph code.
      manifest: true,
      terserOptions: {
        compress: { drop_console: false },
        format: { comments: false },
      },
      // Explicitly disable SSR for Electron app
      ssr: false,
      // Optimize for SPA (Single Page Application)
      rollupOptions: {
        output: {
          // Rolldown (vite 8) dropped the object form of manualChunks; these
          // groups keep the same four vendor chunks.
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: vendorPackages(['react', 'react-dom', 'react-router-dom']) },
              {
                name: 'vendor-ui',
                test: vendorPackages(['@radix-ui/react-dialog', '@radix-ui/react-select', 'lucide-react']),
              },
              { name: 'vendor-graph', test: vendorPackages(['sigma', 'graphology']) },
              { name: 'vendor-table', test: vendorPackages(['@tanstack/react-table', '@tanstack/react-virtual']) },
            ],
          },
        },
      },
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
        host: 'localhost',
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
          '**/logs/**',
          '**/playwright-report/**',
          // Ignore all SQLite database files and related files
          '**/*.sqlite',
          '**/*.sqlite-shm',
          '**/*.sqlite-wal',
          '**/*.db',
          '**/*.db-shm',
          '**/*.db-wal',
          // Ignore test database files in root
          '**/test-database.*',
          '**/database-dev.*',
          '**/database.*',
          // Ignore electron user data directories
          '**/electron-data-*/**',
          '**/userData/**',
          // Ignore temporary and cache directories
          '**/.cache/**',
          '**/.temp/**',
          '**/tmp/**',
          // Ignore test artifacts
          '**/test-data/**',
          '**/tests/e2e-results/**',
          '**/.test-results.json',
        ],
        usePolling: false,
        // Reduce file change detection delay
        awaitWriteFinish: false,
      },
    },
    plugins: [
      chunkModuleMapPlugin({ root: __dirname }),
      react({
        // Configure React Fast Refresh to be more lenient
        fastRefresh: true,
        // Only include JSX/TSX files (not .ts/.js which may not contain JSX)
        // This speeds up startup by skipping non-React TypeScript files
        include: '**/*.{jsx,tsx}',
        // Use ESBuild for JSX transformation instead of Babel
        jsxRuntime: 'automatic',
        // Explicitly disable SSR-related processing
        jsxImportSource: 'react',
        // Optimize for client-side rendering only
        babel: {
          plugins: [],
        },
      }),
    ],
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@': resolve(__dirname, 'src'),
      },
    },
    optimizeDeps: {
      // NOTE: Do NOT use force: true - it rebuilds deps on EVERY startup (adds 30-90 seconds)
      // Vite caches deps in node_modules/.vite - only rebuilds when deps change
      // Pre-bundle ONLY essential dependencies needed for initial render
      // Heavy libraries are loaded on-demand when their routes/components mount
      include: [
        // Core React ecosystem - CRITICAL for fast startup
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router',
        'react-router-dom',

        // External store sync (needed by zustand, react-i18next)
        // These are CJS modules that MUST be pre-bundled for ESM compatibility
        'use-sync-external-store',
        'use-sync-external-store/shim',
        'use-sync-external-store/shim/with-selector',

        // Zustand modules
        // Must be pre-bundled to fix CJS/ESM compatibility with use-sync-external-store
        'zustand',
        'zustand/vanilla',
        'zustand/traditional',

        // i18n (loaded synchronously in App.tsx)
        'i18next',
        'react-i18next',
        'i18next-browser-languagedetector',

        // UI utilities (small, used everywhere)
        'react-hot-toast',
        'clsx',
        'class-variance-authority',
        'tailwind-merge',

        // NOTE: lucide-react lazy loaded on route/component mount
      ],
      exclude: [
        // Heavy native dependencies that should not be pre-bundled
        '@huggingface/transformers',
        'onnxruntime-node',
        'better-sqlite3',
        'better-sqlite3-multiple-ciphers',
        'electron',
        'googleapis',
        'google-auth-library',
        'gcp-metadata',

        // Heavy UI libraries - lazy loaded on route/component mount
        'framer-motion',
        '@tanstack/react-table',
        '@tanstack/react-virtual',
        'lucide-react', // Large icon library - loads with first component using it
        // @xyflow/react removed — Sigma.js is the sole graph renderer

        // Development dependencies - never load in dev mode
        'vitest',
        '@testing-library/react',
        '@testing-library/jest-dom',

        // Electron-specific modules
        'electron-store',
        'electron-updater',
      ],
    },
    css: {
      devSourcemap: true,
      // Optimize CSS processing for Tailwind v4
      preprocessorOptions: {
        css: {
          charset: false,
        },
      },
      // PostCSS configuration moved to postcss.config.cjs to avoid duplication
    },
    esbuild: {
      // Optimize for faster HMR
      target: 'esnext',
      supported: {
        'top-level-await': true,
      },
      // Faster development builds
      minifyIdentifiers: false,
      minifySyntax: false,
      minifyWhitespace: false,
      keepNames: true,
    },
    // Additional performance optimizations
    define: {
      __DEV__: JSON.stringify(true),
      // Ensure we're in client-side mode
      'process.env.SSR': JSON.stringify(false),
      'import.meta.env.SSR': JSON.stringify(false),
    },
    clearScreen: false,
    // Explicitly configure as SPA
    appType: 'spa',
  },
});

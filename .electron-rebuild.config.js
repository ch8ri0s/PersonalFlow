/**
 * Electron Rebuild Configuration
 *
 * This configuration ensures native modules are properly rebuilt for Electron
 * and prevents NODE_MODULE_VERSION mismatches.
 */

module.exports = {
  // Modules that always need rebuilding for Electron
  // Note: sharp is excluded as it's a nested dependency of @xenova/transformers
  // and not directly used by PersonalFlow (Transformers.js uses ONNX Runtime)
  modules: [
    'better-sqlite3-multiple-ciphers',
    'better-sqlite3',
    'bcrypt',
    'keytar'
  ],

  // Force rebuild even if cached versions exist
  // Set to false to use caching and avoid rebuilding every time
  force: false,

  // Use prebuild binaries when available (speeds up builds)
  // Set to true to use prebuilt binaries and avoid slow rebuilds
  usePrebuiltWhenPossible: true,

  // Build from source for better compatibility
  // Set to false to prioritize prebuild binaries
  buildFromSource: false,

  // Additional build options
  buildOptions: {
    // Environment variables for the build
    env: {
      // Ensure SQLite builds with encryption support
      BETTER_SQLITE3_USE_ENCRYPTION: '1',

      // Skip prebuild downloads to ensure fresh builds
      BETTER_SQLITE3_SKIP_PREBUILD_DOWNLOAD: '1',

      // Node.js ABI compatibility
      npm_config_runtime: 'electron',
      npm_config_disturl: 'https://electronjs.org/headers',
      npm_config_build_from_source: 'true'
    }
  },

  // Parallel builds for faster rebuilding (adjust based on your system)
  parallel: true,

  // Maximum number of parallel builds
  maxJobs: 4,

  // Which arch to build for (defaults to current arch)
  arch: process.arch,

  // Debug output for troubleshooting
  debug: process.env.DEBUG_REBUILD === 'true',

  // Module-specific configurations
  moduleConfigs: {
    'better-sqlite3-multiple-ciphers': {
      // Special handling for SQLite with encryption
      // Try prebuilds first, only build from source if needed
      prebuild: true,
      buildFromSource: false,
      env: {
        BETTER_SQLITE3_USE_ENCRYPTION: '1'
      }
    },
    'better-sqlite3': {
      // Use prebuilds when available
      prebuild: true,
      buildFromSource: false
    },
    'bcrypt': {
      // Bcrypt has good prebuild support
      prebuild: true,
      buildFromSource: false
    },
    'keytar': {
      // Keytar needs special handling on some platforms
      prebuild: true,
      buildFromSource: false
    }
  }
};
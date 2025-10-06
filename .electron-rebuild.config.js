/**
 * Electron Rebuild Configuration
 *
 * This configuration ensures native modules are properly rebuilt for Electron
 * and prevents NODE_MODULE_VERSION mismatches.
 */

module.exports = {
  // Modules that always need rebuilding for Electron
  modules: [
    'better-sqlite3-multiple-ciphers',
    'better-sqlite3',
    'bcrypt',
    'keytar',
    'sharp'
  ],

  // Force rebuild even if cached versions exist
  force: true,

  // Use prebuild binaries when available (speeds up builds)
  usePrebuiltWhenPossible: false, // Set to false to always rebuild from source

  // Build from source for better compatibility
  buildFromSource: true,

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
      prebuild: false,
      buildFromSource: true,
      env: {
        BETTER_SQLITE3_USE_ENCRYPTION: '1'
      }
    },
    'keytar': {
      // Keytar needs special handling on some platforms
      prebuild: true
    },
    'sharp': {
      // Sharp can use prebuilds for faster installation
      prebuild: true,
      downloadOptions: {
        timeout: 30000
      }
    }
  }
};
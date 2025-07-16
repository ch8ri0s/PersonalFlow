const { join } = require('path');

/**
 * Electron Builder Configuration
 * Handles different build environments and signing configurations
 */

const isDevelopment = process.env.NODE_ENV === 'development';
const isCI = process.env.CI === 'true';

// Base configuration
const config = {
  appId: 'com.personalflow.crm',
  productName: 'PersonalFlow CRM',
  
  // Publishing configuration
  publish: {
    provider: 'github',
    owner: 'ch8ri0s',
    repo: 'PersonalFlow'
  },

  // Files to include in the app
  files: [
    'dist-electron/main/**/*',
    'dist-electron/preload/**/*',
    'dist/**/*',
    'node_modules/**/*',
    'src/database/migrations/**/*',
    'package.json',
    // Exclude problematic native binaries
    '!node_modules/onnxruntime-node/bin/napi-v6/darwin/**/*',
    '!node_modules/better-sqlite3/build/Release/better_sqlite3.node'
  ],

  // Directories configuration
  directories: {
    buildResources: 'assets',
    output: 'release/${version}'
  },

  // Global ASAR unpacking (for all platforms)
  asarUnpack: [
    '**/*.node',
    '**/node_modules/@xenova/transformers/**/*',
    '**/database/migrations/**/*'
  ],

  // macOS specific configuration
  mac: {
    category: 'public.app-category.productivity',
    target: [
      'dmg',
      'zip'
    ],
    
    // Conditional signing configuration
    identity: isDevelopment ? null : '3B958405A5FE7DFA1286D0ACC1C2F3F6E0AE98B5',
    hardenedRuntime: !isDevelopment,
    gatekeeperAssess: !isDevelopment,
    
    // Entitlements (only for signed builds)
    entitlements: isDevelopment ? undefined : 'assets/entitlements.plist',
    entitlementsInherit: isDevelopment ? undefined : 'assets/entitlements.plist',
    
    // Notarization configuration (boolean only)
    notarize: !isDevelopment,

    // Files to exclude from signing (none needed since problematic files are excluded)
    signIgnore: [],

    // Additional ASAR unpacking for macOS
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@xenova/transformers/**/*',
      '**/database/migrations/**/*'
    ],

    // Extended info.plist properties
    extendInfo: {
      LSMinimumSystemVersion: '10.15.0',
      NSCameraUsageDescription: 'This app does not use the camera.',
      NSMicrophoneUsageDescription: 'This app does not use the microphone.',
      NSLocationUsageDescription: 'This app does not use location services.',
      NSHumanReadableCopyright: '© 2024 PersonalFlow. All rights reserved.'
    },

    // Extra files to copy
    extraFiles: [
      {
        from: 'node_modules/better-sqlite3/build/Release',
        to: 'Resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release',
        filter: ['*.node']
      }
    ]
  },

  // Windows specific configuration
  win: {
    target: 'nsis',
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@xenova/transformers/**/*',
      '**/database/migrations/**/*'
    ],
    
    // Windows signing (if configured)
    cscLink: process.env.WINDOWS_CERTIFICATE_FILE,
    cscKeyPassword: process.env.WINDOWS_CERTIFICATE_PASSWORD
  },

  // NSIS installer configuration
  nsis: {
    oneClick: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'PersonalFlow CRM'
  },

  // Linux specific configuration
  linux: {
    target: [
      'AppImage',
      'deb',
      'rpm'
    ],
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@xenova/transformers/**/*',
      '**/database/migrations/**/*'
    ],
    category: 'Office'
  },

  // Compression configuration
  compression: 'maximum',

  // Artifact name templates
  artifactName: '${productName}-${version}-${os}-${arch}.${ext}',

  // DMG configuration for macOS
  dmg: {
    title: 'PersonalFlow CRM ${version}',
    icon: 'assets/icon.icns',
    background: 'assets/dmg-background.png',
    window: {
      width: 540,
      height: 380
    },
    contents: [
      {
        x: 130,
        y: 220
      },
      {
        x: 410,
        y: 220,
        type: 'link',
        path: '/Applications'
      }
    ]
  },

  // Snap configuration for Linux
  snap: {
    grade: 'stable',
    confinement: 'classic'
  }
};

// Development-specific overrides
if (isDevelopment) {
  console.log('🔧 Building in development mode - code signing disabled');
  
  // Override signing-related configurations for development
  config.mac.identity = null;
  config.mac.entitlements = undefined;
  config.mac.entitlementsInherit = undefined;
  config.mac.notarize = false;
  config.mac.hardenedRuntime = false;
  config.mac.gatekeeperAssess = false;
  
  // Add development suffix to app name
  config.productName = 'PersonalFlow CRM (Dev)';
  config.appId = 'com.personalflow.crm.dev';
}

// CI-specific overrides
if (isCI) {
  console.log('🚀 Building in CI environment');
  
  // Use environment variables for signing
  if (process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD) {
    config.mac.notarize = true;
    console.log('📱 Notarization enabled with Apple ID');
  } else if (process.env.APPLE_API_KEY) {
    config.mac.notarize = true;
    console.log('🔑 Notarization enabled with API key');
  } else {
    console.log('⚠️  No Apple credentials found - notarization disabled');
    config.mac.notarize = false;
  }
}

// Environment-specific logging
console.log(`📦 Electron Builder Configuration:`);
console.log(`   Environment: ${isDevelopment ? 'Development' : 'Production'}`);
console.log(`   Code Signing: ${config.mac.identity ? 'Enabled' : 'Disabled'}`);
console.log(`   Notarization: ${config.mac.notarize ? 'Enabled' : 'Disabled'}`);
console.log(`   Hardened Runtime: ${config.mac.hardenedRuntime ? 'Enabled' : 'Disabled'}`);

module.exports = config;
const { join } = require('path');
const { existsSync, readFileSync } = require('fs');

/**
 * Electron Builder Configuration
 * Handles different build environments and signing configurations
 */

// Load .env.local for Apple signing/notarization credentials when building locally.
// In CI, these are injected as environment variables via GitHub secrets.
const envLocalPath = join(__dirname, '.env.local');
if (existsSync(envLocalPath)) {
  for (const line of readFileSync(envLocalPath, 'utf-8').split('\n')) {
    const match = line.match(/^\s*([\w]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2];
    }
  }
}

const isDevelopment = process.env.NODE_ENV === 'development';
const isCI = process.env.CI === 'true';

// Timestamp server with fallback options
const timestampServers = [
  'http://timestamp.apple.com/ts01',
  'http://timestamp.digicert.com',
  'http://timestamp.sectigo.com'
];
const timestampServer = process.env.TIMESTAMP_SERVER || timestampServers[0];

// Base configuration
const config = {
  appId: 'com.personalflow.crm',
  productName: 'PersonalFLOW',
  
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
    // Renderer files (ONLY include what we need, not dist/**/*)
    'dist/index.html',
    'dist/theme-init.js',
    'dist/theme-init.ts',
    'dist/assets/**/*',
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
    '**/node_modules/@huggingface/transformers/**/*',
    '**/database/migrations/**/*'
  ],

  // macOS specific configuration
  mac: {
    icon: isDevelopment ? 'assets/icon-dev.icns' : 'assets/icon.icns',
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

    // Code signing configuration with improved timestamp handling
    signIgnore: [],

    // Timestamp server configuration with retry logic
    timestamp: !isDevelopment ? timestampServer : undefined,

    // Signing flags for better reliability
    signingHashAlgorithms: ['sha256'],

    // Type of signature (required for notarization)
    type: 'distribution',

    // Additional ASAR unpacking for macOS
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@huggingface/transformers/**/*',
      '**/database/migrations/**/*'
    ],

    // Extended info.plist properties
    extendInfo: {
      LSMinimumSystemVersion: '12.0',
      NSCameraUsageDescription: 'This app does not use the camera.',
      NSMicrophoneUsageDescription: 'This app does not use the microphone.',
      NSLocationUsageDescription: 'This app does not use location services.',
      NSContactsUsageDescription: 'PersonalFLOW needs access to your contacts to import and sync your address book.'
    },

    // Extra files to copy
    extraFiles: [
      {
        from: 'node_modules/better-sqlite3/build/Release',
        to: 'Resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release',
        filter: ['*.node']
      }
    ],

    // Extra resources (non-ASAR) bundled into Contents/Resources
    extraResources: [
      // Bundle the signed ContactsHelper binary at Contents/Resources/ContactsHelper
      {
        from: 'native/mac/ContactsHelper/.build/arm64-apple-macosx/release/ContactsHelper',
        to: 'ContactsHelper'
      },
      {
        from: 'native/mac/ContactsHelper/.build/x86_64-apple-macosx/release/ContactsHelper',
        to: 'ContactsHelper'
      },
      {
        from: 'native/mac/ContactsHelper/.build/release/ContactsHelper',
        to: 'ContactsHelper'
      },
      // Bundle LinkedIn Chrome extension for sideloading
      {
        from: 'extensions/linkedin',
        to: 'extensions/linkedin'
      }
    ]
  },

  // Windows specific configuration
  win: {
    icon: isDevelopment ? 'assets/icon-dev.ico' : 'assets/icon.ico',
    target: 'nsis',
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@huggingface/transformers/**/*',
      '**/database/migrations/**/*'
    ],
    
    // Windows signing (if configured)
    // cscLink/cscKeyPassword can be set via env
    cscKeyPassword: process.env.WINDOWS_CERTIFICATE_PASSWORD
  },

  // NSIS installer configuration
  nsis: {
    oneClick: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'PersonalFLOW'
  },

  // Linux specific configuration
  linux: {
    icon: isDevelopment ? 'assets/icon-dev.png' : 'assets/icon.png',
    target: [
      'AppImage',
      'deb',
      'rpm'
    ],
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@huggingface/transformers/**/*',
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
    title: 'PersonalFLOW ${version}',
    icon: isDevelopment ? 'assets/icon-dev.icns' : 'assets/icon.icns',
    background: 'assets/dmg-background.png',
    window: {
      width: 540,
      height: 380
    },
    contents: [
      { x: 130, y: 220 },
      { x: 410, y: 220, type: 'link', path: '/Applications' }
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
  config.productName = 'PersonalFLOW (Dev)';
  config.appId = 'com.personalflow.crm.dev';
}

// CI-specific overrides
if (isCI) {
  console.log('📦 CI build: using CI-specific settings');
}

module.exports = config;
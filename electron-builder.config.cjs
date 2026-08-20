const { join } = require('path');

/**
 * Electron Builder Configuration
 * Handles different build environments and signing configurations
 */

// Load .env.local for Apple signing/notarization credentials when building locally.
// In CI, these are injected as environment variables via GitHub secrets.
// electron-builder reads notarization credentials from process.env at sign time.
require('dotenv').config({ path: join(__dirname, '.env.local'), override: false });

const isDevelopment = process.env.NODE_ENV === 'development';
const isCI = process.env.CI === 'true';

// Apple signing identity: use specific certificate hash for security.
// In CI, CSC_LINK imports the certificate which must match this identity.
// APPLE_SIGNING_IDENTITY env var can override for CI if needed (e.g., alternate certificate).
const appleSigningIdentity = isCI && process.env.APPLE_SIGNING_IDENTITY
  ? process.env.APPLE_SIGNING_IDENTITY
  : '61C1A72AB306649FF49CC64E7BBC98E13C8E02A8'; // Developer ID Application: Olivier Schaer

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
    repo: 'personalflow-releases',
    releaseType: 'release'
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
    // MCP server (#737). Built by `build:mcp` and spawned by external MCP
    // clients, so it must also be listed in `asarUnpack` below — an outside
    // process cannot read a file inside app.asar.
    'dist-mcp/**/*',
    'package.json',
    // Exclude problematic native binaries
    // NOTE: onnxruntime-node native binary MUST be included — it was previously
    // excluded here, which broke the app at launch with
    // "Cannot find module '../bin/napi-v6/darwin/arm64/onnxruntime_binding.node'".
    // better-sqlite3's .node is excluded here and re-added via mac extraFiles
    // below (see `extraFiles` in `mac`) to ensure it lands in app.asar.unpacked.
    '!node_modules/better-sqlite3/build/Release/better_sqlite3.node',
    // Exclude dev-only auto-updater config (must not ship in prod builds)
    '!dev-app-update.yml',
    // --- Size optimizations ---
    // `onnxruntime-web` is a transitive dep of @huggingface/transformers but the
    // transformers `node` bundle (dist/transformers.node.{mjs,cjs}) inlines what
    // it needs. At runtime (Electron main = Node), no code resolves the
    // `onnxruntime-web` package itself. Saves ~129 MB.
    '!node_modules/onnxruntime-web/**/*',
    // `react-icons` ships every icon family (~81 MB); source only imports from
    // `react-icons/fa`. Exclude the unused families explicitly.
    '!node_modules/react-icons/{ai,bi,bs,cg,ci,di,fa6,fc,fi,gi,gio,gr,hi,hi2,im,io,io5,lia,lib,lu,md,ni,pi,pr,ri,rx,si,sl,tb,tfi,ti,vsc,wi}/**/*',
    // `lucide-react` ships ESM + UMD + CJS; Vite renderer uses ESM only.
    '!node_modules/lucide-react/dist/umd/**/*',
    '!node_modules/lucide-react/dist/cjs/**/*',
    // Tailwind 4 + lightningcss are compile-time only (PostCSS plugins + CSS
    // engine). They leak into `dependencies` but have no runtime callers.
    '!node_modules/@tailwindcss/**/*',
    '!node_modules/lightningcss/**/*',
    '!node_modules/lightningcss-*/**/*'
  ],

  // Fail the build early if required macOS prebuilts (Swift ContactsHelper)
  // are missing, instead of letting electron-builder silently skip them.
  beforePack: './scripts/verify-mac-prebuilt.cjs',

  // Custom macOS signing that handles pre-signed Electron framework.
  // Runs INSTEAD of electron-builder's automatic signing (identity is set to null above).
  // Handles validation of Electron framework and re-signing with proper flags.
  afterSign: isDevelopment ? undefined : './scripts/sign-macos-app.cjs',

  // Directories configuration
  directories: {
    buildResources: 'assets',
    output: 'release/${version}'
  },

  // Ship only the Chrome UI locales matching PersonalFLOW's i18n
  // (src/renderer/src/i18n/locales has en.json and fr.json).
  // Pruning the other 218 .lproj folders saves ~47 MB per platform.
  electronLanguages: ['en', 'fr'],

  // Global ASAR unpacking (for all platforms)
  asarUnpack: [
    '**/*.node',
    '**/node_modules/onnxruntime-node/**/*',
    '**/node_modules/@huggingface/transformers/**/*',
    '**/database/migrations/**/*',
    // Spawned by external MCP clients, which cannot read inside app.asar.
    // `resolveMcpServerPath()` maps app.asar -> app.asar.unpacked to match.
    'dist-mcp/**/*'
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
    // NOTE: identity is set to specific cert hash for electron-builder's signing phase.
    // The custom afterSign hook handles additional signing and verification.
    identity: isDevelopment ? null : appleSigningIdentity,
    hardenedRuntime: !isDevelopment,
    gatekeeperAssess: !isDevelopment,

    // Entitlements (only for signed builds)
    entitlements: isDevelopment ? undefined : 'assets/entitlements.plist',
    entitlementsInherit: isDevelopment ? undefined : 'assets/entitlements.plist',

    // Notarization configuration (boolean only)
    notarize: !isDevelopment,

    // Code signing configuration: exclude pre-signed binaries and non-signable resources.
    // Electron frameworks, helper processes, and native modules are pre-signed.
    // Resources like images can't be signed. Attempting to re-sign fails with
    // errSecInternalComponent. electron-builder's codesign step skips these patterns.
    signIgnore: [
      '.*Helper.*',           // Electron helper processes (pre-signed by Electron)
      '.*\\.framework.*',     // Frameworks (pre-signed)
      '.*\\.dylib$',          // Dynamic libraries (pre-signed)
      '.*\\.so(\\.\\d+)?$',   // Shared objects including versioned (.so.1, etc)
      '.*\\.node$',           // Node native modules (pre-signed)
      '.*\\.(png|jpg|jpeg|gif|svg|webp|ico)$',  // Image files (non-signable)
      '.*\\.(json|yaml|yml|txt|md|html|css|js)$',  // Resource/config files
    ],

    // Timestamp server configuration with retry logic
    timestamp: !isDevelopment ? timestampServer : undefined,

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

    // Code signing configuration: exclude pre-signed binaries and non-signable resources.
    // Electron frameworks, helper processes, and native modules are pre-signed.
    // Resources like images can't be signed. Attempting to re-sign fails with
    // errSecInternalComponent. electron-builder's codesign step skips these patterns.
    signIgnore: [
      '.*Helper.*',           // Electron helper processes (pre-signed by Electron)
      '.*\\.framework.*',     // Frameworks (pre-signed)
      '.*\\.dylib$',          // Dynamic libraries (pre-signed)
      '.*\\.so(\\.\\d+)?$',   // Shared objects including versioned (.so.1, etc)
      '.*\\.node$',           // Node native modules (pre-signed)
      '.*\\.(png|jpg|jpeg|gif|svg|webp|ico)$',  // Image files (non-signable)
      '.*\\.(json|yaml|yml|txt|md|html|css|js)$',  // Resource/config files
    ],

    // Extra resources (non-ASAR) bundled into Contents/Resources
    extraResources: [
      // Bundle the signed ContactsHelper binary at Contents/Resources/ContactsHelper
      // arm64 build; .build/release/ also contains the same binary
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
    verifyUpdateCodeSignature: true,
    asarUnpack: [
      '**/*.node',
      '**/node_modules/onnxruntime-node/**/*',
      '**/node_modules/@huggingface/transformers/**/*',
      '**/database/migrations/**/*'
    ],
    extraResources: [
      {
        from: 'extensions/linkedin',
        to: 'extensions/linkedin'
      }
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
    extraResources: [
      {
        from: 'extensions/linkedin',
        to: 'extensions/linkedin'
      }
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
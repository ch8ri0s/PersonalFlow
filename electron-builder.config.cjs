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

// Apple signing identity is NOT configured here: `mac.identity` is null, so
// electron-builder never signs. Both signing hooks own the identity instead --
// scripts/sign-macos-app.cjs (app bundle) and scripts/notarize-macos-artifacts.cjs
// (DMG), each honouring APPLE_SIGNING_IDENTITY for CI certificate overrides.

// Timestamp server with fallback options
const timestampServers = [
  'http://timestamp.apple.com/ts01',
  'http://timestamp.digicert.com',
  'http://timestamp.sectigo.com'
];
const timestampServer = process.env.TIMESTAMP_SERVER || timestampServers[0];

// Keep only the target's prebuilt SQLite binary. better-sqlite3-multiple-ciphers
// ships one Node-API binary per platform (prebuilds/<platform>-<arch>.node);
// shipping all eight would add the other platforms' files to every bundle and
// hand foreign ELF/PE files to the macOS signing hook. electron-builder expands
// ${arch} per packed arch (x64, arm64). A mac `universal` build would expand
// it to "universal" and drop both darwin files, so it would need its own rule.
const sqlitePrebuildFilter = (platform) => [
  `!node_modules/better-sqlite3-multiple-ciphers/prebuilds/!(${platform}-\${arch}).node`
];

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
    '!node_modules/lightningcss-*/**/*',
    // better-sqlite3-multiple-ciphers v13+ is Node-API: at run time its loader
    // (lib/binding.js) needs only lib/ and prebuilds/<platform>-<arch>.node.
    // deps/ (SQLite + cipher C sources), src/ (C++) and build/ (node-gyp
    // scratch, and the place a stale pre-v13 binary would sit) are build
    // inputs/outputs. The other platforms' prebuilds are dropped per platform
    // in mac/win/linux `files` (after the config object).
    '!node_modules/better-sqlite3-multiple-ciphers/{build,deps,src}/**/*'
  ],

  // Fail the build early if required macOS prebuilts (Swift ContactsHelper)
  // are missing, instead of letting electron-builder silently skip them.
  beforePack: './scripts/verify-mac-prebuilt.cjs',

  // Custom macOS signing that handles pre-signed Electron framework.
  // Runs INSTEAD of electron-builder's automatic signing (identity is set to null above).
  // Handles validation of Electron framework and re-signing with proper flags.
  afterSign: isDevelopment ? undefined : './scripts/sign-macos-app.cjs',

  // Signs the DMG container, submits it to Apple, and staples the ticket.
  // electron-builder's own notarization never runs because `mac.identity` is
  // null (that disables its entire signing path), so this closes the release
  // flow. Skips itself when Apple credentials are absent; set NOTARIZE_REQUIRED=1
  // in the release workflow to make a skip a hard failure.
  afterAllArtifactBuild: isDevelopment
    ? undefined
    : './scripts/notarize-macos-artifacts.cjs',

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
    // sqlite-vec's vec0.<dylib|dll|so> is dlopen()ed by SQLite, which cannot
    // read inside app.asar. vector-extension-loader.ts loads it from
    // app.asar.unpacked; verify-packaged-{mac,win}-app.cjs assert it is there.
    '**/node_modules/sqlite-vec-*/**/*',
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
    // NOTE: identity is set to null to disable electron-builder's automatic signing.
    // The afterSign hook handles ALL signing explicitly with proper framework exclusion.
    identity: null,
    hardenedRuntime: !isDevelopment,
    gatekeeperAssess: !isDevelopment,

    // Entitlements (only for signed builds)
    entitlements: isDevelopment ? undefined : 'assets/entitlements.plist',
    entitlementsInherit: isDevelopment ? undefined : 'assets/entitlements.plist',

    // Notarization is handled by the afterAllArtifactBuild hook, not here.
    // electron-builder skips its own notarization anyway while identity is null,
    // so leaving this true only created the illusion that it ran.
    notarize: false,

    // Code signing configuration for notarization compliance.
    // The afterSign hook (sign-macos-app.cjs) re-signs the entire app bundle recursively,
    // including all frameworks, dylibs, and helper processes.
    // NOTE: We do NOT exclude binaries here — notarization requires all of them to be
    // signed with the developer's certificate and timestamp.
    signIgnore: [
      '.*\\.so($|\\.).*',     // Shared objects including versioned
      '.*\\.node$',           // Node native modules (pre-signed)
      '.*\\.(png|jpg|jpeg|gif|svg|webp|ico)$',  // Image files
      '.*\\.(json|yaml|yml|txt|md|html|css|js)$',  // Resource files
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
      '**/node_modules/sqlite-vec-*/**/*',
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
      '**/node_modules/sqlite-vec-*/**/*',
      '**/database/migrations/**/*'
    ],
    extraResources: [
      {
        from: 'extensions/linkedin',
        to: 'extensions/linkedin'
      }
    ]

    // Windows signing is configured only through electron-builder's own env
    // vars, WIN_CSC_LINK / WIN_CSC_KEY_PASSWORD, which CI maps from the
    // WINDOWS_CERTIFICATE_P12 / WINDOWS_CERTIFICATE_PASSWORD secrets
    // (.github/workflows/optimized-unified-ci-cd.yml). Keep cscLink out of
    // this block: a config cscLink outranks WIN_CSC_LINK.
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
      '**/node_modules/sqlite-vec-*/**/*',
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

  // Electron binary fuses — flipped after pack, before signing (electron-builder
  // @electron/fuses integration). Cleared for NODE_ENV=development below so
  // unsigned local packs stay debuggable.
  //
  // runAsNode MUST stay enabled: packaged MCP launch runs this binary with
  // ELECTRON_RUN_AS_NODE=1 so better-sqlite3-multiple-ciphers (Electron ABI)
  // can load. AD-14 inference uses utilityProcess and does not need this fuse;
  // MCP still does (src/electron/mcp/mcpLaunchConfig.ts). Disabling the fuse
  // makes ELECTRON_RUN_AS_NODE a no-op, so Claude Desktop / Cursor spawn the
  // GUI app instead of the MCP stdio server.
  electronFuses: {
    runAsNode: true,
    enableNodeCliInspectArguments: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },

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

// Per-platform `files` = the shared list + that platform's SQLite prebuild
// filter. The shared list must be repeated: electron-builder 26 builds the app
// file set from the platform's `files` alone when one is set (measured: with
// only the filter here, app.asar picked up the whole repo — src/, tests/,
// .claude/ — and grew by ~139 MB).
config.mac.files = [...config.files, ...sqlitePrebuildFilter('darwin')];
config.win.files = [...config.files, ...sqlitePrebuildFilter('win32')];
config.linux.files = [...config.files, ...sqlitePrebuildFilter('linux')];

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
  // Keep ELECTRON_RUN_AS_NODE / inspect available for unsigned local packs.
  config.electronFuses = undefined;
  
  // Add development suffix to app name
  config.productName = 'PersonalFLOW (Dev)';
  config.appId = 'com.personalflow.crm.dev';
}

// CI-specific overrides
if (isCI) {
  console.log('📦 CI build: using CI-specific settings');
}

module.exports = config;
// SPDX-License-Identifier: EUPL-1.2
/**
 * Does a native package ship a prebuilt Node-API binary for this machine?
 *
 * better-sqlite3 and better-sqlite3-multiple-ciphers v13+ ship one binary per
 * platform at `prebuilds/<platform>-<arch>.node` (`linuxmusl-<arch>` on musl).
 * Node-API binaries are ABI-independent, so the same file loads under Node and
 * under Electron, and the package loader (`lib/binding.js` getPrebuildPath())
 * picks it before it ever looks at `build/Release`. Nothing needs rebuilding,
 * switching or caching for such a package.
 *
 * The legacy rebuild/ABI-switch scripts (rebuild-native, native-module-cache,
 * native-cache-manager, ensure-native-modules, verify-native-modules) use this
 * to leave those packages alone. The detection mirrors getPrebuildPath() so
 * the scripts agree with what the driver actually loads.
 */
const fs = require('fs');
const path = require('path');

const PREBUILD_PLATFORMS = ['linux', 'darwin', 'win32'];
const PREBUILD_ARCHS = ['x64', 'arm64'];

function isLinuxMusl() {
  return process.platform === 'linux' && !process.report.getReport().header.glibcVersionRuntime;
}

/** `darwin-arm64`, `linux-x64`, `linuxmusl-x64`, … or null on an unsupported host. */
function prebuildTarget() {
  if (!PREBUILD_PLATFORMS.includes(process.platform) || !PREBUILD_ARCHS.includes(process.arch)) {
    return null;
  }
  return `${isLinuxMusl() ? 'linuxmusl' : process.platform}-${process.arch}`;
}

/** Absolute path of the host prebuild inside `moduleDir`, or null if there is none. */
function hostPrebuildPath(moduleDir) {
  const target = prebuildTarget();
  if (!target) return null;
  const file = path.resolve(moduleDir, 'prebuilds', `${target}.node`);
  return fs.existsSync(file) ? file : null;
}

/** The host prebuild relative to the package, e.g. `prebuilds/darwin-arm64.node`. */
function hostPrebuildLabel(moduleDir) {
  const file = hostPrebuildPath(moduleDir);
  return file ? path.relative(path.resolve(moduleDir), file).split(path.sep).join('/') : null;
}

module.exports = { prebuildTarget, hostPrebuildPath, hostPrebuildLabel };

#!/usr/bin/env node
// Packages extensions/linkedin/ into dist/PersonalFLOW-extension-{version}.zip.
// Run via `npm run build:extension-zip` or automatically during CI release.
'use strict';

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const pkg = require('../package.json');
const version = pkg.version;
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'dist');
const outFile = path.join(outDir, `PersonalFLOW-extension-${version}.zip`);
const srcDir = path.join(root, 'extensions', 'linkedin');

if (!fs.existsSync(srcDir)) {
  console.error(`Source directory not found: ${srcDir}`);
  process.exit(1);
}

// The zip is named from package.json, but Chrome shows the manifest's version.
// The app performs no version handshake with the extension (gating is by origin
// only), so a mismatch ships an artifact whose filename contradicts the version
// users actually see installed. Keep them in lockstep.
const manifestPath = path.join(srcDir, 'manifest.json');
const manifestVersion = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).version;

if (manifestVersion !== version) {
  console.error(
    `Version mismatch: package.json is ${version} but ${path.relative(root, manifestPath)} is ${manifestVersion}.\n` +
      `The extension is installed separately from the app and has no version handshake, so these must match.\n` +
      `Update the manifest version to ${version} and re-run.`
  );
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

if (fs.existsSync(outFile)) {
  fs.unlinkSync(outFile);
}

execSync(`zip -r "${outFile}" .`, { cwd: srcDir, stdio: 'inherit' });

console.log(`\nExtension ZIP: ${outFile}`);

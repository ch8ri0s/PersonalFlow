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

fs.mkdirSync(outDir, { recursive: true });

if (fs.existsSync(outFile)) {
  fs.unlinkSync(outFile);
}

execSync(`zip -r "${outFile}" .`, { cwd: srcDir, stdio: 'inherit' });

console.log(`\nExtension ZIP: ${outFile}`);

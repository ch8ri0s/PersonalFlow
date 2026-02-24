#!/usr/bin/env node

/**
 * Prepare app icon for build process
 * Copies the base PNG and creates proper icon files for development/production
 */

const fs = require('fs');
const path = require('path');

// Configuration
const isDev = process.env.NODE_ENV !== 'production';
const projectRoot = path.join(__dirname, '..');
const sourcePng = path.join(projectRoot, 'assets', 'personalFlow.png');
const assetsDir = path.join(projectRoot, 'assets');

console.log(`🚀 Preparing app icon (${isDev ? 'DEVELOPMENT' : 'PRODUCTION'} mode)`);

try {
  // Check if source exists
  if (!fs.existsSync(sourcePng)) {
    console.error('❌ Source PNG not found:', sourcePng);
    process.exit(1);
  }

  // Target filenames based on environment
  const iconPng = path.join(assetsDir, isDev ? 'icon-dev.png' : 'icon.png');
  const iconIcns = path.join(assetsDir, isDev ? 'icon-dev.icns' : 'icon.icns');

  // Copy PNG file
  fs.copyFileSync(sourcePng, iconPng);
  console.log(`✅ Created ${path.basename(iconPng)}`);

  // Update package.json to point to the correct icon
  const packageJsonPath = path.join(projectRoot, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  
  // Set icon based on environment
  const iconName = isDev ? 'icon-dev.icns' : 'icon.icns';
  packageJson.build.icon = `assets/${iconName}`;
  
  fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
  console.log(`📦 Updated package.json to use ${iconName}`);

  console.log('✅ Icon preparation complete');

} catch (error) {
  console.error('❌ Error preparing icon:', error.message);
  process.exit(1);
}
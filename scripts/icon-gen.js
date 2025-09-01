#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Use absolute paths
const sourcePng = '/Users/olivier/Projects/PersonalFlow/assets/personalFlow.png';
const assetsDir = '/Users/olivier/Projects/PersonalFlow/assets';

console.log('🚀 Generating app icons...');

// Check source exists
if (!fs.existsSync(sourcePng)) {
  console.error('❌ Source PNG not found');
  process.exit(1);
}

try {
  // Simple approach: just copy the PNG to the right names
  const isDev = process.env.NODE_ENV !== 'production';
  const iconName = isDev ? 'icon-dev.png' : 'icon.png';
  const targetPath = path.join(assetsDir, iconName);
  
  // Copy source to target
  fs.copyFileSync(sourcePng, targetPath);
  console.log(`✅ Created ${iconName}`);
  
  // For macOS, create a basic ICNS if iconutil is available
  try {
    const iconsetPath = path.join(assetsDir, 'temp.iconset');
    const icnsName = isDev ? 'icon-dev.icns' : 'icon.icns';
    const icnsPath = path.join(assetsDir, icnsName);
    
    // Create iconset directory
    if (fs.existsSync(iconsetPath)) {
      execSync(`rm -rf "${iconsetPath}"`);
    }
    fs.mkdirSync(iconsetPath);
    
    // Create a basic icon size
    execSync(`sips -z 512 512 "${sourcePng}" --out "${path.join(iconsetPath, 'icon_512x512.png')}"`);
    execSync(`sips -z 256 256 "${sourcePng}" --out "${path.join(iconsetPath, 'icon_256x256.png')}"`);
    
    // Create ICNS
    execSync(`iconutil -c icns -o "${icnsPath}" "${iconsetPath}"`);
    console.log(`✅ Created ${icnsName}`);
    
    // Clean up
    execSync(`rm -rf "${iconsetPath}"`);
    
  } catch (icnsError) {
    console.log('⚠️ ICNS creation skipped (macOS tools not available)');
  }
  
} catch (error) {
  console.error('❌ Error:', error.message);
  process.exit(1);
}
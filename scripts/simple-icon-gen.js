#!/usr/bin/env node

/**
 * Simple icon generator using macOS built-in tools
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const isDev = process.env.NODE_ENV !== 'production';
const sourcePng = path.join(__dirname, '../assets/personalFlow.png');
const assetsDir = path.join(__dirname, '../assets');

console.log(`🚀 Generating app icons (${isDev ? 'DEVELOPMENT' : 'PRODUCTION'} mode)`);

// Check if source exists
if (!fs.existsSync(sourcePng)) {
  console.error('❌ Source PNG not found:', sourcePng);
  process.exit(1);
}

try {
  // Create iconset directory
  const iconsetPath = path.join(assetsDir, 'AppIcon.iconset');
  
  if (fs.existsSync(iconsetPath)) {
    execSync(`rm -rf "${iconsetPath}"`);
  }
  
  execSync(`mkdir -p "${iconsetPath}"`);
  
  // Icon sizes for macOS
  const sizes = [
    { size: 16, suffix: '' },
    { size: 32, suffix: '@2x' },
    { size: 32, suffix: '' },
    { size: 64, suffix: '@2x' },
    { size: 128, suffix: '' },
    { size: 256, suffix: '@2x' },
    { size: 256, suffix: '' },
    { size: 512, suffix: '@2x' },
    { size: 512, suffix: '' },
    { size: 1024, suffix: '@2x' }
  ];
  
  console.log('📱 Creating icon sizes...');
  
  // Generate each size using sips (built into macOS)
  sizes.forEach(({ size, suffix }) => {
    const filename = `icon_${size/2}x${size/2}${suffix}.png`;
    const outputPath = path.join(iconsetPath, filename);
    
    // Use sips to resize
    execSync(`sips -z ${size} ${size} "${sourcePng}" --out "${outputPath}"`, { stdio: 'pipe' });
    console.log(`  ✓ Created ${filename}`);
  });
  
  // Create ICNS using iconutil (built into macOS)  
  const icnsName = isDev ? 'icon-dev.icns' : 'icon.icns';
  const icnsPath = path.join(assetsDir, icnsName);
  
  console.log('🎨 Creating ICNS file...');
  execSync(`iconutil -c icns -o "${icnsPath}" "${iconsetPath}"`);
  console.log(`  ✓ Created ${icnsName}`);
  
  // Clean up
  execSync(`rm -rf "${iconsetPath}"`);
  
  // Copy PNG as well for other uses
  const pngName = isDev ? 'icon-dev.png' : 'icon.png';
  const pngPath = path.join(assetsDir, pngName);
  execSync(`cp "${sourcePng}" "${pngPath}"`);
  console.log(`  ✓ Created ${pngName}`);
  
  console.log('\n✅ Icons generated successfully!');
  
} catch (error) {
  console.error('❌ Error:', error.message);
  process.exit(1);
}
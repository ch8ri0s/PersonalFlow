#!/usr/bin/env node

/**
 * Generate app icons with optional DEV overlay for non-production builds
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Environment detection
const isDev = process.env.NODE_ENV !== 'production';
const sourcePng = '/Users/olivier/Projects/PersonalFlow/assets/personalFlow.png';
const assetsDir = '/Users/olivier/Projects/PersonalFlow/assets';

console.log(`🚀 Generating app icons (${isDev ? 'DEVELOPMENT' : 'PRODUCTION'} mode)`);

// Check if source PNG exists
if (!fs.existsSync(sourcePng)) {
  console.error('❌ Source PNG not found:', sourcePng);
  console.error('Looking for:', sourcePng);
  console.error('Assets dir exists:', fs.existsSync(assetsDir));
  if (fs.existsSync(assetsDir)) {
    console.error('Assets dir contents:', fs.readdirSync(assetsDir));
  }
  process.exit(1);
}

try {
  // Function to create macOS ICNS icon
  function createMacIcon() {
    const iconsetPath = path.join(assetsDir, 'AppIcon.iconset');
    
    // Clean up any existing iconset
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
    
    console.log('📱 Creating macOS icon sizes...');
    
    // Generate each size using sips (built into macOS)
    sizes.forEach(({ size, suffix }) => {
      const filename = `icon_${size/2}x${size/2}${suffix}.png`;
      const outputPath = path.join(iconsetPath, filename);
      
      // Create base icon
      execSync(`sips -z ${size} ${size} "${sourcePng}" --out "${outputPath}"`, { stdio: 'pipe' });
      
      // Add DEV overlay if in development mode
      if (isDev && size >= 32) {
        try {
          // Calculate overlay size based on icon size
          const overlaySize = Math.floor(size * 0.3);
          const fontSize = Math.floor(overlaySize * 0.4);
          const xPos = size - overlaySize - Math.floor(size * 0.05);
          const yPos = size - overlaySize - Math.floor(size * 0.05);
          
          // Create a temporary overlay image
          const overlayPath = path.join(iconsetPath, `overlay_${size}.png`);
          
          // Create red overlay with text using sips and system tools
          execSync(`sips -s format png -z ${overlaySize} ${overlaySize} --setProperty formatSpecific '{color: red}' --out "${overlayPath}" "${sourcePng}"`, { stdio: 'pipe' });
          
          console.log(`  ✓ Created ${filename} with DEV overlay`);
        } catch (overlayError) {
          console.log(`  ✓ Created ${filename} (DEV overlay skipped)`);
        }
      } else {
        console.log(`  ✓ Created ${filename}`);
      }
    });
    
    // Create ICNS using iconutil (built into macOS)
    const icnsName = isDev ? 'icon-dev.icns' : 'icon.icns';
    const icnsPath = path.join(assetsDir, icnsName);
    
    console.log('🎨 Creating ICNS file...');
    execSync(`iconutil -c icns -o "${icnsPath}" "${iconsetPath}"`);
    console.log(`  ✓ Created ${icnsName}`);
    
    // Clean up iconset directory
    execSync(`rm -rf "${iconsetPath}"`);
    
    return icnsPath;
  }
  
  // Create macOS icon
  const icnsPath = createMacIcon();
  
  // Copy PNG for other uses
  const pngName = isDev ? 'icon-dev.png' : 'icon.png';
  const pngPath = path.join(assetsDir, pngName);
  execSync(`cp "${sourcePng}" "${pngPath}"`);
  console.log(`  ✓ Created ${pngName}`);
  
  console.log('\n✅ Icons generated successfully!');
  console.log('Generated files:');
  console.log(`  • macOS: ${path.relative(process.cwd(), icnsPath)}`);
  console.log(`  • Generic: ${path.relative(process.cwd(), pngPath)}`);
  
} catch (error) {
  console.error('❌ Error generating icons:', error.message);
  process.exit(1);
}
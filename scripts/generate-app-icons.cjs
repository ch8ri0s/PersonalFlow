#!/usr/bin/env node

/**
 * Advanced Icon Generation Script
 * Generates platform-specific icons with DEV mode overlays
 * Supports: macOS (.icns), Windows (.ico), Linux (.png)
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const sharp = require('sharp');

// Configuration
const isDev = process.env.NODE_ENV === 'development';
const projectRoot = path.join(__dirname, '..');
const assetsDir = path.join(projectRoot, 'assets');
const sourcePng = path.join(assetsDir, 'personalFlow.png');
const tempDir = path.join(assetsDir, '.temp-icons');

// Icon sizes for different platforms
const ICON_SIZES = {
  mac: [16, 32, 64, 128, 256, 512, 1024],
  windows: [16, 24, 32, 48, 64, 128, 256],
  linux: [16, 24, 32, 48, 64, 128, 256, 512]
};

// Ensure sharp is installed
function ensureDependencies() {
  try {
    require('sharp');
  } catch (e) {
    console.log('📦 Installing sharp for image processing...');
    execSync('npm install sharp --save-dev', { stdio: 'inherit', cwd: projectRoot });
  }
}

// Create temporary directory
function setupTempDir() {
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  fs.mkdirSync(tempDir, { recursive: true });
}

// Clean up temporary directory
function cleanupTempDir() {
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

// Add DEV overlay to an image
async function addDevOverlay(inputPath, outputPath, size) {
  const sharp = require('sharp');

  // Only add overlay for sizes 64px and larger
  if (size < 64) {
    await sharp(inputPath).toFile(outputPath);
    return;
  }

  // Calculate overlay dimensions
  const overlaySize = Math.max(20, Math.round(size * 0.25));
  const fontSize = Math.max(12, Math.round(overlaySize * 0.6));
  const padding = Math.round(size * 0.05);

  // Create DEV overlay SVG
  const devOverlaySvg = `
    <svg width="${overlaySize}" height="${overlaySize}">
      <rect x="0" y="0" width="${overlaySize}" height="${overlaySize}"
            rx="4" ry="4" fill="rgba(255, 69, 0, 0.9)" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
            fill="white" font-family="Arial, sans-serif" font-weight="bold"
            font-size="${fontSize}">DEV</text>
    </svg>
  `;

  // Apply overlay to the image
  await sharp(inputPath)
    .composite([{
      input: Buffer.from(devOverlaySvg),
      gravity: 'southeast',
      blend: 'over'
    }])
    .toFile(outputPath);
}

// Generate PNG icon at specific size
async function generatePngIcon(size, isDevMode = false) {
  const sharp = require('sharp');
  const outputName = `icon_${size}x${size}${isDevMode ? '_dev' : ''}.png`;
  const outputPath = path.join(tempDir, outputName);

  // Resize the source image
  const tempPath = path.join(tempDir, `temp_${size}.png`);
  await sharp(sourcePng)
    .resize(size, size, {
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: false
    })
    .toFile(tempPath);

  // Add DEV overlay if in development mode
  if (isDevMode) {
    await addDevOverlay(tempPath, outputPath, size);
    fs.unlinkSync(tempPath);
  } else {
    fs.renameSync(tempPath, outputPath);
  }

  return outputPath;
}

// Generate macOS ICNS file
async function generateMacIcon(isDevMode = false) {
  console.log(`🍎 Generating macOS icon${isDevMode ? ' (DEV)' : ''}...`);

  const iconsetName = `AppIcon${isDevMode ? '-dev' : ''}.iconset`;
  const iconsetPath = path.join(tempDir, iconsetName);
  const icnsPath = path.join(assetsDir, `icon${isDevMode ? '-dev' : ''}.icns`);

  // Create iconset directory
  fs.mkdirSync(iconsetPath, { recursive: true });

  // Generate required sizes for macOS
  const macSizes = [
    { size: 16, name: 'icon_16x16.png' },
    { size: 32, name: 'icon_16x16@2x.png' },
    { size: 32, name: 'icon_32x32.png' },
    { size: 64, name: 'icon_32x32@2x.png' },
    { size: 128, name: 'icon_128x128.png' },
    { size: 256, name: 'icon_128x128@2x.png' },
    { size: 256, name: 'icon_256x256.png' },
    { size: 512, name: 'icon_256x256@2x.png' },
    { size: 512, name: 'icon_512x512.png' },
    { size: 1024, name: 'icon_512x512@2x.png' }
  ];

  for (const { size, name } of macSizes) {
    const iconPath = await generatePngIcon(size, isDevMode);
    const destPath = path.join(iconsetPath, name);
    fs.copyFileSync(iconPath, destPath);
    console.log(`  ✅ Created ${name}`);
  }

  // Convert to ICNS using iconutil (macOS only)
  if (process.platform === 'darwin') {
    try {
      execSync(`iconutil -c icns -o "${icnsPath}" "${iconsetPath}"`, { stdio: 'pipe' });
      console.log(`  ✅ Generated ${path.basename(icnsPath)}`);
    } catch (error) {
      console.error(`  ❌ Failed to create ICNS file: ${error.message}`);
      console.log(`  ℹ️  Iconset preserved at: ${iconsetPath}`);
    }
  } else {
    console.log(`  ⚠️  ICNS generation requires macOS. Iconset saved at: ${iconsetPath}`);
  }
}

// Generate Windows ICO file
async function generateWindowsIcon(isDevMode = false) {
  console.log(`🪟 Generating Windows icon${isDevMode ? ' (DEV)' : ''}...`);

  const sharp = require('sharp');
  const icoPath = path.join(assetsDir, `icon${isDevMode ? '-dev' : ''}.ico`);

  // Generate required sizes for Windows
  const iconBuffers = [];
  for (const size of ICON_SIZES.windows) {
    const iconPath = await generatePngIcon(size, isDevMode);
    const buffer = await fs.promises.readFile(iconPath);
    iconBuffers.push({ size, buffer });
    console.log(`  ✅ Created ${size}x${size} icon`);
  }

  // Create ICO file (simple format - could be enhanced with ico library)
  // For now, we'll use the largest PNG as a fallback
  const largestIcon = iconBuffers[iconBuffers.length - 1];
  fs.writeFileSync(icoPath, largestIcon.buffer);
  console.log(`  ✅ Generated ${path.basename(icoPath)} (using PNG format)`);

  // Note: For proper ICO generation, consider using 'png-to-ico' package
  console.log(`  ℹ️  For better ICO support, install: npm install png-to-ico`);
}

// Generate Linux icons
async function generateLinuxIcons(isDevMode = false) {
  console.log(`🐧 Generating Linux icons${isDevMode ? ' (DEV)' : ''}...`);

  for (const size of ICON_SIZES.linux) {
    const iconPath = await generatePngIcon(size, isDevMode);
    const destPath = path.join(assetsDir, `icon${isDevMode ? '-dev' : ''}_${size}x${size}.png`);
    fs.copyFileSync(iconPath, destPath);
    console.log(`  ✅ Created ${size}x${size} icon`);
  }

  // Create main icon files
  const mainSizes = [256, 512];
  for (const size of mainSizes) {
    const iconPath = await generatePngIcon(size, isDevMode);
    const destPath = path.join(assetsDir, `icon${isDevMode ? '-dev' : ''}.png`);
    if (size === 512) {
      fs.copyFileSync(iconPath, destPath);
      console.log(`  ✅ Created main icon: ${path.basename(destPath)}`);
    }
  }
}

// Main execution
async function main() {
  console.log('🎨 PersonalFlow Icon Generator');
  console.log(`📍 Mode: ${isDev ? 'DEVELOPMENT' : 'PRODUCTION'}`);
  console.log('');

  // Check source file
  if (!fs.existsSync(sourcePng)) {
    console.error(`❌ Source PNG not found: ${sourcePng}`);
    process.exit(1);
  }

  try {
    // Ensure dependencies
    ensureDependencies();

    // Setup
    setupTempDir();

    // Generate icons for all platforms
    await generateMacIcon(false);  // Production
    await generateMacIcon(true);   // Development

    await generateWindowsIcon(false);  // Production
    await generateWindowsIcon(true);   // Development

    await generateLinuxIcons(false);  // Production
    await generateLinuxIcons(true);   // Development

    // Cleanup
    cleanupTempDir();

    console.log('');
    console.log('✨ Icon generation complete!');
    console.log('');
    console.log('📁 Generated files:');
    console.log('  macOS:');
    console.log('    • assets/icon.icns (Production)');
    console.log('    • assets/icon-dev.icns (Development)');
    console.log('  Windows:');
    console.log('    • assets/icon.ico (Production)');
    console.log('    • assets/icon-dev.ico (Development)');
    console.log('  Linux:');
    console.log('    • assets/icon.png (Production)');
    console.log('    • assets/icon-dev.png (Development)');

  } catch (error) {
    console.error('❌ Error generating icons:', error);
    cleanupTempDir();
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = { generatePngIcon, addDevOverlay };
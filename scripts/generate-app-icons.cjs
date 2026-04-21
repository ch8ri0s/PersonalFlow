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
const sourceSvg = path.join(assetsDir, 'symbol.svg');
// Fallback to PNG if SVG not found
const sourcePng = path.join(assetsDir, 'personalFlow.png');
const tempDir = path.join(assetsDir, '.temp-icons');

// Additional output directories
const extensionIconsDir = path.join(projectRoot, 'extensions', 'linkedin', 'icons');
const rendererPublicDir = path.join(projectRoot, 'src', 'renderer', 'public');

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

// Dev icons are distinguished by CTA color (#FA9819) — no overlay needed

// Resolve source file (prefer SVG, fallback to PNG)
function getSourceFile() {
  if (fs.existsSync(sourceSvg)) return sourceSvg;
  if (fs.existsSync(sourcePng)) return sourcePng;
  return null;
}

// Brand colors
const BRAND_COLOR = '#48749e';   // Production icon color (blue)
const CTA_COLOR = '#FA9819';     // Dev icon color (orange CTA)

// Generate PNG icon at specific size
async function generatePngIcon(size, isDevMode = false) {
  const sharp = require('sharp');
  const outputName = `icon_${size}x${size}${isDevMode ? '_dev' : ''}.png`;
  const outputPath = path.join(tempDir, outputName);

  const sourceFile = getSourceFile();
  // Resize the source image (sharp handles SVG natively via librsvg)
  const tempPath = path.join(tempDir, `temp_${size}.png`);
  let inputBuffer;
  if (sourceFile.endsWith('.svg') && isDevMode) {
    // Swap brand color to CTA color for dev icons
    const svgContent = fs.readFileSync(sourceFile, 'utf8');
    inputBuffer = Buffer.from(svgContent.replace(new RegExp(BRAND_COLOR, 'gi'), CTA_COLOR));
  }
  const sharpInput = inputBuffer
    ? sharp(inputBuffer, { density: Math.max(72, Math.round(72 * size / 256)) })
    : sourceFile.endsWith('.svg')
      ? sharp(sourceFile, { density: Math.max(72, Math.round(72 * size / 256)) })
      : sharp(sourceFile);
  await sharpInput
    .resize(size, size, {
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: false
    })
    .toFile(tempPath);

  // Dev icons are distinguished by CTA color — no overlay needed
  {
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

// Generate Windows ICO file (proper multi-size ICO, not PNG-in-ico).
// The old implementation wrote a raw PNG to a .ico path, which rcedit
// rejects during electron-builder's Windows packaging with "Reserved
// header is not 0 or image type is not icon". Use png-to-ico to emit a
// real multi-resolution ICO.
async function generateWindowsIcon(isDevMode = false) {
  console.log(`🪟 Generating Windows icon${isDevMode ? ' (DEV)' : ''}...`);

  const pngToIco = require('png-to-ico').default;
  const icoPath = path.join(assetsDir, `icon${isDevMode ? '-dev' : ''}.ico`);

  // png-to-ico accepts an array of file paths; it detects sizes from the
  // PNG headers and packages them into a standards-compliant ICO container.
  const pngPaths = [];
  for (const size of ICON_SIZES.windows) {
    const iconPath = await generatePngIcon(size, isDevMode);
    pngPaths.push(iconPath);
    console.log(`  ✅ Prepared ${size}x${size} source PNG`);
  }

  const icoBuffer = await pngToIco(pngPaths);
  fs.writeFileSync(icoPath, icoBuffer);
  console.log(`  ✅ Generated ${path.basename(icoPath)} (${ICON_SIZES.windows.length} sizes, ${icoBuffer.length} bytes)`);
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

// Generate Chrome extension icons
async function generateExtensionIcons() {
  console.log('🧩 Generating Chrome extension icons...');

  fs.mkdirSync(extensionIconsDir, { recursive: true });

  for (const size of [16, 32, 48, 128]) {
    const iconPath = await generatePngIcon(size, false);
    const destPath = path.join(extensionIconsDir, `icon-${size}.png`);
    fs.copyFileSync(iconPath, destPath);
    console.log(`  ✅ Created icon-${size}.png`);
  }
}

// Generate favicon for renderer (Electron tab/window icon)
async function generateFavicon() {
  console.log('🌐 Generating favicon...');

  fs.mkdirSync(rendererPublicDir, { recursive: true });

  // Generate multi-size ICO favicon
  const sharp = require('sharp');
  const sourceFile = getSourceFile();
  const sizes = [16, 32, 48];
  const faviconPath = path.join(rendererPublicDir, 'favicon.ico');

  // Use the 32x32 PNG as favicon.ico (browsers handle PNG-in-ICO fine)
  const iconPath = await generatePngIcon(32, false);
  fs.copyFileSync(iconPath, faviconPath);
  console.log('  ✅ Created favicon.ico');
}

// Main execution
async function main() {
  console.log('🎨 PersonalFlow Icon Generator');
  console.log(`📍 Mode: ${isDev ? 'DEVELOPMENT' : 'PRODUCTION'}`);
  console.log('');

  // Check source file
  const sourceFile = getSourceFile();
  if (!sourceFile) {
    console.error(`❌ Source file not found. Looked for:\n  ${sourceSvg}\n  ${sourcePng}`);
    process.exit(1);
  }
  console.log(`📄 Source: ${path.basename(sourceFile)}`);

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

    // Generate Chrome extension icons
    await generateExtensionIcons();

    // Generate favicon
    await generateFavicon();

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
    console.log('  Chrome Extension:');
    console.log('    • extensions/linkedin/icons/icon-{16,32,48,128}.png');
    console.log('  Favicon:');
    console.log('    • src/renderer/public/favicon.ico');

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

module.exports = { generatePngIcon };
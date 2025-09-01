#!/usr/bin/env node

/**
 * Generate app icons from the source PNG
 * Creates both production and development versions
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const isDev = process.env.NODE_ENV !== 'production';
const sourcePng = path.join(__dirname, '../assets/personalFlow.png');
const buildResourcesDir = path.join(__dirname, '../assets');

// Ensure directories exist
if (!fs.existsSync(buildResourcesDir)) {
  fs.mkdirSync(buildResourcesDir, { recursive: true });
}

// Check if source PNG exists
if (!fs.existsSync(sourcePng)) {
  console.error('❌ Source PNG not found:', sourcePng);
  process.exit(1);
}

// Check if ImageMagick is installed
try {
  execSync('which convert', { stdio: 'ignore' });
} catch {
  console.log('⚠️  ImageMagick not found. Installing via Homebrew...');
  try {
    execSync('brew install imagemagick', { stdio: 'inherit' });
  } catch (error) {
    console.error('❌ Failed to install ImageMagick. Please install it manually:');
    console.error('   brew install imagemagick');
    process.exit(1);
  }
}

// Function to create icon set for macOS
function createMacOSIconSet() {
  const iconsetPath = path.join(buildResourcesDir, 'icon.iconset');
  
  // Create iconset directory
  if (fs.existsSync(iconsetPath)) {
    fs.rmSync(iconsetPath, { recursive: true });
  }
  fs.mkdirSync(iconsetPath);
  
  // Icon sizes needed for macOS
  const sizes = [
    { size: 16, scale: 1 },
    { size: 16, scale: 2 },
    { size: 32, scale: 1 },
    { size: 32, scale: 2 },
    { size: 128, scale: 1 },
    { size: 128, scale: 2 },
    { size: 256, scale: 1 },
    { size: 256, scale: 2 },
    { size: 512, scale: 1 },
    { size: 512, scale: 2 },
  ];
  
  console.log('📱 Generating macOS icon sizes...');
  
  // Generate each size
  sizes.forEach(({ size, scale }) => {
    const actualSize = size * scale;
    const filename = scale === 1 
      ? `icon_${size}x${size}.png`
      : `icon_${size}x${size}@2x.png`;
    const outputPath = path.join(iconsetPath, filename);
    
    // Resize the image
    const cmd = `convert "${sourcePng}" -resize ${actualSize}x${actualSize} "${outputPath}"`;
    execSync(cmd);
    console.log(`  ✓ Created ${filename}`);
  });
  
  // Add DEV overlay for development builds
  if (isDev) {
    console.log('🔧 Adding DEV overlay to icons...');
    
    sizes.forEach(({ size, scale }) => {
      const actualSize = size * scale;
      const filename = scale === 1 
        ? `icon_${size}x${size}.png`
        : `icon_${size}x${size}@2x.png`;
      const iconPath = path.join(iconsetPath, filename);
      
      // Calculate font size based on icon size
      const fontSize = Math.max(actualSize * 0.25, 12);
      
      // Add DEV text overlay with a semi-transparent background
      const cmd = `convert "${iconPath}" \\
        -gravity SouthEast \\
        -fill "rgba(255,0,0,0.8)" \\
        -draw "rectangle ${actualSize * 0.5},${actualSize * 0.7} ${actualSize},${actualSize}" \\
        -fill white \\
        -font Helvetica-Bold \\
        -pointsize ${fontSize} \\
        -annotate +${actualSize * 0.05}+${actualSize * 0.05} "DEV" \\
        "${iconPath}"`;
      
      execSync(cmd);
    });
    
    console.log('  ✓ Added DEV overlay');
  }
  
  // Generate ICNS file
  const icnsPath = isDev 
    ? path.join(buildResourcesDir, 'icon-dev.icns')
    : path.join(buildResourcesDir, 'icon.icns');
    
  console.log('🎨 Creating ICNS file...');
  execSync(`iconutil -c icns -o "${icnsPath}" "${iconsetPath}"`);
  console.log(`  ✓ Created ${path.basename(icnsPath)}`);
  
  // Clean up iconset directory
  fs.rmSync(iconsetPath, { recursive: true });
  
  return icnsPath;
}

// Function to create Windows icon
function createWindowsIcon() {
  const icoPath = isDev 
    ? path.join(buildResourcesDir, 'icon-dev.ico')
    : path.join(buildResourcesDir, 'icon.ico');
  
  console.log('🪟 Creating Windows ICO file...');
  
  // Create temporary directory for ICO generation
  const tempDir = path.join(buildResourcesDir, 'temp-ico');
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true });
  }
  fs.mkdirSync(tempDir);
  
  // Windows ICO sizes
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  
  sizes.forEach(size => {
    const outputPath = path.join(tempDir, `icon_${size}.png`);
    let cmd = `convert "${sourcePng}" -resize ${size}x${size} "${outputPath}"`;
    execSync(cmd);
    
    // Add DEV overlay for development
    if (isDev && size >= 32) {
      const fontSize = Math.max(size * 0.25, 10);
      cmd = `convert "${outputPath}" \\
        -gravity SouthEast \\
        -fill "rgba(255,0,0,0.8)" \\
        -draw "rectangle ${size * 0.5},${size * 0.7} ${size},${size}" \\
        -fill white \\
        -font Arial-Bold \\
        -pointsize ${fontSize} \\
        -annotate +${size * 0.05}+${size * 0.05} "DEV" \\
        "${outputPath}"`;
      execSync(cmd);
    }
  });
  
  // Combine into ICO file
  const pngFiles = sizes.map(size => path.join(tempDir, `icon_${size}.png`)).join(' ');
  execSync(`convert ${pngFiles} "${icoPath}"`);
  console.log(`  ✓ Created ${path.basename(icoPath)}`);
  
  // Clean up
  fs.rmSync(tempDir, { recursive: true });
  
  return icoPath;
}

// Function to create Linux icon
function createLinuxIcon() {
  const pngPath = isDev 
    ? path.join(buildResourcesDir, 'icon-dev.png')
    : path.join(buildResourcesDir, 'icon.png');
  
  console.log('🐧 Creating Linux PNG icon...');
  
  // Create 512x512 PNG for Linux
  let cmd = `convert "${sourcePng}" -resize 512x512 "${pngPath}"`;
  execSync(cmd);
  
  // Add DEV overlay for development
  if (isDev) {
    cmd = `convert "${pngPath}" \\
      -gravity SouthEast \\
      -fill "rgba(255,0,0,0.8)" \\
      -draw "rectangle 256,358 512,512" \\
      -fill white \\
      -font Helvetica-Bold \\
      -pointsize 128 \\
      -annotate +25+25 "DEV" \\
      "${pngPath}"`;
    execSync(cmd);
  }
  
  console.log(`  ✓ Created ${path.basename(pngPath)}`);
  
  return pngPath;
}

// Main execution
console.log(`\n🚀 Generating app icons (${isDev ? 'DEVELOPMENT' : 'PRODUCTION'} mode)\n`);

try {
  const icnsPath = createMacOSIconSet();
  const icoPath = createWindowsIcon();
  const pngPath = createLinuxIcon();
  
  console.log('\n✅ Successfully generated all app icons!\n');
  console.log('Generated files:');
  console.log(`  • macOS: ${path.relative(process.cwd(), icnsPath)}`);
  console.log(`  • Windows: ${path.relative(process.cwd(), icoPath)}`);
  console.log(`  • Linux: ${path.relative(process.cwd(), pngPath)}`);
  
  // Update package.json to use the correct icon
  const packageJsonPath = path.join(__dirname, '../package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  
  // Set the icon based on environment
  const iconName = isDev ? 'icon-dev' : 'icon';
  
  if (!packageJson.build.mac) packageJson.build.mac = {};
  if (!packageJson.build.win) packageJson.build.win = {};
  if (!packageJson.build.linux) packageJson.build.linux = {};
  
  packageJson.build.mac.icon = `assets/${iconName}.icns`;
  packageJson.build.win.icon = `assets/${iconName}.ico`;
  packageJson.build.linux.icon = `assets/${iconName}.png`;
  
  fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
  console.log('\n📦 Updated package.json with icon paths');
  
} catch (error) {
  console.error('\n❌ Error generating icons:', error.message);
  process.exit(1);
}
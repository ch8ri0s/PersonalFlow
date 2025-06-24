#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Generate CSP hashes for CSS content
 */
function generateStyleHash(content) {
  return 'sha256-' + crypto.createHash('sha256').update(content, 'utf8').digest('base64');
}

/**
 * Find all CSS files recursively
 */
function findCSSFiles(dir, cssFiles = []) {
  if (!fs.existsSync(dir)) {
    return cssFiles;
  }

  const files = fs.readdirSync(dir);
  
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      findCSSFiles(filePath, cssFiles);
    } else if (file.endsWith('.css')) {
      cssFiles.push(filePath);
    }
  }
  
  return cssFiles;
}

/**
 * Extract inline styles from HTML and generate hashes
 */
function extractInlineStyleHashes(htmlPath) {
  if (!fs.existsSync(htmlPath)) {
    console.log('HTML file not found:', htmlPath);
    return [];
  }

  const html = fs.readFileSync(htmlPath, 'utf8');
  const styleRegex = /<style[^>]*>(.*?)<\/style>/gis;
  const hashes = [];
  let match;

  while ((match = styleRegex.exec(html)) !== null) {
    const styleContent = match[1].trim();
    if (styleContent) {
      const hash = generateStyleHash(styleContent);
      hashes.push(`'${hash}'`);
      console.log(`Found inline style hash: ${hash}`);
    }
  }

  return hashes;
}

/**
 * Read and hash CSS files
 */
function extractCSSFileHashes(distPath) {
  const cssFiles = findCSSFiles(distPath);
  const hashes = [];

  cssFiles.forEach(cssFile => {
    try {
      const content = fs.readFileSync(cssFile, 'utf8');
      const hash = generateStyleHash(content);
      hashes.push(`'${hash}'`);
      console.log(`CSS file ${path.basename(cssFile)}: ${hash}`);
    } catch (error) {
      console.error(`Error reading CSS file ${cssFile}:`, error.message);
    }
  });

  return hashes;
}

/**
 * Update CSP configuration with new hashes
 */
function updateCSPConfig(newHashes) {
  const cspConfigPath = path.join(__dirname, '../src/electron/cspConfig.ts');
  
  if (!fs.existsSync(cspConfigPath)) {
    console.error('CSP config file not found:', cspConfigPath);
    return false;
  }

  let content = fs.readFileSync(cspConfigPath, 'utf8');
  
  // Find the production style-src-elem section
  const styleElemRegex = /'style-src-elem': \[\s*([^\]]+)\]/s;
  const match = content.match(styleElemRegex);
  
  if (!match) {
    console.error('Could not find style-src-elem section in CSP config');
    return false;
  }

  // Build new style-src-elem array
  const baseDirectives = [
    `"'self'"`,
    `"'https://fonts.googleapis.com'"`,
    `"'https://cdnjs.cloudflare.com'"`, 
    `"'https://rsms.me'"`
  ];

  const allDirectives = [
    ...baseDirectives,
    ...newHashes.map(hash => `${hash} // Generated hash`)
  ];

  const newStyleSrcElem = `'style-src-elem': [
    ${allDirectives.join(',\n    ')}
  ]`;

  // Replace the style-src-elem section
  content = content.replace(styleElemRegex, newStyleSrcElem);

  try {
    fs.writeFileSync(cspConfigPath, content, 'utf8');
    console.log('✅ Updated CSP configuration with new hashes');
    return true;
  } catch (error) {
    console.error('Error writing CSP config:', error.message);
    return false;
  }
}

/**
 * Main function
 */
function main() {
  console.log('🔍 Generating CSP hashes for production build...\n');

  const distPath = path.join(__dirname, '../dist');
  const htmlPath = path.join(distPath, 'index.html');

  if (!fs.existsSync(distPath)) {
    console.error('❌ Dist folder not found. Run the build first.');
    process.exit(1);
  }

  // Extract hashes from different sources
  const inlineStyleHashes = extractInlineStyleHashes(htmlPath);
  const cssFileHashes = extractCSSFileHashes(distPath);

  // Combine all hashes and remove duplicates
  const allHashes = [...new Set([...inlineStyleHashes, ...cssFileHashes])];

  console.log(`\n📊 Found ${allHashes.length} unique style hashes:`);
  allHashes.forEach(hash => console.log(`  ${hash}`));

  if (allHashes.length > 0) {
    // Update CSP configuration
    const success = updateCSPConfig(allHashes);
    if (success) {
      console.log('\n🎉 CSP hashes updated successfully!');
      console.log('💡 The production build will now use these hashes for style security.');
    } else {
      console.error('\n❌ Failed to update CSP configuration');
      process.exit(1);
    }
  } else {
    console.log('\n⚠️  No style hashes found in the build');
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = { generateStyleHash, extractInlineStyleHashes, updateCSPConfig }; 
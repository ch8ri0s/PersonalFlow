const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

exports.default = async function(context) {
  const { electronPlatformName, appOutDir } = context;
  
  if (electronPlatformName !== 'darwin') {
    return;
  }

  const appPath = path.join(appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const contentsPath = path.join(appPath, 'Contents');
  const resourcesPath = path.join(contentsPath, 'Resources');
  const unpackedPath = path.join(resourcesPath, 'app.asar.unpacked');
  
  console.log('🔐 Signing native binaries...');
  
  // Find all .node and .dylib files that need signing
  const nativeBinaries = [];
  
  // Find onnxruntime binaries
  const onnxPaths = [
    'node_modules/onnxruntime-node/bin',
    'node_modules/@huggingface/transformers/node_modules/onnxruntime-node/bin'
  ];
  
  for (const onnxPath of onnxPaths) {
    const fullOnnxPath = path.join(unpackedPath, onnxPath);
    if (fs.existsSync(fullOnnxPath)) {
      // Find all .dylib and .node files recursively
      const findBinaries = (dir) => {
        const files = fs.readdirSync(dir, { withFileTypes: true });
        for (const file of files) {
          const fullPath = path.join(dir, file.name);
          if (file.isDirectory()) {
            findBinaries(fullPath);
          } else if (file.name.endsWith('.dylib') || file.name.endsWith('.node')) {
            nativeBinaries.push(fullPath);
          }
        }
      };
      findBinaries(fullOnnxPath);
    }
  }
  
  // Find better-sqlite3 binary
  const sqlitePath = path.join(unpackedPath, 'node_modules/better-sqlite3/build/Release/better_sqlite3.node');
  if (fs.existsSync(sqlitePath)) {
    nativeBinaries.push(sqlitePath);
  }
  
  console.log(`Found ${nativeBinaries.length} native binaries to sign`);
  
  // Sign each binary
  for (const binaryPath of nativeBinaries) {
    try {
      console.log(`Signing: ${path.relative(unpackedPath, binaryPath)}`);
      execSync(`codesign --force --verify --verbose --sign "Developer ID Application" "${binaryPath}"`, {
        stdio: 'inherit'
      });
    } catch (error) {
      console.warn(`Warning: Could not sign ${binaryPath}:`, error.message);
      // Continue with other binaries
    }
  }
  
  console.log('✅ Native binary signing complete');
};
import { copyFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

// Helper function to ensure directory exists
function ensureDir(dir) {
  try {
    mkdirSync(dir, { recursive: true });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
}

// Helper function to find ONNX runtime binding
function findOnnxRuntimeBinding(baseDir) {
  const platform = process.platform;
  const arch = process.arch;
  
  // Check @xenova/transformers first
  const xenovaPath = join(rootDir, 'node_modules', '@xenova', 'transformers', 'dist', 'onnx');
  if (existsSync(xenovaPath)) {
    return xenovaPath;
  }
  
  // Fallback to onnxruntime-node
  const napiPath = join(baseDir, 'napi-v3', platform, arch, 'onnxruntime_binding.node');
  if (existsSync(napiPath)) {
    return napiPath;
  }
  
  // Fallback to legacy directory structure
  let bindingFile;
  if (platform === 'win32') {
    bindingFile = arch === 'x64' ? 'win64_onnxruntime_binding.node' : 'win32_onnxruntime_binding.node';
  } else if (platform === 'darwin') {
    bindingFile = arch === 'arm64' ? 'darwin_arm64_onnxruntime_binding.node' : 'darwin_x64_onnxruntime_binding.node';
  } else if (platform === 'linux') {
    bindingFile = arch === 'x64' ? 'linux_x64_onnxruntime_binding.node' : 'linux_arm64_onnxruntime_binding.node';
  } else {
    throw new Error(`Unsupported platform: ${platform}`);
  }
  
  const legacyPath = join(baseDir, bindingFile);
  if (existsSync(legacyPath)) {
    return legacyPath;
  }
  
  throw new Error(`Could not find ONNX Runtime binding in ${baseDir}`);
}

// Copy ONNX Runtime native modules
function copyOnnxRuntimeModules() {
  const sourceDir = join(rootDir, 'node_modules', '@xenova', 'transformers', 'dist', 'onnx');
  const isDev = process.env.NODE_ENV === 'development';
  
  // In development, we need to copy to both dist-electron/main and the source directory
  const targetDirs = [
    join(rootDir, 'dist-electron', 'main'),
    isDev ? join(rootDir, 'src', 'main') : null
  ].filter(Boolean);
  
  if (!existsSync(sourceDir)) {
    console.log('ONNX Runtime bindings not required - using @xenova/transformers WASM implementation');
    return;
  }
  
  try {
    for (const targetDir of targetDirs) {
      ensureDir(targetDir);
      const targetPath = join(targetDir, 'onnx');
      
      try {
        // Copy the entire onnx directory
        copyFileSync(sourceDir, targetPath);
        console.log(`✓ Copied ONNX Runtime files from: ${sourceDir}`);
        console.log(`  to: ${targetPath}`);
      } catch (err) {
        console.error(`Failed to copy ONNX Runtime files to ${targetPath}:`, err.message);
        throw err;
      }
    }
  } catch (err) {
    console.error('Failed to copy ONNX Runtime files:', err.message);
    // Don't exit on error since we can fall back to WASM
    console.log('Falling back to WASM implementation');
  }
}

// Copy other native dependencies if needed
function copyOtherNativeModules() {
  // Add other native module copying logic here if needed
  // For example, if we need to copy SQLite native modules or other bindings
}

// Main execution
try {
  console.log('Copying native dependencies...');
  copyOnnxRuntimeModules();
  copyOtherNativeModules();
  console.log('✓ All native dependencies copied successfully');
} catch (err) {
  console.error('Failed to copy native dependencies:', err);
  process.exit(1);
} 
#!/bin/bash

echo "🔧 PersonalFlow macOS Build Test"
echo "================================="

# Check environment
echo "📍 Environment Check:"
echo "macOS version: $(sw_vers -productVersion)"
echo "Node version: $(node --version)"
echo "npm version: $(npm --version)"
echo "Electron version: $(grep '"electron"' package.json | sed 's/.*"electron": "//;s/",//')"

# Check certificates
echo ""
echo "🔐 Certificate Check:"
if security find-identity -v -p codesigning | grep -q "Developer ID Application"; then
    echo "✅ Developer ID Application certificate found"
    security find-identity -v -p codesigning | grep "Developer ID Application"
else
    echo "❌ No Developer ID Application certificate found"
    echo "Available certificates:"
    security find-identity -v -p codesigning || echo "No code signing certificates found"
fi

# Check dependencies
echo ""
echo "📦 Dependencies Check:"
if [ -f "node_modules/.bin/electron-builder" ]; then
    echo "✅ electron-builder installed"
else
    echo "❌ electron-builder not found, running npm install..."
    npm install
fi

# Check native dependencies
echo ""
echo "🔨 Native Dependencies Check:"
if [ -f "node_modules/better-sqlite3/build/Release/better_sqlite3.node" ]; then
    echo "✅ better-sqlite3 binary found"
    file node_modules/better-sqlite3/build/Release/better_sqlite3.node
else
    echo "❌ better-sqlite3 binary not found, rebuilding..."
    npm run rebuild
fi

# Test build (dry run)
echo ""
echo "🏗️  Test Build (dry run):"
echo "Running: npm run build:electron"
npm run build:electron

if [ $? -eq 0 ]; then
    echo "✅ Electron build successful"
    
    echo ""
    echo "📱 Testing app packaging:"
    echo "Running: electron-builder --mac --dry-run"
    npx electron-builder --mac --dry-run
    
    if [ $? -eq 0 ]; then
        echo "✅ Package configuration valid"
        echo ""
        echo "🚀 Ready for full build. Run: npm run build:mac"
    else
        echo "❌ Package configuration has issues"
    fi
else
    echo "❌ Electron build failed"
fi

echo ""
echo "🔍 Logs and artifacts:"
echo "Check dist/ directory for build output"
echo "Check release/ directory for packaged apps"
ls -la dist/ 2>/dev/null || echo "No dist/ directory found"
ls -la release/ 2>/dev/null || echo "No release/ directory found" 
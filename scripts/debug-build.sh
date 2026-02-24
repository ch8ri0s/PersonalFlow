#!/bin/bash

# Debug Build Script
# Runs the build process with detailed logging and timing

set -e

echo "================================="
echo "PersonalFlow Build Debug Script"
echo "================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print with timestamp
log() {
    echo -e "${GREEN}[$(date +'%H:%M:%S')]${NC} $1"
}

error() {
    echo -e "${RED}[$(date +'%H:%M:%S')] ERROR:${NC} $1"
}

warn() {
    echo -e "${YELLOW}[$(date +'%H:%M:%S')] WARN:${NC} $1"
}

# Check environment
log "Checking build environment..."
echo "  Node version: $(node --version)"
echo "  npm version: $(npm --version)"
echo "  Architecture: $(uname -m)"
echo "  OS: $(sw_vers -productVersion)"
echo ""

# Check signing identity
log "Checking code signing identity..."
security find-identity -v -p codesigning | head -5
echo ""

# Check certificates
log "Checking certificates..."
security find-certificate -c "Developer ID Application" -a | grep "Developer ID Application" || warn "No Developer ID certificate found"
echo ""

# Step 1: Generate icons
log "Step 1/5: Generating application icons..."
START_TIME=$(date +%s)
npm run prepare-icon || error "Icon generation failed"
END_TIME=$(date +%s)
ELAPSED=$((END_TIME - START_TIME))
log "✅ Icons generated in ${ELAPSED}s"
echo ""

# Step 2: Rebuild native modules
log "Step 2/5: Rebuilding native modules..."
START_TIME=$(date +%s)
node scripts/rebuild-native.cjs electron || error "Native module rebuild failed"
END_TIME=$(date +%s)
ELAPSED=$((END_TIME - START_TIME))
log "✅ Native modules rebuilt in ${ELAPSED}s"
echo ""

# Step 3: Copy native dependencies
log "Step 3/5: Copying native dependencies..."
START_TIME=$(date +%s)
npm run copy-native-deps || error "Copy native deps failed"
END_TIME=$(date +%s)
ELAPSED=$((END_TIME - START_TIME))
log "✅ Native dependencies copied in ${ELAPSED}s"
echo ""

# Step 4: Build Electron app
log "Step 4/5: Building Electron application..."
START_TIME=$(date +%s)
electron-vite build || error "Electron build failed"
END_TIME=$(date +%s)
ELAPSED=$((END_TIME - START_TIME))
log "✅ Electron app built in ${ELAPSED}s"
echo ""

# Step 5: Package with electron-builder
log "Step 5/5: Packaging application..."
echo "  This step may take several minutes..."
echo "  Watching for timestamp server issues..."
START_TIME=$(date +%s)

# Run electron-builder with verbose output and capture errors
if electron-builder --mac --publish=never 2>&1 | tee /tmp/build-output.log; then
    END_TIME=$(date +%s)
    ELAPSED=$((END_TIME - START_TIME))
    log "✅ Application packaged successfully in ${ELAPSED}s"
    echo ""

    # Show build artifacts
    log "Build artifacts:"
    ls -lh dist/mac-arm64/*.{app,dmg,zip} 2>/dev/null || true
    echo ""

    # Verify code signature
    log "Verifying code signature..."
    codesign --verify --deep --strict --verbose=2 "dist/mac-arm64/PersonalFlow CRM.app" 2>&1 || warn "Signature verification failed"
    echo ""

else
    END_TIME=$(date +%s)
    ELAPSED=$((END_TIME - START_TIME))
    error "Packaging failed after ${ELAPSED}s"
    echo ""

    # Check for common errors
    if grep -q "timestamp service is not available" /tmp/build-output.log; then
        warn "Timestamp server issue detected!"
        echo ""
        echo "Quick fixes:"
        echo "  1. Run: npm run build:signed:retry"
        echo "  2. Or: TIMESTAMP_SERVER=http://timestamp.digicert.com npm run build:signed"
        echo "  3. Wait 5-10 minutes and retry"
        echo ""
    fi

    if grep -q "certificate" /tmp/build-output.log; then
        warn "Certificate issue detected!"
        echo ""
        echo "Check your signing certificate:"
        echo "  security find-identity -v -p codesigning"
        echo ""
    fi

    # Show last 20 lines of error
    echo "Last 20 lines of build output:"
    tail -20 /tmp/build-output.log
    echo ""

    exit 1
fi

# Summary
echo "================================="
log "✨ Build completed successfully!"
echo "================================="
echo ""
echo "Next steps:"
echo "  1. Test the app: open 'dist/mac-arm64/PersonalFlow CRM.app'"
echo "  2. Create DMG: Already created in dist/"
echo "  3. Notarize: electron-builder will handle this if configured"
echo ""

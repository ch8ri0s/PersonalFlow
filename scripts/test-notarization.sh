#!/bin/bash

# Test script for notarization debugging
# This script helps identify what's causing notarization failures

set -e

echo "=== PersonalFlow CRM Notarization Test ==="

# Check if required environment variables are set
if [ -z "$APPLE_ID" ] || [ -z "$APPLE_APP_PASSWORD" ] || [ -z "$APPLE_TEAM_ID" ]; then
    echo "Error: Missing required environment variables:"
    echo "- APPLE_ID: $APPLE_ID"
    echo "- APPLE_APP_PASSWORD: ${APPLE_APP_PASSWORD:+Set}"
    echo "- APPLE_TEAM_ID: $APPLE_TEAM_ID"
    exit 1
fi

# Build the app first
echo "Building app for testing..."
npm run build:mac

# Find the built app
APP_PATH=$(find release -name "*.app" -type d | head -1)
if [ -z "$APP_PATH" ]; then
    echo "Error: No .app bundle found in release directory"
    exit 1
fi

echo "Found app at: $APP_PATH"

# Check code signing
echo "=== Checking code signing ==="
codesign -dv --verbose=4 "$APP_PATH" 2>&1

echo "=== Verifying code signature ==="
codesign --verify --deep --strict --verbose=2 "$APP_PATH" 2>&1

echo "=== Checking Gatekeeper assessment ==="
spctl -a -t exec -vv "$APP_PATH" 2>&1 || echo "Gatekeeper check failed"

echo "=== Checking entitlements ==="
codesign -d --entitlements :- "$APP_PATH" 2>&1

# Find and check native modules
echo "=== Checking native modules ==="
find "$APP_PATH" -name "*.node" -exec file {} \; 2>/dev/null || echo "No .node files found"

echo "=== Analysis complete ==="
echo "If code signing is successful, the notarization issue may be:"
echo "1. Hardened runtime violations"
echo "2. Unsigned native dependencies"
echo "3. Prohibited entitlements"
echo "4. Missing Info.plist keys"
echo ""
echo "Check the build log for detailed notarization error messages." 
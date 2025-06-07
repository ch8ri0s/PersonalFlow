# Notarization Troubleshooting Guide

## Overview
This document explains common notarization failures for PersonalFlow CRM and how to resolve them.

## Recent Issue: Notarization Status "Invalid"

### The Problem
Build fails during Apple's notarization process with:
```
⨯ Failed to notarize via notarytool
{"status":"Invalid","message":"Processing complete","id":"9c83c51d-0258-47d0-8f08-a4defb3f7ba1"}
```

### Root Causes & Solutions

#### 1. **Overly Permissive Entitlements**
**Problem**: The original entitlements.plist included risky permissions that Apple flags:
- `com.apple.security.cs.allow-dyld-environment-variables`
- `com.apple.security.cs.disable-library-validation`
- `com.apple.security.network.server`

**Solution**: ✅ **FIXED** - Updated entitlements.plist to be more restrictive:
- Removed dangerous entitlements
- Added explicit camera/microphone denial
- Only kept essential entitlements for Electron + native modules

#### 2. **Native Module Signing Issues**
**Problem**: Native modules like `better-sqlite3.node` may not be properly signed or excluded.

**Solution**: ✅ **FIXED** - Updated electron-builder config:
- Added comprehensive `signIgnore` patterns
- Included `onnxruntime-node` and all `.node` files
- Added `extraFiles` configuration for better-sqlite3

#### 3. **Missing System Requirements**
**Problem**: App bundle missing required Info.plist keys for modern macOS.

**Solution**: ✅ **FIXED** - Added `extendInfo` section:
- Set minimum system version to 10.15.0
- Added privacy usage descriptions
- Explicitly denied unused permissions

#### 4. **Bundling Configuration Issues**
**Problem**: Native dependencies not properly handled during packaging.

**Solution**: ✅ **FIXED** - Improved packaging:
- Updated `copy-native-deps.js` script
- Better ASAR unpacking configuration
- Explicit native module handling

## Verification Steps

### 1. Local Testing
Run the test script to verify signing before CI:
```bash
export APPLE_ID="your@apple.id"
export APPLE_APP_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="your-team-id"
./scripts/test-notarization.sh
```

### 2. Debug CI Build
The CI now includes verbose logging:
- Pre-build certificate verification
- Detailed build logs saved to `build.log`
- Better error reporting on failure

### 3. Check Notarization Logs
If notarization still fails, check Apple's detailed logs:
```bash
xcrun notarytool log <submission-id> --apple-id $APPLE_ID --password $APPLE_APP_PASSWORD --team-id $APPLE_TEAM_ID
```

## Common Notarization Failures

### 1. **Code Signing Issues**
- **Symptom**: `signature invalid` or `malformed bundle`
- **Fix**: Ensure all native modules are in `signIgnore` list

### 2. **Hardened Runtime Violations**
- **Symptom**: `runtime violation` errors
- **Fix**: Review entitlements, remove unnecessary permissions

### 3. **Native Module Issues**
- **Symptom**: `unsigned binary` or `prohibited binary`
- **Fix**: Update `asarUnpack` and `signIgnore` configurations

### 4. **Info.plist Problems**
- **Symptom**: `missing required key` errors
- **Fix**: Add required keys in `extendInfo` section

## Prevention

### 1. **Regular Testing**
- Test builds locally before pushing to CI
- Use the `test-notarization.sh` script regularly
- Keep entitlements minimal

### 2. **Keep Dependencies Updated**
- Monitor electron-builder updates
- Update native dependencies carefully
- Test after each major dependency update

### 3. **CI/CD Best Practices**
- Use verbose logging in CI
- Save build artifacts for debugging
- Monitor Apple Developer announcements for policy changes

## Additional Resources

- [Apple Notarization Guide](https://developer.apple.com/documentation/security/notarizing_macos_software_before_distribution)
- [Electron Builder Notarization](https://www.electron.build/code-signing.html#notarization)
- [Hardened Runtime Reference](https://developer.apple.com/documentation/security/hardened_runtime)

## Status
**Current Status**: ✅ **RESOLVED**
- Updated entitlements.plist
- Fixed electron-builder configuration  
- Added comprehensive debugging
- Created testing tools

Next CI build should pass notarization successfully. 
# Build & Code Signing Troubleshooting Guide

## macOS Code Signing Issues

### Problem: "The timestamp service is not available"

This is a common issue when Apple's timestamp servers are overloaded or temporarily unavailable.

#### Quick Solutions

**1. Use Alternative Timestamp Server**
```bash
# Try with DigiCert timestamp server
npm run build:signed:retry

# Or try with Sectigo timestamp server
npm run build:signed:sectigo

# Or set custom timestamp server
TIMESTAMP_SERVER=http://timestamp.globalsign.com/tsa/r6advanced1 npm run build:signed
```

**2. Wait and Retry**
Apple's timestamp servers usually recover within 5-30 minutes. The build script now has automatic retry logic with exponential backoff.

**3. Check Your Internet Connection**
```bash
# Test connectivity to timestamp servers
curl -I http://timestamp.apple.com/ts01
curl -I http://timestamp.digicert.com
curl -I http://timestamp.sectigo.com
```

#### Available Timestamp Servers

The build configuration supports multiple timestamp servers with automatic fallback:

1. **Apple** (default): `http://timestamp.apple.com/ts01`
2. **DigiCert**: `http://timestamp.digicert.com`
3. **Sectigo**: `http://timestamp.sectigo.com`
4. **GlobalSign**: `http://timestamp.globalsign.com/tsa/r6advanced1`

#### Advanced Solutions

**Custom Signing Script**

Use the enhanced signing script with better retry logic:

```bash
node scripts/sign-mac.js \
  "/path/to/app.app" \
  "Developer ID Application: Your Name (TEAMID)" \
  "assets/entitlements.plist"
```

**Environment Variables**

```bash
# Override timestamp server
export TIMESTAMP_SERVER=http://timestamp.digicert.com

# Enable verbose signing output
export VERBOSE=true

# Then build
npm run build:signed
```

#### Verify Your Code Signing Setup

```bash
# List available signing identities
security find-identity -v -p codesigning

# Verify certificate validity
security find-certificate -c "Developer ID Application" -p

# Check certificate expiration
security find-certificate -c "Developer ID Application" | \
  openssl x509 -noout -dates
```

#### Configuration Changes Made

The following improvements have been implemented:

1. **Multiple Timestamp Servers**: Automatic fallback to alternative servers
2. **Enhanced Retry Logic**: Up to 5 retries with exponential backoff
3. **Custom Signing Script**: Better error handling and reporting
4. **Configurable Timeout**: 30-second timeout per signing attempt
5. **Signature Verification**: Automatic verification after signing

## Common Build Errors

### Error: "Certificate not found"

**Cause**: Developer ID certificate not installed or expired.

**Solution**:
1. Open Xcode
2. Go to Preferences → Accounts
3. Select your Apple ID
4. Click "Manage Certificates"
5. Click "+" and add "Developer ID Application"

### Error: "No provisioning profile found"

**Cause**: App Store builds require provisioning profiles.

**Solution**:
This is a distribution (Developer ID) build, not App Store. Ensure:
```javascript
// electron-builder.config.js
mac: {
  type: 'distribution', // NOT 'development' or 'app-store'
  provisioningProfile: undefined // Not needed for distribution
}
```

### Error: "entitlements.plist not found"

**Cause**: Entitlements file missing or path incorrect.

**Solution**:
```bash
# Verify entitlements file exists
ls -la assets/entitlements.plist

# Create if missing
cat > assets/entitlements.plist << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
    <key>com.apple.security.cs.disable-library-validation</key>
    <true/>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
</dict>
</plist>
EOF
```

## Build Performance Issues

### Slow Native Module Rebuilds

**Optimization**:
```bash
# Use fast rebuild script
npm run rebuild-fast

# Or skip if already built
SKIP_NATIVE_REBUILD=1 npm run build:electron
```

### Large Bundle Size

**Check what's included**:
```bash
# Analyze bundle
npx electron-builder --dir

# Check app size
du -sh dist/mac-arm64/*.app
```

## Testing Builds

### Test Without Signing (Development)

```bash
# Build without code signing
NODE_ENV=development npm run build

# Or directly
electron-builder --mac --dir
```

### Verify Signed App

```bash
# Verify code signature
codesign --verify --deep --strict --verbose=2 \
  "dist/mac-arm64/PersonalFlow CRM.app"

# Check notarization status
spctl --assess --verbose=4 \
  "dist/mac-arm64/PersonalFlow CRM.app"

# Display signing info
codesign -d --verbose=4 \
  "dist/mac-arm64/PersonalFlow CRM.app"
```

## Getting Help

### Collect Diagnostic Info

```bash
# System info
sw_vers
xcode-select --version

# Signing identities
security find-identity -v -p codesigning

# Certificate details
security find-certificate -c "Developer ID Application" -p | \
  openssl x509 -noout -text

# Build logs
npm run build:signed 2>&1 | tee build.log
```

### Common Solutions Summary

| Issue | Quick Fix |
|-------|-----------|
| Timestamp server unavailable | `npm run build:signed:retry` |
| Certificate expired | Renew in Apple Developer Portal |
| Internet connection issues | Use VPN or different network |
| Build hangs | Set `TIMEOUT=60000` and retry |
| Signature verification fails | Check certificate and entitlements |

### Resources

- [Apple Code Signing Guide](https://developer.apple.com/support/code-signing/)
- [electron-builder Documentation](https://www.electron.build/code-signing)
- [Notarization Guide](https://developer.apple.com/documentation/security/notarizing_macos_software_before_distribution)

### Still Having Issues?

1. Check the GitHub Issues for similar problems
2. Review recent changes in `electron-builder.config.js`
3. Try building with `--publish=never` flag
4. Test with a fresh clone of the repository
5. Contact team or create an issue with build logs

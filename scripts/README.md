# Build Scripts Documentation

## Code Signing Scripts

### `sign-mac.js`

Enhanced macOS code signing script with automatic retry logic and fallback timestamp servers.

**Features:**
- 🔄 Automatic retry with exponential backoff (up to 5 attempts)
- 🌐 Multiple timestamp server fallback (Apple → DigiCert → Sectigo → GlobalSign)
- ✅ Automatic signature verification after signing
- 📊 Detailed progress and error reporting
- ⏱️ 30-second timeout per attempt to prevent hanging

**Usage:**

```bash
# Basic usage
node scripts/sign-mac.js <file-path> <identity> [entitlements-path]

# Example
node scripts/sign-mac.js \
  "dist/mac-arm64/PersonalFlow CRM.app" \
  "Developer ID Application: Olivier Schaer (5LM9F6XHL6)" \
  "assets/entitlements.plist"

# With verbose output
VERBOSE=true node scripts/sign-mac.js <file-path> <identity> [entitlements-path]

# With custom timestamp server
TIMESTAMP_SERVER=http://timestamp.digicert.com \
  node scripts/sign-mac.js <file-path> <identity> [entitlements-path]
```

**When to Use:**
- ✅ When Apple's timestamp servers are unavailable
- ✅ When standard electron-builder signing fails
- ✅ For manual signing of specific files
- ✅ When you need more control over the signing process

**Environment Variables:**
- `TIMESTAMP_SERVER`: Override default timestamp server
- `VERBOSE`: Enable verbose codesign output
- `MAX_RETRIES`: Override default retry count (default: 5)

## Build Commands Reference

### Standard Builds

```bash
# Production build (unsigned)
npm run build

# Production build (signed)
npm run build:signed

# Signed build with DigiCert timestamp server
npm run build:signed:retry

# Signed build with Sectigo timestamp server
npm run build:signed:sectigo
```

### Platform-Specific Builds

```bash
# macOS only
npm run build:mac

# Windows only
npm run build:win

# All platforms
npm run build
```

### Development Builds

```bash
# Development mode (no signing)
NODE_ENV=development npm run build

# Build and run
npm run dev:build-run
```

### Publishing

```bash
# Publish to GitHub releases (draft)
npm run build:draft

# Publish to GitHub releases (immediate)
npm run build:publish
```

## Troubleshooting

### Timestamp Server Issues

If you encounter "The timestamp service is not available":

1. **Quick fix**: Use alternative timestamp server
   ```bash
   npm run build:signed:retry
   ```

2. **Check connectivity**:
   ```bash
   curl -I http://timestamp.apple.com/ts01
   ```

3. **Use custom server**:
   ```bash
   TIMESTAMP_SERVER=http://timestamp.globalsign.com/tsa/r6advanced1 npm run build:signed
   ```

### Verify Signing Setup

```bash
# List signing identities
security find-identity -v -p codesigning

# Verify certificate
security find-certificate -c "Developer ID Application" -p | \
  openssl x509 -noout -dates

# Check app signature
codesign --verify --deep --strict --verbose=2 \
  "dist/mac-arm64/PersonalFlow CRM.app"
```

### Common Issues

| Error | Solution |
|-------|----------|
| `timestamp service is not available` | Run `npm run build:signed:retry` |
| `certificate not found` | Check Xcode → Preferences → Accounts |
| `entitlements.plist not found` | Verify `assets/entitlements.plist` exists |
| `No provisioning profile` | Ensure `type: 'distribution'` in config |

## Configuration Files

### `electron-builder.config.js`

Main build configuration with:
- Multi-platform build settings
- Code signing configuration
- Timestamp server setup with fallback
- ASAR unpacking rules
- Notarization settings

**Key Settings:**

```javascript
mac: {
  identity: '3B958405A5FE7DFA1286D0ACC1C2F3F6E0AE98B5',
  type: 'distribution',
  timestamp: 'http://timestamp.apple.com/ts01',
  hardenedRuntime: true,
  notarize: true
}
```

### `assets/entitlements.plist`

Required entitlements for macOS app:
- JIT compilation support
- Unsigned executable memory
- Library validation bypass

## Development Tips

### Fast Iteration

```bash
# Skip native module rebuild if unchanged
SKIP_NATIVE_REBUILD=1 npm run build:electron

# Build renderer only
npm run build:renderer

# Build without packaging
electron-builder --dir
```

### Testing Locally

```bash
# Build and test without signing
NODE_ENV=development npm run build

# Run the built app
open "dist/mac-arm64/PersonalFlow CRM (Dev).app"
```

### Debugging

```bash
# Enable verbose output
DEBUG=electron-builder npm run build:signed

# Check what's in the bundle
ls -lah dist/mac-arm64/*.app/Contents/Resources/

# Test code signing
codesign -dv "dist/mac-arm64/PersonalFlow CRM.app"
```

## Additional Resources

- 📖 [Build Troubleshooting Guide](../docs/BUILD_TROUBLESHOOTING.md)
- 🔗 [electron-builder Documentation](https://www.electron.build/)
- 🍎 [Apple Code Signing Guide](https://developer.apple.com/support/code-signing/)
- 📝 [Project README](../README.md)

## Script Maintenance

When updating signing scripts:

1. ✅ Test with all timestamp servers
2. ✅ Verify retry logic works
3. ✅ Update timeout values if needed
4. ✅ Document any new environment variables
5. ✅ Update this README

## Emergency Procedures

### If All Timestamp Servers Fail

1. Wait 30 minutes and retry
2. Check Apple Developer status: https://developer.apple.com/system-status/
3. Try from different network/VPN
4. As last resort, sign without timestamp (not recommended):
   ```bash
   # Remove --timestamp flag manually (temporary only)
   # Not recommended for distribution
   ```

### If Certificate Expired

1. Renew in Apple Developer Portal
2. Download and install new certificate
3. Update identity hash in `electron-builder.config.js`
4. Rebuild with new certificate

---

**Last Updated**: 2025-10-07
**Maintained By**: Build Team
**Questions?** Check [BUILD_TROUBLESHOOTING.md](../docs/BUILD_TROUBLESHOOTING.md)

# GitHub Releases + Auto-Update Setup Guide

This guide explains how to set up GitHub Releases with electron-builder auto-updates for PersonalFlow CRM.

## 🚀 Quick Setup

### 1. Repository Configuration

Update the `package.json` publish configuration with your actual GitHub details:

```json
"publish": {
  "provider": "github",
  "owner": "your-github-username",
  "repo": "PersonalFlow"
}
```

### 2. GitHub Secrets Setup

Go to your repository Settings → Secrets and variables → Actions and add these secrets:

#### Required for all platforms:
- `GITHUB_TOKEN` - Automatically provided by GitHub Actions

#### For macOS code signing and notarization:
- `APPLE_CERTIFICATE_P12` - Base64 encoded .p12 certificate file
- `APPLE_CERTIFICATE_PASSWORD` - Password for the .p12 certificate
- `APPLE_ID` - Your Apple ID email
- `APPLE_APP_SPECIFIC_PASSWORD` - App-specific password for notarization
- `APPLE_TEAM_ID` - Your Apple Developer Team ID (already set: 5LM9F6XHL6)

### 3. Creating Releases

#### Option A: Automatic Release (Recommended)
1. Create and push a version tag:
   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```
2. GitHub Actions will automatically build and create a release

#### Option B: Manual Release
1. Run the GitHub Action manually from the Actions tab
2. Or build locally and publish:
   ```bash
   npm run build:publish
   ```

## 📱 Auto-Update Features

### For Users
- **Automatic checking**: App checks for updates on startup (production only)
- **Background downloads**: Updates download automatically when available
- **User control**: Users can choose when to install updates
- **Progress feedback**: Shows download progress and installation status

### For Developers
- **Staged releases**: Use `npm run build:draft` for draft releases
- **Version control**: Updates only trigger on version tag pushes
- **Cross-platform**: Supports macOS, Windows, and Linux auto-updates

## 🔧 Available Build Commands

```bash
# Build without publishing (for testing)
npm run build:signed

# Build and publish to GitHub Releases
npm run build:publish

# Build as draft release (not auto-downloadable)
npm run build:draft
```

## 📋 Release Checklist

### Before Creating a Release:
- [ ] Update version in `package.json`
- [ ] Test the build locally: `npm run build:signed`
- [ ] Verify code signing works (macOS)
- [ ] Update CHANGELOG.md or release notes
- [ ] Commit and push changes

### Creating the Release:
- [ ] Create and push version tag: `git tag v1.0.1 && git push origin v1.0.1`
- [ ] Monitor GitHub Actions build progress
- [ ] Verify all platforms build successfully
- [ ] Test the published release on each platform

### After Release:
- [ ] Test auto-update on existing installations
- [ ] Verify download links work
- [ ] Update documentation if needed
- [ ] Announce to users

## 🔍 Troubleshooting

### Build Fails on macOS
- Check that all Apple secrets are correctly set
- Verify your Developer ID certificate is valid
- Ensure your Team ID matches in package.json

### Auto-Update Not Working
- Verify the app was built with `npm run build:publish`
- Check that the GitHub release is not marked as "draft"
- Ensure users are running a version that supports auto-updates

### Version Detection Issues
- Auto-updates only work from signed releases
- Development builds won't check for updates
- Version must be higher than current installation

## 📚 Technical Details

### How Auto-Updates Work
1. On app startup, electron-updater checks GitHub Releases
2. If a newer version exists, it downloads in the background
3. User is notified when download completes
4. User can choose to restart and install immediately or later

### File Structure
- `src/main/index.ts` - Auto-updater configuration and events
- `src/renderer/src/components/UpdateNotification.tsx` - UI component for updates
- `.github/workflows/release.yml` - GitHub Actions workflow
- `assets/entitlements.plist` - macOS security entitlements

### Platform-Specific Notes
- **macOS**: Requires code signing and notarization for auto-updates
- **Windows**: Works with standard builds, can add code signing later
- **Linux**: AppImage format supports auto-updates

## 🔗 Useful Resources

- [electron-builder Publishing](https://www.electron.build/configuration/publish)
- [electron-updater Documentation](https://www.electron.build/auto-update)
- [GitHub Actions for Electron](https://github.com/samuelmeuli/action-electron-builder)
- [Apple Code Signing Guide](https://developer.apple.com/documentation/security/code_signing_services) 
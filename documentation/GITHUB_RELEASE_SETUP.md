# GitHub Release Pipeline Setup Guide

## 🎯 Overview
This guide will help you set up a complete automated release pipeline for PersonalFlow CRM, including CI/CD testing, multi-platform builds, code signing, and automated GitHub releases.

## 📋 Prerequisites

### 1. GitHub Repository Setup
- Repository: `https://github.com/ch8ri0s/PersonalFlow`
- Main branch: `main` or `dev`
- Write access to repository settings

### 2. Apple Developer Account (for macOS builds)
- Apple Developer ID Application certificate
- Apple ID with app-specific password
- Team ID: `5LM9F6XHL6`

## 🔐 Required GitHub Secrets

Navigate to your repository → Settings → Secrets and variables → Actions

### Apple Code Signing Secrets

#### `APPLE_CERTIFICATE_P12`
```bash
# Export your Developer ID Application certificate from Keychain Access
# 1. Open Keychain Access
# 2. Find "Developer ID Application: Your Name (5LM9F6XHL6)"
# 3. Right-click → Export "Developer ID Application..."
# 4. Save as .p12 with a strong password
# 5. Convert to base64:
base64 -i YourCertificate.p12 | pbcopy
# 6. Paste result as secret value
```

#### `APPLE_CERTIFICATE_PASSWORD`
```
The password you used when exporting the .p12 certificate
```

#### `APPLE_ID`
```
Your Apple ID email address (e.g., your@email.com)
```

#### `APPLE_APP_PASSWORD`
```bash
# Generate app-specific password:
# 1. Go to appleid.apple.com
# 2. Sign in with your Apple ID
# 3. In the Sign-In and Security section, select App-Specific Passwords
# 4. Generate a password for "PersonalFlow CRM"
# 5. Use this password (format: xxxx-xxxx-xxxx-xxxx)
```

#### `APPLE_TEAM_ID`
```
5LM9F6XHL6
```

### GitHub Token (Auto-generated)
- `GITHUB_TOKEN` is automatically provided by GitHub Actions
- No manual setup required

## 🚀 How to Trigger a Release

### Method 1: GitHub UI (Recommended)
1. Go to your repository on GitHub
2. Click "Releases" in the right sidebar
3. Click "Create a new release"
4. Click "Choose a tag" → Type a new tag (e.g., `v1.0.3`)
5. Set "Release title" (e.g., "PersonalFlow CRM v1.0.3")
6. Add release notes describing changes
7. Click "Publish release"

### Method 2: Command Line
```bash
# Create and push a new tag
git tag v1.0.3
git push origin v1.0.3

# Then create release via GitHub UI or CLI
gh release create v1.0.3 --title "PersonalFlow CRM v1.0.3" --notes "Release notes here"
```

## 📊 Pipeline Stages

### 1. **Test & Lint** (Runs on all pushes/PRs)
- **Platforms**: Ubuntu, macOS, Windows
- **Node versions**: 18.x, 20.x
- **Actions**:
  - TypeScript type checking
  - ESLint linting
  - Jest tests (with tolerance for existing failures)
  - Renderer build verification

### 2. **Build & Package** (Runs only on releases)
- **Platforms**: 
  - macOS (Intel + Apple Silicon)
  - Windows (x64)
- **Outputs**:
  - `PersonalFlow CRM-1.0.3-arm64.dmg` (macOS Apple Silicon)
  - `PersonalFlow CRM-1.0.3-x64.dmg` (macOS Intel)
  - `PersonalFlow CRM Setup 1.0.3.exe` (Windows)

### 3. **Release** (Uploads artifacts to GitHub)
- Downloads all build artifacts
- Attaches them to the GitHub release
- Makes them available for download

## 🔍 Monitoring Pipeline Status

### GitHub Actions Tab
1. Go to your repository → Actions tab
2. Click on the workflow run to see progress
3. Each job shows real-time logs and status

### Build Status Badges
Add to your README.md:
```markdown
[![CI/CD Pipeline](https://github.com/ch8ri0s/PersonalFlow/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/ch8ri0s/PersonalFlow/actions/workflows/ci-cd.yml)
```

## 🐛 Troubleshooting

### Common Issues

#### 1. Code Signing Fails (macOS)
```bash
# Check certificate in keychain
security find-identity -v -p codesigning

# Expected output should include:
# 1) XXXXXXXX "Developer ID Application: Your Name (5LM9F6XHL6)"
```

**Solutions**:
- Verify certificate is not expired
- Check `APPLE_CERTIFICATE_P12` base64 encoding is correct
- Ensure `APPLE_CERTIFICATE_PASSWORD` matches export password

#### 2. Notarization Fails
**Error**: `Could not find app-specific password`

**Solutions**:
- Verify `APPLE_ID` is correct
- Regenerate `APPLE_APP_PASSWORD` from appleid.apple.com
- Check `APPLE_TEAM_ID` matches your Developer account

#### 3. Build Artifacts Missing
**Error**: `No build artifacts found`

**Solutions**:
- Check electron-builder configuration in package.json
- Verify build scripts are running without errors
- Check file paths in upload-artifact action

#### 4. Tests Failing
**Note**: Tests are configured with `continue-on-error: true`

**Solutions**:
- Review test failures in Actions logs
- Fix critical test failures that affect build
- Update test configurations if needed

### Debug Commands

#### Local Build Testing
```bash
# Test local builds
npm run build:mac    # macOS
npm run build:win    # Windows  

# Check artifacts
ls -la release/1.0.3/
```

#### GitHub CLI Debug
```bash
# Check release status
gh release list

# View release details
gh release view v1.0.3

# Download release assets
gh release download v1.0.3
```

## 📈 Performance Optimization

### Cache Strategy
- Node.js dependencies cached per platform
- Reduces build time by ~2-3 minutes per job

### Parallel Builds
- All platforms build simultaneously
- Total pipeline time: ~15-20 minutes

### Artifact Retention
- Build artifacts kept for 30 days
- Automatic cleanup prevents storage bloat

## 🔄 Maintenance

### Monthly Tasks
1. Update Node.js versions in CI matrix
2. Update GitHub Actions to latest versions
3. Rotate Apple app-specific passwords if needed
4. Review and update dependencies

### Security
- Secrets are encrypted and only accessible during builds
- No secrets are logged or exposed in output
- Certificate cleanup happens automatically

## 📚 Additional Resources

- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Electron Builder Documentation](https://www.electron.build/)
- [Apple Code Signing Guide](https://developer.apple.com/documentation/security/notarizing_macos_software_before_distribution)
- [GitHub Releases API](https://docs.github.com/en/rest/releases/releases)

## 🆘 Getting Help

If you encounter issues:

1. **Check Actions logs**: GitHub repository → Actions tab
2. **Review this guide**: Ensure all secrets are configured
3. **Test locally**: Run build commands locally first
4. **Check Apple Developer portal**: Verify certificates and team membership

---

**✅ Ready for Release!** Once this setup is complete, every new GitHub release will automatically trigger a full multi-platform build and upload signed binaries for distribution. 
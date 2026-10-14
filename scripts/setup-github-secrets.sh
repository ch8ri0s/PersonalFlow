#!/bin/bash

echo "🔧 PersonalFlow GitHub Secrets Setup Helper"
echo "==========================================="
echo ""

echo "This script will help you set up the required GitHub secrets for automated releases."
echo ""

echo "📍 Repository: https://github.com/ch8ri0s/PersonalFlow"
echo "📍 Secrets Location: Settings → Secrets and variables → Actions"
echo ""

echo "🍎 APPLE SECRETS SETUP:"
echo "----------------------"
echo ""

echo "1. APPLE_CERTIFICATE_P12"
echo "   • Export your 'Developer ID Application' certificate from Keychain Access"
echo "   • File → Export Items → Save as .p12 format with a password"
echo "   • Convert to base64:"
echo "     base64 -i YourCertificate.p12 | pbcopy"
echo "   • Paste the base64 result as the secret value"
echo ""

echo "2. APPLE_CERTIFICATE_PASSWORD"
echo "   • The password you set when exporting the .p12 file"
echo ""

echo "3. APPLE_ID"
echo "   • Your Apple ID email address (Developer account email)"
echo ""

echo "4. APPLE_APP_SPECIFIC_PASSWORD"
echo "   • Go to: https://appleid.apple.com/account/manage"
echo "   • Sign-In and Security → App-Specific Passwords"
echo "   • Generate new password for 'PersonalFlow Notarization'"
echo ""

echo "🪟 WINDOWS SECRETS SETUP (optional — Windows builds are unsigned without them):"
echo "-------------------------------------------------------------------------------"
echo ""
echo "5. WINDOWS_CERTIFICATE_P12"
echo "   • Your Authenticode code-signing certificate exported as .pfx"
echo "   • Convert to base64:"
echo "     base64 -i YourCertificate.pfx | pbcopy"
echo ""
echo "6. WINDOWS_CERTIFICATE_PASSWORD"
echo "   • The password protecting the .pfx file"
echo ""

echo "📱 TEAM ID (Already configured in package.json):"
echo "• APPLE_TEAM_ID: 5LM9F6XHL6"
echo ""

echo "🚀 TESTING THE SETUP:"
echo "--------------------"
echo "After adding all secrets, the GitHub Actions workflow will:"
echo "• Trigger automatically on version tags (v*.*.*)  "
echo "• Build for macOS, Windows, and Linux"
echo "• Code sign and notarize macOS builds"
echo "• Create GitHub Releases with auto-update support"
echo ""

echo "💡 TIP: Watch the Actions tab after pushing a version tag to monitor the build process"
echo ""

echo "✅ Ready? Add the secrets to your repository and push a version tag!"
echo "   Example: git tag v1.0.3 && git push origin v1.0.3" 
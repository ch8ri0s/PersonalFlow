#!/bin/bash

echo "🔐 PersonalFlow CRM - Code Signing Setup"
echo "========================================"
echo ""

echo "📋 Steps to complete code signing setup:"
echo ""

echo "1. Install your Developer ID Application certificate:"
echo "   - Go to https://developer.apple.com/account/resources/certificates/list"
echo "   - Create a 'Developer ID Application' certificate"
echo "   - Download and install it in your Keychain"
echo ""

echo "2. Find your Team ID:"
echo "   - Go to https://developer.apple.com/account/"
echo "   - Your Team ID is shown in the top right corner"
echo "   - Update package.json: Replace 'YOUR_TEAM_ID' with your actual Team ID"
echo ""

echo "3. Set up App-Specific Password for notarization:"
echo "   - Go to https://appleid.apple.com/account/manage"
echo "   - Generate an app-specific password"
echo "   - Store it in your keychain:"
echo "   xcrun notarytool store-credentials \"PersonalFlow-Notarization\" \\"
echo "     --apple-id \"your-apple-id@example.com\" \\"
echo "     --team-id \"YOUR_TEAM_ID\" \\"
echo "     --password \"your-app-specific-password\""
echo ""

echo "4. Verify your certificate is installed:"
echo "   security find-identity -v -p codesigning"
echo ""

echo "5. Build signed version:"
echo "   npm run build:signed"
echo ""

echo "🔍 Current certificate status:"
security find-identity -v -p codesigning 
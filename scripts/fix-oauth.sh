#!/bin/bash

echo "🔧 Quick Fix for Google OAuth 'invalid_grant' Error"
echo "=================================================="
echo ""

echo "🕐 Step 1: Fixing System Clock (Most Common Cause)"
echo "Running: sudo sntp -sS time.apple.com"
echo "You may be prompted for your password..."
echo ""

# Fix system clock
sudo sntp -sS time.apple.com

if [ $? -eq 0 ]; then
    echo "✅ System clock synchronized successfully!"
else
    echo "❌ Clock sync failed. Try manually:"
    echo "   System Preferences > Date & Time > Set date and time automatically"
fi

echo ""
echo "🧹 Step 2: Clearing Existing Authorization"
echo "Removing stored OAuth tokens from keychain..."

# Clear any existing OAuth tokens
security delete-generic-password -s "PersonalFlow-Gmail" 2>/dev/null
if [ $? -eq 0 ]; then
    echo "✅ Cleared existing OAuth tokens"
else
    echo "ℹ️  No existing tokens found (this is normal)"
fi

echo ""
echo "🔄 Step 3: Restart Your App"
echo "Please close and restart your PersonalFlow app"
echo ""
echo "🎯 Step 4: Try OAuth Again"
echo "After restarting, try connecting to Gmail again"
echo ""
echo "✨ If this doesn't work, check the Google Cloud Console:"
echo "   1. Go to: https://console.cloud.google.com/apis/credentials"
echo "   2. Find your OAuth 2.0 Client IDs"
echo "   3. Verify the redirect URI is exactly: http://localhost:8080/auth/google/callback"
echo "   4. Make sure Gmail API and Calendar API are enabled"
echo ""
echo "🆘 Still having issues? Run: node scripts/debug-oauth.js"

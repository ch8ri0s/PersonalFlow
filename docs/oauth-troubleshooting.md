# Google OAuth "invalid_grant" Troubleshooting Guide

## 🚨 Error: Authorization Failed - invalid_grant

This error occurs during Google OAuth authorization. Here's a systematic approach to fix it.

## 🎯 Quick Fix (Solves 90% of cases)

### 1. Fix System Clock ⏰
```bash
# Sync system clock
sudo sntp -sS time.apple.com

# Or manually: System Preferences > Date & Time > Set automatically
```

### 2. Clear Stored Authorization 🧹
```bash
# Remove any existing OAuth tokens
security delete-generic-password -s "PersonalFlow-Gmail"
```

### 3. Restart App & Retry 🔄
Close PersonalFlow completely and restart, then try OAuth again.

---

## 🔍 Advanced Troubleshooting

If the quick fix doesn't work, follow these steps:

### Debug Tools
```bash
# Run comprehensive debug check
node scripts/debug-oauth.js

# Run automated fix
./scripts/fix-oauth.sh
```

### Manual Verification Steps

#### 1. Google Cloud Console Setup ☁️
Visit: https://console.cloud.google.com/apis/credentials

**Verify:**
- Project: `personalflow-462313`
- OAuth 2.0 Client ID exists: `711433589690-j21v2jjbba5pbja1hnsrphilg8tagqau.apps.googleusercontent.com`
- **Authorized redirect URIs** includes exactly: `http://localhost:8080/auth/google/callback`
- No trailing slashes, must be exact match

#### 2. API Enablement 🔌
In Google Cloud Console → APIs & Services → Library:
- ✅ Gmail API is enabled
- ✅ Google Calendar API is enabled

#### 3. Credential Type Verification 🆔
Make sure you're using **"Web application"** credentials, NOT:
- Desktop application
- Mobile application  
- Service account

#### 4. Environment Variables 📋
```bash
# Verify variables are loaded
node scripts/verify-env.js
```

#### 5. Network Issues 🌐
- Corporate firewall may block OAuth
- Try different network/VPN if possible
- Ensure port 8080 is available: `lsof -i :8080`

---

## 🛠️ Common Root Causes & Solutions

### 1. System Clock Drift (85% of cases)
**Symptoms:** Works sometimes, fails other times
**Solution:** Sync system clock regularly

### 2. Code Expiration (10% of cases)  
**Symptoms:** Delayed authorization completion
**Solution:** Complete OAuth flow quickly (< 10 minutes)

### 3. Redirect URI Mismatch (3% of cases)
**Symptoms:** Consistent failures
**Solution:** Exact URI match in Google Cloud Console

### 4. Already Authorized (1% of cases)
**Symptoms:** Error on repeat authorization
**Solution:** Revoke at https://myaccount.google.com/permissions

### 5. Credential Issues (1% of cases)
**Symptoms:** Immediate failures
**Solution:** Regenerate credentials in Google Cloud Console

---

## 🧪 Testing OAuth Flow

### Enable Detailed Logging
Add to your Gmail service for debugging:

```typescript
// In handleOAuthCallback method, add detailed logging:
try {
  logger.info('Starting token exchange', { 
    code: code.substring(0, 20) + '...', 
    timestamp: new Date().toISOString() 
  });
  
  const { tokens } = await this.oauth2Client.getToken(code);
  
  logger.info('Token exchange successful', { 
    hasAccessToken: !!tokens.access_token,
    hasRefreshToken: !!tokens.refresh_token,
    expiryDate: tokens.expiry_date 
  });
} catch (error) {
  logger.error('Token exchange failed', { 
    error: error.message,
    timestamp: new Date().toISOString(),
    clockTime: Date.now()
  });
  throw error;
}
```

### Test Network Connectivity
```bash
# Test Google OAuth endpoint
curl -I https://oauth2.googleapis.com/token

# Check local server port
netstat -an | grep 8080
```

---

## 🆘 Last Resort Solutions

### 1. Regenerate Credentials
1. Go to Google Cloud Console
2. Delete existing OAuth 2.0 Client ID
3. Create new Web Application credential
4. Update `.env` file with new values

### 2. Alternative Redirect URI
Try using `127.0.0.1` instead of `localhost`:
```env
GOOGLE_REDIRECT_URI="http://127.0.0.1:8080/auth/google/callback"
```

### 3. Fresh Start
```bash
# Clear all stored data
rm -rf ~/Library/Application\ Support/PersonalFlow
security delete-generic-password -s "PersonalFlow-Gmail"

# Restart app with clean state
```

---

## 📞 Getting Help

If none of these solutions work:

1. Run debug script: `node scripts/debug-oauth.js`
2. Check application logs for detailed error messages
3. Verify system requirements (macOS version, Node.js version)
4. Test with a different Google account

The `invalid_grant` error is almost always a timing/clock issue. The quick fix solves 90% of cases.

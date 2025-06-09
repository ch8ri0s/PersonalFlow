# OAuth Alternative Configurations for Testing

## 🧪 Test Configuration 1: Use 127.0.0.1 instead of localhost

This is a common fix for OAuth issues on some systems.

### Step 1: Update .env file temporarily
```env
GOOGLE_CLIENT_ID="711433589690-j21v2jjbba5pbja1hnsrphilg8tagqau.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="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"
GOOGLE_REDIRECT_URI="http://127.0.0.1:8080/auth/google/callback"
```

### Step 2: Add this URI to Google Cloud Console
1. Go to: https://console.cloud.google.com/apis/credentials
2. Find your OAuth 2.0 Client ID: `711433589690-j21v2jjbba5pbja1hnsrphilg8tagqau.apps.googleusercontent.com`
3. Click "Edit"
4. Under "Authorized redirect URIs", ADD (don't replace):
   ```
   http://127.0.0.1:8080/auth/google/callback
   ```
5. Save

### Step 3: Test OAuth flow

---

## 🧪 Test Configuration 2: Use port 3000

Some systems have conflicts with port 8080.

### Step 1: Update .env file
```env
GOOGLE_REDIRECT_URI="http://localhost:3000/auth/google/callback"
```

### Step 2: Update Gmail Service
In `src/main/services/gmailService.ts`, change:
```typescript
this.oauthServer.listen(3000, 'localhost', () => {
```

### Step 3: Add to Google Cloud Console
Add redirect URI: `http://localhost:3000/auth/google/callback`

---

## 🎯 Quick Test Commands

Run these in order:

```bash
# 1. Test with 127.0.0.1
echo 'GOOGLE_CLIENT_ID="711433589690-j21v2jjbba5pbja1hnsrphilg8tagqau.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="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" 
GOOGLE_REDIRECT_URI="http://127.0.0.1:8080/auth/google/callback"' > .env.test

# 2. Clear any cached tokens
security delete-generic-password -s "PersonalFlow-Gmail"

# 3. Check Google Cloud Console has both URIs:
#    - http://localhost:8080/auth/google/callback
#    - http://127.0.0.1:8080/auth/google/callback
```

## 🔍 Most Likely Solution

Based on the analysis, try **127.0.0.1** first - this resolves many OAuth issues on macOS.

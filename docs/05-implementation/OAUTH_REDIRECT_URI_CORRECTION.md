# OAuth Redirect URI Correction - Critical Update

## ⚠️ Important Correction

The initial RFC 8252 implementation incorrectly specified custom URI schemes (`com.personalflow.app://oauth/callback`) as the primary redirect method for Google and LinkedIn OAuth.

**This was incorrect.** Both Google and LinkedIn **require HTTP-based redirect URIs** for desktop applications.

## ✅ Corrected Implementation

### Google OAuth (Gmail)

**Redirect URI**: `http://127.0.0.1:DYNAMIC_PORT/callback`

**Google's Requirements**:
- MUST use `http://127.0.0.1` or `http://[::1]` (loopback interface)
- MUST use dynamic port (port 0 for random assignment)
- Custom URI schemes are **NOT supported** by Google OAuth
- Reference: https://developers.google.com/identity/protocols/oauth2/native-app

**Implementation**:
```typescript
// GmailService.ts:114-120
// RFC 8252 Section 8.3: Use loopback interface for Google OAuth
// Google does NOT support custom URI schemes - MUST use http://127.0.0.1
const redirectUri = await this.redirectHandler.startLoopbackServer({
  port: 0, // Dynamic port assignment
  host: '127.0.0.1'
});
```

**Google Cloud Console Configuration**:
1. Go to Google Cloud Console → APIs & Services → Credentials
2. Select your OAuth 2.0 Client ID
3. Add Authorized redirect URIs:
   - `http://127.0.0.1/callback` (wildcard for any port)
   - OR configure specific ports if needed

### LinkedIn OAuth

**Redirect URI**: `http://127.0.0.1:DYNAMIC_PORT/callback`

**LinkedIn's Requirements**:
- Requires `http://` or `https://` redirect URIs
- Accepts `http://127.0.0.1:PORT` for desktop applications
- Custom URI schemes are **NOT supported** by LinkedIn OAuth
- Reference: https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow

**Implementation**:
```typescript
// LinkedInService.ts:112-118
// RFC 8252 Section 8.3: Use loopback interface for LinkedIn OAuth
// LinkedIn requires http:// or https:// redirect URIs
const redirectUri = await this.redirectHandler.startLoopbackServer({
  port: 0, // Dynamic port assignment
  host: '127.0.0.1'
});
```

**LinkedIn Developer Portal Configuration**:
1. Go to LinkedIn Developer Portal → Your App → Auth
2. Add Authorized redirect URLs:
   - `http://127.0.0.1/callback` (if supported)
   - OR add multiple specific ports: `http://127.0.0.1:8080/callback`, `http://127.0.0.1:9090/callback`, etc.

## 🔧 Custom URI Scheme Status

**OAuthRedirectHandler** still supports custom URI schemes (`com.personalflow.app://oauth/callback`), but they are:

- ✅ **Available**: Implemented and working
- ❌ **Not Used**: Google and LinkedIn don't support them
- 🔮 **Future Use**: May be useful for other OAuth providers that support custom schemes

The custom URI scheme functionality remains in the code for:
1. **Future OAuth providers** that support custom URI schemes
2. **Flexibility** if provider support changes
3. **RFC 8252 compliance** (custom schemes are recommended, when supported)

## 📝 Updated Configuration Instructions

### For Google OAuth (Gmail Connector)

**OAuth Provider Configuration**:
```
Authorized redirect URIs:
✅ http://127.0.0.1/callback
❌ com.personalflow.app://oauth/callback (NOT supported by Google)
```

### For LinkedIn OAuth (LinkedIn Connector)

**OAuth Provider Configuration**:
```
Authorized redirect URLs:
✅ http://127.0.0.1/callback
❌ com.personalflow.app://oauth/callback (NOT supported by LinkedIn)
```

## 🔐 RFC 8252 Compliance Status

**Still Compliant** - RFC 8252 Section 8.3 specifies loopback interface as the recommended method for desktop apps:

> Native apps that are able to open a port on the loopback network interface without
> requiring elevated permissions (typically, those on desktop operating systems) can use
> the loopback interface to receive the OAuth redirect.

**Updated Compliance**:
- ✅ PKCE (S256 method)
- ✅ External browser (shell.openExternal)
- ✅ **Loopback interface** (http://127.0.0.1 with dynamic ports) - PRIMARY METHOD
- ✅ Custom URI scheme (available but not used for Google/LinkedIn)
- ✅ No client_secret
- ✅ Secure state parameter
- ✅ OS keychain storage

## 🎯 Key Takeaways

1. **Google**: Requires `http://127.0.0.1` - custom URI schemes NOT supported
2. **LinkedIn**: Requires `http://` or `https://` - custom URI schemes NOT supported
3. **Loopback Interface**: PRIMARY method for both providers
4. **Custom URI Schemes**: Available in code but not used for these providers
5. **RFC 8252**: Still fully compliant (loopback is the recommended approach)

## 🔄 Migration Impact

**No Breaking Changes for Users** - The correction happens before initial release:
- Loopback interface was always implemented
- Just changing from "custom URI scheme primary" to "loopback primary"
- Users who configured custom URI schemes should remove them

**Developer Configuration**:
- Remove any `com.personalflow.app://oauth/callback` from OAuth provider settings
- Add `http://127.0.0.1/callback` (or specific ports) to OAuth provider settings

## 📚 References

- **Google OAuth 2.0 for Desktop Apps**: https://developers.google.com/identity/protocols/oauth2/native-app
- **LinkedIn OAuth 2.0**: https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
- **RFC 8252 Section 8.3**: Loopback Interface Redirection
- **RFC 8252 Section 7.1**: Custom URI Scheme Redirection (when supported by provider)

---

**Corrected**: 2025-01-30
**Status**: ✅ Implementation Fixed
**Impact**: Documentation update only (code corrected before release)

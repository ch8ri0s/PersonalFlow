# LinkedIn Integration Architecture Specification

## Executive Summary

PersonalFlow implements LinkedIn integration using a hybrid OAuth + authenticated session approach to provide comprehensive contact and company enrichment while maintaining privacy-first principles and respecting LinkedIn's terms of service.

## Architecture Overview

### Integration Approach

Due to LinkedIn's API limitations (only basic profile access), PersonalFlow uses a legitimate OAuth authentication followed by session-based data extraction from the user's own LinkedIn account.

```mermaid
graph TB
    A[User Initiates Connection] --> B[LinkedIn OAuth 2.0]
    B --> C[User Authenticates in Browser]
    C --> D[OAuth Callback]
    D --> E[Store Session Securely]
    E --> F[Ready for Enrichment]

    G[User Triggers Enrichment] --> H[Create Authenticated Session]
    H --> I[Navigate to LinkedIn Profile]
    I --> J[Extract Data from DOM]
    J --> K[Parse & Structure Data]
    K --> L[Store Locally]
```

### Key Components

#### 1. LinkedInAuthenticationService
Manages the OAuth 2.0 flow and session establishment.

**Responsibilities:**
- Initiate OAuth flow in external browser
- Handle OAuth callback
- Exchange code for access token
- Establish authenticated session
- Store session cookies securely

**Implementation:**
```typescript
export class LinkedInAuthenticationService extends BaseService {
  private oauth2Client: OAuth2Client | null = null;
  private credentialManager: LinkedInCredentialManager;

  async startOAuthFlow(): Promise<string> {
    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['r_liteprofile', 'r_emailaddress'],
      redirect_uri: 'http://localhost:8080/auth/linkedin/callback'
    });

    shell.openExternal(authUrl);
    return authUrl;
  }

  async handleOAuthCallback(code: string): Promise<void> {
    const { tokens } = await this.oauth2Client.getToken(code);
    await this.establishSession(tokens);
    await this.credentialManager.storeCredentials(tokens);
  }
}
```

#### 2. LinkedInSessionService
Manages authenticated browser sessions for data extraction.

**Responsibilities:**
- Create hidden BrowserWindow with session
- Navigate to LinkedIn pages
- Execute JavaScript for data extraction
- Handle page load events
- Manage session lifecycle

**Implementation:**
```typescript
export class LinkedInSessionService extends BaseService {
  private session: Electron.Session;

  async fetchProfile(profileIdentifier: string): Promise<ProfileData> {
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        session: this.session,
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    // Search for profile if not a direct URL
    if (!profileIdentifier.startsWith('https://')) {
      await this.searchForProfile(window, profileIdentifier);
    } else {
      await window.loadURL(profileIdentifier);
    }

    // Wait for page load
    await this.waitForProfileLoad(window);

    // Extract data from DOM
    const profileData = await window.webContents.executeJavaScript(`
      (() => {
        const getTextContent = (selector) => {
          const element = document.querySelector(selector);
          return element ? element.innerText.trim() : null;
        };

        return {
          name: getTextContent('.pv-text-details__left-panel h1'),
          headline: getTextContent('.pv-text-details__left-panel .text-body-medium'),
          location: getTextContent('.pv-text-details__left-panel .text-body-small'),
          company: getTextContent('[data-field="experience_company_logo"]'),
          profileUrl: window.location.href,
          // Extract experience
          experience: Array.from(document.querySelectorAll('.pv-experience-section li')).map(exp => ({
            title: getTextContent('.t-bold span:not(.visually-hidden)'),
            company: getTextContent('.pv-entity__secondary-title'),
            duration: getTextContent('.pv-entity__date-range span:nth-child(2)')
          }))
        };
      })()
    `);

    window.close();
    return this.parseProfileData(profileData);
  }
}
```

#### 3. LinkedInDataExtractor
Parses and structures LinkedIn page content.

**Responsibilities:**
- Define extraction selectors
- Handle multiple page layouts
- Validate extracted data
- Provide fallback strategies
- Structure data for storage

#### 4. LinkedInRateLimiter
Implements rate limiting and request throttling.

**Responsibilities:**
- Track request counts
- Implement hourly/daily limits
- Add random delays
- Queue requests when needed
- Provide backoff strategies

**Configuration:**
```typescript
const RATE_LIMITS = {
  profilesPerHour: 10,
  profilesPerDay: 50,
  minDelayBetweenRequests: 3000, // 3 seconds
  maxDelayBetweenRequests: 8000, // 8 seconds
  backoffMultiplier: 2
};
```

#### 5. LinkedInCredentialManager
Secure storage of LinkedIn credentials and session data.

**Responsibilities:**
- Encrypt and store OAuth tokens
- Manage session cookies
- Handle token refresh
- Integrate with biometric auth
- Provide secure retrieval

## Data Flow

### Connection Flow

1. User initiates LinkedIn connection from Settings
2. System opens LinkedIn OAuth in default browser
3. User authenticates and approves permissions
4. Callback received at localhost:8080
5. System exchanges code for tokens
6. Session established and cookies stored
7. Connection status updated in UI

### Enrichment Flow

1. User clicks "Enrich from LinkedIn" on contact
2. System checks rate limits
3. Creates authenticated browser session
4. Searches for or navigates to profile
5. Waits for page load completion
6. Extracts data from DOM
7. Parses and validates data
8. Presents data preview to user
9. User selects fields to import
10. Data stored locally in database

## Security Considerations

### Credential Storage
- OAuth tokens encrypted using system keychain
- Session cookies stored with AES-256 encryption
- Biometric authentication for credential access
- Automatic cleanup on disconnect

### Session Management
- Sessions isolated from main browser
- No persistent cookies across app restarts
- Automatic session refresh before expiration
- Clear session data on logout

### Rate Limiting & Detection Avoidance
- Maximum 10 profiles per hour
- Random delays between requests (3-8 seconds)
- Human-like navigation patterns
- No concurrent requests
- Respect robots.txt and rate limits

## Privacy Guarantees

1. **Local Processing**: All data extraction happens locally
2. **No External APIs**: Beyond LinkedIn OAuth, no external services
3. **User Control**: Manual trigger for each enrichment
4. **Transparent Operations**: User sees what data is accessed
5. **Data Ownership**: All data stored in local SQLite database
6. **Easy Disconnection**: One-click LinkedIn disconnect with data removal option

## Error Handling

### Common Scenarios

1. **Profile Not Found**
   - Fallback to search
   - Show manual URL input
   - Suggest similar profiles

2. **Rate Limit Reached**
   - Clear user message
   - Show when retry available
   - Queue for later if requested

3. **Session Expired**
   - Automatic re-authentication
   - Preserve enrichment queue
   - Notify user of re-auth

4. **Page Structure Changed**
   - Fallback selectors
   - Partial data extraction
   - Log changes for maintenance

## Performance Metrics

- OAuth Connection: < 30 seconds
- Profile Search: < 5 seconds
- Data Extraction: < 2 seconds
- Data Parsing: < 500ms
- Local Storage: < 100ms

## Maintenance Considerations

### Selector Updates
- Monitor extraction success rates
- Log failed selectors
- Implement A/B selector testing
- Version selector configurations

### LinkedIn Changes
- Graceful degradation
- Partial data extraction
- User notification of issues
- Quick selector updates

## Implementation Phases

### Phase 1: OAuth Foundation (Week 1)
- [ ] LinkedInAuthenticationService
- [ ] LinkedInCredentialManager
- [ ] OAuth callback handling
- [ ] Secure token storage

### Phase 2: Session Management (Week 2)
- [ ] LinkedInSessionService
- [ ] Browser window management
- [ ] Cookie handling
- [ ] Session persistence

### Phase 3: Data Extraction (Week 3)
- [ ] LinkedInDataExtractor
- [ ] Profile parsing logic
- [ ] Company parsing logic
- [ ] Error handling

### Phase 4: Rate Limiting (Week 4)
- [ ] LinkedInRateLimiter
- [ ] Request queuing
- [ ] Backoff strategies
- [ ] Usage analytics

### Phase 5: UI Integration (Week 5)
- [ ] Settings connection UI
- [ ] Enrichment buttons
- [ ] Data preview modal
- [ ] Field selection UI

## Testing Strategy

### Unit Tests
- OAuth flow mocking
- Data extraction parsing
- Rate limiter logic
- Credential encryption

### Integration Tests
- Full OAuth flow
- Session establishment
- Data extraction pipeline
- Error recovery

### Manual Testing
- Real LinkedIn accounts
- Various profile types
- Rate limit validation
- Error scenarios

## Compliance & Legal

### LinkedIn Terms of Service
- Legitimate user authentication
- Accessing own account data
- No automated bulk operations
- Respecting rate limits
- No data resale or redistribution

### GDPR Compliance
- User consent for data access
- Local data storage only
- Right to deletion
- Data portability
- Audit trail of access

## Alternative Approaches Considered

### 1. Official API Only
- **Rejected**: Too limited (only basic profile)
- Would not provide company data
- No access to connections

### 2. Pure Scraping
- **Rejected**: Violates LinkedIn ToS
- Risk of legal action
- Account ban risk

### 3. Third-party APIs
- **Rejected**: Privacy concerns
- Expensive
- Data leaves user's control

### 4. Manual Entry
- **Fallback Option**: Available as backup
- User can paste LinkedIn URLs
- Manual data entry forms

## Conclusion

The hybrid OAuth + authenticated session approach provides the best balance of:
- Legitimacy (proper authentication)
- Functionality (full data access)
- Privacy (local processing)
- Compliance (respects ToS)
- User Control (manual triggers)

This architecture ensures PersonalFlow users can enrich their contacts with comprehensive LinkedIn data while maintaining complete control over their information and respecting both privacy principles and LinkedIn's terms of service.
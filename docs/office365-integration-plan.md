# Office365 Integration Plan

## Overview
Implement Office365 integration with MFA support, similar to the Gmail integration pattern.

## Key Components

### 1. Dependencies
```bash
npm install @azure/msal-node @microsoft/microsoft-graph-client
```

### 2. Office365Service
- Use MSAL (Microsoft Authentication Library) for OAuth 2.0 + MFA
- Microsoft Graph API endpoints:
  - `/me/messages` for emails
  - `/me/events` for calendar
  - `/me/contacts` for contacts
- Required scopes: `Mail.Read`, `Calendars.Read`, `Contacts.Read`

### 3. Implementation Pattern
- Follow GmailService architecture
- Reuse ContactEmailMatcher service
- Add office365Handlers.ts for IPC
- Native MFA support through MSAL browser flow
- Token refresh with MFA context preservation

### 4. UI Integration
- Add Office365 tab alongside Gmail integration
- Unified sync interface for both providers
- Combined contact interaction tracking

### 5. MFA Advantages
- MSAL handles MFA automatically
- Supports conditional access policies
- Better enterprise integration than Gmail

## Priority Features
1. Email sync (primary)
2. Calendar events
3. Contact matching
4. Teams meeting integration (future)
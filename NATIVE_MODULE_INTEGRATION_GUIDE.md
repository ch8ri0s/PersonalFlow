# Apple Contacts Native Module Integration Guide

This guide provides step-by-step instructions for completing the native macOS Contacts integration.

## 🎯 Goal

Connect the implemented `MacContactsBridge` to actual macOS Contacts APIs using a native Node.js module.

## 📦 Recommended Approach: node-mac-contacts

### Option 1: Use Existing Native Module

**Package**: `node-mac-contacts` (if available) or create custom bindings

```bash
npm install node-mac-contacts --save
# or
npm install @napi-rs/contacts --save
```

### Option 2: Create Custom N-API Module

If no suitable package exists, create custom bindings:

```bash
mkdir -p native/contacts
cd native/contacts
npm init -y
npm install node-addon-api --save
```

## 🔧 Implementation Steps

### Step 1: Update MacContactsBridge.ts

Replace placeholder implementation with actual native calls:

```typescript
// src/electron/native/MacContactsBridge.ts
import { logger } from '../../utils/logger';

// Import native module
let contactsModule: any;
try {
  contactsModule = require('node-mac-contacts');
} catch (error) {
  logger.warn('Native contacts module not available');
}

export class MacContactsBridge {
  async initialize(): Promise<void> {
    if (!contactsModule) {
      throw new Error('Native contacts module not available');
    }

    // Initialize native module
    await contactsModule.initialize();
    this.initialized = true;
  }

  async getPermissionStatus(): Promise<ContactsPermission> {
    if (!contactsModule) {
      return { status: 'denied', canRequest: false };
    }

    // Call native method
    const status = await contactsModule.getAuthorizationStatus();

    return {
      status: this.mapNativeStatus(status),
      canRequest: status === 'notDetermined'
    };
  }

  async requestPermission(): Promise<boolean> {
    if (!contactsModule) {
      return false;
    }

    const granted = await contactsModule.requestAccess();
    return granted;
  }

  async getAllContacts(): Promise<MacContact[]> {
    if (!contactsModule) {
      return [];
    }

    const nativeContacts = await contactsModule.getAllContacts();
    return nativeContacts.map(this.convertFromNative);
  }

  async getContactById(identifier: string): Promise<MacContact | null> {
    if (!contactsModule) {
      return null;
    }

    const nativeContact = await contactsModule.getContactById(identifier);
    return nativeContact ? this.convertFromNative(nativeContact) : null;
  }

  async createContact(contact: Partial<MacContact>): Promise<MacContact> {
    if (!contactsModule) {
      throw new Error('Not implemented');
    }

    const nativeContact = this.convertToNative(contact);
    const created = await contactsModule.createContact(nativeContact);
    return this.convertFromNative(created);
  }

  async updateContact(identifier: string, updates: Partial<MacContact>): Promise<MacContact> {
    if (!contactsModule) {
      throw new Error('Not implemented');
    }

    const nativeUpdates = this.convertToNative(updates);
    const updated = await contactsModule.updateContact(identifier, nativeUpdates);
    return this.convertFromNative(updated);
  }

  async deleteContact(identifier: string): Promise<void> {
    if (!contactsModule) {
      throw new Error('Not implemented');
    }

    await contactsModule.deleteContact(identifier);
  }

  // Conversion helpers
  private convertFromNative(nativeContact: any): MacContact {
    return {
      identifier: nativeContact.identifier,
      givenName: nativeContact.givenName,
      familyName: nativeContact.familyName,
      middleName: nativeContact.middleName,
      organizationName: nativeContact.organizationName,
      jobTitle: nativeContact.jobTitle,
      emailAddresses: nativeContact.emailAddresses?.map((e: any) => ({
        label: e.label,
        value: e.value
      })),
      phoneNumbers: nativeContact.phoneNumbers?.map((p: any) => ({
        label: p.label,
        value: p.value
      })),
      // ... other fields
    };
  }

  private convertToNative(contact: Partial<MacContact>): any {
    return {
      givenName: contact.givenName,
      familyName: contact.familyName,
      // ... convert all fields
    };
  }

  private mapNativeStatus(status: string): ContactsPermission['status'] {
    switch (status) {
      case 'authorized': return 'authorized';
      case 'denied': return 'denied';
      case 'restricted': return 'restricted';
      default: return 'notDetermined';
    }
  }
}
```

### Step 2: Update AppleContactsSyncService

Enable actual sync operations:

```typescript
// src/services/kg/integrations/AppleContactsSyncService.ts

async syncFromApple(options: SyncOptions = {}): Promise<ServiceResult<SyncResult>> {
  const startTime = Date.now();
  const bridge = getMacContactsBridge();

  try {
    // Check permission
    const permission = await bridge.getPermissionStatus();
    if (permission.status !== 'authorized') {
      return {
        success: false,
        error: 'Permission required to access contacts'
      };
    }

    // Get all contacts from Apple
    const appleContacts = await bridge.getAllContacts();

    // Process in batches
    const batchSize = options.batch_size || 50;
    const result: SyncResult = {
      total_processed: 0,
      created: 0,
      updated: 0,
      conflicts: 0,
      errors: 0,
      sync_states: [],
      processing_time_ms: 0
    };

    for (let i = 0; i < appleContacts.length; i += batchSize) {
      const batch = appleContacts.slice(i, i + batchSize);

      for (const appleContact of batch) {
        try {
          // Use agent orchestrator
          const processed = await this.agentOrchestrator.processAppleContact(
            appleContact,
            { check_duplicates: options.auto_deduplicate }
          );

          // Handle duplicates
          if (processed.duplicates?.is_duplicate) {
            if (processed.duplicates.merge_recommendation === 'auto_merge') {
              // Auto-merge
              await this.handleAutoMerge(appleContact, processed.duplicates.duplicate_entities[0]);
              result.updated++;
            } else {
              // Flag for manual review
              result.conflicts++;
            }
          } else {
            // Create new contact
            const mapped = await this.mapAppleContact(appleContact);
            if (mapped.success) {
              result.created++;
            } else {
              result.errors++;
            }
          }

          result.total_processed++;
        } catch (error) {
          result.errors++;
          logger.error('Error processing contact:', error);
        }
      }
    }

    result.processing_time_ms = Date.now() - startTime;
    return { success: true, data: result };
  } catch (error) {
    logger.error('Sync error:', error);
    return {
      success: false,
      error: (error as Error).message
    };
  }
}
```

### Step 3: Implement Delta Sync

Add support for incremental sync using change tokens:

```typescript
async syncDelta(lastSyncDate?: Date): Promise<ServiceResult<SyncResult>> {
  const bridge = getMacContactsBridge();

  // Get only contacts modified since last sync
  const modifiedContacts = await bridge.getContactsModifiedSince(
    lastSyncDate || new Date(0)
  );

  // Process modified contacts
  return this.processBatch(modifiedContacts);
}
```

### Step 4: Test Integration

```typescript
// tests/integration/apple-contacts-native.test.ts

describe('Apple Contacts Native Integration', () => {
  it('should request permission', async () => {
    const bridge = getMacContactsBridge();
    const granted = await bridge.requestPermission();
    expect(granted).toBeDefined();
  });

  it('should get contacts', async () => {
    const bridge = getMacContactsBridge();
    const contacts = await bridge.getAllContacts();
    expect(Array.isArray(contacts)).toBe(true);
  });

  it('should sync contacts', async () => {
    const result = await syncService.syncFromApple();
    expect(result.success).toBe(true);
    expect(result.data?.total_processed).toBeGreaterThan(0);
  });
});
```

## 🔐 Permission Handling

### macOS Permission Flow

1. **Check Status** → `getPermissionStatus()`
2. **Request Access** → `requestPermission()`
3. **User Grants/Denies** → System dialog
4. **Use Contacts** → If granted

### Info.plist Configuration

Add to `electron-builder` configuration:

```json
{
  "mac": {
    "entitlements": "build/entitlements.mac.plist",
    "extendInfo": {
      "NSContactsUsageDescription": "PersonalFlow needs access to your contacts to sync with your CRM."
    }
  }
}
```

Create `build/entitlements.mac.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.personal-information.addressbook</key>
  <true/>
</dict>
</plist>
```

## 📊 Performance Optimization

### Batch Processing

```typescript
const BATCH_SIZE = 100;
const CONCURRENT_BATCHES = 3;

async syncWithBatching(contacts: MacContact[]) {
  const batches = chunk(contacts, BATCH_SIZE);

  for (let i = 0; i < batches.length; i += CONCURRENT_BATCHES) {
    const concurrent = batches.slice(i, i + CONCURRENT_BATCHES);
    await Promise.all(
      concurrent.map(batch => this.processBatch(batch))
    );
  }
}
```

### Caching

```typescript
private contactCache = new Map<string, MacContact>();

async getContactById(id: string): Promise<MacContact | null> {
  // Check cache first
  if (this.contactCache.has(id)) {
    return this.contactCache.get(id)!;
  }

  // Fetch from native
  const contact = await bridge.getContactById(id);

  // Cache result
  if (contact) {
    this.contactCache.set(id, contact);
  }

  return contact;
}
```

## 🐛 Error Handling

### Native Module Errors

```typescript
try {
  const contacts = await bridge.getAllContacts();
} catch (error) {
  if (error.code === 'PERMISSION_DENIED') {
    // Handle permission error
  } else if (error.code === 'NOT_AVAILABLE') {
    // Handle unsupported platform
  } else {
    // Generic error
  }
}
```

## 🧪 Testing Strategy

### Unit Tests
- Mock native module
- Test conversion logic
- Test error handling

### Integration Tests
- Require manual setup
- Test actual contacts access
- Test sync operations

### E2E Tests
- Full sync flow
- Permission flow
- Conflict resolution

## 📝 Documentation Updates

Update user documentation:

1. **Setup Guide**: Permission request flow
2. **Sync Guide**: How to use sync features
3. **Troubleshooting**: Common issues
4. **Privacy**: What data is accessed

## 🚀 Deployment

### Signing & Notarization

For macOS App Store or distribution:

```bash
# Sign the app
codesign --deep --force --sign "Developer ID Application: Your Name" app.app

# Notarize
xcrun notarytool submit app.zip --keychain-profile "notarytool-profile" --wait

# Staple
xcrun stapler staple app.app
```

## 📚 Resources

- [Apple Contacts Framework](https://developer.apple.com/documentation/contacts)
- [Node-API Documentation](https://nodejs.org/api/n-api.html)
- [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security)

---

**Next Steps**: Choose native module approach and begin integration testing.

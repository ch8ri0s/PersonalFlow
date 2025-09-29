# US-034: Adding Multiple Phone Numbers (KG Architecture)

## Story

**As a** Sales Manager
**I want to** add multiple phone numbers to contacts
**So that** I can efficiently manage all contact methods

## Context

This story is part of the Entity Management Epic using Knowledge Graph architecture.

In the KG architecture, **phone numbers are first-class entities** linked to contacts via relationships. This allows:
- Shared phone numbers between contacts
- Rich metadata per phone number
- Historical tracking of phone changes
- Better deduplication

## Knowledge Graph Implementation

### Data Model
```typescript
// Phone entity
{
  type: 'Phone',
  name: '+1 (555) 123-4567',
  properties: {
    number: '+15551234567',        // E.164 format
    formatted: '+1 (555) 123-4567', // Display format
    country_code: '+1',
    is_verified: false,
    can_receive_sms: true,
    carrier: 'Verizon'              // Optional
  }
}

// Relationship: Contact has Phone
{
  from_entity_id: contactId,
  to_entity_id: phoneId,
  relation_type: 'has_phone',
  properties: {
    type: 'mobile',     // mobile, work, home, fax, other
    is_primary: true,
    added_date: '2024-01-01',
    label: 'Direct Line'
  }
}
```

## Acceptance Criteria

### AC1: Add First Phone Number

- **Given** I am creating or editing a contact entity
- **When** I add a phone number
- **Then** the system should:
  1. Create a Phone entity with the number
  2. Create a 'has_phone' relationship to the contact
  3. Mark it as primary automatically
  4. Validate and format the number

### AC2: Add Additional Phone Numbers

- **Given** A contact already has a phone number
- **When** I add another phone number
- **Then** the system should:
  1. Check if the Phone entity already exists
  2. If new, create the Phone entity
  3. Create a new 'has_phone' relationship
  4. Allow up to 5 phone relationships per contact
  5. Let user specify the phone type

### AC3: Phone Number Type Management

- **Given** Multiple phone relationships exist
- **When** I manage phone types
- **Then** the system should:
  - Support types: Mobile, Work, Home, Fax, Other
  - Prevent duplicate types (enforced by relationship properties)
  - Show primary indicator clearly
  - Allow changing primary designation

### AC4: Phone Number Formatting and Validation

- **Given** Various phone number formats
- **When** Creating/updating a Phone entity
- **Then** EntityService should:
  - Parse and validate the number
  - Store in E.164 format internally
  - Maintain display format separately
  - Support international numbers
  - Auto-detect country when possible

### AC5: Remove Phone Numbers

- **Given** A contact with multiple phone numbers
- **When** I remove a phone number
- **Then** the system should:
  1. Delete the 'has_phone' relationship
  2. Keep the Phone entity (might be used elsewhere)
  3. If removing primary, auto-promote next phone
  4. Require at least one phone if contact requires it

### AC6: Primary Phone Management

- **Given** Multiple phone relationships
- **When** Setting primary phone
- **Then** the system should:
  1. Update relationship property 'is_primary'
  2. Ensure only one primary relationship
  3. Use primary for quick actions
  4. Sort primary first in displays

### AC7: Duplicate Phone Prevention

- **Given** Adding a phone number
- **When** The Phone entity already exists
- **Then** the system should:
  1. Detect existing Phone entity by normalized number
  2. Reuse existing Phone entity
  3. Only create new relationship
  4. Show if phone is shared with other contacts

### AC8: Shared Phone Numbers

- **Given** Multiple contacts share a phone (e.g., office main line)
- **When** Viewing or managing the phone
- **Then** the system should:
  1. Show all contacts sharing this phone
  2. Allow different types per relationship
  3. Track who added the phone originally
  4. Handle deletion carefully (remove relationship, not entity)

## KG Implementation Details

### IPC Calls
```typescript
// Add phone to contact
ipcRenderer.invoke('entity:create', {
  type: 'Phone',
  data: { number: '555-123-4567' }
});

ipcRenderer.invoke('relation:create', {
  from: contactId,
  to: phoneId,
  type: 'has_phone',
  properties: { type: 'mobile', is_primary: true }
});

// Find contacts by phone
ipcRenderer.invoke('search:by-phone', {
  phone: '555-123-4567'
});
```

### Service Methods
```typescript
// EntityService handles Phone entities
entityService.create('Phone', phoneData);
entityService.update(phoneId, updates);

// RelationshipService manages connections
relationshipService.addPhoneToContact(contactId, phoneNumber, type);
relationshipService.setPrimaryPhone(contactId, phoneId);
relationshipService.removePhoneFromContact(contactId, phoneId);

// SearchService finds by phone
searchService.findByPhone(phoneNumber);
searchService.findContactsSharingPhone(phoneId);
```

## Migration from Old System

```sql
-- Migrate phone numbers to entities
INSERT INTO entities (id, type, name, properties)
SELECT
  gen_random_uuid(),
  'Phone',
  phone_number,
  json_build_object(
    'number', normalize_phone(phone_number),
    'formatted', format_phone(phone_number),
    'type', phone_type
  )
FROM contact_phones;

-- Create relationships
INSERT INTO relations (from_entity_id, to_entity_id, relation_type, properties)
SELECT
  contact_id,
  phone_entity_id,
  'has_phone',
  json_build_object('type', phone_type, 'is_primary', is_primary)
FROM contact_phones;
```

## Benefits of KG Approach

1. **Deduplication**: Phone entities prevent duplicate numbers
2. **Sharing**: Multiple contacts can share phones naturally
3. **Rich Metadata**: Store carrier, verification status, SMS capability
4. **History**: Track phone changes over time via temporal relationships
5. **Search**: Efficient reverse lookups by phone number
6. **Flexibility**: Easy to add new phone properties without schema changes

## Testing Considerations

- Test phone normalization and formatting
- Test duplicate phone detection
- Test shared phone scenarios
- Test primary phone logic
- Test international numbers
- Test relationship limits (max 5)
- Test phone removal and cleanup

## Performance Considerations

- Index Phone entities by normalized number
- Cache frequently accessed phone relationships
- Use materialized views for contact+phones display
- Batch create phones when importing contacts

---

_Updated for Knowledge Graph Architecture_
_Entity-based phone management provides superior flexibility and data integrity_
# Test Data Builders

Comprehensive test data builders for all PersonalFlow Knowledge Graph entities following the **Builder Pattern**.

## Overview

Test data builders provide a fluent, readable API for creating test entities with sensible defaults. They eliminate verbose test setup code and make tests more maintainable.

### Benefits

✅ **Readable**: Fluent API with method chaining
✅ **Consistent**: All entities follow the same pattern
✅ **Flexible**: Easy to override specific fields
✅ **Type-Safe**: Full TypeScript support
✅ **Backend-Compatible**: Uses `snake_case` properties
✅ **Relationship Support**: Specialized builders for relations

## Available Builders

### Core Entities
- `ContactBuilder` - Contact entities with names, emails, phones
- `CompanyBuilder` - Company entities with industry, size, location
- `UserBuilder` - User entities with roles, preferences
- `TagBuilder` - Tag entities with colors, categories

### Contact Methods
- `EmailBuilder` - Email entities with types, verification
- `PhoneBuilder` - Phone entities with country codes, formatting
- `SocialProfileBuilder` - Social media profiles (LinkedIn, Twitter, etc.)

### Interactions
- `MeetingBuilder` - Meeting entities with video platforms, participants
- `NoteBuilder` - Note entities with content, categories

### Configuration
- `SettingBuilder` - Setting entities with keys, values

### Relationships
- `RelationBuilder` - Generic relationship builder
- `ContactRelationBuilder` - Contact-specific relationships

## Quick Start

### Basic Usage

```typescript
import { ContactBuilder } from '../builders';

// Simple contact
const contact = new ContactBuilder()
  .withName('John', 'Doe')
  .build();

// Contact with details
const contact = new ContactBuilder()
  .withName('Jane', 'Smith')
  .withEmail('jane@example.com')
  .withJobTitle('Senior Engineer')
  .withLinkedIn('https://linkedin.com/in/janesmith')
  .withConfidence(0.95)
  .build();
```

### Quick Helpers

For simple cases, use quick helper functions:

```typescript
import { createTestContact, createTestEmail, createTestCompany } from '../builders';

const contact = createTestContact();
const email = createTestEmail('john@example.com');
const company = createTestCompany();
```

## Examples

### Contact with Email and Phone

```typescript
import { ContactBuilder, EmailBuilder, PhoneBuilder, ContactRelationBuilder } from '../builders';

// Create contact
const contact = new ContactBuilder()
  .withId('contact-123')
  .withName('John', 'Doe')
  .withJobTitle('Software Engineer')
  .build();

// Create email
const email = new EmailBuilder()
  .withId('email-456')
  .withAddress('john@example.com')
  .withType('work')
  .isPrimary()
  .build();

// Create phone
const phone = new PhoneBuilder()
  .withId('phone-789')
  .withNumber('+41791234567')
  .withType('mobile')
  .isPrimary()
  .build();

// Create relationships
const relationBuilder = new ContactRelationBuilder('contact-123');
const emailRelation = relationBuilder.hasEmail('email-456', true);
const phoneRelation = relationBuilder.hasPhone('phone-789', true);
```

### Contact Works at Company

```typescript
import { ContactBuilder, CompanyBuilder, ContactRelationBuilder } from '../builders';

// Create entities
const contact = new ContactBuilder()
  .withId('contact-123')
  .withName('Jane', 'Smith')
  .build();

const company = new CompanyBuilder()
  .withId('company-456')
  .withName('TechCorp')
  .withIndustry('Software')
  .build();

// Create employment relationship
const relationBuilder = new ContactRelationBuilder('contact-123');
const relation = relationBuilder.worksAt('company-456', 'Senior Engineer', true);

// relation = {
//   from: 'contact-123',
//   to: 'company-456',
//   type: 'works_at',
//   properties: { position: 'Senior Engineer', is_current: true }
// }
```

### Meeting with Participants

```typescript
import { MeetingBuilder, ContactBuilder, ContactRelationBuilder } from '../builders';

// Create meeting
const meeting = new MeetingBuilder()
  .withId('meeting-123')
  .withTitle('Q4 Planning')
  .withStartTime('2024-01-15T14:00:00Z')
  .withEndTime('2024-01-15T15:00:00Z')
  .withZoom('123-456-7890', 'https://zoom.us/j/1234567890')
  .withLocation('Conference Room A')
  .build();

// Create contacts
const contact1 = new ContactBuilder()
  .withId('contact-1')
  .withName('John', 'Doe')
  .build();

const contact2 = new ContactBuilder()
  .withId('contact-2')
  .withName('Jane', 'Smith')
  .build();

// Add participants
const relationBuilder1 = new ContactRelationBuilder('contact-1');
const participant1 = relationBuilder1.participatedIn('meeting-123', 'organizer');

const relationBuilder2 = new ContactRelationBuilder('contact-2');
const participant2 = relationBuilder2.participatedIn('meeting-123', 'attendee');
```

### Company with Full Details

```typescript
import { CompanyBuilder } from '../builders';

const company = new CompanyBuilder()
  .withName('TechStart Inc')
  .withIndustry('Software')
  .withSize('50-200')
  .withEmployeeCount(150)
  .withLocation('San Francisco', 'USA')
  .withWebsite('https://techstart.com')
  .withDescription('Leading AI startup focused on enterprise solutions')
  .withFounded(2020)
  .withLinkedIn('https://linkedin.com/company/techstart')
  .withSpecialties(['AI', 'Machine Learning', 'Cloud Computing'])
  .withConfidence(0.98)
  .build();
```

### Contact with Social Profiles

```typescript
import { ContactBuilder, SocialProfileBuilder, ContactRelationBuilder } from '../builders';

const contact = new ContactBuilder()
  .withId('contact-123')
  .withName('John', 'Doe')
  .build();

const linkedin = new SocialProfileBuilder()
  .withId('profile-1')
  .withPlatform('linkedin')
  .withUrl('https://linkedin.com/in/johndoe')
  .withUsername('johndoe')
  .isVerified()
  .isPrimary()
  .build();

const github = new SocialProfileBuilder()
  .withId('profile-2')
  .withPlatform('github')
  .withUrl('https://github.com/johndoe')
  .withUsername('johndoe')
  .withFollowers(250)
  .build();

const relationBuilder = new ContactRelationBuilder('contact-123');
const linkedinRelation = relationBuilder.hasSocialProfile('profile-1', 'linkedin');
const githubRelation = relationBuilder.hasSocialProfile('profile-2', 'github');
```

## Advanced Patterns

### Using Common Predefined Entities

```typescript
import { CommonTestTags, CommonTestSettings, CommonTestProfiles } from '../builders';

// Predefined tags
const vipTag = CommonTestTags.vip();
const clientTag = CommonTestTags.client();
const leadTag = CommonTestTags.lead();

// Predefined settings
const themeSetting = CommonTestSettings.theme('dark');
const languageSetting = CommonTestSettings.language('en');
const notificationsSetting = CommonTestSettings.notifications(true);

// Predefined social profiles
const linkedin = CommonTestProfiles.linkedin('johndoe');
const twitter = CommonTestProfiles.twitter('johndoe');
const github = CommonTestProfiles.github('johndoe');
```

### Custom Properties

All builders support custom properties:

```typescript
const contact = new ContactBuilder()
  .withName('John', 'Doe')
  .withProperty('custom_field', 'custom_value')
  .withProperties({
    internal_id: 'EMP-12345',
    department: 'Engineering',
    hire_date: '2024-01-01',
  })
  .build();
```

### Override Entity ID

Useful for creating relationships:

```typescript
const contact = new ContactBuilder()
  .withId('my-custom-id')
  .withName('John', 'Doe')
  .build();

// contact.data will have predictable ID for relationships
```

## Integration with EntityService

Use builders with EntityService in tests:

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ContactBuilder, EmailBuilder, ContactRelationBuilder } from '../builders';
import { EntityService } from '../../src/services/kg/EntityService';
import { RelationshipService } from '../../src/services/kg/RelationshipService';

describe('Contact Creation', () => {
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeAll(async () => {
    // Initialize services
  });

  it('should create contact with email', async () => {
    // Build test data
    const contactData = new ContactBuilder()
      .withName('John', 'Doe')
      .withEmail('john@example.com')
      .build();

    const emailData = new EmailBuilder()
      .withAddress('john@example.com')
      .withType('work')
      .build();

    // Create entities
    const contactResult = await entityService.createEntity(contactData);
    expect(contactResult.success).toBe(true);

    const emailResult = await entityService.createEntity(emailData);
    expect(emailResult.success).toBe(true);

    // Create relationship
    const relationBuilder = new ContactRelationBuilder(contactResult.data!.id);
    const relationData = relationBuilder.hasEmail(emailResult.data!.id, true);

    const relationResult = await relationshipService.createRelation(relationData);
    expect(relationResult.success).toBe(true);
    expect(relationResult.data!.relation_type).toBe('has_email');
  });
});
```

## Before/After Comparison

### Before (Manual Test Data)

```typescript
// ❌ Verbose, error-prone, hard to maintain
const contact = {
  type: 'Contact',
  data: {
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    phone: '+41791234567',
    job_title: 'Senior Engineer',
    linkedin_url: 'https://linkedin.com/in/johndoe',
  },
  confidence: 1.0,
  source: 'test',
};

const relation = {
  from: 'contact-id-123',
  to: 'email-id-456',
  type: 'has_email',
  properties: {
    is_primary: true,
  },
  confidence: 1.0,
  source: 'test',
};
```

### After (Using Builders)

```typescript
// ✅ Readable, maintainable, type-safe
const contact = new ContactBuilder()
  .withName('John', 'Doe')
  .withEmail('john@example.com')
  .withPhone('+41791234567')
  .withJobTitle('Senior Engineer')
  .withLinkedIn('https://linkedin.com/in/johndoe')
  .build();

const relationBuilder = new ContactRelationBuilder('contact-id-123');
const relation = relationBuilder.hasEmail('email-id-456', true);
```

## API Reference

### ContactBuilder

```typescript
new ContactBuilder()
  .withName(firstName, lastName)        // Set full name
  .withFirstName(firstName)             // Set first name only
  .withLastName(lastName)               // Set last name only
  .withEmail(email)                     // Add email (convenience)
  .withPhone(phone)                     // Add phone (convenience)
  .withCompany(companyId, jobTitle?)    // Link to company
  .withJobTitle(jobTitle)               // Set job title
  .withLinkedIn(url)                    // Set LinkedIn URL
  .withBio(bio)                         // Set bio/notes
  .withLocation(city?, country?)        // Set location
  .withWebsite(website)                 // Set website
  .withConfidence(0-1)                  // Set confidence score
  .withSource(source)                   // Set data source
  .withUserId(userId)                   // Set creator user ID
  .withId(id)                           // Override entity ID
  .withProperty(key, value)             // Add custom property
  .withProperties(object)               // Add multiple properties
  .build()                              // Return CreateEntityOptions
```

### CompanyBuilder

```typescript
new CompanyBuilder()
  .withName(name)                       // Set company name
  .withIndustry(industry)               // Set industry
  .withSize(size)                       // Set company size
  .withEmployeeCount(count)             // Set employee count
  .withLocation(city?, country?)        // Set location
  .withWebsite(website)                 // Set website
  .withDescription(description)         // Set description
  .withLinkedIn(url)                    // Set LinkedIn URL
  .withFounded(year)                    // Set founding year
  .withSpecialties(array)               // Set specialties
  .build()
```

### EmailBuilder

```typescript
new EmailBuilder()
  .withAddress(email)                   // Set email address
  .withType('work' | 'personal' | ...)  // Set email type
  .isPrimary()                          // Mark as primary
  .isVerified()                         // Mark as verified
  .withLabel(label)                     // Set display label
  .build()
```

### PhoneBuilder

```typescript
new PhoneBuilder()
  .withNumber(phone)                    // Set phone number
  .withType('mobile' | 'work' | ...)    // Set phone type
  .isPrimary()                          // Mark as primary
  .withCountryCode(code)                // Set country code
  .withExtension(ext)                   // Set extension
  .build()
```

### MeetingBuilder

```typescript
new MeetingBuilder()
  .withTitle(title)                     // Set meeting title
  .withStartTime(datetime)              // Set start time
  .withEndTime(datetime)                // Set end time
  .withDuration(minutes)                // Set duration
  .withLocation(location)               // Set location
  .withZoom(id, url, password?)         // Add Zoom details
  .withGoogleMeet(code, url)            // Add Google Meet
  .withTeams(id, url)                   // Add Teams details
  .withStatus('scheduled' | ...)        // Set status
  .build()
```

### RelationBuilder

```typescript
new RelationBuilder()
  .from(entityId)                       // Set source entity
  .to(entityId)                         // Set target entity
  .withType(relationType)               // Set relation type
  .withProperty(key, value)             // Add property
  .withProperties(object)               // Add multiple properties
  .isPrimary()                          // Mark as primary
  .isCurrent()                          // Mark as current
  .withStrength(0-1)                    // Set relationship strength
  .withConfidence(0-1)                  // Set confidence score
  .build()
```

### ContactRelationBuilder

```typescript
new ContactRelationBuilder(contactId)
  .hasEmail(emailId, isPrimary?)        // has_email relation
  .hasPhone(phoneId, isPrimary?)        // has_phone relation
  .worksAt(companyId, position?, isCurrent?) // works_at relation
  .participatedIn(meetingId, role?)     // participated_in relation
  .reportsTo(managerId)                 // reports_to relation
  .manages(subordinateId)               // manages relation
  .hasSocialProfile(profileId, platform?) // has_social_profile
  .taggedWith(tagId)                    // tagged_with relation
```

## Testing the Builders

Run the builder validation tests:

```bash
npm test tests/builders/BuilderExamples.test.ts
```

This validates all builders work correctly and provides additional usage examples.

## Best Practices

1. **Use builders in all new tests** - Eliminate manual entity construction
2. **Chain methods for readability** - One method per line for complex entities
3. **Leverage quick helpers** - Use `createTestContact()` for simple cases
4. **Use predefined entities** - `CommonTestTags`, `CommonTestSettings`, etc.
5. **Set custom IDs for relationships** - Use `.withId()` for predictable IDs
6. **Override only what you need** - Builders provide sensible defaults

## Related Documentation

- [PersonalFlow Testing Guide](/tests/README.md)
- [Knowledge Graph Architecture](/docs/02-epics/00-overview.md)
- [EntityService API](/src/services/kg/EntityService.ts)
- [RelationshipService API](/src/services/kg/RelationshipService.ts)

# Before/After: Test Data Builder Refactoring

This document shows real examples of test code **before** and **after** using test data builders, demonstrating improved readability, maintainability, and reduced boilerplate.

## Example 1: Simple Contact Creation

### ❌ Before (Manual Test Data)

```typescript
describe('Contact Creation', () => {
  it('should create contact with email and phone', async () => {
    // Manual entity construction - verbose and error-prone
    const contactData = {
      type: 'Contact' as const,
      data: {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+41791234567',
        job_title: 'Software Engineer',
      },
      confidence: 1.0,
      source: 'test',
    };

    const emailData = {
      type: 'Email' as const,
      data: {
        address: 'john@example.com',
        type: 'work',
        is_primary: true,
      },
      confidence: 1.0,
      source: 'test',
    };

    const phoneData = {
      type: 'Phone' as const,
      data: {
        number: '+41791234567',
        type: 'mobile',
        is_primary: true,
      },
      confidence: 1.0,
      source: 'test',
    };

    const contactResult = await entityService.createEntity(contactData);
    const emailResult = await entityService.createEntity(emailData);
    const phoneResult = await entityService.createEntity(phoneData);

    // Manual relationship construction
    const emailRelation = {
      from: contactResult.data!.id,
      to: emailResult.data!.id,
      type: 'has_email' as const,
      properties: { is_primary: true },
      confidence: 1.0,
      source: 'test',
    };

    const phoneRelation = {
      from: contactResult.data!.id,
      to: phoneResult.data!.id,
      type: 'has_phone' as const,
      properties: { is_primary: true },
      confidence: 1.0,
      source: 'test',
    };

    await relationshipService.createRelation(emailRelation);
    await relationshipService.createRelation(phoneRelation);

    expect(contactResult.success).toBe(true);
    expect(emailResult.success).toBe(true);
  });
});
```

**Issues:**
- 60+ lines of setup code
- Repeated boilerplate (`confidence`, `source`, type annotations)
- Easy to make typos in property names (`first_name` vs `firstName`)
- Hard to maintain when entity structure changes
- Difficult to see test intent among the noise

### ✅ After (Using Builders)

```typescript
import { ContactBuilder, EmailBuilder, PhoneBuilder, ContactRelationBuilder } from '../builders';

describe('Contact Creation', () => {
  it('should create contact with email and phone', async () => {
    // Clean, readable entity construction
    const contact = new ContactBuilder()
      .withName('John', 'Doe')
      .withJobTitle('Software Engineer')
      .build();

    const email = new EmailBuilder()
      .withAddress('john@example.com')
      .withType('work')
      .isPrimary()
      .build();

    const phone = new PhoneBuilder()
      .withNumber('+41791234567')
      .withType('mobile')
      .isPrimary()
      .build();

    const contactResult = await entityService.createEntity(contact);
    const emailResult = await entityService.createEntity(email);
    const phoneResult = await entityService.createEntity(phone);

    // Clean relationship construction
    const relationBuilder = new ContactRelationBuilder(contactResult.data!.id);
    const emailRelation = relationBuilder.hasEmail(emailResult.data!.id, true);
    const phoneRelation = relationBuilder.hasPhone(phoneResult.data!.id, true);

    await relationshipService.createRelation(emailRelation);
    await relationshipService.createRelation(phoneRelation);

    expect(contactResult.success).toBe(true);
    expect(emailResult.success).toBe(true);
  });
});
```

**Improvements:**
- 35 lines (42% reduction)
- No repeated boilerplate
- Fluent API makes intent clear
- Type-safe property names
- Easy to add/remove fields
- **Test intent is obvious** - focus on business logic, not data structure

---

## Example 2: Meeting with Participants

### ❌ Before (Manual Test Data)

```typescript
describe('Meeting Management', () => {
  it('should create meeting with participants and video platform', async () => {
    const meetingData = {
      type: 'Meeting' as const,
      data: {
        title: 'Q4 Planning Session',
        start_time: '2024-01-15T14:00:00Z',
        end_time: '2024-01-15T15:00:00Z',
        location: 'Conference Room A',
        video_platforms: [
          {
            platform: 'zoom',
            meeting_id: '123-456-7890',
            join_url: 'https://zoom.us/j/1234567890',
            password: 'secret123',
          },
        ],
        status: 'scheduled',
        notes: 'Bring Q3 results',
      },
      confidence: 1.0,
      source: 'test',
    };

    const organizerData = {
      type: 'Contact' as const,
      data: {
        first_name: 'Alice',
        last_name: 'Manager',
        email: 'alice@company.com',
      },
      confidence: 1.0,
      source: 'test',
    };

    const attendeeData = {
      type: 'Contact' as const,
      data: {
        first_name: 'Bob',
        last_name: 'Engineer',
        email: 'bob@company.com',
      },
      confidence: 1.0,
      source: 'test',
    };

    const meetingResult = await entityService.createEntity(meetingData);
    const organizerResult = await entityService.createEntity(organizerData);
    const attendeeResult = await entityService.createEntity(attendeeData);

    const organizerRelation = {
      from: organizerResult.data!.id,
      to: meetingResult.data!.id,
      type: 'participated_in' as const,
      properties: { role: 'organizer' },
      confidence: 1.0,
      source: 'test',
    };

    const attendeeRelation = {
      from: attendeeResult.data!.id,
      to: meetingResult.data!.id,
      type: 'participated_in' as const,
      properties: { role: 'attendee' },
      confidence: 1.0,
      source: 'test',
    };

    await relationshipService.createRelation(organizerRelation);
    await relationshipService.createRelation(attendeeRelation);

    expect(meetingResult.success).toBe(true);
  });
});
```

### ✅ After (Using Builders)

```typescript
import { MeetingBuilder, ContactBuilder, ContactRelationBuilder } from '../builders';

describe('Meeting Management', () => {
  it('should create meeting with participants and video platform', async () => {
    const meeting = new MeetingBuilder()
      .withTitle('Q4 Planning Session')
      .withStartTime('2024-01-15T14:00:00Z')
      .withEndTime('2024-01-15T15:00:00Z')
      .withLocation('Conference Room A')
      .withZoom('123-456-7890', 'https://zoom.us/j/1234567890', 'secret123')
      .withStatus('scheduled')
      .withNotes('Bring Q3 results')
      .build();

    const organizer = new ContactBuilder()
      .withName('Alice', 'Manager')
      .withEmail('alice@company.com')
      .build();

    const attendee = new ContactBuilder()
      .withName('Bob', 'Engineer')
      .withEmail('bob@company.com')
      .build();

    const meetingResult = await entityService.createEntity(meeting);
    const organizerResult = await entityService.createEntity(organizer);
    const attendeeResult = await entityService.createEntity(attendee);

    const organizerRelationBuilder = new ContactRelationBuilder(organizerResult.data!.id);
    const attendeeRelationBuilder = new ContactRelationBuilder(attendeeResult.data!.id);

    await relationshipService.createRelation(
      organizerRelationBuilder.participatedIn(meetingResult.data!.id, 'organizer')
    );
    await relationshipService.createRelation(
      attendeeRelationBuilder.participatedIn(meetingResult.data!.id, 'attendee')
    );

    expect(meetingResult.success).toBe(true);
  });
});
```

**Improvements:**
- Reduced from 70 lines to 40 lines (43% reduction)
- Meeting setup reads like natural language
- Video platform configuration is clear and type-safe
- Relationship roles are explicit
- Much easier to add more participants or change meeting details

---

## Example 3: Complex Company Hierarchy

### ❌ Before (Manual Test Data)

```typescript
describe('Company Hierarchy', () => {
  it('should create parent company with subsidiaries', async () => {
    const parentCompanyData = {
      type: 'Company' as const,
      data: {
        name: 'TechCorp Global',
        industry: 'Software',
        size: '1000+',
        employee_count: 5000,
        city: 'San Francisco',
        country: 'USA',
        website: 'https://techcorp.com',
        description: 'Global technology conglomerate',
        founded_year: 1990,
        linkedin_url: 'https://linkedin.com/company/techcorp',
        specialties: ['AI', 'Cloud', 'Enterprise Software'],
      },
      confidence: 1.0,
      source: 'test',
    };

    const subsidiaryData = {
      type: 'Company' as const,
      data: {
        name: 'TechCorp AI Division',
        industry: 'Artificial Intelligence',
        size: '200-500',
        employee_count: 350,
        city: 'Palo Alto',
        country: 'USA',
        website: 'https://ai.techcorp.com',
        description: 'AI research and development',
        founded_year: 2018,
        parent_company_id: '', // Will be set after parent creation
        specialties: ['Machine Learning', 'NLP', 'Computer Vision'],
      },
      confidence: 1.0,
      source: 'test',
    };

    const parentResult = await entityService.createEntity(parentCompanyData);
    subsidiaryData.data.parent_company_id = parentResult.data!.id;
    const subsidiaryResult = await entityService.createEntity(subsidiaryData);

    const subsidiaryRelation = {
      from: subsidiaryResult.data!.id,
      to: parentResult.data!.id,
      type: 'subsidiary_of' as const,
      properties: {},
      confidence: 1.0,
      source: 'test',
    };

    await relationshipService.createRelation(subsidiaryRelation);

    expect(parentResult.success).toBe(true);
    expect(subsidiaryResult.success).toBe(true);
  });
});
```

### ✅ After (Using Builders)

```typescript
import { CompanyBuilder, RelationBuilder } from '../builders';

describe('Company Hierarchy', () => {
  it('should create parent company with subsidiaries', async () => {
    const parentCompany = new CompanyBuilder()
      .withName('TechCorp Global')
      .withIndustry('Software')
      .withSize('1000+')
      .withEmployeeCount(5000)
      .withLocation('San Francisco', 'USA')
      .withWebsite('https://techcorp.com')
      .withDescription('Global technology conglomerate')
      .withFounded(1990)
      .withLinkedIn('https://linkedin.com/company/techcorp')
      .withSpecialties(['AI', 'Cloud', 'Enterprise Software'])
      .build();

    const parentResult = await entityService.createEntity(parentCompany);

    const subsidiary = new CompanyBuilder()
      .withName('TechCorp AI Division')
      .withIndustry('Artificial Intelligence')
      .withSize('200-500')
      .withEmployeeCount(350)
      .withLocation('Palo Alto', 'USA')
      .withWebsite('https://ai.techcorp.com')
      .withDescription('AI research and development')
      .withFounded(2018)
      .withParentCompany(parentResult.data!.id)
      .withSpecialties(['Machine Learning', 'NLP', 'Computer Vision'])
      .build();

    const subsidiaryResult = await entityService.createEntity(subsidiary);

    const subsidiaryRelation = new RelationBuilder()
      .from(subsidiaryResult.data!.id)
      .to(parentResult.data!.id)
      .withType('subsidiary_of')
      .build();

    await relationshipService.createRelation(subsidiaryRelation);

    expect(parentResult.success).toBe(true);
    expect(subsidiaryResult.success).toBe(true);
  });
});
```

**Improvements:**
- Easier to read company details at a glance
- Builder API makes field names discoverable (autocomplete)
- No need to manually track parent company ID
- Relationship creation is cleaner
- Adding more companies or changing structure is simple

---

## Example 4: Deduplication Testing

### ❌ Before (Manual Test Data)

```typescript
describe('Duplicate Detection', () => {
  it('should detect duplicate contacts with similar data', async () => {
    const existingContactData = {
      type: 'Contact' as const,
      data: {
        first_name: 'Roger',
        last_name: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41791234567',
        linkedin_url: 'https://linkedin.com/in/rogerfederer',
        bio: 'Professional tennis player',
      },
      confidence: 1.0,
      source: 'manual',
    };

    const duplicateContactData = {
      type: 'Contact' as const,
      data: {
        first_name: 'Roger',
        last_name: 'Fedrer', // Typo
        email: 'roger@tennis.com', // Same email
        phone: '+41 79 123 45 67', // Different format
        linkedin_url: 'https://linkedin.com/in/rogerfederer',
        bio: 'Tennis champion',
      },
      confidence: 0.9,
      source: 'linkedin',
    };

    await entityService.createEntity(existingContactData);
    const duplicates = await deduplicationService.findDuplicates(duplicateContactData);

    expect(duplicates.length).toBeGreaterThan(0);
  });
});
```

### ✅ After (Using Builders)

```typescript
import { ContactBuilder } from '../builders';

describe('Duplicate Detection', () => {
  it('should detect duplicate contacts with similar data', async () => {
    const existingContact = new ContactBuilder()
      .withName('Roger', 'Federer')
      .withEmail('roger@tennis.com')
      .withPhone('+41791234567')
      .withLinkedIn('https://linkedin.com/in/rogerfederer')
      .withBio('Professional tennis player')
      .withSource('manual')
      .build();

    const duplicateContact = new ContactBuilder()
      .withName('Roger', 'Fedrer') // Typo
      .withEmail('roger@tennis.com') // Same email
      .withPhone('+41 79 123 45 67') // Different format
      .withLinkedIn('https://linkedin.com/in/rogerfederer')
      .withBio('Tennis champion')
      .withConfidence(0.9)
      .withSource('linkedin')
      .build();

    await entityService.createEntity(existingContact);
    const duplicates = await deduplicationService.findDuplicates(duplicateContact);

    expect(duplicates.length).toBeGreaterThan(0);
  });
});
```

**Improvements:**
- Side-by-side comparison is easier to read
- Differences stand out clearly (typo, formatting)
- Intent of test is obvious: testing fuzzy matching
- Easy to add more test cases with variations

---

## Summary of Improvements

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| **Average Lines of Setup Code** | 60-70 | 30-40 | **40-50% reduction** |
| **Repeated Boilerplate** | High | None | **100% elimination** |
| **Readability** | Low | High | **Significantly improved** |
| **Maintainability** | Difficult | Easy | **Much easier to update** |
| **Type Safety** | Manual | Enforced | **Fewer runtime errors** |
| **Discoverability** | Poor | Excellent | **IDE autocomplete** |

## Migration Guide

To migrate existing tests to use builders:

1. **Identify manual entity construction**
   - Look for repeated `{ type: 'Contact', data: {...}, confidence: 1.0, source: 'test' }`

2. **Replace with builder**
   ```typescript
   // Before
   const contact = { type: 'Contact', data: { first_name: 'John', ... } };

   // After
   const contact = new ContactBuilder().withName('John', 'Doe').build();
   ```

3. **Simplify relationships**
   ```typescript
   // Before
   const relation = { from: id1, to: id2, type: 'has_email', properties: { is_primary: true } };

   // After
   const relation = new ContactRelationBuilder(id1).hasEmail(id2, true);
   ```

4. **Run tests to verify**
   ```bash
   npm test path/to/your/test.ts
   ```

## Best Practices

1. ✅ **Use builders in all new tests**
2. ✅ **Refactor existing tests opportunistically** (when making changes)
3. ✅ **Leverage predefined entities** (`CommonTestTags`, `CommonTestSettings`)
4. ✅ **Chain methods for readability** (one per line for complex entities)
5. ✅ **Use quick helpers for simple cases** (`createTestContact()`)
6. ✅ **Set custom IDs when needed** (`.withId('predictable-id')`)

---

**Result**: Tests are **more readable, maintainable, and type-safe** while requiring **40-50% less code**.

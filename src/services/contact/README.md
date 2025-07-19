# Contact Service Module

This module provides comprehensive contact management functionality for PersonalFlow CRM. The original monolithic ContactService has been refactored into focused, specialized sub-services following the Single Responsibility Principle.

## Architecture Overview

The Contact module has been decomposed into specialized sub-services, each handling a specific aspect of contact management. This modular approach improves maintainability, testability, and allows for independent scaling of different contact operations.

### Directory Structure
```
contact/
├── ContactValidationService.ts     # Data validation and sanitization (~200 lines)
├── ContactMethodService.ts         # Contact methods (email, phone, address) management (~300 lines)
├── ContactSearchService.ts         # Search and filtering operations (~400 lines)
├── ContactTagService.ts            # Tag management and categorization (~250 lines)
├── ContactExportService.ts         # Export functionality (CSV, VCF, JSON) (~350 lines)
├── index.ts                        # Module exports and main ContactService reference
└── README.md                       # This documentation
```

## Service Descriptions

### ContactValidationService.ts (~200 lines)
**Purpose**: Comprehensive contact data validation and sanitization
- **Key Methods**:
  - `validateContactForCreation(data)` - Validates new contact data
  - `validateContactForUpdate(data)` - Validates contact updates
  - `validateContactMethod(method)` - Validates contact methods (email, phone, etc.)
  - `sanitizeContactData(data)` - Sanitizes and normalizes contact data
  - `validateBulkContacts(contacts)` - Batch contact validation
- **Features**:
  - Email format validation with domain checking
  - Phone number normalization and validation
  - Name field sanitization and formatting
  - Required field validation
  - Data type enforcement
  - Custom field validation
- **Validation Rules**:
  - Email: RFC-compliant email validation
  - Phone: International phone number formats
  - Names: Character limits and special character handling
  - URLs: Valid URL format validation
  - Custom Fields: Type-safe validation for extended data

### ContactMethodService.ts (~300 lines)
**Purpose**: Management of contact methods (emails, phones, addresses, social profiles)
- **Key Methods**:
  - `addContactMethod(contactId, method)` - Add new contact method
  - `updateContactMethod(methodId, updates)` - Update existing method
  - `removeContactMethod(methodId)` - Remove contact method
  - `getContactMethods(contactId, type?)` - Retrieve contact methods
  - `getEmails(contactId)` - Get email addresses for contact
  - `getPhones(contactId)` - Get phone numbers for contact
  - `getAddresses(contactId)` - Get addresses for contact
  - `setSocialProfiles(contactId, profiles)` - Manage social media profiles
- **Features**:
  - **Multi-method Support**: Email, phone, address, social media
  - **Primary/Secondary**: Designation of primary contact methods
  - **Type Classification**: Home, work, mobile, etc.
  - **Validation Integration**: Automatic validation of method data
  - **Metadata Storage**: Additional context for each method
- **Method Types**:
  - `email`: Email addresses with type (personal, work, other)
  - `phone`: Phone numbers with type (mobile, home, work, fax)
  - `address`: Physical addresses with full location data
  - `social`: Social media profiles (LinkedIn, Twitter, etc.)

### ContactSearchService.ts (~400 lines)
**Purpose**: Advanced search, filtering, and querying capabilities
- **Key Methods**:
  - `searchContacts(query, filters?)` - Full-text contact search
  - `filterContacts(filters)` - Apply complex filters
  - `getContactsByTags(tags)` - Tag-based contact retrieval
  - `getContactsByCompany(company)` - Company-based filtering
  - `getContactsByDateRange(startDate, endDate)` - Date-based filtering
  - `getRecentContacts(limit?)` - Recently modified contacts
  - `getDuplicateCandidates(contactId?)` - Duplicate detection
- **Features**:
  - **Full-text Search**: Search across all contact fields
  - **Advanced Filtering**: Multiple filter criteria combination
  - **Fuzzy Matching**: Approximate string matching for names
  - **Performance Optimization**: Efficient database queries with indexing
  - **Pagination Support**: Large result set handling
- **Filter Options**:
  - `search`: Full-text search query
  - `hasEmail`/`hasPhone`: Contacts with specific method types
  - `tags`: Filter by assigned tags
  - `company`: Filter by company affiliation
  - `createdAfter`/`createdBefore`: Date range filtering
  - `lastContactedAfter`/`lastContactedBefore`: Activity-based filtering
  - `sortBy`/`sortOrder`: Result ordering options

### ContactTagService.ts (~250 lines)
**Purpose**: Tag management and contact categorization
- **Key Methods**:
  - `addTag(contactId, tag)` - Add tag to contact
  - `removeTag(contactId, tag)` - Remove tag from contact
  - `updateTags(contactId, tags)` - Set complete tag list
  - `getContactTags(contactId)` - Get all tags for contact
  - `getAllTags()` - Get all available tags
  - `getTagUsage()` - Tag usage statistics
  - `mergeTags(oldTag, newTag)` - Merge tag references
  - `deleteTag(tag)` - Remove tag completely
- **Features**:
  - **Hierarchical Tags**: Support for nested tag structures
  - **Tag Validation**: Prevent duplicate and invalid tags
  - **Auto-completion**: Tag suggestions based on existing tags
  - **Bulk Operations**: Apply tags to multiple contacts
  - **Usage Analytics**: Track tag popularity and usage patterns
- **Tag Management**:
  - Case-insensitive tag handling
  - Automatic tag normalization
  - Duplicate tag prevention
  - Tag history and audit trail

### ContactExportService.ts (~350 lines)
**Purpose**: Export functionality for contact data in various formats
- **Key Methods**:
  - `exportToCSV(contacts, options?)` - Export to CSV format
  - `exportToVCF(contacts, options?)` - Export to VCF/vCard format
  - `exportToJSON(contacts, options?)` - Export to JSON format
  - `exportToExcel(contacts, options?)` - Export to Excel format
  - `generateExportPreview(contacts, format)` - Preview export data
  - `validateExportData(contacts)` - Validate data before export
- **Features**:
  - **Multiple Formats**: CSV, VCF, JSON, Excel support
  - **Field Selection**: Choose which fields to export
  - **Data Mapping**: Custom field mapping for export
  - **Batch Processing**: Efficient handling of large datasets
  - **Validation**: Ensure data integrity before export
- **Export Options**:
  - Field selection and ordering
  - Custom column headers
  - Data format preferences
  - Encoding options (UTF-8, etc.)
  - File size optimization

### index.ts
**Purpose**: Module coordination and exports
- **Exports**: All sub-services and the main ContactService
- **Integration**: Coordinates between sub-services
- **Backward Compatibility**: Maintains existing ContactService interface

## Integration with Main ContactService

The main ContactService (`/src/services/ContactService.ts`) acts as an orchestrator that:
- **Delegates Operations**: Routes operations to appropriate sub-services
- **Manages Transactions**: Coordinates multi-service operations
- **Provides Unified API**: Maintains backward compatibility
- **Handles Dependencies**: Manages service initialization and dependencies

### Service Dependencies
```typescript
// Main ContactService uses all sub-services
class ContactService {
  private validationService: ContactValidationService;
  private methodService: ContactMethodService;
  private searchService: ContactSearchService;
  private tagService: ContactTagService;
  private exportService: ContactExportService;
}
```

## Design Patterns

### Service Orchestration
Each sub-service is designed to:
1. **Handle Specific Domain**: Focus on one aspect of contact management
2. **Validate Input**: Ensure data integrity at service boundaries
3. **Return ServiceResult**: Consistent result patterns with error handling
4. **Log Operations**: Comprehensive logging with sanitized data
5. **Support Transactions**: Participate in database transactions

### Error Handling
All services implement consistent error handling:
- **ServiceResult Pattern**: Standardized success/error response format
- **Input Validation**: Validate all inputs before processing
- **Database Error Handling**: Graceful handling of database constraints
- **Logging**: Detailed error logging with context

### Data Validation
Multi-layer validation approach:
1. **Input Validation**: Type and format validation at service entry
2. **Business Logic Validation**: Domain-specific rules and constraints
3. **Database Validation**: Database-level constraints and integrity
4. **Cross-Service Validation**: Validation across service boundaries

## Usage Examples

### Using Sub-Services Directly
```typescript
import { ContactValidationService } from './contact/ContactValidationService';
import { ContactMethodService } from './contact/ContactMethodService';

// Direct sub-service usage
const validationService = new ContactValidationService();
const methodService = new ContactMethodService(db);

// Validate contact data
const validation = validationService.validateContactForCreation(contactData);
if (validation.isValid) {
  // Add contact method
  await methodService.addContactMethod(contactId, emailMethod);
}
```

### Using Main ContactService (Recommended)
```typescript
import ContactService from '../ContactService';

// Main service coordinates all operations
const contactService = new ContactService(db);
await contactService.initialize();

// All operations go through main service
const result = await contactService.create(contactData);
const searchResults = await contactService.search('john doe');
```

## Testing Strategy

### Unit Testing
Each service can be tested independently:
```typescript
describe('ContactValidationService', () => {
  test('should validate email format', () => {
    const service = new ContactValidationService();
    const result = service.validateEmail('test@example.com');
    expect(result.isValid).toBe(true);
  });
});
```

### Integration Testing
Test service interactions:
```typescript
describe('Contact Service Integration', () => {
  test('should create contact with methods', async () => {
    const service = new ContactService(testDb);
    const result = await service.create({
      ...contactData,
      emails: [{ email: 'test@example.com', is_primary: true }]
    });
    expect(result.success).toBe(true);
  });
});
```

## Configuration

### Service Configuration
Services are configured through the main ContactService:
```typescript
const config = {
  validation: {
    strictEmailValidation: true,
    allowInternationalPhone: true,
    maxNameLength: 100
  },
  methods: {
    maxEmailsPerContact: 5,
    maxPhonesPerContact: 3,
    requirePrimaryMethod: true
  },
  search: {
    maxSearchResults: 1000,
    enableFuzzyMatching: true,
    searchIndexes: ['name', 'email', 'company']
  }
};
```

## Performance Considerations

### Database Optimization
- **Prepared Statements**: All sub-services use prepared statements
- **Indexes**: Optimized indexes for search and filtering operations
- **Batch Operations**: Efficient bulk operations for large datasets
- **Transaction Management**: Proper transaction boundaries

### Memory Management
- **Lazy Loading**: Services load data only when needed
- **Result Pagination**: Large result sets are paginated
- **Resource Cleanup**: Proper cleanup of database connections
- **Caching**: Strategic caching for frequently accessed data

## Migration and Compatibility

### Backward Compatibility
The modular structure maintains full backward compatibility:
- **Existing API**: All original ContactService methods still work
- **Data Migration**: No database schema changes required
- **Gradual Adoption**: Can gradually migrate to use sub-services directly

### Migration Path
1. **Phase 1**: Use main ContactService with modular backend (current)
2. **Phase 2**: Gradually use sub-services directly where beneficial
3. **Phase 3**: Eventual removal of monolithic wrapper (optional)

## Future Enhancements

### Planned Features
1. **Contact Intelligence**: AI-powered contact analysis and insights
2. **Relationship Mapping**: Advanced contact relationship tracking
3. **Sync Capabilities**: Real-time sync with external contact sources
4. **Advanced Deduplication**: ML-powered duplicate detection
5. **Contact Scoring**: Lead scoring and contact prioritization

### Extensibility
The modular architecture supports easy extension:
- **New Services**: Add specialized services for new functionality
- **Plugin System**: Support for third-party contact plugins
- **Event System**: Event-driven contact updates and notifications
- **External Integration**: Easy integration with external contact sources
# LLM Upgrade API Documentation

## Overview
PersonalFlow CRM has been upgraded from LaMini-Flan-T5-248M to Flan-T5-base (580M parameters) for improved entity extraction, deduplication, and web content processing capabilities.

## New Services

### HTMLParserService
Provides HTML parsing and content extraction using Cheerio.

#### Methods

##### `parseHTML(html: string, options?: HTMLParseOptions): Promise<ServiceResult<ParsedHTML>>`
Parse HTML content and extract structured data.

**Parameters:**
- `html`: HTML content string
- `options`: Optional parsing configuration
  - `removeScripts`: Remove script tags (default: true)
  - `removeStyles`: Remove style tags (default: true)
  - `preserveWhitespace`: Keep whitespace (default: false)

**Returns:** ParsedHTML object with:
- `title`: Page title
- `text`: Extracted text content
- `meta`: Metadata key-value pairs
- `links`: Array of links with href and text
- `images`: Array of images with src and alt
- `structuredData`: JSON-LD or microdata if present
- `wordCount`: Total word count

##### `extractLinkedInProfile(html: string): Promise<ServiceResult<LinkedInProfileData>>`
Extract LinkedIn profile information from HTML.

**Returns:** LinkedInProfileData with:
- `name`: Profile name
- `headline`: Professional headline
- `location`: Location
- `about`: About section
- `experience`: Array of work experiences
- `education`: Array of education entries
- `skills`: Array of skills
- `profileUrl`: Profile URL
- `imageUrl`: Profile image URL

##### `extractCompanyData(html: string): Promise<ServiceResult<CompanyData>>`
Extract company information from website HTML.

**Returns:** CompanyData with:
- `name`: Company name
- `description`: Company description
- `industry`: Industry category
- `website`: Website URL
- `location`: Headquarters location
- `size`: Employee count range
- `founded`: Year founded
- `specialties`: Array of specialties
- `logo`: Logo URL
- `socialLinks`: Social media links

### StructuredOutputValidator
Validates and ensures type safety for LLM-generated entities using Zod schemas.

#### Methods

##### `validateContact(data: any): z.infer<typeof ContactSchema>`
Validate contact data against schema.

##### `validateCompany(data: any): z.infer<typeof CompanySchema>`
Validate company data against schema.

##### `validateEntity(type: EntityType, data: any): ValidationResult`
Validate entity based on type with partial validation support.

**Returns:** ValidationResult with:
- `success`: Validation status
- `data`: Validated data (if successful)
- `errors`: Array of validation errors (if failed)
- `warnings`: Array of non-critical issues

### Enhanced IntelligenceService Methods

#### HTML Processing

##### `extractEntitiesFromHTML(html: string): Promise<ServiceResult<Entity[]>>`
Extract multiple entity types from HTML content using combined HTML parsing and LLM analysis.

**Process:**
1. Parse HTML structure with HTMLParserService
2. Detect content type (LinkedIn, company website, etc.)
3. Extract specific entities based on content type
4. Use Flan-T5-base for additional entity extraction
5. Validate all entities with StructuredOutputValidator

##### `processLinkedInProfile(html: string): Promise<ServiceResult<Contact>>`
Process LinkedIn profile HTML to create Contact entity with relationships.

**Features:**
- Creates Contact entity with validated properties
- Extracts and creates Company entities from experience
- Establishes work relationships automatically
- Handles education and skills data

##### `processCompanyWebsite(html: string): Promise<ServiceResult<Company>>`
Process company website HTML to create Company entity.

**Features:**
- Extracts comprehensive company information
- Identifies key business attributes
- Processes structured data (JSON-LD, microdata)
- Validates data completeness

## TransformersService Configuration

### Model Upgrade
```typescript
// Previous configuration (LaMini-Flan-T5-248M)
{
  textModel: 'Xenova/LaMini-Flan-T5-248M',
  embeddingModel: 'Xenova/all-MiniLM-L6-v2'
}

// New configuration (Flan-T5-base)
{
  textModel: 'Xenova/flan-t5-base',  // 580M params, better reasoning
  embeddingModel: 'Xenova/all-MiniLM-L6-v2'  // Unchanged, still optimal
}
```

### Capabilities Comparison

| Feature | LaMini-Flan-T5 (248M) | Flan-T5-base (580M) |
|---------|------------------------|---------------------|
| Entity Extraction | Basic | Advanced with context |
| Deduplication | Simple matching | Semantic understanding |
| HTML Processing | Limited | Full content analysis |
| Relationship Inference | Basic | Complex relationships |
| Data Validation | Minimal | Comprehensive |
| Processing Speed | Fast (248M params) | Moderate (580M params) |
| Memory Usage | ~500MB | ~1.2GB |

## Usage Examples

### Extract Entities from LinkedIn
```typescript
const html = await fetch('https://linkedin.com/in/profile').then(r => r.text());
const result = await intelligenceService.processLinkedInProfile(html);

if (result.success) {
  console.log('Created contact:', result.data);
  // Contact entity with all properties and relationships
}
```

### Process Company Website
```typescript
const html = await fetch('https://company.com/about').then(r => r.text());
const result = await intelligenceService.processCompanyWebsite(html);

if (result.success) {
  console.log('Created company:', result.data);
  // Company entity with validated properties
}
```

### Batch Entity Extraction
```typescript
const html = '<html>...mixed content...</html>';
const result = await intelligenceService.extractEntitiesFromHTML(html);

if (result.success) {
  const contacts = result.data.filter(e => e.type === 'Contact');
  const companies = result.data.filter(e => e.type === 'Company');
  console.log(`Found ${contacts.length} contacts, ${companies.length} companies`);
}
```

### Enhanced Deduplication
```typescript
const duplicates = await intelligenceService.findDuplicateGroups({
  entity_type: 'Contact',
  similarity_threshold: 0.85  // Higher confidence with Flan-T5
});

for (const group of duplicates.data) {
  console.log(`Duplicate group (confidence: ${group.confidence}):`,
    group.entities.map(e => e.name));
}
```

## Performance Considerations

### Caching
- HTML parsing results cached for 30 minutes
- LLM responses cached based on input hash
- Embeddings stored in SQLite BLOBs

### Optimization Tips
1. Batch process similar content types together
2. Use `parseHTML` first for structured extraction
3. Only use LLM for complex reasoning tasks
4. Enable model caching in production

### Resource Requirements
- Memory: ~1.5GB for models + cache
- Disk: ~1.2GB for Flan-T5-base model
- CPU: Benefits from multi-core for parallel processing
- Initial model download: ~10 minutes on broadband

## Error Handling

All methods return `ServiceResult<T>` with:
```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  details?: any;
}
```

Common error scenarios:
- Invalid HTML: Returns empty extraction
- Model loading failure: Falls back to simple extraction
- Validation failure: Returns partial data with warnings
- Network timeout: Uses cached results if available

## Migration Notes

See [Migration Guide](./migration-guide-flan-t5.md) for upgrading from LaMini-Flan-T5-248M.
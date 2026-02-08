# Story 5.3: Extract Companies from Gmail Data

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want companies to be automatically identified from email domains and signatures,
So that my contacts have proper company associations.

## Acceptance Criteria

1. **Given** contacts are discovered from Gmail **When** the AI processes email data **Then** company names are extracted from email domains (e.g., @acme.com → Acme) **And** company names are extracted from email signatures when available

2. **Given** a company is extracted **When** it matches an existing company in the Knowledge Graph **Then** the contact suggestion is pre-linked to the existing company

3. **Given** a company is extracted **When** it doesn't match any existing company **Then** a new company suggestion is created alongside the contact

4. **Given** common email providers (gmail.com, yahoo.com, etc.) **When** processing contacts **Then** no company is inferred from these domains

## Tasks / Subtasks

- [ ] Task 1: Create CompanyExtractionService (AC: #1, #4)
  - [ ] 1.1: Create `src/services/integrations/gmail/CompanyExtractionService.ts`
  - [ ] 1.2: Implement domain-to-company name extraction
  - [ ] 1.3: Create public email provider blocklist (gmail.com, yahoo.com, hotmail.com, etc.)
  - [ ] 1.4: Implement company name normalization (domain → proper case name)
  - [ ] 1.5: Handle edge cases (subdomains, country domains, etc.)

- [ ] Task 2: Integrate with AI entity extraction (AC: #1)
  - [ ] 2.1: Extend IntelligenceServiceFacade for company extraction
  - [ ] 2.2: Use existing Transformers.js pipeline for name normalization
  - [ ] 2.3: Implement confidence scoring for extracted companies
  - [ ] 2.4: Add company extraction to scan pipeline after contact discovery

- [ ] Task 3: Implement company matching with Knowledge Graph (AC: #2, #3)
  - [ ] 3.1: Create `matchCompanyInKG()` method using SearchServiceFacade
  - [ ] 3.2: Implement fuzzy matching for company names
  - [ ] 3.3: Check for existing company by normalized domain
  - [ ] 3.4: Return match confidence score for UI display

- [ ] Task 4: Create company suggestion handling (AC: #2, #3)
  - [ ] 4.1: Extend SuggestionService to support company suggestions
  - [ ] 4.2: Create linked suggestion pairs (contact + company together)
  - [ ] 4.3: Implement pre-linking for matched existing companies
  - [ ] 4.4: Store company domain for deduplication

- [ ] Task 5: Update scan results with company data (AC: #1, #2, #3)
  - [ ] 5.1: Add company field to DiscoveredContact type
  - [ ] 5.2: Update GmailScanSummary to show company statistics
  - [ ] 5.3: Display "Found X contacts from Y companies" in summary
  - [ ] 5.4: Group suggestions by company in Suggestions Inbox

- [ ] Task 6: Maintain public provider blocklist (AC: #4)
  - [ ] 6.1: Create `src/config/publicEmailProviders.ts` with comprehensive list
  - [ ] 6.2: Include major providers (gmail, yahoo, hotmail, outlook, icloud, etc.)
  - [ ] 6.3: Include regional providers (mail.ru, qq.com, 163.com, etc.)
  - [ ] 6.4: Make list extensible for user additions (future settings feature)

- [ ] Task 7: Test coverage
  - [ ] 7.1: Unit tests for CompanyExtractionService
  - [ ] 7.2: Unit tests for domain-to-company extraction
  - [ ] 7.3: Unit tests for public provider filtering
  - [ ] 7.4: Unit tests for company matching logic
  - [ ] 7.5: Integration test for end-to-end company extraction

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                      | Location                                       | Use Instead Of               |
| ------------------------- | ---------------------------------------------- | ---------------------------- |
| ServiceResult pattern     | `src/types/ServiceResult.ts`                   | Custom error handling        |
| IntelligenceServiceFacade | `src/services/kg/IntelligenceServiceFacade.ts` | New AI pipelines             |
| SearchServiceFacade       | `src/services/kg/SearchServiceFacade.ts`       | Custom search implementation |
| EntityService             | `src/services/kg/EntityServiceFacade.ts`       | Custom company storage       |
| SuggestionService         | Story 5.2 creates this                         | Custom suggestion handling   |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **Company Intelligence (FR11-FR16)**: Auto-extraction from email domains, classification
- **Entity Resolution**: >90% accuracy target (NFR-D)
- **AI Processing**: Use local Transformers.js for inference
- **Privacy First**: Only process email metadata, not body content

### Domain-to-Company Extraction

```typescript
// src/services/integrations/gmail/CompanyExtractionService.ts

interface CompanyExtraction {
  domain: string;
  company_name: string;
  confidence: number; // 0.0-1.0
  source: 'domain' | 'signature';
  matched_company_id?: string; // If matched to existing KG entity
}

// Domain parsing examples:
// john@acme.com → "Acme"
// jane@acme.co.uk → "Acme"
// bob@sales.acme.com → "Acme" (subdomain handling)
// alice@acme-corp.com → "Acme Corp" (hyphen handling)
```

### Public Email Provider Blocklist

```typescript
// src/config/publicEmailProviders.ts
export const PUBLIC_EMAIL_PROVIDERS = new Set([
  // Major providers
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'protonmail.com',
  'proton.me',
  // Regional providers
  'mail.ru',
  'yandex.ru',
  'yandex.com',
  'qq.com',
  '163.com',
  '126.com',
  'gmx.com',
  'gmx.net',
  // Temporary/disposable
  'mailinator.com',
  'guerrillamail.com',
  // Add more as needed...
]);

export function isPublicEmailProvider(domain: string): boolean {
  return PUBLIC_EMAIL_PROVIDERS.has(domain.toLowerCase());
}
```

### Company Name Normalization

```typescript
// Transform domain to readable company name
function domainToCompanyName(domain: string): string {
  // Remove TLD (.com, .co.uk, etc.)
  // Handle hyphens → spaces
  // Proper case conversion
  // Example: "acme-corp.com" → "Acme Corp"
}

// Known company mappings for accuracy
const KNOWN_COMPANIES: Record<string, string> = {
  'microsoft.com': 'Microsoft',
  'apple.com': 'Apple',
  'google.com': 'Google',
  'amazon.com': 'Amazon',
  'meta.com': 'Meta',
  'facebook.com': 'Meta', // Alias
  // Add more known mappings...
};
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend fields: `snake_case` (company_name, matched_company_id)
- Frontend props: `camelCase` (companyName, matchedCompanyId)
- Transform at IPC boundary

**AI Integration:**

- Use existing IntelligenceServiceFacade patterns
- Leverage Transformers.js for name normalization
- Add confidence scores (0.0-1.0) for all extractions

**Entity Resolution:**

- Use SearchServiceFacade for fuzzy company matching
- Normalize company names before comparison
- Return match confidence for user review

### Dependency on Previous Stories

- **Story 5.1**: Gmail OAuth must be working
- **Story 5.2**: GmailScanService must provide email domain data

### Files to Create

```
src/services/integrations/gmail/CompanyExtractionService.ts
src/services/integrations/gmail/CompanyExtractionService.types.ts
src/config/publicEmailProviders.ts
tests/unit/services/integrations/gmail/CompanyExtractionService.test.ts
tests/unit/config/publicEmailProviders.test.ts
```

### Files to Modify

```
src/services/integrations/gmail/GmailScanService.ts  # Integrate company extraction
src/services/kg/SuggestionService.ts                  # Add company suggestion support
src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx  # Show company stats
```

### Pre-mortem Risk Analysis

| Risk                                    | Severity | Mitigation                                          |
| --------------------------------------- | -------- | --------------------------------------------------- |
| Domain parsing edge cases               | Medium   | Comprehensive test suite, handle TLDs properly      |
| False positive company matches          | Medium   | Confidence thresholds, user review required         |
| Missing public provider in blocklist    | Low      | Make blocklist extensible, log unrecognized domains |
| Subdomains creating duplicate companies | Medium   | Normalize to base domain before extraction          |
| International domains (IDN)             | Low      | Use punycode decoding, test with common IDNs        |

### Known Edge Cases to Handle

1. **Subdomains**: `sales.acme.com` → `acme.com` → "Acme"
2. **Country TLDs**: `acme.co.uk` → "Acme" (not "Acme Co")
3. **Hyphens**: `acme-corp.com` → "Acme Corp"
4. **Numbers**: `24corp.com` → "24Corp"
5. **Abbreviations**: `ibm.com` → "IBM" (uppercase preservation)
6. **Acquisitions**: `facebook.com` and `meta.com` → same company

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Company Intelligence] - FR11-FR16
- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.3] - Acceptance criteria
- [Source: Story 5.2 (5-2-discover-contacts-from-gmail.md)] - Scan service dependency
- [Source: src/services/kg/IntelligenceServiceFacade.ts] - AI patterns to follow
- [Public Suffix List](https://publicsuffix.org/) - For proper TLD handling

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List

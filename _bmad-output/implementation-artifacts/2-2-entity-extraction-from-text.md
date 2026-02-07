# Story 2.2: Entity Extraction from Text

Status: ready-for-dev

## Story

As a user,
I want the system to extract contacts and companies from text,
So that I can automatically populate my Knowledge Graph from unstructured data.

## Acceptance Criteria

1. **Given** text containing names, companies, or email addresses **When** the AI extraction service processes the text **Then** structured entities are returned with extracted fields (name, company, email) **And** extraction runs entirely on-device using Flan-T5 model **And** no data is transmitted to external services

2. **Given** text with multiple entities **When** extraction completes **Then** each entity is returned as a separate suggestion **And** entities include confidence scores

3. **Given** the AI process is busy or unavailable **When** extraction is requested **Then** the request is queued (max 50 items) **And** the user sees a "Processing..." indicator

## Tasks / Subtasks

- [ ] Task 1: Enhance EntityExtractionService for on-device extraction (AC: #1)
  - [ ] 1.1: Review existing `EntityExtractionService.ts` implementation
  - [ ] 1.2: Ensure Flan-T5 model is used via TransformersProvider for text extraction
  - [ ] 1.3: Implement prompt template for entity extraction (name, company, email, title)
  - [ ] 1.4: Add structured output parsing from model response

- [ ] Task 2: Implement multi-entity extraction with confidence scoring (AC: #2)
  - [ ] 2.1: Parse model output to identify multiple entities
  - [ ] 2.2: Calculate confidence score based on extraction certainty
  - [ ] 2.3: Return ExtractedEntity[] with entityType, fields, and confidence
  - [ ] 2.4: Add deduplication of extracted entities within same text

- [ ] Task 3: Implement extraction request queue (AC: #3)
  - [ ] 3.1: Create ExtractionQueue class with max 50 items
  - [ ] 3.2: Implement FIFO processing with priority support
  - [ ] 3.3: Add queue status API (pending count, estimated wait time)
  - [ ] 3.4: Reject new requests when queue is full with appropriate error

- [ ] Task 4: Add processing status indicators (AC: #3)
  - [ ] 4.1: Create IPC channel `intelligence:extraction:status` for queue status
  - [ ] 4.2: Emit progress events via `intelligence:extraction:progress`
  - [ ] 4.3: Add frontend hook `useExtractionStatus` for UI consumption
  - [ ] 4.4: Implement "Processing..." indicator component

- [ ] Task 5: Ensure privacy compliance (AC: #1)
  - [ ] 5.1: Verify no network calls during extraction (network monitor in dev)
  - [ ] 5.2: Add audit log entry for extraction operations
  - [ ] 5.3: Document privacy guarantees in extraction flow
  - [ ] 5.4: Add integration test verifying offline extraction

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for prompt template and output parsing
  - [ ] 6.2: Unit tests for confidence score calculation
  - [ ] 6.3: Unit tests for ExtractionQueue behavior
  - [ ] 6.4: Integration tests for end-to-end extraction flow
  - [ ] 6.5: Test extraction with various text formats (email signatures, LinkedIn bios)

## Dev Notes

### CRITICAL: This is a BROWNFIELD project - DO NOT reinvent existing functionality

**Entity extraction infrastructure ALREADY EXISTS.** This story enhances the existing EntityExtractionService with queue management and better confidence scoring.

### Existing Components (ENHANCE, DO NOT RECREATE)

| Component                 | Location                                                  | Purpose                 |
| ------------------------- | --------------------------------------------------------- | ----------------------- |
| EntityExtractionService   | `src/services/kg/intelligence/EntityExtractionService.ts` | Core extraction logic   |
| TransformersProvider      | `src/services/ai/TransformersProvider.ts`                 | Flan-T5 model access    |
| AIProviderManager         | `src/services/ai/AIProviderManager.ts`                    | Provider orchestration  |
| IntelligenceServiceFacade | `src/services/kg/IntelligenceServiceFacade.ts`            | Extraction API facade   |
| intelligenceHandlers      | `src/electron/handlers/migrated/intelligenceHandlers.ts`  | IPC handlers for AI ops |

### Architecture Compliance

**Entity Extraction Pattern:**

```typescript
// EntityExtractionService.ts
interface ExtractionRequest {
  text: string;
  entityTypes: ('Contact' | 'Company')[];
  context?: string; // e.g., "email signature", "LinkedIn bio"
}

interface ExtractedEntity {
  entityType: 'Contact' | 'Company';
  fields: {
    first_name?: string;
    last_name?: string;
    email?: string;
    job_title?: string;
    company_name?: string;
    // ... other fields
  };
  confidence: number; // 0.0 - 1.0
  source_text: string; // The text fragment this was extracted from
}

// Prompt template for Flan-T5
const EXTRACTION_PROMPT = `
Extract contact and company information from the following text.
Return JSON with format: { "entities": [{ "type": "Contact"|"Company", "fields": {...}, "confidence": 0.0-1.0 }] }

Text: {input_text}

Extracted entities:
`;
```

**Queue Pattern:**

```typescript
class ExtractionQueue {
  private queue: ExtractionRequest[] = [];
  private readonly MAX_SIZE = 50;
  private processing = false;

  async enqueue(request: ExtractionRequest): Promise<string> {
    if (this.queue.length >= this.MAX_SIZE) {
      throw new QueueFullError('Extraction queue is full');
    }
    const requestId = crypto.randomUUID();
    this.queue.push({ ...request, requestId });
    this.processNext();
    return requestId;
  }

  getStatus(): QueueStatus {
    return {
      pending: this.queue.length,
      isProcessing: this.processing,
      estimatedWaitMs: this.queue.length * 2000, // ~2s per extraction
    };
  }
}
```

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (first_name, last_name, source_text)
- Frontend/React: `camelCase` (firstName, lastName, sourceText)
- Transformer layer converts at IPC boundary

### Technical Requirements

1. **Model Configuration**
   - Model: `Xenova/flan-t5-base` (580M params)
   - Max input length: 512 tokens
   - Inference timeout: 5s per extraction (NFR-P8)
   - Batch size: 1 (due to model size constraints)

2. **Confidence Score Calculation**
   - High (0.8-1.0): All required fields present, email valid format
   - Medium (0.5-0.79): Most fields present, some inferred
   - Low (0.0-0.49): Minimal fields, high uncertainty

3. **Performance Requirements (NFR-P)**
   - Entity extraction: <5s per batch (NFR-P8)
   - Queue status check: <10ms
   - Memory usage: <1.5GB during extraction

4. **Privacy Requirements (NFR-S)**
   - Zero network transmission during extraction
   - All processing on-device via TransformersProvider
   - Audit log entry for each extraction operation

### Testing Requirements

**Test Framework:** Vitest
**Coverage Target:** 80%+ for new code

**Required Tests:**

1. Unit: Prompt template generates valid format
2. Unit: Output parsing handles malformed JSON gracefully
3. Unit: Confidence score calculation is accurate
4. Unit: Queue respects max size and rejects overflow
5. Integration: End-to-end extraction from email signature text
6. Integration: Extraction works offline (mock network failure)

### Sample Test Data

```typescript
const testInputs = [
  // Email signature
  `Best regards,
  John Smith
  Senior Engineer at Acme Corp
  john.smith@acme.com`,

  // LinkedIn bio
  `Sarah Johnson | VP of Product at TechStartup Inc.
  Building the future of AI-powered analytics`,

  // Plain text mention
  `I met with the CEO of Innovate Labs, Michael Chen, yesterday.`,
];
```

### File Structure Requirements

```
src/
├── services/
│   └── kg/
│       └── intelligence/
│           ├── EntityExtractionService.ts  # MODIFY - Add queue, improve parsing
│           ├── ExtractionQueue.ts          # NEW - Request queue management
│           └── extraction/
│               ├── prompts.ts              # NEW - Prompt templates
│               └── parsers.ts              # NEW - Output parsing utilities
├── electron/
│   └── handlers/
│       └── migrated/
│           └── intelligenceHandlers.ts     # MODIFY - Add queue status channel
└── renderer/
    └── src/
        └── hooks/
            └── ai/
                └── useExtractionStatus.ts  # NEW - Queue status hook
tests/
├── unit/
│   └── services/
│       └── kg/
│           └── intelligence/
│               ├── EntityExtractionService.test.ts  # MODIFY
│               └── ExtractionQueue.test.ts          # NEW
└── integration/
    └── intelligence/
        └── entity-extraction.integration.test.ts    # NEW
```

### References

- [Source: CLAUDE.md#AI/LLM System] - Flan-T5-base model configuration
- [Source: Architecture.md] - AI entity extraction requirement (FR29)
- [Source: src/services/kg/intelligence/EntityExtractionService.ts] - Existing extraction
- [Source: src/services/ai/TransformersProvider.ts] - Model access layer

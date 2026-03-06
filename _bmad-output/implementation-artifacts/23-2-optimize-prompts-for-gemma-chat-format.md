# Story 23.2: Optimize Prompts for Gemma Chat Format

Status: ready-for-dev

## Story

As a **developer**,
I want to **optimize the extraction and dedup prompt templates for Gemma's instruction-following capabilities**,
so that **the model produces consistently correct JSON output and accurate reasoning**.

## Acceptance Criteria

1. **Header Comments** — Prompt file comments reference Gemma 3 1B IT (not Flan-T5)
2. **Truncation Limit** — `truncateText()` max length increased from 1500 to 8000 characters (leveraging Gemma's 32K context window vs flan-t5's 512 tokens)
3. **Entity Extraction Quality** — Processing "Sarah Chen, VP Engineering at TechCorp, sarah@techcorp.com" returns a valid JSON array with Contact (name, title, company, email) and Company (TechCorp) entities
4. **Dedup Reasoning Quality** — Comparing "John Smith, CEO at Acme Corp" vs "J. Smith, Chief Executive at Acme Corporation" correctly identifies them as likely duplicates with reasoning
5. **LinkedIn Bio Quality** — LinkedIn bio extraction returns structured JSON with name, title, company, skills
6. **Email Signature Quality** — Email signature extraction returns structured JSON with name, email, title, company

## Tasks / Subtasks

- [ ] **Task 1: Update prompt file metadata** (AC: #1, #2)
  - [ ] 1.1 Update header comments in `src/services/kg/intelligence/extraction/prompts.ts` from "Flan-T5" to "Gemma 3 1B IT"
  - [ ] 1.2 Update `truncateText()` max length from 1500 to 8000
  - [ ] 1.3 Update comment about token limit from "Flan-T5-base has 512 token limit" to "Gemma 3 1B IT has 32K token context"

- [ ] **Task 2: Benchmark entity extraction prompt** (AC: #3)
  - [ ] 2.1 Test `ENTITY_EXTRACTION_PROMPT` with email signature text containing contact + company
  - [ ] 2.2 Test with multi-person text (2+ contacts mentioned)
  - [ ] 2.3 Test with minimal text (just a name and email)
  - [ ] 2.4 Verify JSON output is parseable and contains expected fields

- [ ] **Task 3: Benchmark specialized prompts** (AC: #5, #6)
  - [ ] 3.1 Test `EMAIL_SIGNATURE_PROMPT` with 3 different signature formats
  - [ ] 3.2 Test `LINKEDIN_BIO_PROMPT` with 3 different bio styles
  - [ ] 3.3 Verify all outputs are valid JSON

- [ ] **Task 4: Benchmark dedup prompt** (AC: #4)
  - [ ] 4.1 Test dedup analysis with known duplicate pairs (name variations, title variations)
  - [ ] 4.2 Test with known non-duplicate pairs (different people, same company)
  - [ ] 4.3 Verify model produces YES/NO answer with reasoning

- [ ] **Task 5: Adjust prompts if needed** (AC: #3, #4, #5, #6)
  - [ ] 5.1 If any benchmark fails, adjust prompt wording for Gemma's chat-style instruction following
  - [ ] 5.2 Consider adding explicit JSON format examples in prompts if output is inconsistent
  - [ ] 5.3 Re-test adjusted prompts

## Dev Notes

### Existing Prompts (to modify)

File: `src/services/kg/intelligence/extraction/prompts.ts`

Three prompt templates:

- `ENTITY_EXTRACTION_PROMPT` — General entity extraction (main prompt used by EntityExtractionService)
- `EMAIL_SIGNATURE_PROMPT` — Email signature parsing
- `LINKEDIN_BIO_PROMPT` — LinkedIn bio extraction

Plus helper functions:

- `buildExtractionPrompt(text, context?)` — Selects template and replaces `{input_text}`
- `detectTextContext(text)` — Auto-detects context type
- `truncateText(text, maxLength=1500)` — Limits input length

### Prompt Quality from Benchmarks

Our benchmarking showed the prompts work well as-is with Gemma. The main changes are:

- Increase truncation limit (Gemma handles much longer input)
- Update documentation comments
- The prompt text itself produced correct JSON in testing — minor adjustments only if needed

### Context Window Comparison

| Model         | Context Window           | Recommended truncateText |
| ------------- | ------------------------ | ------------------------ |
| flan-t5-base  | 512 tokens (~1500 chars) | 1500                     |
| Gemma 3 1B IT | 32K tokens (~96K chars)  | 8000                     |

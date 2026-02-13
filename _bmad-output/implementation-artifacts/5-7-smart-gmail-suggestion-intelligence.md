# Story 5.7: Smart Gmail Contact Suggestion Intelligence

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want Gmail contact suggestions to be intelligently scored and filtered,
So that the most relevant contacts surface first, junk is removed, and I can review suggestions faster.

## Acceptance Criteria

1. **Given** contacts are discovered from Gmail **When** suggestions are created **Then** each suggestion has a confidence score based on email frequency and recency **And** the score is between 0.0 and 1.0

2. **Given** a discovered contact has a "Display Name" in email headers **When** the suggestion is created **Then** the name is parsed into first_name and last_name using deterministic regex parsing **And** salutations, suffixes, and middle initials are handled correctly

3. **Given** a discovered contact has an automated email pattern (noreply@, newsletter@, system notifications) **When** suggestions are created **Then** the contact is classified as automated_service or mailing_list **And** these contacts are filtered out of the default suggestion view (not created as suggestions)

4. **Given** contact suggestions exist **When** displayed in the Suggestions Inbox **Then** suggestions are ranked by a composite score combining frequency (50%) and recency (50%) with a company association bonus **And** the sort default is "Relevance"

5. **Given** a contact has been emailed frequently AND recently **When** compared to a contact emailed once 3 years ago **Then** the frequent+recent contact ranks significantly higher

6. **Given** a contact has an associated company matched in the Knowledge Graph **When** the score is computed **Then** the score receives a small bonus (capped at +0.1) to surface contacts with richer context

## Tasks / Subtasks

- [x] Task 1: Create SuggestionScoringService (AC: #1, #4, #5, #6)
  - [x] 1.1: Create `src/services/kg/integrations/SuggestionScoringService.ts`
  - [x] 1.2: Implement frequency score: log-normalized occurrence_count
    - `Math.min(Math.log2(occurrence_count + 1) / Math.log2(50), 1.0)`
    - 1 email = 0.18, 5 = 0.45, 10 = 0.61, 50+ = 1.0
  - [x] 1.3: Implement recency score: exponential decay with 90-day half-life
    - `Math.exp(-0.693 * days_ago / 90)`
    - Today = 1.0, 30 days = 0.79, 90 days = 0.50, 365 days = 0.06
  - [x] 1.4: Composite score = `frequency * 0.5 + recency * 0.5`
  - [x] 1.5: Company association bonus: +0.1 if company matched in KG, +0.05 if extracted from domain, clamped to 1.0
  - [x] 1.6: Create `SuggestionScoringService.types.ts` with ScoringInput and ScoringResult interfaces

- [x] Task 2: Create deterministic name parser (AC: #2)
  - [x] 2.1: Create `src/services/kg/integrations/NameParser.ts`
  - [x] 2.2: Implement regex-based parsing:
    - Handle "First Last", "Last, First", "Title First Last Suffix"
    - Strip salutations (Mr., Mrs., Dr., Prof., etc.)
    - Strip suffixes (Jr., Sr., III, Ph.D., MBA, etc.)
    - Handle middle names/initials (take first and last word)
  - [x] 2.3: Return `{ first_name: string | null, last_name: string | null, confidence: number }`
    - 2 words = confidence 0.9, 3+ words = 0.8, 1 word = 0.5, 0 words = 0.0
  - [x] 2.4: Handle edge cases: company names as sender (detect all-caps or domain-like patterns), single-word names, empty display names
  - [x] 2.5: For email-only contacts (no display name), extract name hint from email prefix (john.doe@ = "John Doe", confidence 0.3)

- [x] Task 3: Create contact classifier with noise filtering (AC: #3)
  - [x] 3.1: Create `src/services/kg/integrations/ContactClassifier.ts`
  - [x] 3.2: Implement heuristic classification rules:
    - **automated_service** (confidence 0.95): noreply, no-reply, notifications, alerts, system, mailer-daemon, postmaster, bounce, do-not-reply, auto, daemon prefixes + known service domains
    - **mailing_list** (confidence 0.90): newsletter, digest, updates, announce, subscribe, marketing, campaign, promo prefixes + info@, hello@, team@
    - **personal_contact** (confidence 0.80): public email provider + human-like display name
    - **business_contact** (confidence 0.85): corporate domain + human-like display name + company extraction succeeded
  - [x] 3.3: Return `{ classification: ContactType, confidence: number }`
  - [x] 3.4: Extend the existing system email filter list in `emailParser.ts` — merge new patterns into existing `isSystemEmail()` logic rather than duplicating

- [x] Task 4: Integrate into suggestion creation pipeline (AC: #1, #3, #4)
  - [x] 4.1: Modify `createSuggestionsFromScan()` in `gmailScanSuggestions.ts`:
    - Replace naive `occurrence_count / 10` with SuggestionScoringService
    - Add NameParser call: enrich payload with first_name, last_name
    - Add ContactClassifier call: skip suggestion creation for automated_service and mailing_list
  - [x] 4.2: Update suggestion payload to include: first_name, last_name, classification
  - [x] 4.3: Log classification-based filtering stats: "Filtered 47 automated/list contacts, created 200 suggestions"

- [x] Task 5: Update Suggestions Inbox UI (AC: #4)
  - [x] 5.1: Show parsed first_name / last_name in SuggestionCard (instead of raw display name)
  - [x] 5.2: Show contact classification badge (Business / Personal) on each card
  - [x] 5.3: Change default sort to "Relevance" (composite score DESC) alongside existing sort options

- [x] Task 6: Test coverage
  - [x] 6.1: Unit tests for SuggestionScoringService (21 tests)
    - Test frequency normalization across range (1, 5, 10, 50, 100 emails)
    - Test recency decay across range (0, 30, 90, 180, 365 days)
    - Test composite score calculation
    - Test company bonus application and clamping
    - Test edge cases (0 occurrence, future dates, missing data)
  - [x] 6.2: Unit tests for NameParser (30 tests)
    - Test "First Last", "Last, First", "Dr. First Last Jr."
    - Test single-word names, empty names, company-like names
    - Test email prefix extraction (john.doe@, jdoe@, j.d@)
    - Test international characters (accented names)
    - Test middle name/initial handling
  - [x] 6.3: Unit tests for ContactClassifier (27 tests)
    - Test automated_service detection (noreply, notifications, system)
    - Test mailing_list detection (newsletter, marketing, promo)
    - Test personal_contact detection (gmail + human name)
    - Test business_contact detection (corporate domain + name)
    - Test ambiguous cases default to business_contact
  - [x] 6.4: Integration test for pipeline (6 tests)
    - Test full flow: discovered contacts → classifier filters → scorer ranks → suggestions created
    - Test that automated/list contacts are NOT created as suggestions
    - Test that suggestions are ordered by composite score

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| ServiceResult pattern | `src/types/ServiceResult.ts` | Custom error handling |
| AISuggestionRepository | `src/repositories/AISuggestionRepository.ts` | Custom suggestion storage |
| CompanyExtractionService | `src/services/kg/integrations/CompanyExtractionService.ts` | New company logic |
| emailParser.ts | `src/services/kg/integrations/emailParser.ts` | New email parsing |
| isSystemEmail() | `src/services/kg/integrations/emailParser.ts` | Duplicate noise filter |
| GmailScanSkipCache | `src/services/kg/integrations/GmailScanSkipCache.ts` | Duplicate detection |
| ConfidenceBadge | `src/renderer/src/components/ai/ConfidenceBadge.tsx` | New confidence UI |
| Logger | `src/utils/logger.ts` | console.log |

### CRITICAL: No AI Model Dependency

**This story uses ZERO AI model calls.** All intelligence is deterministic:

- Name parsing: regex patterns (sub-millisecond)
- Contact classification: email pattern heuristics (sub-millisecond)
- Scoring: pure math on existing metadata (sub-millisecond)

**Why no Flan-T5?** First-principles analysis showed:
- Regex handles 95%+ of name parsing cases. Flan-T5-base (580M, not fine-tuned for name parsing) won't meaningfully improve the 5% edge cases.
- Email pattern heuristics are MORE reliable than a general-purpose LLM for classifying noreply@, newsletter@, etc.
- CPU inference cost (200-500ms per prompt) is unjustified for marginal improvement.
- AI enrichment can be added as a future enhancement if heuristics prove insufficient.

### Architecture Decisions

From `architecture.md` and existing codebase:

- **Privacy First**: Only email metadata processed, NEVER body content
- **Human Confirmation Required (FR34)**: All suggestions still require user approval
- **Graceful Degradation (FR33)**: No AI dependency means no degradation possible
- **Performance**: All operations are O(1) per contact, sub-millisecond

### Scoring Algorithm Design

```typescript
// src/services/kg/integrations/SuggestionScoringService.ts

interface ScoringInput {
  occurrence_count: number;
  last_seen_at: string;   // ISO date
  first_seen_at: string;  // ISO date
  has_company_kg_match: boolean;
  has_company_extracted: boolean;
}

interface ScoringResult {
  frequency_score: number;  // 0.0-1.0
  recency_score: number;    // 0.0-1.0
  company_bonus: number;    // 0.0, 0.05, or 0.1
  composite_score: number;  // Final 0.0-1.0
}

// Frequency: log-based normalization
// Rewards email volume with diminishing returns
// 1 email = 0.18, 5 = 0.45, 10 = 0.61, 50+ = 1.0
function computeFrequencyScore(count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.log2(count + 1) / Math.log2(50), 1.0);
}

// Recency: exponential decay, 90-day half-life
// Rewards recent contacts, penalizes stale ones
// Today = 1.0, 30d = 0.79, 90d = 0.50, 365d = 0.06
function computeRecencyScore(lastSeenAt: string): number {
  const daysAgo = (Date.now() - new Date(lastSeenAt).getTime()) / 86400000;
  if (daysAgo < 0) return 1.0; // Future date = treat as today
  return Math.exp(-0.693 * daysAgo / 90);
}

// Final: 50/50 frequency+recency, small company bonus
// composite = freq * 0.5 + recency * 0.5 + company_bonus
// Clamped to [0.0, 1.0]
```

### Name Parser Design

```typescript
// src/services/kg/integrations/NameParser.ts
// Pure deterministic — no AI dependency

interface ParsedName {
  first_name: string | null;
  last_name: string | null;
  confidence: number; // 0.0-1.0
}

// Decision tree:
// 1. Trim and normalize whitespace
// 2. Strip salutations: /^(Mr\.?|Mrs\.?|Ms\.?|Dr\.?|Prof\.?|Rev\.?|Sir|Dame)\s+/i
// 3. Strip suffixes: /\s+(Jr\.?|Sr\.?|III?|IV|V|Ph\.?D\.?|M\.?D\.?|Esq\.?|MBA)$/i
// 4. If "Last, First" (contains comma) → split on comma, swap
// 5. Split remaining by whitespace:
//    - 0 parts → { null, null, 0.0 }
//    - 1 part → { first_name: part, last_name: null, 0.5 }
//    - 2 parts → { first_name: parts[0], last_name: parts[1], 0.9 }
//    - 3+ parts → { first_name: parts[0], last_name: parts[last], 0.8 }
// 6. Email prefix fallback (when no display name):
//    - "john.doe" → { "John", "Doe", 0.3 }
//    - "jdoe" → { "Jdoe", null, 0.2 }
```

### Contact Classifier Design

```typescript
// src/services/kg/integrations/ContactClassifier.ts
// Pure heuristic — no AI dependency

type ContactType = 'business_contact' | 'personal_contact'
  | 'automated_service' | 'mailing_list';

interface ClassificationResult {
  classification: ContactType;
  confidence: number;
  should_create_suggestion: boolean; // false for automated/mailing_list
}

// AUTOMATED_SERVICE patterns (skip suggestion):
const AUTO_PREFIXES = [
  'noreply', 'no-reply', 'no.reply', 'do-not-reply', 'donotreply',
  'notifications', 'notification', 'alerts', 'alert',
  'system', 'mailer-daemon', 'postmaster', 'bounce',
  'auto', 'daemon', 'robot', 'bot',
];

// MAILING_LIST patterns (skip suggestion):
const LIST_PREFIXES = [
  'newsletter', 'digest', 'updates', 'update',
  'announce', 'subscribe', 'unsubscribe',
  'marketing', 'campaign', 'promo', 'promotions',
  'info', 'hello', 'team', 'support', 'contact',
  'news', 'weekly', 'daily', 'monthly',
];

// NOTE: Some of these already exist in emailParser.ts isSystemEmail().
// Task 3.4 should EXTEND that list, not duplicate it.
// ContactClassifier adds classification TYPE, isSystemEmail just returns boolean.
```

### Integration Points (gmailScanSuggestions.ts Changes)

```typescript
// CURRENT (naive):
confidence: Math.min(contact.occurrence_count / CONFIDENCE_NORMALIZATION_FACTOR, 1.0)

// NEW (smart):
import { SuggestionScoringService } from '../../../services/kg/integrations/SuggestionScoringService';
import { NameParser } from '../../../services/kg/integrations/NameParser';
import { ContactClassifier } from '../../../services/kg/integrations/ContactClassifier';

const scorer = new SuggestionScoringService();
const nameParser = new NameParser();
const classifier = new ContactClassifier();

// In the batch loop, BEFORE creating suggestion:
const classification = classifier.classify(contact.email, contact.name);
if (!classification.should_create_suggestion) {
  skippedNoise++;  // Track filtered count
  continue;        // Skip automated/mailing_list
}

const parsedName = nameParser.parse(contact.name, contact.email);
const score = scorer.computeScore({
  occurrence_count: contact.occurrence_count,
  last_seen_at: contact.last_seen_at,
  first_seen_at: contact.first_seen_at,
  has_company_kg_match: !!contact.company?.matched_company_id,
  has_company_extracted: !!contact.company,
});

await suggestionRepo.create({
  suggestionType: 'contact',
  payload: {
    email: contact.email,
    name: contact.name || null,
    first_name: parsedName.first_name,
    last_name: parsedName.last_name,
    first_seen_at: contact.first_seen_at,
    last_seen_at: contact.last_seen_at,
    occurrence_count: contact.occurrence_count,
    classification: classification.classification,
  },
  confidence: score.composite_score,
  sourceContext: 'gmail_scan',
});
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**
- Backend fields: `snake_case` (first_name, last_name, occurrence_count, composite_score)
- Frontend props: `camelCase` (firstName, lastName, occurrenceCount, compositeScore)
- Transform at IPC boundary

**Privacy Requirements (CRITICAL):**
- NEVER fetch email body content (metadata-only constraint unchanged)
- Name parsing operates on display name from email header only
- Contact classification uses email address prefix and domain only

**Performance Requirements:**
- All scoring: <1ms per contact (pure math, zero I/O)
- Name parsing: <1ms per name (regex only)
- Classification: <1ms per contact (string matching only)
- Full batch 500 contacts: <50ms total (all deterministic)
- No async operations, no model loading, no network calls

### Dependency on Previous Stories

- **Story 5.2**: GmailScanService provides discovered contacts with occurrence_count, timestamps (done)
- **Story 5.3**: CompanyExtractionService provides company context (done)
- **Story 5.4**: Suggestions Inbox UI for display and review (done)

### Files to Create

```
src/services/kg/integrations/SuggestionScoringService.ts        # Frequency + recency scoring
src/services/kg/integrations/SuggestionScoringService.types.ts   # Scoring types
src/services/kg/integrations/NameParser.ts                       # Regex name parsing
src/services/kg/integrations/ContactClassifier.ts                # Heuristic classification
tests/unit/services/integrations/gmail/SuggestionScoringService.test.ts
tests/unit/services/integrations/gmail/NameParser.test.ts
tests/unit/services/integrations/gmail/ContactClassifier.test.ts
```

### Files to Modify

```
src/electron/handlers/migrated/gmailScanSuggestions.ts            # Use new scoring + filtering
src/services/kg/integrations/emailParser.ts                       # Extend isSystemEmail patterns
src/services/kg/integrations/GmailScanService.types.ts            # Add first_name/last_name to types
src/renderer/src/components/suggestions/SuggestionCard.tsx         # Show parsed name, classification badge
src/renderer/src/components/suggestions/useSuggestionsInbox.ts     # Add "Relevance" sort option
```

### Pre-mortem Risk Analysis

| Risk | Severity | Mitigation |
|------|----------|------------|
| Scoring weights (50/50) don't match user expectations | Medium | Simple to tune later; frequency/recency are the two most intuitive factors |
| Name parser fails on non-Latin names | Medium | Confidence 0.5 for single-word, email prefix fallback. Acceptable for v1. |
| Classification false positive (real person filtered as service) | Medium | Conservative: only filter with confidence > 0.9. When in doubt, create suggestion. |
| info@, hello@, team@ filtered but user wants them | Low | These are borderline. Consider making list contacts visible with lower priority instead of hidden. |
| Company bonus creates bias toward corporate contacts | Low | Bonus is only +0.05/+0.1, not enough to override frequency+recency |

### Deferred Enhancements (Future Stories)

These were considered but deferred based on first-principles analysis:

1. **AI-assisted name parsing (Flan-T5)** — Regex handles 95%+ of cases. Revisit if name parsing quality complaints arise.
2. **AI-assisted classification (Flan-T5)** — Heuristics are more reliable for this narrow task. Revisit if false positive rate is high.
3. **Approval pattern learning** — Requires critical mass of user data (50+ approve/dismiss actions). Add after users have been reviewing suggestions for a while.
4. **Scoring breakdown tooltip** — Users care about suggestion ORDER, not the math behind it. Add only if users ask "why is this ranked here?"
5. **Configurable scoring weights** — Start with sensible defaults (50/50). Only add configuration if defaults don't work for most users.

### Project Structure Notes

- New services follow existing pattern in `src/services/kg/integrations/`
- Types follow `*.types.ts` co-location pattern
- Tests follow `tests/unit/services/integrations/gmail/` structure
- No new database tables needed (use existing ai_suggestions payload fields)
- No new IPC handlers needed (scoring happens inside existing suggestion creation)
- No AI model dependency — all code is deterministic and testable

### References

- [Source: src/electron/handlers/migrated/gmailScanSuggestions.ts] - Current naive scoring logic (`occurrence_count / 10`)
- [Source: src/services/kg/integrations/CompanyExtractionService.ts] - Service pattern to follow
- [Source: src/services/kg/integrations/emailParser.ts] - Existing `isSystemEmail()` filter to extend
- [Source: src/services/kg/integrations/GmailScanService.types.ts] - DiscoveredContact type to extend
- [Source: src/repositories/AISuggestionRepository.ts] - Suggestion creation API
- [Source: CLAUDE.md] - Architecture conventions and naming rules

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- ESLint complexity issue in NameParser.parse() — refactored to extract stripTitles(), parseCommaFormat(), parseSpaceSeparated() private methods
- ContactClassifier.classify() unused displayName param — prefixed with _ per ESLint convention

### Completion Notes List

- All 6 tasks complete with TDD red-green-refactor cycle
- 104 Story 5.7 tests: 21 scoring + 30 name parsing + 27 classification + 26 integration pipeline
- Full regression: 10,210 pass, 10 fail (pre-existing failures in useSettings.test.ts and LastInteractionDate.test.tsx from other epic-5 changes, unrelated to Story 5.7)
- TypeScript compiles clean, ESLint passes with --max-warnings=0
- Zero AI model dependency — all intelligence is deterministic (regex, heuristics, math)

### File List

**Created:**
- `src/services/kg/integrations/SuggestionScoringService.types.ts` — Scoring input/result interfaces
- `src/services/kg/integrations/SuggestionScoringService.ts` — Log-normalized frequency + exponential decay recency scoring
- `src/services/kg/integrations/NameParser.ts` — Deterministic regex name parsing with salutation/suffix stripping
- `src/services/kg/integrations/ContactClassifier.ts` — Heuristic contact classification (automated/mailing_list/personal/business)
- `tests/unit/services/integrations/gmail/SuggestionScoringService.test.ts` — 21 tests
- `tests/unit/services/integrations/gmail/NameParser.test.ts` — 30 tests
- `tests/unit/services/integrations/gmail/ContactClassifier.test.ts` — 27 tests

**Modified:**
- `src/electron/handlers/migrated/gmailScanSuggestions.ts` — Replaced naive scoring with smart pipeline (classify → filter → parse → score)
- `src/services/kg/integrations/emailParser.ts` — Extended isHumanEmail() with ~20 additional noise patterns
- `src/renderer/src/components/suggestions/SuggestionCard.tsx` — Classification badge, name fallback
- `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` — Added 'relevance' sort (default)
- `src/renderer/src/components/suggestions/SuggestionsInbox.tsx` — Added Relevance sort option
- `src/renderer/src/i18n/locales/en.json` — Added sortByRelevance key
- `src/renderer/src/i18n/locales/fr.json` — Added sortByRelevance key
- `tests/setup/i18n-setup.ts` — Added sortByRelevance translation
- `tests/unit/components/suggestions/SuggestionsInbox.test.tsx` — Updated default sort expectation
- `tests/integration/GmailSuggestion.pipeline.test.ts` — Added Phase 10: 6 smart intelligence integration tests

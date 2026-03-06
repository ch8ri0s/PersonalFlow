# Story 23.4: Update Tests and Verify End-to-End

Status: ready-for-dev

## Story

As a **developer**,
I want **all unit tests updated for the new model and pipeline type, and end-to-end AI quality verified**,
so that **the test suite passes and the AI accuracy targets from the PRD are met**.

## Acceptance Criteria

1. **TransformersService Tests** — Mocks use `text-generation` pipeline type with chat completion response format; all tests pass
2. **AI Worker Tests** — Mocks use `text-generation` pipeline type; all tests pass
3. **Full Suite Passes** — `npm run test:unit` passes with zero failures
4. **TypeScript Clean** — `npm run typecheck` passes
5. **Lint Clean** — `npm run lint` passes
6. **Entity Extraction Quality** — Manual benchmark shows >90% accuracy (NFR-D8)
7. **Dedup Detection Quality** — Manual benchmark shows >85% precision (NFR-D9)
8. **Performance** — Inference time <5s per batch on development hardware (NFR-P8)

## Tasks / Subtasks

- [ ] **Task 1: Update TransformersService test mocks** (AC: #1)
  - [ ] 1.1 Update `tests/unit/services/kg/TransformersService.test.ts` — change mock pipeline type from `text2text-generation` to `text-generation` (~line 48)
  - [ ] 1.2 Update model name reference from `Xenova/flan-t5-base` to `onnx-community/gemma-3-1b-it-ONNX` (~line 62)
  - [ ] 1.3 Update mock output format to match chat completion response structure (array of messages instead of plain string)
  - [ ] 1.4 Run TransformersService tests and verify all pass

- [ ] **Task 2: Update AI worker test mocks** (AC: #2)
  - [ ] 2.1 Update `tests/unit/services/ai/ai-worker.test.ts` — change mock pipeline type from `text2text-generation` to `text-generation` (~line 19)
  - [ ] 2.2 Update mock output format to match chat completion response
  - [ ] 2.3 Run AI worker tests and verify all pass

- [ ] **Task 3: Full suite verification** (AC: #3, #4, #5)
  - [ ] 3.1 Run `npm run typecheck` — fix any type errors
  - [ ] 3.2 Run `npm run lint` — fix any lint errors
  - [ ] 3.3 Run `npm run test:unit` — fix any test failures
  - [ ] 3.4 Ensure zero regressions in unrelated tests

- [ ] **Task 4: Manual quality benchmarks** (AC: #6, #7, #8)
  - [ ] 4.1 Run entity extraction benchmark with 5+ representative CRM texts (email signatures, LinkedIn bios, meeting notes)
  - [ ] 4.2 Score extraction accuracy: count correct entities / total expected entities
  - [ ] 4.3 Run dedup benchmark with 5+ pairs (mix of true duplicates and non-duplicates)
  - [ ] 4.4 Score dedup precision: correct answers / total pairs
  - [ ] 4.5 Measure inference time per operation
  - [ ] 4.6 Document results

## Dev Notes

### Test Mock Format Change

**Current mock (flan-t5 seq2seq):**

```typescript
vi.mock('@huggingface/transformers', () => ({
  pipeline: vi
    .fn()
    .mockResolvedValue(vi.fn().mockResolvedValue([{ generated_text: '[]' }])),
}));
```

**New mock (Gemma chat):**

```typescript
vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn().mockResolvedValue(
    vi.fn().mockResolvedValue([
      {
        generated_text: [
          { role: 'user', content: 'prompt' },
          { role: 'assistant', content: '[]' },
        ],
      },
    ])
  ),
}));
```

The key difference is that `generated_text` changes from a string to an array of chat messages. The actual content is in the last message's `content` field.

### Files to Modify

| File                                                 | Change                                   |
| ---------------------------------------------------- | ---------------------------------------- |
| `tests/unit/services/kg/TransformersService.test.ts` | Pipeline type, model name, output format |
| `tests/unit/services/ai/ai-worker.test.ts`           | Pipeline type, output format             |

### NFR Targets

| NFR    | Target                             | Measurement                                               |
| ------ | ---------------------------------- | --------------------------------------------------------- |
| NFR-D8 | Entity extraction accuracy >90%    | Correct entities / expected entities across benchmark set |
| NFR-D9 | Duplicate detection precision >85% | Correct duplicate answers / total pairs                   |
| NFR-P8 | AI entity extraction <5s per batch | Wall-clock time for extraction on dev machine             |

### Benchmark Test Cases

**Entity Extraction:**

1. Email signature: "Sarah Chen, VP Engineering at TechCorp, sarah@techcorp.com, +1-555-0123"
2. LinkedIn bio: "John Doe | Senior Product Manager at Google | Building ML-powered products"
3. Meeting intro: "Met Bob Lee from Microsoft at the AI conference. He's their Head of Research."
4. Multi-entity: "The meeting included Alice (CTO, StartupCo) and Bob (VP Sales, BigCorp)"
5. Minimal: "Contact: jane@example.com"

**Dedup Pairs:**

1. TRUE: "John Smith, CEO at Acme Corp" vs "J. Smith, Chief Executive at Acme Corporation"
2. TRUE: "Sarah Chen, sarah.chen@techcorp.com" vs "Sarah Chen, VP Engineering, TechCorp"
3. FALSE: "John Smith at Acme" vs "John Smith at Google"
4. TRUE: "Bob Lee, bob@microsoft.com" vs "Robert Lee, Microsoft Research"
5. FALSE: "Alice Johnson, CTO" vs "Alice Williams, CTO"

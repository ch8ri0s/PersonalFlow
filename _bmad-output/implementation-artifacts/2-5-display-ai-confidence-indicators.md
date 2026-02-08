# Story 2.5: Display AI Confidence Indicators

Status: done

## Story

As a user,
I want to see confidence levels for AI-generated suggestions,
So that I can make informed decisions about accepting them.

## Acceptance Criteria

1. **Given** the AI generates a suggestion (entity extraction, duplicate match) **When** the suggestion is displayed to the user **Then** a confidence indicator is shown (High/Medium/Low or percentage) **And** the indicator uses appropriate visual styling (green/yellow/red)

2. **Given** a suggestion has low confidence (< 60%) **When** displaying the suggestion **Then** the UI emphasizes that review is recommended **And** the suggestion is visually distinguished from high-confidence items

3. **Given** multiple suggestions are displayed **When** the user views the list **Then** suggestions are sorted by confidence (highest first) by default

## Tasks / Subtasks

- [x] Task 1: Define confidence indicator design system (AC: #1)
  - [x] 1.1: Create ConfidenceLevel type ('high' | 'medium' | 'low' | number)
  - [x] 1.2: Define color palette (green: high, yellow: medium, red: low)
  - [x] 1.3: Create ConfidenceBadge component with shadcn/ui styling
  - [x] 1.4: Add accessibility (ARIA labels, color-blind safe patterns)

- [x] Task 2: Implement confidence thresholds and mapping (AC: #1, #2)
  - [x] 2.1: Define threshold constants (HIGH >= 0.8, MEDIUM >= 0.6, LOW < 0.6)
  - [x] 2.2: Create confidenceToLevel utility function
  - [x] 2.3: Create confidenceToLabel utility (percentage → human-readable)
  - [x] 2.4: Ensure thresholds are configurable via settings

- [x] Task 3: Create visual distinction for low confidence (AC: #2)
  - [x] 3.1: Add "Review recommended" badge/label for low confidence
  - [x] 3.2: Add subtle border/background styling for low confidence items
  - [x] 3.3: Add tooltip explaining why review is recommended
  - [x] 3.4: Ensure keyboard accessible for tooltip

- [x] Task 4: Implement sorting by confidence (AC: #3)
  - [x] 4.1: Add sortByConfidence utility function
  - [x] 4.2: Apply default sort to suggestion lists
  - [x] 4.3: Add sort toggle for user preference (confidence/date/type)
  - [x] 4.4: Persist sort preference in local settings

- [x] Task 5: Integrate confidence indicators into existing UI (AC: #1, #2, #3)
  - [x] 5.1: Add ConfidenceBadge to entity extraction results
  - [x] 5.2: Add ConfidenceBadge to duplicate detection results
  - [x] 5.3: Add confidence sorting to Suggestions Inbox (if exists)
  - [x] 5.4: Ensure consistent styling across all AI suggestion UIs

- [x] Task 6: Test coverage
  - [x] 6.1: Unit tests for confidence threshold mapping
  - [x] 6.2: Unit tests for sorting utility
  - [x] 6.3: Component tests for ConfidenceBadge accessibility
  - [x] 6.4: Visual regression tests for color styling
  - [x] 6.5: Integration tests for sorted suggestion lists

## Dev Notes

### CRITICAL: This is a BROWNFIELD project - Check for existing confidence display components

Review existing UI for any confidence-related components before creating new ones. The AI suggestions flow may already have partial implementations.

### Existing Components (CHECK BEFORE CREATING)

| Component              | Location                                              | Purpose                         |
| ---------------------- | ----------------------------------------------------- | ------------------------------- |
| AIAssistantPanel       | `src/renderer/src/components/AIAssistant/`            | AI interaction UI               |
| AIProcessingDashboard  | `src/renderer/src/components/AIAssistant/components/` | AI status display               |
| Badge (shadcn)         | `src/renderer/src/components/ui/badge.tsx`            | Base badge component            |
| DuplicationGroup types | `src/services/kg/IntelligenceService.types.ts`        | Duplicate match with confidence |

### Architecture Compliance

**Confidence Types:**

```typescript
// types/ai-confidence.ts
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ConfidenceThresholds {
  high: number; // >= 0.8
  medium: number; // >= 0.6
  low: number; // < 0.6
}

export const DEFAULT_THRESHOLDS: ConfidenceThresholds = {
  high: 0.8,
  medium: 0.6,
  low: 0.0,
};

export function confidenceToLevel(
  score: number,
  thresholds = DEFAULT_THRESHOLDS
): ConfidenceLevel {
  if (score >= thresholds.high) return 'high';
  if (score >= thresholds.medium) return 'medium';
  return 'low';
}

export function confidenceToPercentage(score: number): string {
  return `${Math.round(score * 100)}%`;
}
```

**ConfidenceBadge Component:**

```tsx
// components/ai/ConfidenceBadge.tsx
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface ConfidenceBadgeProps {
  confidence: number;
  showPercentage?: boolean;
  className?: string;
}

const levelStyles = {
  high: 'bg-green-100 text-green-800 border-green-200',
  medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  low: 'bg-red-100 text-red-800 border-red-200',
};

export function ConfidenceBadge({
  confidence,
  showPercentage = false,
  className,
}: ConfidenceBadgeProps) {
  const level = confidenceToLevel(confidence);
  const label = showPercentage
    ? confidenceToPercentage(confidence)
    : level.charAt(0).toUpperCase() + level.slice(1);

  return (
    <Badge
      variant="outline"
      className={cn(levelStyles[level], className)}
      aria-label={`Confidence: ${confidenceToPercentage(confidence)}`}
    >
      {label}
      {level === 'low' && <span className="ml-1 text-xs">• Review</span>}
    </Badge>
  );
}
```

**Sorting Utility:**

```typescript
// utils/ai-sorting.ts
interface WithConfidence {
  confidence: number;
}

export function sortByConfidence<T extends WithConfidence>(
  items: T[],
  direction: 'asc' | 'desc' = 'desc'
): T[] {
  return [...items].sort((a, b) =>
    direction === 'desc'
      ? b.confidence - a.confidence
      : a.confidence - b.confidence
  );
}
```

**Naming Conventions (CRITICAL):**

- Frontend/React: `camelCase` (confidenceLevel, showPercentage)
- CSS classes: kebab-case via Tailwind
- Component names: PascalCase (ConfidenceBadge)

### Technical Requirements

1. **Accessibility (NFR-A)**
   - ARIA labels for screen readers
   - Color not sole indicator (add text/icon)
   - Sufficient color contrast (WCAG AA)
   - Keyboard accessible tooltips

2. **Color System**
   - High (green): `green-100/800` for light mode, `green-900/200` for dark
   - Medium (yellow): `yellow-100/800` for light mode, `yellow-900/200` for dark
   - Low (red): `red-100/800` for light mode, `red-900/200` for dark
   - Must support dark mode (CSS variables)

3. **Performance Requirements**
   - Badge rendering: <5ms
   - Sorting 100 items: <10ms
   - No layout shift on load

4. **Design System Compliance**
   - Use shadcn/ui Badge as base
   - Use Tailwind CSS v4 for styling
   - Use cva (class-variance-authority) for variants
   - Follow existing component patterns

### Testing Requirements

**Test Framework:** Vitest + Testing Library
**Coverage Target:** 80%+ for new code

**Required Tests:**

1. Unit: confidenceToLevel returns correct level for all ranges
2. Unit: sortByConfidence sorts correctly in both directions
3. Component: ConfidenceBadge renders correct level styling
4. Component: ConfidenceBadge has correct ARIA labels
5. Component: Low confidence shows "Review" indicator
6. Accessibility: jest-axe passes for ConfidenceBadge
7. Visual: Snapshot tests for all confidence levels

### File Structure Requirements

```
src/
└── renderer/
    └── src/
        ├── components/
        │   └── ai/
        │       ├── ConfidenceBadge.tsx       # NEW - Main badge component
        │       ├── ConfidenceBadge.test.tsx  # NEW - Component tests
        │       └── index.ts                   # NEW - Exports
        ├── utils/
        │   └── ai/
        │       ├── confidence.ts             # NEW - Threshold utilities
        │       ├── confidence.test.ts        # NEW - Utility tests
        │       └── sorting.ts                # NEW - Sort utilities
        └── types/
            └── ai-confidence.ts              # NEW - Type definitions
tests/
├── unit/
│   └── renderer/
│       └── utils/
│           └── ai/
│               ├── confidence.test.ts        # NEW
│               └── sorting.test.ts           # NEW
└── components/
    └── ai/
        └── ConfidenceBadge.test.tsx          # NEW
```

### Visual Design Reference

```
┌─────────────────────────────────────────────────────────┐
│ Suggestion: John Smith - TechCorp                       │
│ Email: john@techcorp.com                                │
│                                    [High ✓] 92%         │  ← Green badge
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│ Suggestion: Sarah J. - Unknown Company                  │
│ Email: sarah@...                                        │
│                              [Low • Review] 45%         │  ← Red badge with warning
│ ⚠️ Review recommended - some fields could not be parsed │  ← Tooltip
└─────────────────────────────────────────────────────────┘
```

### References

- [Source: Architecture.md] - AI confidence indicators requirement (FR69)
- [Source: UX Design Spec] - Color system and semantic colors
- [Source: src/renderer/src/components/ui/badge.tsx] - shadcn Badge base
- [Source: CLAUDE.md#Naming Conventions] - Frontend camelCase

---

## Dev Agent Record

**Implementation completed on:** 2026-02-08

### Files Created

| File                                                 | Purpose                                |
| ---------------------------------------------------- | -------------------------------------- |
| `src/renderer/src/types/ai-confidence.ts`            | Type definitions for confidence levels |
| `src/renderer/src/utils/ai/confidence.ts`            | Confidence threshold utilities         |
| `src/renderer/src/utils/ai/sorting.ts`               | Sorting utilities for AI suggestions   |
| `src/renderer/src/utils/ai/index.ts`                 | Module exports                         |
| `src/renderer/src/components/ai/ConfidenceBadge.tsx` | Badge and indicator components         |
| `src/renderer/src/components/ai/index.ts`            | Component exports                      |
| `tests/unit/renderer/utils/ai/confidence.test.ts`    | 13 tests for confidence utilities      |
| `tests/unit/renderer/utils/ai/sorting.test.ts`       | 15 tests for sorting utilities         |
| `tests/unit/components/ai/ConfidenceBadge.test.tsx`  | 24 tests for badge component           |

### Test Summary

- **52 new tests created** (13 confidence + 15 sorting + 24 component)
- All tests pass
- TypeScript compiles cleanly

### Key Features Implemented

1. **ai-confidence.ts**: ConfidenceLevel type, thresholds, WithConfidence interface
2. **confidence.ts**: confidenceToLevel, confidenceToPercentage, requiresReview utilities
3. **sorting.ts**: sortByConfidence, sortItems with multiple sort options
4. **ConfidenceBadge.tsx**: Visual badge with icon, color coding, accessibility
5. **ConfidenceIndicator.tsx**: Inline percentage indicator with color coding
6. **Full accessibility**: ARIA labels, color + text indicators, title tooltips

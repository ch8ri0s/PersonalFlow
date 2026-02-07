# Story 2.5: Display AI Confidence Indicators

Status: ready-for-dev

## Story

As a user,
I want to see confidence levels for AI-generated suggestions,
So that I can make informed decisions about accepting them.

## Acceptance Criteria

1. **Given** the AI generates a suggestion (entity extraction, duplicate match) **When** the suggestion is displayed to the user **Then** a confidence indicator is shown (High/Medium/Low or percentage) **And** the indicator uses appropriate visual styling (green/yellow/red)

2. **Given** a suggestion has low confidence (< 60%) **When** displaying the suggestion **Then** the UI emphasizes that review is recommended **And** the suggestion is visually distinguished from high-confidence items

3. **Given** multiple suggestions are displayed **When** the user views the list **Then** suggestions are sorted by confidence (highest first) by default

## Tasks / Subtasks

- [ ] Task 1: Define confidence indicator design system (AC: #1)
  - [ ] 1.1: Create ConfidenceLevel type ('high' | 'medium' | 'low' | number)
  - [ ] 1.2: Define color palette (green: high, yellow: medium, red: low)
  - [ ] 1.3: Create ConfidenceBadge component with shadcn/ui styling
  - [ ] 1.4: Add accessibility (ARIA labels, color-blind safe patterns)

- [ ] Task 2: Implement confidence thresholds and mapping (AC: #1, #2)
  - [ ] 2.1: Define threshold constants (HIGH >= 0.8, MEDIUM >= 0.6, LOW < 0.6)
  - [ ] 2.2: Create confidenceToLevel utility function
  - [ ] 2.3: Create confidenceToLabel utility (percentage → human-readable)
  - [ ] 2.4: Ensure thresholds are configurable via settings

- [ ] Task 3: Create visual distinction for low confidence (AC: #2)
  - [ ] 3.1: Add "Review recommended" badge/label for low confidence
  - [ ] 3.2: Add subtle border/background styling for low confidence items
  - [ ] 3.3: Add tooltip explaining why review is recommended
  - [ ] 3.4: Ensure keyboard accessible for tooltip

- [ ] Task 4: Implement sorting by confidence (AC: #3)
  - [ ] 4.1: Add sortByConfidence utility function
  - [ ] 4.2: Apply default sort to suggestion lists
  - [ ] 4.3: Add sort toggle for user preference (confidence/date/type)
  - [ ] 4.4: Persist sort preference in local settings

- [ ] Task 5: Integrate confidence indicators into existing UI (AC: #1, #2, #3)
  - [ ] 5.1: Add ConfidenceBadge to entity extraction results
  - [ ] 5.2: Add ConfidenceBadge to duplicate detection results
  - [ ] 5.3: Add confidence sorting to Suggestions Inbox (if exists)
  - [ ] 5.4: Ensure consistent styling across all AI suggestion UIs

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for confidence threshold mapping
  - [ ] 6.2: Unit tests for sorting utility
  - [ ] 6.3: Component tests for ConfidenceBadge accessibility
  - [ ] 6.4: Visual regression tests for color styling
  - [ ] 6.5: Integration tests for sorted suggestion lists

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

# Contact Intelligence Module

This module provides a comprehensive contact intelligence system for PersonalFlow CRM, broken down from the original 1,873-line ContactIntelligencePanel.tsx mega-file into focused, maintainable components following the Single Responsibility Principle.

## Architecture Overview

The Contact Intelligence module has been decomposed into specialized sub-modules:

### Directory Structure

```
ContactIntelligence/
├── hooks/                          # Custom React hooks for business logic
│   ├── useContactEnhancement.ts     # Contact enhancement with LinkedIn/Wikipedia
│   ├── useDuplicateDetection.ts     # Duplicate contact detection and merging
│   ├── useGmailSuggestions.ts       # Gmail contact suggestions management
│   ├── useContactModalState.ts      # Modal state management
│   ├── useContactNameParsing.ts     # Name parsing utilities
│   ├── useContactIntelligenceAnalytics.ts # Analytics tracking
│   └── index.ts                     # Hook exports
├── components/                      # Reusable UI components (TBD)
├── utils/                          # Utility functions
│   └── contactIntelligenceUtils.ts  # Formatting, validation, helpers
├── types/                          # TypeScript definitions
│   └── contactIntelligenceTypes.ts  # All interface definitions
├── index.ts                        # Main module exports
├── README.md                       # This documentation
└── ContactIntelligencePanel.tsx    # Original component (to be refactored)
```

## Completed Components

### Custom Hooks (hooks/)

#### `useContactEnhancement.ts` (~255 lines)

**Purpose**: Contact enhancement with LinkedIn/Wikipedia data

- **Key Functions**:
  - `enhance(contactId)` - Enhance contact with external data
  - `loadContact(contactId)` - Load contact by ID
  - `getEnhancementSummary()` - Get enhancement status
  - `getDebugLog()` - Get debug information
- **Features**:
  - LinkedIn profile data enrichment
  - Wikipedia information lookup
  - Confidence scoring and source tracking
  - Comprehensive debug logging
  - Analytics tracking for enhancement events

#### `useDuplicateDetection.ts` (~200 lines)

**Purpose**: Duplicate contact detection and merging

- **Key Functions**:
  - `scanForDuplicates()` - Scan database for duplicates
  - `mergeDuplicate(duplicateId)` - Merge duplicate contact
  - `previewMerge(duplicateId)` - Preview merge operation
  - `getStats()` - Get detection statistics
- **Features**:
  - Intelligent duplicate detection algorithm
  - Conflict field identification
  - Merge preview functionality
  - Progress tracking for merge operations
  - Confidence-based filtering

#### `useGmailSuggestions.ts` (~200 lines)

**Purpose**: Gmail contact suggestions management

- **Key Functions**:
  - `loadSuggestions(page)` - Load paginated suggestions
  - `rejectSuggestion(id, reason)` - Reject suggestion with reason
  - `addToBlacklist(id)` - Permanently blacklist suggestion
  - `filterSuggestions(criteria)` - Filter by relevance/type
- **Features**:
  - Paginated suggestion loading
  - LLM-powered relevance scoring
  - Blacklist management
  - Suggestion rejection with undo functionality
  - Analytics for user feedback

#### `useContactModalState.ts` (~150 lines)

**Purpose**: Modal state management for all CI modals

- **Key Functions**:
  - `openModal(modalName, data)` - Open specific modal with data
  - `closeModal(modalName)` - Close specific modal
  - `closeAllModals()` - Close all modals at once
  - `toggleModal(modalName, data)` - Toggle modal state
- **Features**:
  - Type-safe modal management
  - Data passing between modals
  - Modal state tracking and analytics
  - Bulk modal operations

#### `useContactNameParsing.ts` (~150 lines)

**Purpose**: Name parsing from various sources

- **Key Functions**:
  - `parseContactName(name)` - Parse full name into components
  - `parseFromEmail(email)` - Extract name from email
  - `parseFromGmailSuggestion(suggestion)` - Parse from suggestion
  - `getNameSuggestions(email, existingName)` - Generate suggestions
- **Features**:
  - Multiple name format support
  - Email-based name extraction
  - Name validation and comparison
  - Intelligent parsing for edge cases

#### `useContactIntelligenceAnalytics.ts` (~200 lines)

**Purpose**: Comprehensive analytics tracking

- **Key Functions**:
  - `trackEnhancement(contactId, source, success, metadata)` - Track enhancements
  - `trackDuplicateDetection(action, contactId, metadata)` - Track duplicate actions
  - `trackGmailSuggestion(action, suggestionId, metadata)` - Track suggestion events
  - `trackPerformance(operation, duration, metadata)` - Track performance metrics
- **Features**:
  - Event tracking for all CI features
  - Performance monitoring
  - Error tracking and debugging
  - User behavior analytics
  - A/B testing support

### Utility Functions (utils/)

#### `contactIntelligenceUtils.ts` (~400 lines)

**Purpose**: Shared utility functions for formatting and validation

- **Key Functions**:
  - `getConfidenceColor(confidence)` - Color coding for confidence scores
  - `formatLastContact(date)` - Human-readable date formatting
  - `getFrequencyBadge(frequency)` - Badge configuration for frequency
  - `getRelevanceBadge(score, type)` - Badge configuration for relevance
  - `calculateSimilarity(str1, str2)` - String similarity calculation
- **Features**:
  - Consistent UI formatting across components
  - Data validation utilities
  - String manipulation and comparison
  - Safe JSON operations
  - Debouncing and performance helpers

### Type Definitions (types/)

#### `contactIntelligenceTypes.ts` (~300 lines)

**Purpose**: Comprehensive TypeScript type definitions

- **Interface Categories**:
  - Data types (DuplicateContact, GmailContactSuggestion, etc.)
  - State types (EnhancementState, DuplicateDetectionState, etc.)
  - Hook return types (UseContactEnhancementReturn, etc.)
  - UI component types (BadgeProps, ContactAvatarProps, etc.)
  - Utility function types
  - Configuration types

## Design Principles

### Single Responsibility Principle

Each hook has a clear, focused purpose:

- **Contact Enhancement**: Only handles LinkedIn/Wikipedia enrichment
- **Duplicate Detection**: Only handles duplicate finding and merging
- **Gmail Suggestions**: Only handles suggestion management
- **Modal State**: Only handles modal state management
- **Name Parsing**: Only handles name extraction and parsing
- **Analytics**: Only handles event tracking and metrics

### Custom React Hooks Pattern

Business logic is encapsulated in custom hooks:

- State management with `useState`
- Side effects with `useCallback` and `useMemo`
- Consistent error handling patterns
- Analytics integration throughout
- Type-safe interfaces for all hooks

### Separation of Concerns

Clear boundaries between:

- **Business Logic**: Encapsulated in custom hooks
- **UI Logic**: Handled by React components (TBD)
- **Utilities**: Pure functions for data manipulation
- **Types**: Comprehensive TypeScript definitions

### Error Handling

Consistent error handling patterns:

- Try-catch blocks with proper error propagation
- Graceful degradation for non-critical operations
- Comprehensive logging with sanitized data
- Analytics tracking for errors and exceptions

## Usage Examples

### Basic Contact Enhancement

```typescript
import { useContactEnhancement } from './hooks/useContactEnhancement';

const MyComponent = () => {
  const { enhance, enhancement, getEnhancementSummary } = useContactEnhancement();

  const handleEnhance = async (contactId: string) => {
    try {
      await enhance(contactId);
      const summary = getEnhancementSummary();
      console.log('Enhancement completed:', summary);
    } catch (error) {
      console.error('Enhancement failed:', error);
    }
  };

  return (
    <div>
      <button onClick={() => handleEnhance('contact-123')}>
        Enhance Contact
      </button>
      {enhancement.loading && <div>Enhancing...</div>}
      {enhancement.error && <div>Error: {enhancement.error}</div>}
    </div>
  );
};
```

### Duplicate Detection with Analytics

```typescript
import { useDuplicateDetection, useContactIntelligenceAnalytics } from './hooks';

const DuplicateManagement = () => {
  const { duplicates, scanForDuplicates, mergeDuplicate, getStats } = useDuplicateDetection();
  const { trackDuplicateDetection } = useContactIntelligenceAnalytics();

  const handleScan = async () => {
    await scanForDuplicates();
    const stats = getStats();
    trackDuplicateDetection('scan_completed', undefined, {
      duplicatesFound: stats.total,
      averageConfidence: stats.averageConfidence
    });
  };

  return (
    <div>
      <button onClick={handleScan}>Scan for Duplicates</button>
      <div>Found {duplicates.length} duplicates</div>
    </div>
  );
};
```

### Modal State Management

```typescript
import { useContactModalState } from './hooks';

const ContactModals = () => {
  const {
    modalStates,
    openStandardContactModal,
    closeAllModals,
    isAnyModalOpen
  } = useContactModalState();

  return (
    <div>
      <button onClick={() => openStandardContactModal({ id: '123' })}>
        Open Contact Modal
      </button>
      {isAnyModalOpen() && (
        <button onClick={closeAllModals}>Close All Modals</button>
      )}
    </div>
  );
};
```

## Testing Strategy

### Unit Testing

Each hook can be tested independently:

```typescript
import { renderHook, act } from '@testing-library/react-hooks';
import { useContactEnhancement } from './useContactEnhancement';

test('should enhance contact successfully', async () => {
  const { result } = renderHook(() => useContactEnhancement());

  await act(async () => {
    await result.current.enhance('contact-123');
  });

  expect(result.current.enhancement.loading).toBe(false);
  expect(result.current.enhancement.error).toBe(null);
});
```

### Integration Testing

Test hook interactions:

```typescript
test('should track analytics when enhancement completes', async () => {
  const mockTrack = vi.fn();
  // Mock window.api.analytics.track

  const { result: enhancementResult } = renderHook(() =>
    useContactEnhancement()
  );
  const { result: analyticsResult } = renderHook(() =>
    useContactIntelligenceAnalytics()
  );

  await act(async () => {
    await enhancementResult.current.enhance('contact-123');
  });

  expect(mockTrack).toHaveBeenCalledWith(
    'contact_enhancement_completed',
    expect.any(Object)
  );
});
```

## Migration Strategy

### Phase 1: Hook Creation ✅ (Completed)

- [x] Create all custom hooks
- [x] Implement comprehensive type definitions
- [x] Create utility functions
- [x] Set up module structure

### Phase 2: Component Decomposition (Next)

- [ ] Create smaller UI components using the hooks
- [ ] Replace sections of the original mega-file
- [ ] Maintain backward compatibility during transition

### Phase 3: Full Migration (Final)

- [ ] Replace original ContactIntelligencePanel completely
- [ ] Update all imports throughout the codebase
- [ ] Remove the original mega-file

## Performance Considerations

### Memory Management

- Hooks designed to be stateless where possible
- Proper cleanup in `useCallback` dependencies
- Debounced search and filtering operations
- Efficient state updates to prevent unnecessary re-renders

### API Optimization

- Pagination for large data sets
- Caching for frequently accessed data
- Batch operations where supported
- Rate limiting respect for external APIs

### Bundle Size

- Lazy loading for non-critical functionality
- Tree-shaking friendly exports
- Minimal external dependencies
- Efficient utility functions

## Dependencies

### Internal Dependencies

- `../../../utils/piiSanitizer` - Data sanitization
- Main window API (`window.api`) - IPC communication
- React hooks (`useState`, `useCallback`, `useMemo`)

### External Dependencies

- React (>= 18.0)
- TypeScript (>= 4.0)

## Future Enhancements

### Planned Features

1. **Component Library**: Create reusable UI components
2. **Real-time Updates**: WebSocket integration for live data
3. **Bulk Operations**: Multi-select and batch actions
4. **Advanced Filtering**: Complex query builder
5. **Export/Import**: Data portability features

### Performance Optimizations

1. **Virtual Scrolling**: For large suggestion lists
2. **Background Processing**: Web Workers for heavy computations
3. **Predictive Loading**: Preload likely-needed data
4. **Intelligent Caching**: Context-aware cache strategies

## Contributing

### Adding New Hooks

1. Create hook file in `hooks/` directory
2. Follow existing patterns for state management
3. Include comprehensive TypeScript types
4. Add analytics tracking where appropriate
5. Update the main hooks index file
6. Add to module exports in main index.ts

### Code Standards

- Use TypeScript strict mode
- Include comprehensive error handling
- Follow existing naming conventions
- Add JSDoc documentation for public methods
- Include unit tests for new functionality
- Sanitize sensitive data in logs and analytics

### Pull Request Guidelines

1. Test all hooks independently
2. Ensure no breaking changes to existing APIs
3. Update type definitions as needed
4. Add documentation for new features
5. Include migration notes if applicable

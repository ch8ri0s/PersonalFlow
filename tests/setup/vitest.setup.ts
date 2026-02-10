import { vi } from 'vitest';
import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';
// Import testing library matchers for Vitest
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Add TextEncoder/TextDecoder polyfill
if (!global.TextEncoder) {
  global.TextEncoder = TextEncoder;
}
if (!global.TextDecoder) {
  global.TextDecoder = TextDecoder;
}

// Ensure crypto is available in test environment
if (!global.crypto) {
  global.crypto = webcrypto as any;
}

// Polyfill crypto.randomUUID for tests
if (!global.crypto.randomUUID) {
  global.crypto.randomUUID =
    (): `${string}-${string}-${string}-${string}-${string}` => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
        /[xy]/g,
        function (c) {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        }
      ) as `${string}-${string}-${string}-${string}-${string}`;
    };
}

// Initialize i18n for tests
i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  debug: false,
  interpolation: {
    escapeValue: false,
  },
  resources: {
    en: {
      translation: {
        // Import essential translations for tests
        common: {
          save: 'Save',
          cancel: 'Cancel',
          delete: 'Delete',
          edit: 'Edit',
          create: 'Create',
          loading: 'Loading...',
          error: 'Error',
          success: 'Success',
          progress: 'progress',
          refresh: 'Refresh',
          notes: 'Notes',
        },
        contacts: {
          title: 'Contacts',
          firstName: 'First Name',
          lastName: 'Last Name',
          email: 'Email',
          phone: 'Phone',
          company: 'Company',
          jobTitle: 'Job Title',
          notes: 'Notes',
          tags: 'Tags',
          addContact: 'Add Contact',
          editContact: 'Edit Contact',
          deleteContact: 'Delete Contact',
          newContact: 'New Contact',
          // DeduplicationStep translations
          checkingDuplicates: 'Checking for duplicates...',
          searchingContacts: 'Searching contacts...',
          duplicateCheckProgress: 'Checking for duplicates...',
          duplicateCheckingProgress: 'Checking for duplicates...',
          noDuplicatesFound: 'No duplicates found',
          contactIsUnique: 'This contact is unique',
          aiVerified: 'AI verified',
          potentialDuplicatesFound: 'Potential duplicates found',
          advanced: 'Advanced',
          aiPoweredDetection: 'AI-powered detection',
          aiReasoning: 'AI Reasoning',
          emailMatches: 'Email matches',
          nameMatches: 'Name matches',
          phoneMatches: 'Phone matches',
          overallScore: 'Overall score',
          modifyDeduplicationPrompt: 'Modify Deduplication Prompt',
          customizeAiAnalysis: 'Customize AI analysis behavior',
          enterDeduplicationPrompt: 'Enter deduplication prompt...',
          updateAndReanalyze: 'Update and Reanalyze',
          resetToDefault: 'Reset to Default',
          mergeContacts: 'Merge Contacts',
          createAsNewContact: 'Create as New Contact',
          chooseDataToKeep: 'Choose which data to keep',
          selectFieldValues: 'Select the field values you want to keep',
          currentContact: 'Current Contact',
          newData: 'New Data',
          unableToCheckDuplicates: 'Unable to check for duplicates',
          retry: 'Retry',
          skipDuplicateCheck: 'Skip Duplicate Check',
          confirmMerge: 'Confirm Merge',
        },
        suggestions: {
          inbox: 'Suggestions Inbox',
          pending: 'Pending',
          deferred: 'Deferred',
          approved: 'Approved',
          dismissed: 'Dismissed',
          contact: 'Contact',
          company: 'Company',
          email: 'Email',
          phone: 'Phone',
          allTypes: 'All Types',
          allConfidence: 'All Confidence',
          highConfidence: 'High Confidence',
          lowConfidence: 'Low Confidence',
          sortByConfidence: 'Confidence',
          sortByDate: 'Date',
          status: 'Status',
          type: 'Type',
          sortBy: 'Sort By',
          filterByConfidence: 'Filter by Confidence',
          selectAll: 'Select All',
          deselectAll: 'Deselect All',
          selected: '{{count}} selected',
          approveSelected: 'Approve Selected',
          dismissSelected: 'Dismiss Selected',
          tryAgain: 'Try again',
          emptyPendingTitle: 'No pending suggestions',
          emptyPendingDescription: 'AI suggestions will appear here when you import data or extract entities.',
          emptyDeferredTitle: 'No deferred suggestions',
          emptyDeferredDescription: 'Deferred suggestions will appear here.',
          emptyApprovedTitle: 'No approved suggestions',
          emptyApprovedDescription: 'Approved suggestions will appear here.',
          emptyDismissedTitle: 'No dismissed suggestions',
          emptyDismissedDescription: 'Dismissed suggestions will appear here.',
        },
        intelligence: {
          confidence: 'confidence',
          analysisDetails: 'Analysis Details',
        },
        companies: {
          title: 'Companies',
          name: 'Company Name',
          domain: 'Domain',
          industry: 'Industry',
          addCompany: 'Add Company',
        },
        duplicates: {
          warning: {
            title: 'Potential Duplicates Found',
            overallConfidence: 'Overall confidence: {{percent}}%',
            matchTypeExact: 'Exact',
            matchTypeSimilar: 'Similar',
            matchTypePossible: 'Possible',
            foundOneSimilar: 'We found an existing contact that appears to be the same person.',
            foundManySimilar: 'We found {{count}} existing contacts that may be the same person.',
            recommendMerge: 'We recommend merging with the existing contact to avoid duplicates.',
            reviewMatches: 'Please review the matches below and decide how to proceed.',
            similarContacts: 'Similar Contacts ({{count}})',
            selected: 'Selected: {{name}}',
            mergeHint: 'Click "Merge with Existing" to combine these contacts.',
            createAnyway: 'Create Anyway',
            merging: 'Merging...',
            mergeWithExisting: 'Merge with Existing',
          },
          review: {
            title: 'Duplicate Detection Review',
            noDuplicates: 'No Duplicates Detected',
            contactIsUnique: 'This contact appears to be unique in your database.',
            potentialDuplicates: '{{count}} potential duplicate',
            potentialDuplicates_one: '{{count}} potential duplicate',
            potentialDuplicates_other: '{{count}} potential duplicates',
            reviewProgress: 'Review Progress',
            reviewedCount: '{{reviewed}} of {{total}} reviewed',
            newContactBeingAdded: 'New Contact Being Added',
            fieldName: 'Name',
            fieldEmail: 'Email',
            fieldPhone: 'Phone',
            fieldCompany: 'Company',
            fieldTitle: 'Title',
            fieldCreated: 'Created',
            fieldInteractions: 'Interactions',
            matchPercent: '{{percent}}% match',
            willMerge: 'Will Merge',
            skipped: 'Skipped',
            manualReview: 'Manual Review',
            fieldComparison: 'Field Comparison',
            existing: 'Existing',
            new: 'New',
            aiAnalysis: 'AI Analysis',
            embeddingSimilarity: 'Embedding Similarity',
            semanticCloseness: 'Semantic Closeness',
            contextMatch: 'Context Match',
            mergeConflicts: 'Merge Conflicts',
            recommends: 'Recommends:',
            hideDetails: 'Hide Details',
            viewDetails: 'View Details',
            viewContact: 'View Contact',
            merge: 'Merge',
            allReviewed: 'All Duplicates Reviewed',
            summary: '{{merges}} merges, {{skipped}} skipped',
            empty: '(empty)',
          },
          mergeDialog: {
            title: 'Potential Duplicate Contact Detected',
            description: "We found {{count}} existing contact(s) that might be the same person you're trying to add.",
            newContact: 'New Contact (To Be Created)',
            existingSimilarContacts: 'Existing Similar Contacts:',
            existingContact: 'Existing Contact #{{number}}',
            match: 'Match',
            matches: 'Matches',
            mergeWithThis: 'Merge with This Contact',
            confidenceVeryHigh: 'Very High',
            confidenceHigh: 'High',
            confidenceMedium: 'Medium',
            confidenceLow: 'Low',
            veryHighSimilarity: 'Very high similarity detected ({{percent}}%)',
            reviewCarefully: 'Review carefully to avoid duplicate contacts',
            cannotProceed: 'Cannot Proceed (Too Similar)',
            createAnyway: 'Create Anyway',
          },
          preview: {
            title: 'Merge Preview',
            description: 'Review the merged contact before confirming',
            cannotMerge: 'Cannot Merge',
            warnings: 'Warnings',
            mergedContactIncludes: 'Merged contact will include:',
            fieldsFromPrimary: '{{count}} field from Entity A (Primary)',
            fieldsFromSecondary: '{{count}} field from Entity B',
            snapshotNote: 'Entity B will be deleted after merge. A snapshot will be created for undo.',
            mergedPreview: 'Merged Contact Preview',
            empty: '(empty)',
            cancel: 'Cancel',
            confirmMerge: 'Confirm Merge',
          },
          actions: {
            merging: 'Merging...',
          },
          undo: {
            dialogTitle: 'Confirm Undo Merge',
            closeDialog: 'Close dialog',
            warningTitle: 'This action will:',
            restoreEntities: 'Restore the original {{count}} entity',
            deleteMergedEntity: 'Delete the merged entity',
            restoreRelationships: 'Restore all original relationships',
            mergeDetails: 'Merge Details',
            entityType: 'Entity Type:',
            mergedAt: 'Merged At:',
            mergedBy: 'Merged By:',
            unknown: 'Unknown',
            strategy: 'Strategy:',
            entitiesMerged: 'Entities Merged:',
            reasonLabel: 'Reason for undo (optional)',
            reasonPlaceholder: 'Enter a reason for undoing this merge...',
            reasonDescription: 'Optionally provide a reason for undoing this merge operation.',
            cancel: 'Cancel',
            undoMerge: 'Undo Merge',
            undoing: 'Undoing...',
            postMergeWarningTitle: 'Post-Merge Changes Detected',
            postMergeWarningDescription: 'The merged contact has been modified since the merge. Undoing will discard these post-merge changes and restore the original contacts.',
          },
        },
        merge: {
          success: {
            message: 'Successfully merged {{count}} contact(s)',
            undo: 'Undo',
            description: 'You can undo this action within 30 seconds',
          },
          error: {
            message: 'Merge failed',
            undo: 'Failed to undo merge',
          },
          undo: {
            success: 'Merge undone successfully',
            error: 'Failed to undo merge',
            warningTitle: 'Undo Merge - Post-Merge Changes Detected',
            warningDescription: 'The merged contact has been modified since the merge. {{count}} field(s) were changed after {{lastModified}}.',
            warningProceed: 'Undo Anyway',
            warningCancel: 'Keep Merged',
            warningNote: 'Undoing this merge will discard the post-merge changes and restore the original contacts.',
          },
          history: {
            title: 'Merge History',
            recentTitle: 'Recent Merges',
            empty: 'No merge history found',
            loadError: 'Failed to load merge history',
            restoredContacts: 'Restored {{count}} contact(s)',
          },
        },
        settings: {
          title: 'Settings',
          general: 'General',
          privacy: 'Privacy',
          integrations: 'Integrations',
          applicationSettings: 'Application Settings',
          customizePreferences: 'Customize your application preferences',
          language: 'Language',
          tablePagination: 'Table Pagination',
          tablePaginationDescription: 'Number of items to display per page',
        },
        navigation: {
          badge: {
            pending: '{{count}} pending',
            pendingDuplicates: '{{count}} pending duplicate',
            pendingDuplicates_plural: '{{count}} pending duplicates',
          },
        },
      },
    },
  },
});

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';
process.env.LOG_LEVEL = 'error'; // Reduce log noise

// ES module compatibility helpers
if (typeof globalThis !== 'undefined') {
  if (!globalThis.__dirname) {
    globalThis.__dirname = process.cwd();
  }
  if (!globalThis.__filename) {
    globalThis.__filename = 'vitest-test-file';
  }
}

// Mock DOM methods required by Radix UI components (only in DOM environment)
if (typeof Element !== 'undefined' && Element.prototype) {
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    writable: true,
    configurable: true,
  });
}

// Mock ResizeObserver as a proper class constructor
class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  constructor(callback?: ResizeObserverCallback) {
    // Store callback if needed for testing
  }
}
global.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

// Mock IntersectionObserver as a proper class constructor
class MockIntersectionObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  root = null;
  rootMargin = '';
  thresholds = [];
  takeRecords = vi.fn().mockReturnValue([]);
  constructor(
    callback?: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    // Store callback if needed for testing
  }
}
global.IntersectionObserver =
  MockIntersectionObserver as unknown as typeof IntersectionObserver;

// Mock getComputedStyle (only in DOM environment)
// Check for window AND ensure getComputedStyle is defined/overridden for happy-dom
if (typeof window !== 'undefined') {
  const mockGetComputedStyle = vi.fn().mockReturnValue({
    getPropertyValue: vi.fn().mockReturnValue(''),
    width: '0px',
    height: '0px',
    paddingLeft: '0px',
    paddingRight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px',
    marginLeft: '0px',
    marginRight: '0px',
    marginTop: '0px',
    marginBottom: '0px',
    borderLeftWidth: '0px',
    borderRightWidth: '0px',
    borderTopWidth: '0px',
    borderBottomWidth: '0px',
    overflow: 'visible',
    overflowX: 'visible',
    overflowY: 'visible',
    position: 'static',
    display: 'block',
  });
  // Use Object.defineProperty to ensure it can't be overwritten by happy-dom
  Object.defineProperty(window, 'getComputedStyle', {
    value: mockGetComputedStyle,
    writable: true,
    configurable: true,
  });
}

// Mock matchMedia (only in DOM environment)
if (typeof window !== 'undefined') {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  // Mock Clipboard API (for DeduplicationStep and other components)
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
      readText: vi.fn().mockResolvedValue(''),
      write: vi.fn().mockResolvedValue(undefined),
      read: vi.fn().mockResolvedValue([]),
    },
    writable: true,
    configurable: true,
  });

  // Mock Image constructor for Radix UI Avatar
  // Fix: Extend EventTarget to support addEventListener/removeEventListener
  Object.defineProperty(window, 'Image', {
    value: class Image extends EventTarget {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src: string = '';
      alt: string = '';
      width: number = 0;
      height: number = 0;

      constructor(width?: number, height?: number) {
        super(); // Call EventTarget constructor
        if (width !== undefined) this.width = width;
        if (height !== undefined) this.height = height;

        // Simulate async image loading
        setTimeout(() => {
          if (this.onload) this.onload();
        }, 0);
      }
    },
    writable: true,
    configurable: true,
  });
}

// Mock Frontend Logger (for all renderer components)
// Fix: Match actual logger structure including formatLogMessage method
const createLoggerMock = () => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  setOptions: vi.fn(),
  getOptions: vi.fn().mockReturnValue({
    level: 'debug',
    timestamp: true,
    console: true,
    sendToMain: false,
  }),
  formatLogMessage: vi.fn((level: string, message: string, data = {}) => {
    const timestamp = `[${new Date().toISOString()}]`;
    const dataStr =
      data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
    return `${timestamp} ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
  }),
});

vi.mock('../../src/renderer/src/utils/logger', () => {
  const mockLogger = createLoggerMock();
  return {
    logger: mockLogger,
    default: mockLogger, // Both named and default export point to same mock
  };
});

// Continue with window.kg mock
if (typeof window !== 'undefined') {
  // Mock Knowledge Graph API (window.kg) for renderer process tests
  Object.defineProperty(window, 'kg', {
    value: {
      // System operations
      isServicesReady: vi.fn().mockResolvedValue(true),
      system: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Generic invoke method for all KG operations
      invoke: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Legacy query method for backward compatibility
      query: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Direct createContact method (used by ContactIntelligencePanel)
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'mock-contact-id', type: 'Contact' },
      }),

      // Core entity operations
      entity: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-entity-id', type: 'Contact' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        getBatch: vi.fn().mockResolvedValue({ success: true, data: [] }),
        query: vi.fn().mockResolvedValue({ success: true, data: [] }),
        update: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-entity-id' } }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        search: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Relationship operations
      relation: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-relation-id' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        traverse: vi.fn().mockResolvedValue({ success: true, data: [] }),
        network: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Unified search across all entities
      search: {
        semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
        duplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
        fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findPath: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, path: [], relations: [] },
        }),
        findAllPaths: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, paths: [], totalPathsFound: 0 },
        }),
      },

      // Workflow operations
      workflow: {
        createContact: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-contact-id' },
        }),
        mergeEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { mergedId: 'mock-merged-id' },
        }),
        importData: vi
          .fn()
          .mockResolvedValue({ success: true, data: { imported: 0 } }),
        deduplicateAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { duplicatesFound: 0 } }),
      },

      // Intelligence/AI operations
      intelligence: {
        generateText: vi
          .fn()
          .mockResolvedValue({ success: true, data: 'Mock AI response' }),
        enrichEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
        extractEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
        generateEmbedding: vi.fn().mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2, 0.3]),
        }),
      },

      // Settings as entities in KG
      settings: {
        get: vi.fn().mockResolvedValue({
          success: true,
          data: {
            analyticsSettings: {
              enabled: false,
              shareErrorData: false,
              shareUsageData: false,
              consentDate: null,
            },
            debugTraces: false,
          },
        }),
        set: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getAll: vi.fn().mockResolvedValue({ success: true, data: {} }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
      },

      // User management through KG
      user: {
        getCurrent: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-user-id' } }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getPreferences: vi.fn().mockResolvedValue({ success: true, data: {} }),
        setPreference: vi
          .fn()
          .mockResolvedValue({ success: true, data: undefined }),
      },

      // Events - KG event system only
      on: vi.fn(),
      off: vi.fn(),
      removeAllListeners: vi.fn(),
    },
    writable: true,
    configurable: true,
  });

  // NO window.api - Pure KG-first approach only
  // Tests MUST use window.kg directly
}

// Mock logger before other imports
vi.mock('@/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
  },
  logError: vi.fn(),
  logWarning: vi.fn(),
}));

// Mock the logger import that validation.ts is trying to use
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock better-sqlite3 for database operations with in-memory storage
const createBetterSqliteMock = () => {
  const createMockDatabase = () => {
    // Instance-specific in-memory storage
    const tables: Record<string, any[]> = {};

    const createMockPreparedStatement = (sql: string) => {
      return {
        run: vi.fn().mockImplementation((...params: any[]) => {
          // Parse INSERT statements
          const insertMatch = sql.match(/INSERT INTO (\w+)/i);
          if (insertMatch) {
            const tableName = insertMatch[1];
            if (!tables[tableName]) tables[tableName] = [];

            // Create row object from params
            const row: Record<string, any> = {};
            const valuesMatch = sql.match(/VALUES\s*\(([\s\S]*?)\)/i);
            if (valuesMatch) {
              const placeholders = valuesMatch[1]
                .split(',')
                .map((p) => p.trim());
              const columnsMatch = sql.match(/\(([^)]+)\)\s*VALUES/i);
              if (columnsMatch) {
                const columns = columnsMatch[1].split(',').map((c) => c.trim());
                columns.forEach((col, i) => {
                  row[col] = params[i];
                });
                tables[tableName].push(row);
              }
            }
            return { changes: 1, lastInsertRowid: tables[tableName].length };
          }

          // Parse UPDATE statements
          const updateMatch = sql.match(/UPDATE (\w+)/i);
          if (updateMatch) {
            const tableName = updateMatch[1];
            if (tables[tableName]) {
              const setMatch = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
              const whereMatch = sql.match(/WHERE\s+([\s\S]+)/i);

              if (setMatch && whereMatch) {
                // Parse WHERE clause
                const whereClause = whereMatch[1].trim();
                let changedCount = 0;

                // Handle complex WHERE clauses like (col1 = ? OR col2 = ?)
                tables[tableName].forEach((row) => {
                  let matches = false;

                  // Check for OR conditions
                  if (whereClause.includes(' OR ')) {
                    const orConditions = whereClause.split(' OR ');
                    matches = orConditions.some((condition) => {
                      const match = condition.match(/(\w+)\s*=\s*\?/);
                      if (match) {
                        const col = match[1];
                        const val =
                          params[
                            params.length -
                              orConditions.length +
                              orConditions.indexOf(condition)
                          ];
                        return row[col] === val;
                      }
                      return false;
                    });
                  } else {
                    // Simple WHERE col = ?
                    const simpleMatch = whereClause.match(/(\w+)\s*=\s*\?/);
                    if (simpleMatch) {
                      const col = simpleMatch[1];
                      const val = params[params.length - 1];
                      matches = row[col] === val;
                    }
                  }

                  if (matches) {
                    // Parse SET clause and update row
                    const setPairs = setMatch[1].split(',');
                    setPairs.forEach((pair, i) => {
                      const [col] = pair.trim().split('=');
                      row[col.trim()] = params[i];
                    });
                    changedCount++;
                  }
                });

                return { changes: changedCount, lastInsertRowid: 0 };
              }
              return { changes: 1 };
            }
          }

          return { changes: 0, lastInsertRowid: 0 };
        }),
        get: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            if (tables[tableName] && tables[tableName].length > 0) {
              // Return first matching row
              const whereMatch = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
              if (whereMatch && params.length > 0) {
                const column = whereMatch[1];
                const value = params[0];
                return (
                  tables[tableName].find((row) => row[column] === value) || null
                );
              }
              return tables[tableName][0];
            }
          }
          return null;
        }),
        all: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            return tables[tableName] || [];
          }
          return [];
        }),
        finalize: vi.fn(),
      };
    };

    const mockDatabase = {
      prepare: vi.fn((sql: string) => createMockPreparedStatement(sql)),
      exec: vi.fn().mockImplementation((sql: string) => {
        // Handle CREATE TABLE statements
        const createMatch = sql.match(/CREATE TABLE (\w+)/gi);
        if (createMatch) {
          createMatch.forEach((stmt) => {
            const tableMatch = stmt.match(/CREATE TABLE (\w+)/i);
            if (tableMatch) {
              tables[tableMatch[1]] = [];
            }
          });
        }
      }),
      close: vi.fn(),
      pragma: vi.fn().mockReturnValue([]),
      transaction: vi.fn().mockImplementation((fn: Function) => fn),
    };

    return mockDatabase;
  };

  // Create a constructor function that supports both `new Database()` and `Database()` calls
  const DatabaseConstructor = vi.fn(function (this: any, ...args: any[]) {
    return createMockDatabase();
  }) as any;

  return { default: DatabaseConstructor };
};

vi.mock('better-sqlite3', () => createBetterSqliteMock());

// Redirect better-sqlite3-multiple-ciphers to better-sqlite3 mock
vi.mock('better-sqlite3-multiple-ciphers', () => createBetterSqliteMock());

// Mock electron modules - comprehensive mocking for both import and require
const mockApp = {
  getPath: vi.fn((name) => {
    if (name === 'userData') return '/tmp/test-userdata';
    return `/mock-path/${name}`;
  }),
  getVersion: vi.fn(() => '1.0.0'),
  getName: vi.fn(() => 'PersonalFlow'),
  isReady: vi.fn(() => true),
  whenReady: vi.fn().mockResolvedValue(undefined),
  quit: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
};

// Mock electron using hoisted function for require() calls
const electronMock = {
  default: { app: mockApp },
  app: mockApp,
  BrowserWindow: vi.fn().mockImplementation(() => ({
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    webContents: {
      send: vi.fn(),
      on: vi.fn(),
    },
    on: vi.fn(),
  })),
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(),
  },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
    showMessageBoxSync: vi.fn().mockReturnValue(0),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi
      .fn()
      .mockImplementation((plainText: string) =>
        Buffer.from(`encrypted:${plainText}`)
      ),
    decryptString: vi.fn().mockImplementation((encrypted: Buffer) => {
      const str = encrypted.toString();
      return str.replace('encrypted:', '');
    }),
  },
};

// Hoisted mock to override require at module level
vi.hoisted(() => {
  try {
    const Module = require('module');
    const originalRequire = Module.prototype.require;

    Module.prototype.require = function (id: string) {
      if (id === 'electron') {
        return electronMock;
      }
      return originalRequire.apply(this, arguments);
    };
  } catch (error) {
    // Ignore if Module patching fails in some environments
  }
});

vi.mock('electron', () => electronMock);

// Mock electron-updater for auto-update functionality
const mockAutoUpdater = {
  checkForUpdates: vi
    .fn()
    .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  checkForUpdatesAndNotify: vi
    .fn()
    .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  downloadUpdate: vi.fn().mockResolvedValue([]),
  quitAndInstall: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
  setFeedURL: vi.fn(),
  getFeedURL: vi.fn().mockReturnValue('https://example.com/updates'),
  currentVersion: {
    version: '1.0.0',
  },
};

vi.mock('electron-updater', () => ({
  default: { autoUpdater: mockAutoUpdater },
  autoUpdater: mockAutoUpdater,
}));

// Mock simpleUpdateHandlers to prevent import errors in tests
vi.mock('../../src/electron/handlers/simpleUpdateHandlers', () => ({
  registerSimpleUpdateHandlers: vi.fn().mockResolvedValue(undefined),
  cleanupUpdateHandlers: vi.fn(),
}));

// Mock SecureStorageService
vi.mock('../../src/services/SecureStorageService', () => ({
  SecureStorageService: vi.fn().mockImplementation(() => ({
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    setEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: undefined,
    }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: true,
    }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(
        32,
        `migrated-key-${keyId}`.repeat(10).slice(0, 32)
      );
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
  })),
  secureStorage: {
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    setEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: undefined,
    }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: true,
    }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(
        32,
        `migrated-key-${keyId}`.repeat(10).slice(0, 32)
      );
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
  },
}));

// Mock service manager to avoid circular dependencies
vi.mock('@/electron/serviceManager', () => ({
  getServices: vi.fn().mockReturnValue({
    analyticsService: {
      trackError: vi.fn().mockResolvedValue(undefined),
    },
  }),
}));

// Enhanced service mocking for consistent service behavior
vi.mock('../../src/services/di/DIServiceManager', () => ({
  DIServiceManager: vi.fn().mockImplementation(() => ({
    initialize: vi
      .fn()
      .mockResolvedValue({ success: true, data: { servicesInitialized: 5 } }),
    shutdown: vi.fn().mockResolvedValue(undefined),
    getService: vi.fn().mockImplementation((name: string) => {
      const mockServices = {
        DatabaseService: global.createMockDatabaseService(),
        ContactService: {
          create: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-contact-id' },
          }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-contact-id' },
          }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          checkDuplicates: vi.fn().mockResolvedValue({
            success: true,
            data: { hasDuplicates: false },
          }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        CompanyService: {
          create: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-company-id' },
          }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-company-id' },
          }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          extractFromContact: vi
            .fn()
            .mockResolvedValue({ success: true, data: null }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        AIService: {
          generateText: vi
            .fn()
            .mockResolvedValue({ success: true, data: 'Mock AI response' }),
          analyzeText: vi.fn().mockResolvedValue({
            success: true,
            data: { sentiment: 'neutral' },
          }),
          embedText: vi
            .fn()
            .mockResolvedValue({ success: true, data: new Float32Array(128) }),
          isConfigured: vi.fn().mockReturnValue(true),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
      };
      return mockServices[name] || null;
    }),
    getServices: vi.fn().mockReturnValue({
      DatabaseService: global.createMockDatabaseService(),
    }),
    isServiceAvailable: vi.fn().mockReturnValue(true),
    triggerComprehensiveRefresh: vi
      .fn()
      .mockResolvedValue({ success: true, data: 'Refresh completed' }),
  })),
}));

// Mock TransformersService for AI operations
vi.mock('../../src/services/TransformersService', () => ({
  default: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(true),
    generateEmbedding: vi
      .fn()
      .mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
    isAvailable: vi.fn().mockReturnValue(true),
    shutdown: vi.fn().mockResolvedValue(undefined),
  })),
}));

// Mock DatabaseEncryptionService
vi.mock(
  '../../src/services/database/security/DatabaseEncryptionService',
  () => {
    const MockDatabaseEncryptionService = vi.fn().mockImplementation(() => ({
      initialize: vi.fn().mockResolvedValue(true),
      encrypt: vi
        .fn()
        .mockImplementation((data: string) => `encrypted:${data}`),
      decrypt: vi
        .fn()
        .mockImplementation((data: string) => data.replace('encrypted:', '')),
      shutdown: vi.fn().mockResolvedValue(undefined),
    }));
    // Add static methods
    MockDatabaseEncryptionService.isEncryptionEnabled = vi
      .fn()
      .mockReturnValue(false);
    MockDatabaseEncryptionService.getEncryptionStatus = vi
      .fn()
      .mockReturnValue({
        enabled: false,
        keyAvailable: false,
      });
    return {
      DatabaseEncryptionService: MockDatabaseEncryptionService,
    };
  }
);

// Mock CompanyEntityMixin
vi.mock('../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: vi.fn().mockImplementation(() => ({
    entityToCompany: vi.fn().mockImplementation((entity) => {
      if (!entity) return null;
      const properties =
        typeof entity.properties === 'string'
          ? JSON.parse(entity.properties)
          : entity.properties || {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        industry: properties.industry,
        created_at: entity.created_at,
        updated_at: entity.updated_at,
      };
    }),
    updateCompanyEntity: vi.fn().mockResolvedValue(undefined),
  })),
}));

// Mock fs module for tests that need file operations
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    mkdtempSync: vi.fn(() => '/tmp/test-dir'),
    existsSync: vi.fn(() => false),
    unlinkSync: vi.fn(),
    rmdirSync: vi.fn(),
    rmSync: vi.fn(),
    readFileSync: vi.fn(() => 'mock-file-content'),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
    readdirSync: vi.fn(() => []),
    statSync: vi.fn(() => ({ isDirectory: () => false, isFile: () => true })),
    appendFile: vi.fn((path, data, callback) => callback?.(null)),
    appendFileSync: vi.fn(),
    createWriteStream: vi.fn(() => ({
      write: vi.fn(),
      end: vi.fn(),
      on: vi.fn(),
    })),
    promises: {
      readFile: vi.fn().mockResolvedValue('mock-file-content'),
      writeFile: vi.fn().mockResolvedValue(undefined),
      unlink: vi.fn().mockResolvedValue(undefined),
      mkdir: vi.fn().mockResolvedValue(undefined),
      appendFile: vi.fn().mockResolvedValue(undefined),
      stat: vi
        .fn()
        .mockResolvedValue({ isDirectory: () => false, isFile: () => true }),
      readdir: vi.fn().mockResolvedValue([]),
    },
  };
});

// Make electron app available globally for services that import it directly
global.mockElectronApp = mockApp;

// Global test utilities
global.createMockContact = (overrides = {}) => ({
  id: global.crypto.randomUUID(),
  first_name: 'Test',
  last_name: 'User',
  email: 'test@example.com',
  phone: '555-1234',
  company: 'Test Company',
  job_title: 'Developer',
  notes: 'Test notes',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

global.createMockDatabaseService = () => ({
  isConnected: vi.fn().mockReturnValue(true),
  initialize: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
  shutdown: vi.fn().mockResolvedValue(undefined),
  dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
  dbGet: vi.fn().mockResolvedValue(null),
  dbAll: vi.fn().mockResolvedValue([]),
  beginTransaction: vi.fn().mockResolvedValue(undefined),
  commitTransaction: vi.fn().mockResolvedValue(undefined),
  rollbackTransaction: vi.fn().mockResolvedValue(undefined),
  encrypt: vi.fn().mockImplementation((data: any) => `encrypted:${data}`),
  decrypt: vi
    .fn()
    .mockImplementation((data: any) =>
      typeof data === 'string' ? data.replace('encrypted:', '') : ''
    ),
  sqlEscape: vi.fn().mockImplementation((str: any) => str?.replace(/'/g, "''")),
  prepare: vi.fn().mockReturnValue({
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  }),
});

// Clear all mocks before each test
beforeEach(() => {
  vi.clearAllMocks();
});

// Clean up React Testing Library DOM after each test to prevent pollution
afterEach(() => {
  cleanup();
});

// Track open resources for cleanup
const openDatabases = new Set<any>();
const eventListeners = new Map<any, any[]>();
const timers = new Set<any>();

// Helper to register database for cleanup
global.registerDatabaseForCleanup = (db: any) => {
  if (db) openDatabases.add(db);
};

// Helper to register event listener for cleanup
global.registerEventListenerForCleanup = (
  target: any,
  event: string,
  handler: any
) => {
  if (!eventListeners.has(target)) {
    eventListeners.set(target, []);
  }
  eventListeners.get(target)!.push({ event, handler });
};

// Pre-import rateLimiterManager once to avoid repeated dynamic imports in afterEach
let _rateLimiterManager: { destroy: () => void } | null = null;
try {
  // Use a synchronous reference that gets resolved once
  import('../../src/utils/rateLimiter')
    .then((mod) => {
      _rateLimiterManager = mod.rateLimiterManager;
    })
    .catch(() => {
      // Module not available, skip cleanup
    });
} catch {
  // Ignore import errors
}

// Cleanup after each test
afterEach(() => {
  // Clean up rate limiter if it was used in the test
  try {
    if (_rateLimiterManager) {
      _rateLimiterManager.destroy();
    }
  } catch {
    // Ignore cleanup errors
  }

  // Close all registered databases
  for (const db of openDatabases) {
    try {
      if (db && typeof db.close === 'function') {
        db.close();
      }
    } catch {
      // Ignore close errors
    }
  }
  openDatabases.clear();

  // Remove all registered event listeners
  for (const [target, listeners] of eventListeners) {
    for (const { event, handler } of listeners) {
      try {
        if (target && typeof target.removeEventListener === 'function') {
          target.removeEventListener(event, handler);
        }
      } catch {
        // Ignore removal errors
      }
    }
  }
  eventListeners.clear();

  // Clear all timers
  vi.clearAllTimers();
  timers.clear();

  // Clear all mocks
  vi.clearAllMocks();

  // Force garbage collection if available (for memory profiling)
  if (global.gc && process.env.TEST_MEMORY_PROFILE) {
    try {
      global.gc();
    } catch {
      // GC not available
    }
  }

  // Log memory usage if profiling is enabled
  if (process.env.TEST_MEMORY_PROFILE) {
    const usage = process.memoryUsage();
    const heapUsedMB = (usage.heapUsed / 1024 / 1024).toFixed(2);
    const heapTotalMB = (usage.heapTotal / 1024 / 1024).toFixed(2);
    if (usage.heapUsed > 2 * 1024 * 1024 * 1024) {
      // > 2GB
      console.warn(
        `⚠️  High memory usage: ${heapUsedMB}MB / ${heapTotalMB}MB heap`
      );
    }
  }
});

// Suppress console output in tests unless explicitly needed
if (!process.env.VERBOSE_TESTS) {
  const originalConsole = { ...console };

  // Suppress debug logs completely in tests
  console.debug = () => {};

  // Suppress info logs unless they're important
  console.info = (...args) => {
    const message = args.join(' ');
    if (
      message.includes('ERROR') ||
      message.includes('FAIL') ||
      message.includes('✅') ||
      message.includes('🔧') ||
      process.env.VERBOSE_TESTS
    ) {
      originalConsole.info(...args);
    }
  };

  console.warn = (...args) => {
    const message = args.join(' ');
    if (
      message.includes('React') ||
      message.includes('Warning:') ||
      message.includes('Error:') ||
      message.includes('better-sqlite3') ||
      process.env.VERBOSE_TESTS
    ) {
      originalConsole.warn(...args);
    }
  };

  console.error = (...args) => {
    const message = args.join(' ');

    // Skip intentional test error messages
    const isIntentionalTestError =
      message.includes('Failed to update contact field') ||
      message.includes('Failed to delete contact') ||
      message.includes('Failed to delete contact in bulk operation');

    if (
      !isIntentionalTestError &&
      (message.includes('Error:') ||
        message.includes('Failed') ||
        process.env.VERBOSE_TESTS)
    ) {
      originalConsole.error(...args);
    }
  };
}

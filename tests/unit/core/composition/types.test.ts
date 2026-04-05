/**
 * Type-check tests for typed domain container interfaces.
 * These tests verify that the interfaces in src/core/composition/types.ts
 * reference the correct service classes/interfaces.
 */
import { describe, it, expectTypeOf } from 'vitest';

import type {
  InfrastructureServices,
  KGCoreServices,
  WorkflowServices,
  ElectronWorkflowServices,
  UserSettingsServices,
  IntelligenceServices,
  IntegrationServices,
  CSVImportServices,
  SharedServices,
  ElectronServices,
  McpServices,
  CoreBootstrapOptions,
} from '../../../../src/core/composition/types';

import type { MainDatabaseService } from '../../../../src/main/db/MainDatabaseService';
import type { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import type { ValidationService } from '../../../../src/services/kg/ValidationService';
import type { RepositoryManager } from '../../../../src/repositories/RepositoryManager';
import type { HTMLParserService } from '../../../../src/services/kg/HTMLParserService';
import type { StructuredOutputValidator } from '../../../../src/services/kg/StructuredOutputValidator';
import type { EntityService } from '../../../../src/services/kg/EntityService.types';
import type { RelationshipService } from '../../../../src/services/kg/RelationshipService.types';
import type { SearchService } from '../../../../src/services/kg/SearchService.types';
import type { SettingsService } from '../../../../src/services/kg/SettingsService';
import type { UserService } from '../../../../src/services/kg/UserService';
import type { AIWorkflowService } from '../../../../src/services/kg/AIWorkflowService';
import type { EntityMergeService } from '../../../../src/services/kg/workflows/EntityMergeService';
import type { ContactWorkflowService } from '../../../../src/services/kg/workflows/ContactWorkflowService';
import type { ContactRelationService } from '../../../../src/services/kg/workflows/ContactRelationService';
import type { DuplicateReviewService } from '../../../../src/services/kg/workflows/DuplicateReviewService';
import type { ContactHydrationService } from '../../../../src/services/kg/contacts/ContactHydrationService';
import type { DeduplicationService } from '../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import type { IntelligenceServiceFacade } from '../../../../src/services/kg/IntelligenceServiceFacade';
import type { TransformersService } from '../../../../src/services/kg/TransformersService';
import type { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import type { AIProcessManager } from '../../../../src/services/ai/AIProcessManager';
import type { EntityEmbeddingService } from '../../../../src/services/kg/EntityEmbeddingService';
import type { GmailService } from '../../../../src/services/kg/integrations/GmailService';
import type { GmailScanService } from '../../../../src/services/kg/integrations/GmailScanService';
import type { LinkedInService } from '../../../../src/services/kg/integrations/LinkedInService';
import type { OpikService } from '../../../../src/services/kg/integrations/OpikService';
import type { PostHogService } from '../../../../src/services/kg/integrations/PostHogService';
import type { AppleContactsSyncService } from '../../../../src/services/kg/integrations/AppleContactsSyncService';
import type { MacContactsChangeService } from '../../../../src/services/kg/integrations/MacContactsChangeService';
import type { WriteBackQueueService } from '../../../../src/services/kg/integrations/WriteBackQueueService';
import type { ConflictDetectionService } from '../../../../src/services/kg/integrations/ConflictDetectionService';
import type { NavigationTrackingService } from '../../../../src/services/kg/NavigationTrackingService';
import type { NetworkStatusService } from '../../../../src/services/NetworkStatusService';
import type { OfflineQueueService } from '../../../../src/services/OfflineQueueService';
import type { AppleContactsAutoSyncScheduler } from '../../../../src/services/kg/integrations/AppleContactsAutoSyncScheduler';
import type { CSVParserService } from '../../../../src/services/kg/workflows/CSVParserService';
import type { ColumnMappingService } from '../../../../src/services/kg/workflows/ColumnMappingService';
import type { DuplicateDetectionService } from '../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { BulkImportService } from '../../../../src/services/kg/workflows/BulkImportService';
import type { NoteFileService } from '../../../../src/services/kg/NoteFileService';
import type { ActivityRegistryService } from '../../../../src/services/kg/orchestration/ActivityRegistryService';
import type { ConnectorAnalyticsService } from '../../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { AISuggestionRepository } from '../../../../src/repositories/AISuggestionRepository';

describe('InfrastructureServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      InfrastructureServices['db']
    >().toEqualTypeOf<MainDatabaseService>();
    expectTypeOf<
      InfrastructureServices['transactionManager']
    >().toEqualTypeOf<TransactionManager>();
    expectTypeOf<
      InfrastructureServices['validationService']
    >().toEqualTypeOf<ValidationService>();
    expectTypeOf<
      InfrastructureServices['repositoryManager']
    >().toEqualTypeOf<RepositoryManager>();
    expectTypeOf<
      InfrastructureServices['htmlParserService']
    >().toEqualTypeOf<HTMLParserService>();
    expectTypeOf<
      InfrastructureServices['structuredOutputValidator']
    >().toEqualTypeOf<StructuredOutputValidator>();
  });
});

describe('KGCoreServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      KGCoreServices['entityService']
    >().toEqualTypeOf<EntityService>();
    expectTypeOf<
      KGCoreServices['relationshipService']
    >().toEqualTypeOf<RelationshipService>();
    expectTypeOf<
      KGCoreServices['searchService']
    >().toEqualTypeOf<SearchService>();
  });
});

describe('WorkflowServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      WorkflowServices['entityMergeService']
    >().toEqualTypeOf<EntityMergeService>();
    expectTypeOf<
      WorkflowServices['contactWorkflowService']
    >().toEqualTypeOf<ContactWorkflowService>();
    expectTypeOf<
      WorkflowServices['contactRelationService']
    >().toEqualTypeOf<ContactRelationService>();
    expectTypeOf<
      WorkflowServices['duplicateReviewService']
    >().toEqualTypeOf<DuplicateReviewService>();
    expectTypeOf<
      WorkflowServices['contactHydrationService']
    >().toEqualTypeOf<ContactHydrationService>();
    expectTypeOf<
      WorkflowServices['deduplicationService']
    >().toEqualTypeOf<DeduplicationService>();
  });

  it('does not have workflowService (requires AI)', () => {
    expectTypeOf<WorkflowServices>().not.toHaveProperty('workflowService');
  });
});

describe('ElectronWorkflowServices', () => {
  it('extends WorkflowServices and adds workflowService', () => {
    expectTypeOf<
      ElectronWorkflowServices['workflowService']
    >().toEqualTypeOf<AIWorkflowService>();
    // Still has base fields
    expectTypeOf<
      ElectronWorkflowServices['entityMergeService']
    >().toEqualTypeOf<EntityMergeService>();
  });
});

describe('UserSettingsServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      UserSettingsServices['settingsService']
    >().toEqualTypeOf<SettingsService>();
    expectTypeOf<
      UserSettingsServices['userService']
    >().toEqualTypeOf<UserService>();
  });
});

describe('IntelligenceServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      IntelligenceServices['intelligenceService']
    >().toEqualTypeOf<IntelligenceServiceFacade>();
    expectTypeOf<
      IntelligenceServices['transformersService']
    >().toEqualTypeOf<TransformersService>();
    expectTypeOf<
      IntelligenceServices['aiProviderManager']
    >().toEqualTypeOf<AIProviderManager>();
    expectTypeOf<
      IntelligenceServices['aiProcessManager']
    >().toEqualTypeOf<AIProcessManager>();
    expectTypeOf<
      IntelligenceServices['entityEmbeddingService']
    >().toEqualTypeOf<EntityEmbeddingService>();
  });
});

describe('IntegrationServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      IntegrationServices['gmailService']
    >().toEqualTypeOf<GmailService>();
    expectTypeOf<
      IntegrationServices['gmailScanService']
    >().toEqualTypeOf<GmailScanService>();
    expectTypeOf<
      IntegrationServices['linkedinService']
    >().toEqualTypeOf<LinkedInService>();
    expectTypeOf<
      IntegrationServices['opikService']
    >().toEqualTypeOf<OpikService>();
    expectTypeOf<
      IntegrationServices['postHogService']
    >().toEqualTypeOf<PostHogService>();
    expectTypeOf<
      IntegrationServices['appleSyncService']
    >().toEqualTypeOf<AppleContactsSyncService>();
    expectTypeOf<
      IntegrationServices['macContactsChangeService']
    >().toEqualTypeOf<MacContactsChangeService>();
    expectTypeOf<
      IntegrationServices['writeBackQueueService']
    >().toEqualTypeOf<WriteBackQueueService>();
    expectTypeOf<
      IntegrationServices['conflictDetectionService']
    >().toEqualTypeOf<ConflictDetectionService>();
    expectTypeOf<
      IntegrationServices['navigationTrackingService']
    >().toEqualTypeOf<NavigationTrackingService>();
    expectTypeOf<
      IntegrationServices['networkStatusService']
    >().toEqualTypeOf<NetworkStatusService>();
    expectTypeOf<
      IntegrationServices['offlineQueueService']
    >().toEqualTypeOf<OfflineQueueService>();
    expectTypeOf<
      IntegrationServices['autoSyncScheduler']
    >().toEqualTypeOf<AppleContactsAutoSyncScheduler>();
  });
});

describe('CSVImportServices', () => {
  it('has correct field types', () => {
    expectTypeOf<
      CSVImportServices['csvParserService']
    >().toEqualTypeOf<CSVParserService>();
    expectTypeOf<
      CSVImportServices['columnMappingService']
    >().toEqualTypeOf<ColumnMappingService>();
    expectTypeOf<
      CSVImportServices['duplicateDetectionService']
    >().toEqualTypeOf<DuplicateDetectionService>();
    expectTypeOf<
      CSVImportServices['bulkImportService']
    >().toEqualTypeOf<BulkImportService>();
  });
});

describe('SharedServices', () => {
  it('composes infrastructure, kgCore, workflows, userSettings', () => {
    expectTypeOf<
      SharedServices['infrastructure']
    >().toEqualTypeOf<InfrastructureServices>();
    expectTypeOf<SharedServices['kgCore']>().toEqualTypeOf<KGCoreServices>();
    expectTypeOf<
      SharedServices['workflows']
    >().toEqualTypeOf<WorkflowServices>();
    expectTypeOf<
      SharedServices['userSettings']
    >().toEqualTypeOf<UserSettingsServices>();
  });
});

describe('ElectronServices', () => {
  it('extends SharedServices with electron-specific additions', () => {
    expectTypeOf<
      ElectronServices['workflows']
    >().toEqualTypeOf<ElectronWorkflowServices>();
    expectTypeOf<
      ElectronServices['intelligence']
    >().toEqualTypeOf<IntelligenceServices>();
    expectTypeOf<
      ElectronServices['integrations']
    >().toEqualTypeOf<IntegrationServices>();
    expectTypeOf<
      ElectronServices['csvImport']
    >().toEqualTypeOf<CSVImportServices>();
    expectTypeOf<
      ElectronServices['noteFileService']
    >().toEqualTypeOf<NoteFileService>();
    expectTypeOf<
      ElectronServices['activityRegistryService']
    >().toEqualTypeOf<ActivityRegistryService>();
    expectTypeOf<
      ElectronServices['connectorAnalytics']
    >().toEqualTypeOf<ConnectorAnalyticsService | null>();
    expectTypeOf<
      ElectronServices['suggestionRepository']
    >().toEqualTypeOf<AISuggestionRepository>();
    // Still has infrastructure and userSettings from SharedServices
    expectTypeOf<
      ElectronServices['infrastructure']
    >().toEqualTypeOf<InfrastructureServices>();
    expectTypeOf<
      ElectronServices['userSettings']
    >().toEqualTypeOf<UserSettingsServices>();
  });
});

describe('McpServices', () => {
  it('extends SharedServices and adds noteFileService', () => {
    expectTypeOf<
      McpServices['infrastructure']
    >().toEqualTypeOf<InfrastructureServices>();
    expectTypeOf<McpServices['kgCore']>().toEqualTypeOf<KGCoreServices>();
    expectTypeOf<McpServices['workflows']>().toEqualTypeOf<WorkflowServices>();
    expectTypeOf<
      McpServices['userSettings']
    >().toEqualTypeOf<UserSettingsServices>();
    expectTypeOf<
      McpServices['noteFileService']
    >().toEqualTypeOf<NoteFileService>();
  });
});

describe('CoreBootstrapOptions', () => {
  it('has correct field types', () => {
    expectTypeOf<CoreBootstrapOptions['dbPath']>().toEqualTypeOf<string>();
    expectTypeOf<CoreBootstrapOptions['busyTimeout']>().toEqualTypeOf<
      number | undefined
    >();
  });
});

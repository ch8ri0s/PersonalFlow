# Contact Modal Workflow Architecture

**Version:** 1.0
**Date:** 2025-09-29
**Status:** Approved
**Author:** Claude (Senior Software Architect)

---

## Executive Summary

This document defines the architecture for PersonalFlow's contact creation modal workflow, designed as a **state machine-driven, backend-orchestrated decision flow** that maintains separation of concerns while providing excellent debuggability and user experience.

**Key Architectural Decisions:**
- **Single IPC workflow handler** (`workflow:contact:create`) with step-based execution
- **Backend returns actionable decisions** at each step (validate → dedup → company → create)
- **UI orchestrates workflow progression**, backend provides business logic decisions
- **WorkflowService orchestrates** EntityService, SearchService, and IntelligenceService
- **Comprehensive error handling** with rollback and recovery strategies
- **Observable workflow state** for debugging and metrics

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Service Layer Design](#service-layer-design)
3. [IPC Handler Design](#ipc-handler-design)
4. [Backend Decision Flow](#backend-decision-flow)
5. [Data Flow & State Management](#data-flow--state-management)
6. [Error Handling & Rollback](#error-handling--rollback)
7. [Debugging & Observability](#debugging--observability)
8. [Implementation Roadmap](#implementation-roadmap)

---

## Architecture Overview

### Architectural Pattern: State Machine with Backend Orchestration

```
┌─────────────────────────────────────────────────────────────────┐
│                        UI Layer (React)                          │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  ContactModal Component (State Machine Driver)           │  │
│  │  - Displays current step UI                              │  │
│  │  - Sends data to backend via IPC                         │  │
│  │  - Receives decision from backend                        │  │
│  │  - Updates UI based on decision.nextStep                 │  │
│  └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                            │ IPC: workflow:contact:create
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                   Main Process (Electron)                        │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  IPC Handler: workflow:contact:create                    │  │
│  │  - Single unified handler                                │  │
│  │  - Routes to WorkflowService                             │  │
│  │  - Returns WorkflowDecision to UI                        │  │
│  └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│               WorkflowService (Backend Orchestrator)             │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  processContactCreationStep(currentStep, data)           │  │
│  │  - Validates input data                                  │  │
│  │  - Checks for duplicates (SearchService)                 │  │
│  │  - Matches companies (SearchService + IntelligenceService)│  │
│  │  - Creates entities (EntityService)                      │  │
│  │  - Returns WorkflowDecision with nextStep                │  │
│  └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
             │                    │                    │
             ▼                    ▼                    ▼
    ┌───────────────┐   ┌──────────────┐   ┌────────────────┐
    │EntityService  │   │SearchService │   │Intelligence    │
    │               │   │              │   │Service         │
    │- createEntity │   │- findDups    │   │- extractCompany│
    │- updateEntity │   │- findCompany │   │- analyzeDup    │
    └───────────────┘   └──────────────┘   └────────────────┘
```

### Core Design Principles

1. **Backend Orchestration**: Business logic lives in backend services, not UI
2. **Single IPC Endpoint**: One workflow handler manages entire flow
3. **Actionable Decisions**: Backend returns structured decisions, not raw data
4. **Transactional Integrity**: All database operations wrapped in transactions
5. **Observable State**: Every decision logged for debugging and analytics
6. **Graceful Degradation**: Optional steps (AI) fallback to manual workflow

---

## Service Layer Design

### WorkflowService Extension

The existing `WorkflowService` will be extended with a new method for contact creation workflow orchestration.

#### New Method: `processContactCreationStep`

```typescript
/**
 * Process a single step in the contact creation workflow
 * Returns a decision object that tells the UI what to do next
 */
async processContactCreationStep(
  options: ContactCreationStepOptions
): Promise<ServiceResult<WorkflowDecision>>
```

#### Core Architecture

```typescript
// Location: /src/services/kg/WorkflowService.ts

export interface ContactCreationStepOptions {
  step: ContactCreationStep;
  contact_data: ContactFormData;
  user_selections?: {
    merge_decision?: 'skip' | 'merge' | 'create_new';
    selected_duplicate_id?: string;
    company_decision?: 'skip' | 'link' | 'create_new';
    selected_company_id?: string;
  };
  workflow_id?: string; // For resuming workflows
  user_id?: string;
}

export type ContactCreationStep =
  | 'validate'
  | 'check_duplicates'
  | 'resolve_company'
  | 'create_entities'
  | 'complete';

export interface WorkflowDecision {
  success: boolean;
  workflow_id: string;
  current_step: ContactCreationStep;
  next_step: ContactCreationStep | null;

  // Decision type determines UI behavior
  decision:
    | { type: 'continue' } // Proceed to next step automatically
    | { type: 'error'; error: string; field?: string } // Show error
    | { type: 'user_input_required'; data: any }; // Wait for user decision

  // Step-specific data for UI
  data?: {
    validation_errors?: ValidationError[];
    duplicate_candidates?: DuplicateCandidate[];
    company_candidates?: CompanyCandidate[];
    created_contact?: Entity;
    created_relations?: Relation[];
  };

  // Metadata for debugging
  metadata: {
    step_duration_ms: number;
    services_called: string[];
    confidence_scores?: Record<string, number>;
    timestamp: string;
  };
}

export interface ContactFormData {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  company_name?: string;
  job_title?: string;
  bio?: string;
  linkedin_url?: string;
  notes?: string;
  tags?: string[];
  custom_fields?: Record<string, any>;
}

export interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface DuplicateCandidate {
  entity: Entity;
  similarity: number;
  match_type: 'exact_email' | 'exact_phone' | 'name_similarity' | 'ai_semantic';
  matching_fields: string[];
  recommended_action: 'merge' | 'skip' | 'review';
}

export interface CompanyCandidate {
  entity: Entity;
  similarity: number;
  match_type: 'exact_name' | 'fuzzy_name' | 'ai_enhanced';
  confidence: number;
  recommended_action: 'link' | 'create_new' | 'skip';
}
```

### Service Orchestration Pattern

```typescript
// Inside WorkflowService.processContactCreationStep()

async processContactCreationStep(
  options: ContactCreationStepOptions
): Promise<ServiceResult<WorkflowDecision>> {
  const startTime = Date.now();
  const servicesUsed: string[] = [];

  // Get or create workflow tracking
  const workflowId = options.workflow_id || uuidv4();
  const workflowState = await this.getOrCreateWorkflowState(workflowId, options);

  try {
    switch (options.step) {
      case 'validate':
        return await this.executeValidationStep(options, workflowState, servicesUsed);

      case 'check_duplicates':
        return await this.executeDeduplicationStep(options, workflowState, servicesUsed);

      case 'resolve_company':
        return await this.executeCompanyResolutionStep(options, workflowState, servicesUsed);

      case 'create_entities':
        return await this.executeEntityCreationStep(options, workflowState, servicesUsed);

      case 'complete':
        return await this.executeCompletionStep(options, workflowState);

      default:
        throw new Error(`Unknown workflow step: ${options.step}`);
    }
  } finally {
    // Always log the step execution for observability
    await this.logWorkflowStep(workflowId, options.step, {
      duration: Date.now() - startTime,
      services: servicesUsed,
    });
  }
}

// Step 1: Validation
private async executeValidationStep(
  options: ContactCreationStepOptions,
  workflowState: WorkflowState,
  servicesUsed: string[]
): Promise<ServiceResult<WorkflowDecision>> {
  servicesUsed.push('ValidationService');

  // Validate required fields
  const validationResult = await this.validationService.validateEntity(
    'Contact',
    options.contact_data
  );

  if (!validationResult.isValid) {
    return {
      success: true, // Workflow succeeded, validation failed
      data: {
        workflow_id: workflowState.id,
        current_step: 'validate',
        next_step: 'validate', // Stay on same step
        decision: {
          type: 'error',
          error: 'Validation failed',
        },
        data: {
          validation_errors: validationResult.errors.map(e => ({
            field: e.path?.[0] || 'unknown',
            message: e.message,
            severity: 'error' as const,
          })),
        },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  }

  // Validation passed - proceed to duplicate check
  return {
    success: true,
    data: {
      workflow_id: workflowState.id,
      current_step: 'validate',
      next_step: 'check_duplicates',
      decision: { type: 'continue' },
      metadata: this.buildMetadata(servicesUsed),
    },
  };
}

// Step 2: Duplicate Detection
private async executeDeduplicationStep(
  options: ContactCreationStepOptions,
  workflowState: WorkflowState,
  servicesUsed: string[]
): Promise<ServiceResult<WorkflowDecision>> {
  servicesUsed.push('SearchService');

  // Check duplicate detection settings
  const settings = await this.settingsService.getSettings('deduplication');
  const threshold = settings.data?.similarity_threshold || 0.8;
  const autoMergeThreshold = settings.data?.auto_merge_threshold || 0.95;

  // Find potential duplicates
  const duplicatesResult = await this.searchService.findDuplicates({
    entity_type: 'Contact',
    properties: options.contact_data,
    similarity_threshold: threshold,
    max_results: 5,
  });

  if (!duplicatesResult.success || !duplicatesResult.data || duplicatesResult.data.length === 0) {
    // No duplicates found - proceed to company resolution
    return {
      success: true,
      data: {
        workflow_id: workflowState.id,
        current_step: 'check_duplicates',
        next_step: 'resolve_company',
        decision: { type: 'continue' },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  }

  // Found duplicates - check if we can auto-merge
  const topDuplicate = duplicatesResult.data[0];

  if (topDuplicate.similarity >= autoMergeThreshold && settings.data?.auto_merge_enabled) {
    // Auto-merge with highest confidence match
    servicesUsed.push('IntelligenceService');

    // Use AI to analyze if this is truly a duplicate
    const aiAnalysis = await this.intelligenceService.analyzeForDuplication(
      options.contact_data,
      topDuplicate.entity
    );

    if (aiAnalysis.data?.isDuplicate && aiAnalysis.data.confidence >= 0.9) {
      // Proceed to merge
      await this.updateWorkflowState(workflowState.id, {
        merge_decision: 'merge',
        selected_duplicate_id: topDuplicate.entity.id,
      });

      return {
        success: true,
        data: {
          workflow_id: workflowState.id,
          current_step: 'check_duplicates',
          next_step: 'create_entities', // Skip company, merge existing
          decision: { type: 'continue' },
          data: {
            duplicate_candidates: [this.toDuplicateCandidate(topDuplicate, aiAnalysis.data)],
          },
          metadata: this.buildMetadata(servicesUsed),
        },
      };
    }
  }

  // Manual review required
  return {
    success: true,
    data: {
      workflow_id: workflowState.id,
      current_step: 'check_duplicates',
      next_step: 'check_duplicates', // Wait for user decision
      decision: {
        type: 'user_input_required',
        data: {
          message: `Found ${duplicatesResult.data.length} potential duplicate(s)`,
          options: ['merge', 'create_new', 'skip'],
        },
      },
      data: {
        duplicate_candidates: duplicatesResult.data.map(d =>
          this.toDuplicateCandidate(d)
        ),
      },
      metadata: this.buildMetadata(servicesUsed),
    },
  };
}

// Step 3: Company Resolution
private async executeCompanyResolutionStep(
  options: ContactCreationStepOptions,
  workflowState: WorkflowState,
  servicesUsed: string[]
): Promise<ServiceResult<WorkflowDecision>> {
  // If no company name provided, skip this step
  if (!options.contact_data.company_name) {
    return {
      success: true,
      data: {
        workflow_id: workflowState.id,
        current_step: 'resolve_company',
        next_step: 'create_entities',
        decision: { type: 'continue' },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  }

  servicesUsed.push('SearchService');

  // Search for existing companies
  const companySearch = await this.searchService.search({
    query: options.contact_data.company_name,
    entity_types: ['Company'],
    limit: 5,
  });

  if (!companySearch.data || companySearch.data.length === 0) {
    // No matching companies - will create new one
    return {
      success: true,
      data: {
        workflow_id: workflowState.id,
        current_step: 'resolve_company',
        next_step: 'create_entities',
        decision: { type: 'continue' },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  }

  // Found potential matches
  const candidates = companySearch.data.map(result => {
    const similarity = this.calculateCompanySimilarity(
      options.contact_data.company_name!,
      result.entity.name
    );

    return {
      entity: result.entity,
      similarity,
      match_type: similarity > 0.9 ? 'exact_name' : 'fuzzy_name',
      confidence: similarity,
      recommended_action: similarity > 0.9 ? 'link' : 'review',
    } as CompanyCandidate;
  });

  // Auto-link if high confidence match
  const topMatch = candidates[0];
  if (topMatch.similarity >= 0.95) {
    await this.updateWorkflowState(workflowState.id, {
      company_decision: 'link',
      selected_company_id: topMatch.entity.id,
    });

    return {
      success: true,
      data: {
        workflow_id: workflowState.id,
        current_step: 'resolve_company',
        next_step: 'create_entities',
        decision: { type: 'continue' },
        data: { company_candidates: [topMatch] },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  }

  // Ask user to choose
  return {
    success: true,
    data: {
      workflow_id: workflowState.id,
      current_step: 'resolve_company',
      next_step: 'resolve_company',
      decision: {
        type: 'user_input_required',
        data: {
          message: `Found ${candidates.length} similar compan${candidates.length === 1 ? 'y' : 'ies'}`,
          options: ['link', 'create_new', 'skip'],
        },
      },
      data: { company_candidates: candidates },
      metadata: this.buildMetadata(servicesUsed),
    },
  };
}

// Step 4: Entity Creation
private async executeEntityCreationStep(
  options: ContactCreationStepOptions,
  workflowState: WorkflowState,
  servicesUsed: string[]
): Promise<ServiceResult<WorkflowDecision>> {
  servicesUsed.push('EntityService', 'RelationshipService');

  // Execute within transaction
  return await this.transactionManager.executeWithRetry(async () => {
    // Check if merging with existing contact
    if (workflowState.user_selections?.merge_decision === 'merge') {
      const duplicateId = workflowState.user_selections.selected_duplicate_id!;

      // Update existing entity with new data
      const updateResult = await this.entityService.updateEntity({
        id: duplicateId,
        data: options.contact_data,
        userId: options.user_id,
      });

      if (!updateResult.success || !updateResult.data) {
        throw new Error('Failed to merge contact');
      }

      return {
        success: true,
        data: {
          workflow_id: workflowState.id,
          current_step: 'create_entities',
          next_step: 'complete',
          decision: { type: 'continue' },
          data: {
            created_contact: updateResult.data,
            created_relations: [],
          },
          metadata: this.buildMetadata(servicesUsed),
        },
      };
    }

    // Create new contact entity
    const contactResult = await this.entityService.createEntity({
      type: 'Contact',
      data: options.contact_data,
      userId: options.user_id,
    });

    if (!contactResult.success || !contactResult.data) {
      throw new Error('Failed to create contact entity');
    }

    const contact = contactResult.data;
    const relations: Relation[] = [];

    // Create or link to company
    if (options.contact_data.company_name) {
      let companyId: string;

      if (workflowState.user_selections?.company_decision === 'link') {
        companyId = workflowState.user_selections.selected_company_id!;
      } else {
        // Create new company entity
        const companyResult = await this.entityService.createEntity({
          type: 'Company',
          data: {
            name: options.contact_data.company_name,
            company_name: options.contact_data.company_name,
          },
          userId: options.user_id,
        });

        if (companyResult.data) {
          companyId = companyResult.data.id;
        }
      }

      // Create relationship
      if (companyId!) {
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: companyId,
          type: 'works_at',
          properties: {
            title: options.contact_data.job_title,
          },
          userId: options.user_id,
        });

        if (relationResult.data) {
          relations.push(relationResult.data);
        }
      }
    }

    // Create email entity and relation
    if (options.contact_data.email) {
      const emailResult = await this.entityService.createEntity({
        type: 'Email',
        data: { address: options.contact_data.email },
        userId: options.user_id,
      });

      if (emailResult.data) {
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: emailResult.data.id,
          type: 'has_email',
          properties: { is_primary: true },
          userId: options.user_id,
        });

        if (relationResult.data) {
          relations.push(relationResult.data);
        }
      }
    }

    // Create phone entity and relation
    if (options.contact_data.phone) {
      const phoneResult = await this.entityService.createEntity({
        type: 'Phone',
        data: { number: options.contact_data.phone },
        userId: options.user_id,
      });

      if (phoneResult.data) {
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: phoneResult.data.id,
          type: 'has_phone',
          properties: { phone_type: 'mobile' },
          userId: options.user_id,
        });

        if (relationResult.data) {
          relations.push(relationResult.data);
        }
      }
    }

    return {
      success: true,
      data: {
        workflow_id: workflowState.id,
        current_step: 'create_entities',
        next_step: 'complete',
        decision: { type: 'continue' },
        data: {
          created_contact: contact,
          created_relations: relations,
        },
        metadata: this.buildMetadata(servicesUsed),
      },
    };
  });
}

// Step 5: Completion
private async executeCompletionStep(
  options: ContactCreationStepOptions,
  workflowState: WorkflowState
): Promise<ServiceResult<WorkflowDecision>> {
  // Mark workflow as complete
  await this.completeWorkflow(workflowState.id);

  return {
    success: true,
    data: {
      workflow_id: workflowState.id,
      current_step: 'complete',
      next_step: null,
      decision: { type: 'continue' },
      metadata: this.buildMetadata([]),
    },
  };
}
```

### Configuration Management via SettingsService

Workflow behavior is controlled by settings stored as entities:

```typescript
// Deduplication settings
{
  type: 'Setting',
  name: 'deduplication_config',
  properties: {
    similarity_threshold: 0.8,
    auto_merge_threshold: 0.95,
    auto_merge_enabled: true,
    use_ai_analysis: true,
  }
}

// Company matching settings
{
  type: 'Setting',
  name: 'company_matching_config',
  properties: {
    fuzzy_match_threshold: 0.85,
    auto_link_threshold: 0.95,
    create_new_on_no_match: true,
  }
}
```

---

## IPC Handler Design

### Single Unified Handler

```typescript
// Location: /src/electron/handlers/unifiedHandlers.ts

// Add to registerAllHandlers() function:

ipcMain.handle('workflow:contact:create', async (_, params: ContactCreationStepOptions) => {
  try {
    const startTime = Date.now();

    logger.info('Contact creation workflow step', {
      step: params.step,
      workflow_id: params.workflow_id,
      has_selections: !!params.user_selections,
    });

    const result = await services.workflowService?.processContactCreationStep(params);

    logger.info('Contact creation workflow step completed', {
      step: params.step,
      next_step: result?.data?.next_step,
      decision_type: result?.data?.decision.type,
      duration: Date.now() - startTime,
    });

    return result;
  } catch (error) {
    logger.error('Contact creation workflow error', {
      step: params.step,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown workflow error',
    };
  }
});
```

### Type-Safe Request/Response Interfaces

```typescript
// Location: /src/types/workflow.ts

import type { Entity, EntityType } from '../services/kg/EntityService';
import type { Relation } from '../services/kg/RelationshipService';

export type ContactCreationStep =
  | 'validate'
  | 'check_duplicates'
  | 'resolve_company'
  | 'create_entities'
  | 'complete';

export interface ContactCreationStepOptions {
  step: ContactCreationStep;
  contact_data: ContactFormData;
  user_selections?: UserSelections;
  workflow_id?: string;
  user_id?: string;
}

export interface ContactFormData {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  company_name?: string;
  job_title?: string;
  bio?: string;
  linkedin_url?: string;
  notes?: string;
  tags?: string[];
  custom_fields?: Record<string, any>;
}

export interface UserSelections {
  merge_decision?: 'skip' | 'merge' | 'create_new';
  selected_duplicate_id?: string;
  company_decision?: 'skip' | 'link' | 'create_new';
  selected_company_id?: string;
}

export interface WorkflowDecision {
  success: boolean;
  workflow_id: string;
  current_step: ContactCreationStep;
  next_step: ContactCreationStep | null;
  decision: WorkflowDecisionType;
  data?: WorkflowStepData;
  metadata: WorkflowMetadata;
}

export type WorkflowDecisionType =
  | { type: 'continue' }
  | { type: 'error'; error: string; field?: string }
  | { type: 'user_input_required'; data: { message: string; options: string[] } };

export interface WorkflowStepData {
  validation_errors?: ValidationError[];
  duplicate_candidates?: DuplicateCandidate[];
  company_candidates?: CompanyCandidate[];
  created_contact?: Entity;
  created_relations?: Relation[];
}

export interface WorkflowMetadata {
  step_duration_ms: number;
  services_called: string[];
  confidence_scores?: Record<string, number>;
  timestamp: string;
}

export interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface DuplicateCandidate {
  entity: Entity;
  similarity: number;
  match_type: 'exact_email' | 'exact_phone' | 'name_similarity' | 'ai_semantic';
  matching_fields: string[];
  recommended_action: 'merge' | 'skip' | 'review';
}

export interface CompanyCandidate {
  entity: Entity;
  similarity: number;
  match_type: 'exact_name' | 'fuzzy_name' | 'ai_enhanced';
  confidence: number;
  recommended_action: 'link' | 'create_new' | 'skip';
}
```

### Renderer-Side Type-Safe IPC

```typescript
// Location: /src/preload/index.ts (update contextBridge)

contextBridge.exposeInMainWorld('electronAPI', {
  // ... existing APIs ...

  workflow: {
    processContactCreationStep: (params: ContactCreationStepOptions) =>
      ipcRenderer.invoke('workflow:contact:create', params),
  },
});

// Location: /src/renderer/src/types/electron.d.ts

interface ElectronAPI {
  // ... existing APIs ...

  workflow: {
    processContactCreationStep: (
      params: ContactCreationStepOptions
    ) => Promise<ServiceResult<WorkflowDecision>>;
  };
}
```

---

## Backend Decision Flow

### Complete State Machine Diagram

```
┌─────────────┐
│   START     │
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────────────┐
│  STEP 1: VALIDATE                       │
│  - Validate required fields             │
│  - Sanitize input data                  │
│  - Check field formats                  │
│                                         │
│  Decisions:                             │
│  ✓ Valid → CONTINUE to check_duplicates│
│  ✗ Invalid → ERROR (stay on validate)  │
└──────┬──────────────────────────────────┘
       │ Valid
       ▼
┌─────────────────────────────────────────┐
│  STEP 2: CHECK_DUPLICATES               │
│  - Search for duplicates (threshold)    │
│  - Calculate similarity scores          │
│  - Use AI for semantic matching         │
│                                         │
│  Decisions:                             │
│  • No duplicates → CONTINUE to company  │
│  • High confidence (>0.95) → AUTO-MERGE │
│  • Medium confidence → USER_INPUT       │
│                                         │
│  User choices:                          │
│  - merge → go to create_entities (merge)│
│  - create_new → go to resolve_company   │
│  - skip → go to resolve_company         │
└──────┬──────────────────────────────────┘
       │ No dups / Skip / Create new
       ▼
┌─────────────────────────────────────────┐
│  STEP 3: RESOLVE_COMPANY                │
│  - Search for matching companies        │
│  - Calculate name similarity            │
│  - Check for exact/fuzzy matches        │
│                                         │
│  Decisions:                             │
│  • No company name → CONTINUE to create │
│  • No matches → CONTINUE (will create)  │
│  • High confidence (>0.95) → AUTO-LINK  │
│  • Medium confidence → USER_INPUT       │
│                                         │
│  User choices:                          │
│  - link → select company & create       │
│  - create_new → create new company      │
│  - skip → create without company        │
└──────┬──────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────┐
│  STEP 4: CREATE_ENTITIES                │
│  [TRANSACTION BEGIN]                    │
│  - Create contact entity                │
│  - Create/link company entity           │
│  - Create email entity + relation       │
│  - Create phone entity + relation       │
│  - Create tags if provided              │
│  [TRANSACTION COMMIT]                   │
│                                         │
│  Decisions:                             │
│  ✓ Success → CONTINUE to complete       │
│  ✗ Error → ROLLBACK & ERROR             │
└──────┬──────────────────────────────────┘
       │ Success
       ▼
┌─────────────────────────────────────────┐
│  STEP 5: COMPLETE                       │
│  - Mark workflow complete               │
│  - Log success metrics                  │
│  - Return created entities              │
│                                         │
│  Decision: END (null next_step)         │
└─────────────────────────────────────────┘
```

### Decision Logic Table

| Step | Condition | Decision Type | Next Step | Requires User Input |
|------|-----------|---------------|-----------|---------------------|
| validate | All fields valid | continue | check_duplicates | No |
| validate | Validation errors | error | validate | No |
| check_duplicates | No duplicates found | continue | resolve_company | No |
| check_duplicates | Similarity >= 0.95 + AI confirms | continue | create_entities | No (auto-merge) |
| check_duplicates | 0.8 <= Similarity < 0.95 | user_input_required | check_duplicates | Yes |
| check_duplicates | User selects "merge" | continue | create_entities | No |
| check_duplicates | User selects "create_new" | continue | resolve_company | No |
| resolve_company | No company name | continue | create_entities | No |
| resolve_company | No matches found | continue | create_entities | No |
| resolve_company | Similarity >= 0.95 | continue | create_entities | No (auto-link) |
| resolve_company | 0.8 <= Similarity < 0.95 | user_input_required | resolve_company | Yes |
| resolve_company | User selects "link" | continue | create_entities | No |
| resolve_company | User selects "create_new" | continue | create_entities | No |
| create_entities | All entities created | continue | complete | No |
| create_entities | Transaction fails | error | create_entities | No (can retry) |
| complete | Workflow finished | continue | null | No |

### Threshold Configuration

Thresholds are retrieved from SettingsService and can be adjusted per-user or globally:

```typescript
// Example threshold configuration
const thresholds = {
  deduplication: {
    search_threshold: 0.8,        // Minimum to show as duplicate
    auto_merge_threshold: 0.95,   // Auto-merge without asking
    ai_analysis_threshold: 0.85,  // When to use AI for confirmation
  },
  company_matching: {
    fuzzy_threshold: 0.85,        // Minimum for fuzzy match
    auto_link_threshold: 0.95,    // Auto-link without asking
    create_on_no_match: true,     // Auto-create if no match
  },
};
```

---

## Data Flow & State Management

### Workflow State Persistence

Workflow state is stored in the database to support:
- Resuming interrupted workflows
- Debugging failed workflows
- Analytics and metrics

```sql
-- Workflow execution table (already exists in WorkflowService)
CREATE TABLE IF NOT EXISTS workflow_executions (
  id TEXT PRIMARY KEY,
  workflow_name TEXT NOT NULL,
  status TEXT NOT NULL, -- 'running' | 'completed' | 'failed' | 'paused'
  current_step TEXT,
  context JSON, -- Stores workflow state
  results JSON, -- Stores step results
  error TEXT,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  user_id TEXT
);

-- Context structure for contact creation:
{
  "workflow_type": "contact_creation",
  "contact_data": { ... },
  "user_selections": {
    "merge_decision": "merge",
    "selected_duplicate_id": "uuid-123",
    "company_decision": "link",
    "selected_company_id": "uuid-456"
  },
  "step_history": [
    { "step": "validate", "timestamp": "2025-09-29T10:00:00Z", "result": "success" },
    { "step": "check_duplicates", "timestamp": "2025-09-29T10:00:01Z", "result": "user_input_required" }
  ]
}
```

### UI State Management

The UI maintains minimal state - just enough to drive the modal:

```typescript
// React component state
interface ContactModalState {
  currentStep: ContactCreationStep;
  workflowId: string | null;
  formData: ContactFormData;
  decision: WorkflowDecision | null;
  isLoading: boolean;
  error: string | null;
}

// State transitions
const handleNextStep = async () => {
  setIsLoading(true);
  setError(null);

  try {
    const result = await window.electronAPI.workflow.processContactCreationStep({
      step: currentStep,
      contact_data: formData,
      user_selections: userSelections,
      workflow_id: workflowId,
    });

    if (!result.success) {
      setError(result.error || 'Unknown error');
      return;
    }

    const decision = result.data!;
    setWorkflowId(decision.workflow_id);
    setDecision(decision);

    // Handle decision
    switch (decision.decision.type) {
      case 'continue':
        if (decision.next_step) {
          setCurrentStep(decision.next_step);
          // If next step is automatic, trigger it
          if (!requiresUserInput(decision.next_step)) {
            setTimeout(() => handleNextStep(), 100);
          }
        } else {
          // Workflow complete
          onComplete(decision.data?.created_contact);
        }
        break;

      case 'error':
        setError(decision.decision.error);
        break;

      case 'user_input_required':
        // Show appropriate UI for user decision
        // State remains on current step until user chooses
        break;
    }
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unknown error');
  } finally {
    setIsLoading(false);
  }
};
```

### Request/Response Flow

```
UI Component                IPC                Backend (WorkflowService)
     │                       │                            │
     │  Initial submission   │                            │
     ├──────────────────────>│  workflow:contact:create  │
     │  step: 'validate'     ├───────────────────────────>│
     │  data: { ... }        │                            │
     │                       │                            │ Validate data
     │                       │                            │
     │  WorkflowDecision     │<───────────────────────────┤
     │<──────────────────────┤  decision: 'continue'      │
     │  next: 'check_dups'   │  next_step: 'check_dups'   │
     │                       │                            │
     │  Auto-trigger next    │                            │
     ├──────────────────────>│  workflow:contact:create  │
     │  step: 'check_dups'   ├───────────────────────────>│
     │  workflow_id: 'w-123' │                            │
     │                       │                            │ Search duplicates
     │                       │                            │
     │  WorkflowDecision     │<───────────────────────────┤
     │<──────────────────────┤  decision: 'user_input'    │
     │  next: 'check_dups'   │  data: [duplicate1, ...]   │
     │  (wait for user)      │                            │
     │                       │                            │
     │  User selects merge   │                            │
     ├──────────────────────>│  workflow:contact:create  │
     │  step: 'check_dups'   ├───────────────────────────>│
     │  selections: {        │                            │
     │    merge: true,       │                            │ Record choice
     │    id: 'dup-456'      │                            │
     │  }                    │                            │
     │                       │                            │
     │  WorkflowDecision     │<───────────────────────────┤
     │<──────────────────────┤  decision: 'continue'      │
     │  next: 'create'       │  next_step: 'create'       │
     │                       │                            │
     │  Auto-trigger next    │                            │
     ├──────────────────────>│  workflow:contact:create  │
     │  step: 'create'       ├───────────────────────────>│
     │                       │                            │
     │                       │                            │ Create entities
     │                       │                            │ [Transaction]
     │                       │                            │
     │  WorkflowDecision     │<───────────────────────────┤
     │<──────────────────────┤  decision: 'continue'      │
     │  next: 'complete'     │  data: { contact, ... }    │
     │  data: created        │                            │
     │                       │                            │
     │  Workflow complete    │                            │
     └───────────────────────┴────────────────────────────┘
```

---

## Error Handling & Rollback

### Error Classification

```typescript
enum WorkflowErrorType {
  // User-fixable errors (show in UI, stay on step)
  VALIDATION_ERROR = 'validation_error',
  USER_CANCELLED = 'user_cancelled',

  // System errors (show error, allow retry)
  DATABASE_ERROR = 'database_error',
  TRANSACTION_ERROR = 'transaction_error',
  SERVICE_UNAVAILABLE = 'service_unavailable',

  // Critical errors (rollback and exit)
  CRITICAL_ERROR = 'critical_error',
  DATA_CORRUPTION = 'data_corruption',
}

interface WorkflowError {
  type: WorkflowErrorType;
  message: string;
  field?: string;
  recoverable: boolean;
  retry_allowed: boolean;
  rollback_required: boolean;
}
```

### Transaction Rollback Strategy

All entity creation happens within a single database transaction:

```typescript
// Inside WorkflowService.executeEntityCreationStep()

return await this.transactionManager.executeWithRetry(async () => {
  // All entity creation operations
  const contact = await this.entityService.createEntity(...);
  const email = await this.entityService.createEntity(...);
  const relation = await this.relationshipService.createRelation(...);

  // If any operation fails, entire transaction rolls back automatically
  // TransactionManager handles:
  // - Automatic rollback on error
  // - Retry with exponential backoff (3 attempts)
  // - Deadlock detection and retry

  return { contact, email, relation };
});
```

### Error Recovery Flow

```
┌────────────────────────────────────────────────────────────┐
│  Error Occurs During Workflow Step                         │
└────────────────┬───────────────────────────────────────────┘
                 │
                 ▼
        ┌────────────────────┐
        │  Classify Error    │
        └────────┬───────────┘
                 │
         ┌───────┴────────┐
         │                │
         ▼                ▼
┌──────────────┐   ┌──────────────────┐
│ Validation   │   │ System/Database  │
│ Error        │   │ Error            │
└──────┬───────┘   └──────┬───────────┘
       │                  │
       │                  │
       ▼                  ▼
┌──────────────┐   ┌──────────────────┐
│ Return       │   │ Rollback         │
│ error        │   │ Transaction      │
│ decision     │   │                  │
│              │   │ Log error        │
│ Stay on      │   │                  │
│ current step │   │ Return error     │
│              │   │ with retry       │
│ Show field   │   │ option           │
│ error        │   │                  │
└──────┬───────┘   └──────┬───────────┘
       │                  │
       │                  │
       ▼                  ▼
┌──────────────────────────────────────┐
│  UI Displays Error                   │
│  - Field-level errors (validation)   │
│  - Toast notification (system)       │
│  - Retry button (if allowed)         │
│  - Cancel button (always available)  │
└──────────────────────────────────────┘
```

### Retry Logic

```typescript
// Built into TransactionManager
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = [100, 500, 2000]; // Exponential backoff

async executeWithRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return await this.executeTransaction(operation);
    } catch (error) {
      if (attempt === MAX_RETRIES - 1) {
        // Final attempt failed
        throw error;
      }

      // Check if error is retryable
      if (!this.isRetryableError(error)) {
        throw error;
      }

      // Wait before retry
      await this.sleep(RETRY_DELAY_MS[attempt]);
      logger.warn(`Retrying transaction (attempt ${attempt + 1}/${MAX_RETRIES})`);
    }
  }

  throw new Error('Transaction failed after max retries');
}

private isRetryableError(error: any): boolean {
  // SQLite errors that are safe to retry
  const retryableErrors = [
    'SQLITE_BUSY',
    'SQLITE_LOCKED',
    'SQLITE_PROTOCOL',
  ];

  return retryableErrors.some(code =>
    error.message?.includes(code) || error.code === code
  );
}
```

### Partial Workflow Cleanup

If user cancels mid-workflow:

```typescript
async cancelWorkflow(workflowId: string): Promise<void> {
  // Get workflow state
  const workflow = await this.getWorkflowExecution(workflowId);

  if (!workflow || workflow.status === 'completed') {
    return; // Already done or doesn't exist
  }

  // Mark as cancelled
  await this.updateWorkflowStatus(workflowId, 'cancelled');

  // Check if any entities were created
  if (workflow.results?.created_entities) {
    // Optionally: Clean up partially created entities
    // For PersonalFlow: Keep entities but mark as incomplete
    for (const entityId of workflow.results.created_entities) {
      await this.entityService.updateEntity({
        id: entityId,
        data: { workflow_cancelled: true },
      });
    }
  }

  // Log cancellation for analytics
  logger.info('Workflow cancelled by user', {
    workflow_id: workflowId,
    current_step: workflow.current_step,
    entities_created: workflow.results?.created_entities?.length || 0,
  });
}
```

---

## Debugging & Observability

### Structured Logging

Every workflow step logs detailed information:

```typescript
// Location: /src/utils/logger.ts

logger.info('Workflow step started', {
  workflow_id: 'w-12345',
  workflow_type: 'contact_creation',
  step: 'check_duplicates',
  user_id: 'u-789',
  timestamp: '2025-09-29T10:00:00.000Z',
});

logger.info('Workflow step decision', {
  workflow_id: 'w-12345',
  step: 'check_duplicates',
  decision_type: 'user_input_required',
  candidates_count: 3,
  top_similarity: 0.87,
  services_called: ['SearchService', 'IntelligenceService'],
  duration_ms: 245,
});

logger.info('Workflow step completed', {
  workflow_id: 'w-12345',
  step: 'check_duplicates',
  next_step: 'check_duplicates', // Waiting for user
  total_duration_ms: 267,
});
```

### Workflow Execution Tracing

```typescript
// Helper method in WorkflowService
private async logWorkflowStep(
  workflowId: string,
  step: ContactCreationStep,
  metadata: {
    duration: number;
    services: string[];
    decision?: string;
    error?: string;
  }
): Promise<void> {
  const execution = await this.getWorkflowExecution(workflowId);

  // Append to step history
  const stepHistory = execution.context?.step_history || [];
  stepHistory.push({
    step,
    timestamp: new Date().toISOString(),
    duration_ms: metadata.duration,
    services_called: metadata.services,
    decision: metadata.decision,
    error: metadata.error,
  });

  // Update workflow execution
  await this.updateWorkflowExecution(workflowId, {
    context: {
      ...execution.context,
      step_history: stepHistory,
    },
  });
}
```

### Performance Metrics

Track key performance indicators:

```typescript
interface WorkflowMetrics {
  // Per-step timing
  step_timings: {
    validate: number;
    check_duplicates: number;
    resolve_company: number;
    create_entities: number;
  };

  // Service call counts
  service_calls: {
    ValidationService: number;
    SearchService: number;
    IntelligenceService: number;
    EntityService: number;
    RelationshipService: number;
  };

  // Deduplication metrics
  deduplication: {
    duplicates_found: number;
    auto_merge_count: number;
    user_merge_count: number;
    user_skip_count: number;
    ai_analysis_used: boolean;
  };

  // Company matching metrics
  company_matching: {
    matches_found: number;
    auto_link_count: number;
    user_link_count: number;
    new_company_created: boolean;
  };

  // Overall metrics
  total_duration_ms: number;
  user_interactions_required: number;
  workflow_completed: boolean;
}

// Store metrics in observations table for analytics
await this.storeWorkflowMetrics(workflowId, metrics);
```

### Debug Tools

```typescript
// Development-only debug handler
if (process.env.NODE_ENV === 'development') {
  ipcMain.handle('debug:workflow:inspect', async (_, workflowId: string) => {
    const execution = await services.workflowService?.getWorkflowExecution(workflowId);
    const metrics = await services.workflowService?.getWorkflowMetrics(workflowId);

    return {
      execution,
      metrics,
      step_history: execution?.context?.step_history,
      entities_created: execution?.results?.entities_created,
    };
  });
}
```

### Error Tracking

Integrate with error tracking service (optional):

```typescript
// Location: /src/services/kg/integrations/ErrorTrackingService.ts

export class ErrorTrackingService {
  async trackWorkflowError(
    workflowId: string,
    step: ContactCreationStep,
    error: Error,
    context: Record<string, any>
  ): Promise<void> {
    // Log to external service (Sentry, LogRocket, etc.)
    // For now, just enhanced local logging

    logger.error('Workflow error occurred', {
      workflow_id: workflowId,
      step,
      error_message: error.message,
      error_stack: error.stack,
      context,
      timestamp: new Date().toISOString(),
    });

    // Store in observations for later analysis
    await this.storeErrorObservation(workflowId, error, context);
  }
}
```

---

## Implementation Roadmap

### Phase 1: Core Infrastructure (Week 1)

**Objective:** Set up foundational workflow architecture

**Tasks:**
1. ✅ Create TypeScript interfaces (`/src/types/workflow.ts`)
2. ✅ Add workflow state persistence to WorkflowService
3. ✅ Implement `processContactCreationStep` skeleton
4. ✅ Create IPC handler `workflow:contact:create`
5. ✅ Add preload API exposure
6. ✅ Write unit tests for workflow state management

**Deliverables:**
- Type-safe interfaces for all workflow steps
- Database schema for workflow tracking
- IPC handler registered and tested

### Phase 2: Step Implementation (Week 2)

**Objective:** Implement each workflow step

**Tasks:**
1. ✅ Implement `executeValidationStep`
   - Integration with ValidationService
   - Field-level error handling
2. ✅ Implement `executeDeduplicationStep`
   - SearchService integration
   - IntelligenceService for AI analysis
   - Threshold configuration via SettingsService
3. ✅ Implement `executeCompanyResolutionStep`
   - Company search logic
   - Fuzzy matching
   - Auto-link vs manual decision
4. ✅ Implement `executeEntityCreationStep`
   - Transaction management
   - Entity creation (Contact, Company, Email, Phone)
   - Relationship creation
5. ✅ Implement `executeCompletionStep`
   - Metrics collection
   - Workflow finalization

**Deliverables:**
- All workflow steps functional
- Unit tests for each step
- Integration tests for happy path

### Phase 3: UI Integration (Week 3)

**Objective:** Build React modal with workflow state management

**Tasks:**
1. ✅ Create `ContactModal` component with step navigation
2. ✅ Implement form validation UI
3. ✅ Build duplicate review UI with comparison
4. ✅ Build company selection UI
5. ✅ Add loading states and progress indicators
6. ✅ Implement error display and retry logic
7. ✅ Add success confirmation and navigation

**Deliverables:**
- Fully functional contact creation modal
- Responsive UI for all decision types
- E2E tests with Playwright

### Phase 4: Observability & Polish (Week 4)

**Objective:** Add debugging tools and optimize performance

**Tasks:**
1. ✅ Implement comprehensive logging
2. ✅ Add workflow metrics collection
3. ✅ Build debug tools (dev mode only)
4. ✅ Performance optimization
5. ✅ Error tracking integration
6. ✅ Documentation and examples

**Deliverables:**
- Full observability stack
- Debug tools for development
- Performance benchmarks
- User documentation

---

## Testing Strategy

### Unit Tests

```typescript
// Location: /tests/unit/services/workflow-contact-creation.test.ts

describe('WorkflowService - Contact Creation', () => {
  describe('executeValidationStep', () => {
    it('should return error for missing required fields', async () => {
      const result = await workflowService.processContactCreationStep({
        step: 'validate',
        contact_data: { first_name: 'John' }, // Missing last_name
      });

      expect(result.data?.decision.type).toBe('error');
      expect(result.data?.data?.validation_errors).toHaveLength(1);
    });

    it('should continue to next step on valid data', async () => {
      const result = await workflowService.processContactCreationStep({
        step: 'validate',
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      expect(result.data?.decision.type).toBe('continue');
      expect(result.data?.next_step).toBe('check_duplicates');
    });
  });

  describe('executeDeduplicationStep', () => {
    it('should auto-merge on high confidence match', async () => {
      // Mock duplicate with 0.96 similarity
      mockSearchService.findDuplicates.mockResolvedValue({
        data: [{ entity: existingContact, similarity: 0.96 }],
      });

      const result = await workflowService.processContactCreationStep({
        step: 'check_duplicates',
        contact_data: contactData,
        workflow_id: workflowId,
      });

      expect(result.data?.decision.type).toBe('continue');
      expect(result.data?.next_step).toBe('create_entities');
    });

    it('should request user input on medium confidence', async () => {
      mockSearchService.findDuplicates.mockResolvedValue({
        data: [{ entity: existingContact, similarity: 0.85 }],
      });

      const result = await workflowService.processContactCreationStep({
        step: 'check_duplicates',
        contact_data: contactData,
        workflow_id: workflowId,
      });

      expect(result.data?.decision.type).toBe('user_input_required');
      expect(result.data?.data?.duplicate_candidates).toHaveLength(1);
    });
  });

  // ... more tests for each step
});
```

### Integration Tests

```typescript
// Location: /tests/integration/workflows/contact-creation.test.ts

describe('Contact Creation Workflow - Integration', () => {
  it('should complete full workflow without duplicates', async () => {
    // Step 1: Validate
    let result = await workflowService.processContactCreationStep({
      step: 'validate',
      contact_data: validContactData,
    });
    expect(result.data?.next_step).toBe('check_duplicates');
    const workflowId = result.data!.workflow_id;

    // Step 2: Check duplicates (none found)
    result = await workflowService.processContactCreationStep({
      step: 'check_duplicates',
      contact_data: validContactData,
      workflow_id: workflowId,
    });
    expect(result.data?.next_step).toBe('resolve_company');

    // Step 3: Resolve company (auto-create)
    result = await workflowService.processContactCreationStep({
      step: 'resolve_company',
      contact_data: validContactData,
      workflow_id: workflowId,
    });
    expect(result.data?.next_step).toBe('create_entities');

    // Step 4: Create entities
    result = await workflowService.processContactCreationStep({
      step: 'create_entities',
      contact_data: validContactData,
      workflow_id: workflowId,
    });
    expect(result.data?.next_step).toBe('complete');
    expect(result.data?.data?.created_contact).toBeDefined();

    // Step 5: Complete
    result = await workflowService.processContactCreationStep({
      step: 'complete',
      contact_data: validContactData,
      workflow_id: workflowId,
    });
    expect(result.data?.next_step).toBeNull();

    // Verify entities were created
    const contact = await entityService.getEntity(
      result.data!.data!.created_contact!.id
    );
    expect(contact.data).toBeDefined();
  });

  it('should handle user merge decision correctly', async () => {
    // ... test duplicate merge flow
  });

  it('should rollback on transaction failure', async () => {
    // Mock entity creation failure
    mockEntityService.createEntity.mockRejectedValue(
      new Error('Database error')
    );

    const result = await workflowService.processContactCreationStep({
      step: 'create_entities',
      contact_data: validContactData,
      workflow_id: workflowId,
    });

    expect(result.success).toBe(false);

    // Verify no entities were created (rollback successful)
    const entities = await entityService.queryEntities({
      type: 'Contact',
      properties: { email: validContactData.email },
    });
    expect(entities.data).toHaveLength(0);
  });
});
```

### E2E Tests (Playwright)

```typescript
// Location: /tests/e2e/contact-creation-modal.spec.ts

import { test, expect } from '@playwright/test';

test.describe('Contact Creation Modal', () => {
  test('should create contact with no duplicates', async ({ page }) => {
    await page.goto('/');

    // Open modal
    await page.click('[data-testid="add-contact-button"]');
    await expect(page.locator('[data-testid="contact-modal"]')).toBeVisible();

    // Fill form
    await page.fill('[data-testid="first-name-input"]', 'Jane');
    await page.fill('[data-testid="last-name-input"]', 'Smith');
    await page.fill('[data-testid="email-input"]', 'jane@example.com');
    await page.fill('[data-testid="company-input"]', 'Acme Corp');

    // Submit
    await page.click('[data-testid="submit-button"]');

    // Should skip duplicate check (none found)
    // Should auto-create company (no matches)
    // Should show success
    await expect(page.locator('[data-testid="success-message"]')).toBeVisible({
      timeout: 5000,
    });

    // Verify contact appears in list
    await page.goto('/contacts');
    await expect(page.locator('text=Jane Smith')).toBeVisible();
  });

  test('should show duplicate warning and allow merge', async ({ page }) => {
    // Create existing contact first
    await createTestContact({ email: 'john@example.com' });

    await page.goto('/');
    await page.click('[data-testid="add-contact-button"]');

    // Fill form with duplicate data
    await page.fill('[data-testid="first-name-input"]', 'John');
    await page.fill('[data-testid="last-name-input"]', 'Doe');
    await page.fill('[data-testid="email-input"]', 'john@example.com');
    await page.click('[data-testid="submit-button"]');

    // Should show duplicate warning
    await expect(page.locator('[data-testid="duplicate-warning"]')).toBeVisible();
    await expect(page.locator('text=Found 1 potential duplicate')).toBeVisible();

    // Click merge
    await page.click('[data-testid="merge-button"]');

    // Should show success
    await expect(page.locator('[data-testid="success-message"]')).toBeVisible();

    // Verify only one contact exists
    await page.goto('/contacts');
    const contacts = await page.locator('[data-testid="contact-item"]').count();
    expect(contacts).toBe(1);
  });
});
```

---

## Appendix

### Configuration Examples

#### Development Configuration

```yaml
# .env.development
WORKFLOW_AUTO_MERGE_THRESHOLD=0.95
WORKFLOW_DUPLICATE_THRESHOLD=0.8
WORKFLOW_USE_AI_DEDUP=true
WORKFLOW_LOG_LEVEL=debug
```

#### Production Configuration

```yaml
# .env.production
WORKFLOW_AUTO_MERGE_THRESHOLD=0.98  # Higher threshold for production
WORKFLOW_DUPLICATE_THRESHOLD=0.85
WORKFLOW_USE_AI_DEDUP=true
WORKFLOW_LOG_LEVEL=info
WORKFLOW_METRICS_ENABLED=true
```

### Performance Benchmarks

Target performance metrics:

| Metric | Target | Acceptable | Critical |
|--------|--------|------------|----------|
| Validation step | < 50ms | < 100ms | > 200ms |
| Duplicate check (no AI) | < 200ms | < 500ms | > 1000ms |
| Duplicate check (with AI) | < 1000ms | < 2000ms | > 5000ms |
| Company resolution | < 300ms | < 700ms | > 1500ms |
| Entity creation | < 500ms | < 1000ms | > 2000ms |
| **Total workflow (auto)** | < 2s | < 4s | > 8s |

### Security Considerations

1. **Input Validation**: All user input validated via ValidationService with Zod schemas
2. **SQL Injection**: All queries use parameterized statements
3. **XSS Prevention**: All output escaped by React by default
4. **Rate Limiting**: IPC handler should implement rate limiting for abuse prevention
5. **Audit Trail**: All workflow actions logged with user_id for accountability

### Future Enhancements

1. **Batch Contact Import**: Extend workflow for bulk contact creation
2. **LinkedIn Integration**: Auto-populate from LinkedIn profile URL
3. **Gmail Integration**: Create contacts from email signatures
4. **Smart Suggestions**: AI-powered field auto-completion
5. **Workflow Templates**: User-defined custom workflows
6. **Multi-step Undo**: Rollback individual workflow steps

---

## Conclusion

This architecture provides a **robust, maintainable, and debuggable** solution for contact creation in PersonalFlow CRM. Key strengths:

✅ **Separation of Concerns**: UI orchestrates, backend decides
✅ **Single Source of Truth**: One workflow handler, one service method
✅ **Type Safety**: Comprehensive TypeScript interfaces
✅ **Transactional Integrity**: All-or-nothing entity creation
✅ **Observable**: Comprehensive logging and metrics
✅ **Testable**: Clear boundaries for unit and integration tests
✅ **Extensible**: Easy to add new steps or decision logic

This design follows Electron best practices, aligns with PersonalFlow's Knowledge Graph architecture, and provides excellent developer experience for debugging and maintenance.

---

**Document Version History:**
- v1.0 (2025-09-29): Initial architecture specification

**References:**
- [Electron IPC Best Practices](https://www.electronjs.org/docs/latest/tutorial/ipc)
- [XState Documentation](https://xstate.js.org/docs/)
- [PersonalFlow KG Architecture](/docs/02-epics/00-overview.md)
- [Service Architecture](/docs/04-specification/01-service-architecture.md)
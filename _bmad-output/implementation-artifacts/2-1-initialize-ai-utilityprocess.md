# Story 2.1: Initialize AI UtilityProcess

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want AI processing to run in an isolated process,
So that AI operations don't block the main application and crashes don't affect my work.

## Acceptance Criteria

1. **Given** the application starts **When** initialization completes **Then** an Electron utilityProcess is spawned for AI operations **And** a MessagePort connection is established for communication **And** a health check confirms the AI process is responsive

2. **Given** the AI process crashes **When** the main process detects the crash **Then** the AI process is automatically restarted with exponential backoff **And** a maximum of 3 restart attempts are made **And** pending AI requests are rejected with an appropriate error

3. **Given** the AI process is unresponsive for more than 5 seconds **When** a health check fails **Then** a warning is logged **And** the system falls back to main thread processing if available

## Tasks / Subtasks

- [x] Task 1: Create AI UtilityProcess entry point (AC: #1)
  - [x] 1.1: Create `src/electron/ai-worker/index.ts` as utilityProcess entry point
  - [x] 1.2: Set up MessagePort listener for incoming requests
  - [x] 1.3: Implement health check response handler (ping/pong)
  - [x] 1.4: Add graceful shutdown handling

- [x] Task 2: Create AIProcessManager service (AC: #1, #2, #3)
  - [x] 2.1: Create `src/services/ai/AIProcessManager.ts`
  - [x] 2.2: Implement `spawn()` method using `utilityProcess.fork()`
  - [x] 2.3: Establish MessagePort connection on spawn
  - [x] 2.4: Implement `sendRequest()` with timeout handling
  - [x] 2.5: Add request queuing for pending operations

- [x] Task 3: Implement crash recovery (AC: #2)
  - [x] 3.1: Listen to utilityProcess 'exit' event
  - [x] 3.2: Implement exponential backoff (1s, 2s, 4s delays)
  - [x] 3.3: Track restart attempts (max 3)
  - [x] 3.4: Reject pending requests on crash with AIProcessCrashedError
  - [x] 3.5: Reset restart counter on successful health check

- [x] Task 4: Implement health monitoring (AC: #1, #3)
  - [x] 4.1: Create health check interval (every 10 seconds)
  - [x] 4.2: Send ping message, expect pong within 5 seconds
  - [x] 4.3: Log warning on health check failure
  - [x] 4.4: Set `isHealthy` flag for fallback decisions
  - [x] 4.5: Implement `getStatus()` for UI status display

- [x] Task 5: Integrate with app initialization (AC: #1)
  - [x] 5.1: Add AIProcessManager to serviceManager.ts
  - [x] 5.2: Spawn AI process after core services are ready
  - [x] 5.3: Wait for first health check before marking AI ready
  - [x] 5.4: Add AI status to application ready state

- [x] Task 6: Test coverage
  - [x] 6.1: Unit tests for AIProcessManager methods
  - [x] 6.2: Integration test for spawn/communication cycle
  - [x] 6.3: Test crash recovery with mock utilityProcess
  - [x] 6.4: Test health check timeout scenarios

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                  | Location                          | Use Instead Of        |
| --------------------- | --------------------------------- | --------------------- |
| ServiceResult pattern | `src/types/ServiceResult.ts`      | Custom error handling |
| Logger                | `src/utils/logger.ts`             | console.log           |
| ServiceManager        | `src/electron/serviceManager.ts`  | Custom DI             |
| IPC patterns          | `src/electron/handlers/migrated/` | New patterns          |

### CRITICAL: Architecture Decision Already Made

From `architecture.md`:

- **AI Worker Isolation**: Electron `utilityProcess` (NOT worker_threads)
- **Communication**: MessagePort for request/response
- **Crash Recovery**: Exponential backoff with max 3 attempts

### AIProcessManager Design

```typescript
// src/services/ai/AIProcessManager.ts
import { utilityProcess, MessagePortMain } from 'electron';

interface AIRequest {
  id: string;
  type: 'inference' | 'embedding' | 'health';
  payload: unknown;
}

interface AIResponse {
  id: string;
  success: boolean;
  result?: unknown;
  error?: string;
}

export class AIProcessManager {
  private process: Electron.UtilityProcess | null = null;
  private port: MessagePortMain | null = null;
  private pendingRequests: Map<
    string,
    { resolve: Function; reject: Function; timeout: NodeJS.Timeout }
  > = new Map();
  private restartAttempts = 0;
  private isHealthy = false;

  async spawn(): Promise<void> {
    /* ... */
  }
  async sendRequest(request: AIRequest): Promise<AIResponse> {
    /* ... */
  }
  async shutdown(): Promise<void> {
    /* ... */
  }
  getStatus(): {
    isRunning: boolean;
    isHealthy: boolean;
    restartAttempts: number;
  } {
    /* ... */
  }
}
```

### UtilityProcess Entry Point

```typescript
// src/electron/ai-worker/index.ts
process.parentPort.on('message', (event) => {
  const { data } = event;
  const port = event.ports[0];

  // Store port for bidirectional communication
  port.on('message', async (event) => {
    const request = event.data as AIRequest;

    if (request.type === 'health') {
      port.postMessage({ id: request.id, success: true, result: 'pong' });
      return;
    }

    // Handle other request types...
  });

  port.start();
});
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- All new files use established patterns
- Service follows ServiceResult pattern
- IPC messages use snake_case internally but this is internal to AI process

**Build Configuration:**

- Add ai-worker to electron-vite build config
- Entry point must be bundled separately from main process

**Testing Framework:** Vitest

- Mock `utilityProcess` from electron
- Use fake timers for timeout testing
- Integration tests may need special setup for process spawning

### Existing AI Infrastructure to Integrate With

**TransformersService** (`src/services/ai/TransformersService.ts`):

- Currently runs in main thread
- Will be moved to run inside utilityProcess
- Keep existing API, just change where it runs

**AIProviderManager** (`src/services/ai/AIProviderManager.ts`):

- Manages Ollama → Transformers fallback
- Will use AIProcessManager for Transformers calls
- Ollama calls remain in main process (external service)

### Files to Create

```
src/electron/ai-worker/index.ts                    # UtilityProcess entry point
src/services/ai/AIProcessManager.ts                # Main process manager
src/services/ai/AIProcessManager.types.ts          # Type definitions
tests/unit/services/ai/AIProcessManager.test.ts    # Unit tests
```

### Files to Modify

```
src/electron/serviceManager.ts                     # Add AIProcessManager initialization
electron.vite.config.ts                            # Add ai-worker entry point
src/services/ai/AIProviderManager.ts               # Use AIProcessManager for Transformers
```

### Pre-mortem Risk Analysis

| Risk                                     | Severity | Mitigation                                                |
| ---------------------------------------- | -------- | --------------------------------------------------------- |
| utilityProcess not available in dev mode | Medium   | Add fallback to main thread for development               |
| MessagePort serialization limits         | Low      | Keep payloads under 10MB, chunk if needed                 |
| Process spawn timing races               | Medium   | Use proper initialization sequence, wait for health check |
| electron-vite bundling issues            | Medium   | Test build early, may need custom config                  |

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#AI Worker Isolation] - Architecture decision
- [Source: Electron utilityProcess docs] - API reference
- [Source: src/services/ai/TransformersService.ts] - Existing AI service to migrate
- [Source: src/services/ai/AIProviderManager.ts] - Provider fallback logic

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5

### Code Review (2026-02-08)

**Reviewer:** Claude Opus 4.5

**Status:** PASSED with fixes

**Issues Found & Fixed:**

1. **AIProcessManager return type (M3)**: Changed `any[]` to `AIExtractedEntity[]` for `extractEntities()` method
2. **Added AIExtractedEntity type**: New interface in `AIProcessManager.types.ts` for proper typing
3. **Test update**: Fixed `intelligenceHandlers.test.ts` to expect 13 handlers instead of 4 (new queue handlers added)

**Remaining Items (Accepted as-is):**

- Hardcoded model paths (`Xenova/all-MiniLM-L6-v2`, `Xenova/flan-t5-base`) are documented in CLAUDE.md and represent canonical project constants

### Debug Log References

N/A

### Completion Notes List

- Created AIProcessManager for managing isolated AI worker process using Electron's utilityProcess
- Implemented MessagePort-based bidirectional communication between main process and worker
- Added crash recovery with exponential backoff (1s, 2s, 4s delays, max 3 attempts)
- Health monitoring runs every 10 seconds with 5-second timeout
- Worker handles: health checks, embeddings, entity extraction, and inference
- Non-blocking worker spawn - main process initialization continues while worker starts
- Graceful fallback to main thread AI if worker fails to spawn
- Added AIProcessManager to Services interface and service initialization chain
- Added shutdown handling in serviceManager.ts

### File List

**Created:**

- `src/services/ai/AIProcessManager.types.ts` - Type definitions for AI worker communication
- `src/services/ai/AIProcessManager.ts` - Main process AI worker manager
- `src/electron/ai-worker/index.ts` - UtilityProcess entry point
- `tests/unit/services/ai/AIProcessManager.test.ts` - 22 unit tests
- `tests/unit/services/ai/ai-worker.test.ts` - 19 unit tests

**Modified:**

- `electron.vite.config.js` - Added ai-worker as separate build entry point
- `src/electron/initialization/intelligence-services.ts` - Initialize AIProcessManager
- `src/electron/serviceInitialization.ts` - Added aiProcessManager to createServicesObject
- `src/electron/serviceManager.ts` - Added AIProcessManager to initialization and shutdown
- `src/types/serviceManager.ts` - Added aiProcessManager to Services interface

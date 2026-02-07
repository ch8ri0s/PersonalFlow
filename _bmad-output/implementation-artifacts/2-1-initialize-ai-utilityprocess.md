# Story 2.1: Initialize AI UtilityProcess

Status: ready-for-dev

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

- [ ] Task 1: Create AI UtilityProcess entry point (AC: #1)
  - [ ] 1.1: Create `src/electron/ai-worker/index.ts` as utilityProcess entry point
  - [ ] 1.2: Set up MessagePort listener for incoming requests
  - [ ] 1.3: Implement health check response handler (ping/pong)
  - [ ] 1.4: Add graceful shutdown handling

- [ ] Task 2: Create AIProcessManager service (AC: #1, #2, #3)
  - [ ] 2.1: Create `src/services/ai/AIProcessManager.ts`
  - [ ] 2.2: Implement `spawn()` method using `utilityProcess.fork()`
  - [ ] 2.3: Establish MessagePort connection on spawn
  - [ ] 2.4: Implement `sendRequest()` with timeout handling
  - [ ] 2.5: Add request queuing for pending operations

- [ ] Task 3: Implement crash recovery (AC: #2)
  - [ ] 3.1: Listen to utilityProcess 'exit' event
  - [ ] 3.2: Implement exponential backoff (1s, 2s, 4s delays)
  - [ ] 3.3: Track restart attempts (max 3)
  - [ ] 3.4: Reject pending requests on crash with AIProcessCrashedError
  - [ ] 3.5: Reset restart counter on successful health check

- [ ] Task 4: Implement health monitoring (AC: #1, #3)
  - [ ] 4.1: Create health check interval (every 10 seconds)
  - [ ] 4.2: Send ping message, expect pong within 5 seconds
  - [ ] 4.3: Log warning on health check failure
  - [ ] 4.4: Set `isHealthy` flag for fallback decisions
  - [ ] 4.5: Implement `getStatus()` for UI status display

- [ ] Task 5: Integrate with app initialization (AC: #1)
  - [ ] 5.1: Add AIProcessManager to serviceManager.ts
  - [ ] 5.2: Spawn AI process after core services are ready
  - [ ] 5.3: Wait for first health check before marking AI ready
  - [ ] 5.4: Add AI status to application ready state

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for AIProcessManager methods
  - [ ] 6.2: Integration test for spawn/communication cycle
  - [ ] 6.3: Test crash recovery with mock utilityProcess
  - [ ] 6.4: Test health check timeout scenarios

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

### Debug Log References

### Completion Notes List

### File List

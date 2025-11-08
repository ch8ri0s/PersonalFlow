# PersonalFlow Test Mocking Guide

## Overview

This guide explains the correct approach to mocking in PersonalFlow tests after the aggressive cleanup that removed dead/over-engineered mock implementations.

## 🎯 Mock Architecture Principles

**Key principle**: **Database-level mocking ≠ Service-level mocking**

- **Database mocks**: For testing services that use `DatabaseService`
- **Service mocks**: For testing IPC handlers/workflows that use higher-level services

**DO NOT** consolidate these two different abstraction levels.

---

## 📋 Available Mock Utilities

### 1. **Database-Level Mocking** (PREFERRED for Unit Tests)

#### `createMockDatabase()` - Primary Database Mock
**Location**: `tests/helpers/mockDatabase.ts`
**Usage**: 35+ test files
**Purpose**: Mock DatabaseService for service unit tests

\`\`\`typescript
import { createMockDatabase } from '../helpers/mockDatabase';

describe('EntityService', () => {
  const mockDb = createMockDatabase();
  const entityService = new EntityService(mockDb);

  it('should create entity', async () => {
    mockDb.db.prepare().run.mockReturnValue({ changes: 1, lastInsertRowid: 1 });
    const result = await entityService.createEntity('Contact', { first_name: 'John' });
    expect(result.success).toBe(true);
  });
});
\`\`\`

**Features**:
- Phase 2 transaction methods (\`beginTransaction\`, \`commit\`, \`rollback\`, \`withTransaction\`)
- LRU cache methods (\`getCacheStats\`, \`clearStatementCache\`)
- Basic query methods (\`query\`, \`get\`, \`run\`, \`all\`)
- Legacy compatibility (\`transaction\`, \`prepare\`)

---

### 2. **Service-Level Mocking** (For IPC/Workflow Tests)

#### \`ServiceMockFactory\` - Service Registry Mocks
**Location**: \`tests/helpers/ServiceMockFactory.ts\`
**Usage**: 21+ test files
**Purpose**: Mock higher-level services for IPC handlers and workflow tests

See /home/user/PersonalFlow/tests/README.md for full documentation.

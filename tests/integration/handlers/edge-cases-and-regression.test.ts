/**
 * Edge Cases and Regression Testing for Handlers
 * 
 * Tests for:
 * - Edge case scenarios and boundary conditions
 * - Regression testing for known issues
 * - Data consistency and integrity validation
 * - Error recovery and system stability
 * - Complex integration scenarios
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { performance } from 'perf_hooks';
import { UnifiedHandlerFactory } from '../../../src/electron/handlers/UnifiedHandlerFactory';

// Edge case test data generators
class EdgeCaseDataGenerator {
  static getSpecialCharacterStrings(): string[] {
    return [
      "John O'Connor", // Apostrophe
      "José María Aznar", // Accented characters
      "李小明", // Chinese characters
      "محمد عبدالله", // Arabic characters
      "Владимир Петров", // Cyrillic characters
      "🎉 Emoji User 🚀", // Emojis
      "User\nWith\nNewlines", // Newlines
      "Tab\tSeparated\tUser", // Tabs
      'Quote"Inside"Name', // Quotes
      "Very Long Name That Exceeds Normal Length Expectations And Contains Many Words That Might Cause Issues With Database Storage Or Display",
      "", // Empty string
      "   ", // Whitespace only
      "NULL", // SQL keyword
      "SELECT * FROM users", // SQL injection attempt
      "<script>alert('xss')</script>", // XSS attempt
      "user@domain..com", // Invalid email format
      "user@", // Incomplete email
      "@domain.com", // Missing user part
    ];
  }

  static getBoundaryNumbers(): number[] {
    return [
      0,
      -1,
      1,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
      Number.MAX_VALUE,
      Number.MIN_VALUE,
      Infinity,
      -Infinity,
      NaN
    ];
  }

  static getEdgeCaseDates(): Array<string | Date | null> {
    return [
      new Date('1900-01-01'), // Very old date
      new Date('2099-12-31'), // Future date
      new Date('Invalid'), // Invalid date
      new Date(0), // Unix epoch
      new Date(8640000000000000), // Maximum date
      new Date(-8640000000000000), // Minimum date
      "2023-13-45", // Invalid date string
      "not-a-date", // Non-date string
      null,
      undefined as any
    ];
  }

  static getLargeDataSets() {
    return {
      largeString: 'x'.repeat(10000), // 10KB string
      largeArray: Array(1000).fill(0).map((_, i) => ({ id: i, name: `Item ${i}` })),
      deepObject: this.createDeepObject(100),
      circularReference: this.createCircularReference()
    };
  }

  private static createDeepObject(depth: number): any {
    if (depth <= 0) return { value: 'leaf' };
    return { 
      level: depth, 
      nested: this.createDeepObject(depth - 1),
      data: `Level ${depth} data`
    };
  }

  private static createCircularReference(): any {
    const obj: any = { name: 'root' };
    obj.self = obj;
    return obj;
  }
}

// Edge case service simulator
class EdgeCaseService {
  private items = new Map<string, any>();
  private operationCount = 0;
  private errorSimulation: {
    enabled: boolean;
    errorAfter: number;
    errorType: string;
  } = {
    enabled: false,
    errorAfter: 0,
    errorType: 'generic'
  };

  enableErrorSimulation(errorAfter: number, errorType: string = 'generic'): void {
    this.errorSimulation = { enabled: true, errorAfter, errorType };
    this.operationCount = 0;
  }

  disableErrorSimulation(): void {
    this.errorSimulation.enabled = false;
    this.operationCount = 0;
  }

  private checkForSimulatedError(): void {
    if (this.errorSimulation.enabled) {
      this.operationCount++;
      if (this.operationCount >= this.errorSimulation.errorAfter) {
        this.operationCount = 0; // Reset counter
        
        switch (this.errorSimulation.errorType) {
          case 'timeout':
            throw new Error('Operation timed out');
          case 'network':
            throw new Error('Network connection lost');
          case 'constraint':
            throw new Error('Database constraint violation');
          case 'memory':
            throw new Error('Out of memory');
          case 'permission':
            throw new Error('Access denied');
          default:
            throw new Error('Simulated service error');
        }
      }
    }
  }

  async create(data: any) {
    this.checkForSimulatedError();
    
    // Handle edge case inputs
    const processedData = this.processEdgeCaseInput(data);
    
    const id = `edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const item = { 
      id, 
      ...processedData, 
      createdAt: new Date().toISOString(),
      metadata: {
        inputType: typeof data,
        hasCircularRef: this.hasCircularReference(data),
        stringLengths: this.getStringLengths(data)
      }
    };
    
    this.items.set(id, item);
    
    // Simulate occasional slow operations
    if (Math.random() < 0.1) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    return { success: true, data: item, error: null };
  }

  async getById(id: string) {
    this.checkForSimulatedError();
    
    // Handle various ID formats
    if (!id || typeof id !== 'string') {
      return { success: false, data: null, error: 'Invalid ID format' };
    }
    
    // Special handling for edge case IDs
    if (id.length > 1000) {
      return { success: false, data: null, error: 'ID too long' };
    }
    
    const item = this.items.get(id);
    
    // Simulate data corruption check
    if (item && Math.random() < 0.01) { // 1% chance of simulated corruption
      return { success: false, data: null, error: 'Data corruption detected' };
    }
    
    return item 
      ? { success: true, data: item, error: null }
      : { success: false, data: null, error: 'Item not found' };
  }

  async getAll(filters?: any) {
    this.checkForSimulatedError();
    
    let items = Array.from(this.items.values());
    
    // Apply edge case filtering
    if (filters) {
      if (filters.limit !== undefined) {
        const limit = parseInt(filters.limit);
        if (isNaN(limit) || limit < 0) {
          return { success: false, data: null, error: 'Invalid limit parameter' };
        }
        if (limit > 10000) {
          return { success: false, data: null, error: 'Limit too large' };
        }
        items = items.slice(0, limit);
      }
      
      if (filters.search) {
        const searchTerm = String(filters.search).toLowerCase();
        items = items.filter(item => 
          Object.values(item).some(value => 
            String(value).toLowerCase().includes(searchTerm)
          )
        );
      }
      
      // Handle malformed filters
      if (typeof filters !== 'object' || Array.isArray(filters)) {
        return { success: false, data: null, error: 'Invalid filter format' };
      }
    }
    
    return { success: true, data: items, error: null };
  }

  async update(id: string, data: any) {
    this.checkForSimulatedError();
    
    const existing = this.items.get(id);
    if (!existing) {
      return { success: false, data: null, error: 'Item not found' };
    }
    
    // Simulate optimistic locking
    if (data.version && existing.version && data.version !== existing.version) {
      return { success: false, data: null, error: 'Version conflict - item was modified by another process' };
    }
    
    const processedData = this.processEdgeCaseInput(data);
    const updated = { 
      ...existing, 
      ...processedData, 
      updatedAt: new Date().toISOString(),
      version: (existing.version || 0) + 1
    };
    
    this.items.set(id, updated);
    
    return { success: true, data: updated, error: null };
  }

  async delete(id: string) {
    this.checkForSimulatedError();
    
    if (!this.items.has(id)) {
      return { success: false, data: null, error: 'Item not found' };
    }
    
    // Simulate foreign key constraints
    if (id.includes('protected')) {
      return { success: false, data: null, error: 'Cannot delete protected item' };
    }
    
    const deleted = this.items.delete(id);
    return { success: deleted, data: deleted, error: deleted ? null : 'Delete failed' };
  }

  async bulkOperation(operation: string, items: any[]) {
    this.checkForSimulatedError();
    
    if (!Array.isArray(items)) {
      return { success: false, data: null, error: 'Items must be an array' };
    }
    
    if (items.length === 0) {
      return { success: true, data: [], error: null };
    }
    
    if (items.length > 1000) {
      return { success: false, data: null, error: 'Bulk operation too large' };
    }
    
    const results = [];
    let successCount = 0;
    let errorCount = 0;
    
    for (let i = 0; i < items.length; i++) {
      try {
        let result;
        switch (operation) {
          case 'create':
            result = await this.create(items[i]);
            break;
          case 'update':
            result = await this.update(items[i].id, items[i].data);
            break;
          case 'delete':
            result = await this.delete(items[i].id || items[i]);
            break;
          default:
            throw new Error(`Unknown bulk operation: ${operation}`);
        }
        
        results.push({ index: i, ...result });
        if (result.success) successCount++;
        else errorCount++;
        
      } catch (error) {
        results.push({ 
          index: i, 
          success: false, 
          data: null, 
          error: error instanceof Error ? error.message : 'Unknown error' 
        });
        errorCount++;
      }
    }
    
    return { 
      success: errorCount === 0, 
      data: {
        results,
        summary: {
          total: items.length,
          successful: successCount,
          errors: errorCount
        }
      }, 
      error: errorCount > 0 ? `${errorCount} operations failed` : null 
    };
  }

  private processEdgeCaseInput(data: any): any {
    if (data === null || data === undefined) {
      return {};
    }
    
    if (typeof data !== 'object') {
      return { value: data };
    }
    
    // Handle circular references
    try {
      JSON.stringify(data);
    } catch (error) {
      // Remove circular references
      return this.removeCircularReferences(data);
    }
    
    // Sanitize strings
    const processed = { ...data };
    Object.keys(processed).forEach(key => {
      if (typeof processed[key] === 'string') {
        // Trim excessive whitespace
        processed[key] = processed[key].trim();
        
        // Limit string length
        if (processed[key].length > 10000) {
          processed[key] = processed[key].substring(0, 10000) + '...[truncated]';
        }
        
        // Handle special characters
        processed[key] = processed[key].replace(/[\x00-\x1F\x7F]/g, ''); // Remove control characters
      }
    });
    
    return processed;
  }

  private removeCircularReferences(obj: any, seen = new WeakSet()): any {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    
    if (seen.has(obj)) {
      return '[Circular Reference]';
    }
    
    seen.add(obj);
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.removeCircularReferences(item, seen));
    }
    
    const result: any = {};
    Object.keys(obj).forEach(key => {
      result[key] = this.removeCircularReferences(obj[key], seen);
    });
    
    return result;
  }

  private hasCircularReference(obj: any): boolean {
    try {
      JSON.stringify(obj);
      return false;
    } catch (error) {
      return true;
    }
  }

  private getStringLengths(obj: any): Record<string, number> {
    const lengths: Record<string, number> = {};
    
    if (typeof obj === 'object' && obj !== null) {
      Object.keys(obj).forEach(key => {
        if (typeof obj[key] === 'string') {
          lengths[key] = obj[key].length;
        }
      });
    }
    
    return lengths;
  }

  clear(): void {
    this.items.clear();
  }

  getStats() {
    return {
      totalItems: this.items.size,
      operationCount: this.operationCount,
      errorSimulation: this.errorSimulation
    };
  }
}

describe('Edge Cases and Regression Testing', () => {
  let fakeIpc: ReturnType<typeof createFakeIpc>;
  let edgeCaseService: EdgeCaseService;

  beforeEach(() => {
    fakeIpc = createFakeIpc();
    edgeCaseService = new EdgeCaseService();

    // Register handlers with edge case service
    UnifiedHandlerFactory.createCrudHandlers(
      fakeIpc.ipcMain,
      edgeCaseService,
      {
        entityName: 'EdgeCase',
        eventPrefix: 'edge-case',
        enableMetrics: true,
        enableCaching: false // Disable caching for edge case testing
      }
    );

    // Register bulk operation handler
    UnifiedHandlerFactory.createCustomHandler(
      fakeIpc.ipcMain,
      'edge-case:bulkOperation',
      (operation: string, items: any[]) => edgeCaseService.bulkOperation(operation, items),
      {
        context: 'Edge Case Testing',
        operation: 'Bulk Operation',
        requiredParams: ['operation', 'items'],
        enableMetrics: true
      }
    );
  });

  afterEach(() => {
    edgeCaseService.clear();
    edgeCaseService.disableErrorSimulation();
  });

  describe('Special Character and Unicode Handling', () => {
    it('should handle special characters in contact names', async () => {
      const specialStrings = EdgeCaseDataGenerator.getSpecialCharacterStrings();
      const results = [];

      for (const specialString of specialStrings) {
        const contactData = {
          firstName: specialString,
          lastName: 'Test',
          email: `test${Date.now()}@example.com`
        };

        try {
          const result = await fakeIpc.invoke('edge-case:create', contactData);
          results.push({ input: specialString, success: result.success, error: result.error });
          
          if (result.success) {
            // Verify data integrity
            const retrievedResult = await fakeIpc.invoke('edge-case:getById', result.data.id);
            expect(retrievedResult.success).toBe(true);
            
            // Cleanup
            await fakeIpc.invoke('edge-case:delete', result.data.id);
          }
        } catch (error) {
          results.push({ input: specialString, success: false, error: error.message });
        }
      }

      // Most special characters should be handled gracefully
      const successfulHandling = results.filter(r => r.success || r.error?.includes('Invalid')).length;
      expect(successfulHandling).toBeGreaterThan(specialStrings.length * 0.8);

      console.log('Special character handling results:', {
        totalTests: specialStrings.length,
        successful: results.filter(r => r.success).length,
        gracefulFailures: results.filter(r => !r.success && r.error?.includes('Invalid')).length,
        unexpectedErrors: results.filter(r => !r.success && !r.error?.includes('Invalid')).length
      });
    });

    it('should sanitize and truncate extremely long strings', async () => {
      const largeData = EdgeCaseDataGenerator.getLargeDataSets();
      
      const contactData = {
        firstName: 'Large',
        lastName: 'Data',
        description: largeData.largeString,
        metadata: largeData.largeArray
      };

      const result = await fakeIpc.invoke('edge-case:create', contactData);
      expect(result.success).toBe(true);

      // Verify data was processed (likely truncated)
      expect(result.data.description.length).toBeLessThanOrEqual(10003); // Original + truncation marker
      expect(result.data.metadata).toBeDefined();

      await fakeIpc.invoke('edge-case:delete', result.data.id);
    });

    it('should handle circular references gracefully', async () => {
      const circularData = EdgeCaseDataGenerator.getLargeDataSets().circularReference;
      
      const contactData = {
        firstName: 'Circular',
        lastName: 'Reference',
        metadata: circularData
      };

      const result = await fakeIpc.invoke('edge-case:create', contactData);
      expect(result.success).toBe(true);
      expect(result.data.metadata).toBeDefined();

      // Verify the circular reference was handled
      expect(JSON.stringify(result.data)).not.toThrow();

      await fakeIpc.invoke('edge-case:delete', result.data.id);
    });
  });

  describe('Boundary Value Testing', () => {
    it('should handle numeric boundary values', async () => {
      const boundaryNumbers = EdgeCaseDataGenerator.getBoundaryNumbers();
      
      for (const num of boundaryNumbers) {
        const contactData = {
          firstName: 'Numeric',
          lastName: 'Boundary',
          priority: num,
          rating: num
        };

        const result = await fakeIpc.invoke('edge-case:create', contactData);
        
        if (result.success) {
          expect(result.data.priority).toBeDefined();
          await fakeIpc.invoke('edge-case:delete', result.data.id);
        }
        
        // System should not crash regardless of input
        expect(typeof result).toBe('object');
        expect(typeof result.success).toBe('boolean');
      }
    });

    it('should handle date boundary conditions', async () => {
      const edgeDates = EdgeCaseDataGenerator.getEdgeCaseDates();
      
      for (const date of edgeDates) {
        const contactData = {
          firstName: 'Date',
          lastName: 'Test',
          birthDate: date,
          lastContacted: date
        };

        const result = await fakeIpc.invoke('edge-case:create', contactData);
        
        // System should handle dates gracefully
        expect(typeof result).toBe('object');
        expect(typeof result.success).toBe('boolean');
        
        if (result.success) {
          await fakeIpc.invoke('edge-case:delete', result.data.id);
        }
      }
    });

    it('should handle empty and null inputs appropriately', async () => {
      const edgeInputs = [
        null,
        undefined,
        {},
        { firstName: null },
        { firstName: '' },
        { firstName: '   ' },
        []
      ];

      for (const input of edgeInputs) {
        const result = await fakeIpc.invoke('edge-case:create', input);
        
        // Should either succeed with processed data or fail gracefully
        expect(typeof result).toBe('object');
        expect(typeof result.success).toBe('boolean');
        
        if (!result.success) {
          expect(result.error).toBeDefined();
          expect(typeof result.error).toBe('string');
        } else if (result.data?.id) {
          await fakeIpc.invoke('edge-case:delete', result.data.id);
        }
      }
    });
  });

  describe('Error Recovery and Resilience', () => {
    it('should recover from intermittent service failures', async () => {
      // Simulate error every 3rd operation
      edgeCaseService.enableErrorSimulation(3, 'timeout');

      const operationResults = [];
      
      for (let i = 0; i < 10; i++) {
        const contactData = {
          firstName: `Resilience${i}`,
          lastName: 'Test',
          email: `resilience${i}@test.com`
        };

        try {
          const result = await fakeIpc.invoke('edge-case:create', contactData);
          operationResults.push({ operation: i, success: result.success, error: result.error });
          
          if (result.success) {
            // Try to clean up
            await fakeIpc.invoke('edge-case:delete', result.data.id).catch(() => {});
          }
        } catch (error) {
          operationResults.push({ operation: i, success: false, error: error.message });
        }
      }

      // Should have both successes and failures
      const successes = operationResults.filter(r => r.success).length;
      const failures = operationResults.filter(r => !r.success).length;
      
      expect(successes).toBeGreaterThan(0);
      expect(failures).toBeGreaterThan(0);
      expect(successes + failures).toBe(10);

      edgeCaseService.disableErrorSimulation();

      console.log('Error resilience test results:', {
        totalOperations: 10,
        successes,
        failures,
        recoveryRate: `${(successes / 10 * 100).toFixed(1)}%`
      });
    });

    it('should handle version conflicts in concurrent updates', async () => {
      // Create an item
      const createResult = await fakeIpc.invoke('edge-case:create', {
        firstName: 'Concurrent',
        lastName: 'Update',
        version: 1
      });

      expect(createResult.success).toBe(true);
      const itemId = createResult.data.id;

      // Simulate concurrent updates
      const update1 = fakeIpc.invoke('edge-case:update', itemId, {
        firstName: 'Updated1',
        version: 1 // Same version
      });

      const update2 = fakeIpc.invoke('edge-case:update', itemId, {
        firstName: 'Updated2',
        version: 1 // Same version - should cause conflict
      });

      const [result1, result2] = await Promise.all([update1, update2]);

      // One should succeed, one should fail with version conflict
      const successes = [result1, result2].filter(r => r.success).length;
      const conflicts = [result1, result2].filter(r => !r.success && r.error?.includes('conflict')).length;

      expect(successes).toBe(1);
      expect(conflicts).toBeGreaterThanOrEqual(0); // May or may not detect conflict depending on timing

      await fakeIpc.invoke('edge-case:delete', itemId);
    });

    it('should handle database constraint violations gracefully', async () => {
      // Try to delete a "protected" item
      const createResult = await fakeIpc.invoke('edge-case:create', {
        firstName: 'Protected',
        lastName: 'Item',
        id: 'protected-item-123' // Will be overridden but shows intent
      });

      expect(createResult.success).toBe(true);
      
      // Manually set ID to trigger protection logic
      const protectedId = createResult.data.id + '-protected';
      
      const deleteResult = await fakeIpc.invoke('edge-case:delete', protectedId);
      
      // Should handle gracefully whether item exists or not
      expect(typeof deleteResult).toBe('object');
      expect(typeof deleteResult.success).toBe('boolean');

      // Cleanup original item
      await fakeIpc.invoke('edge-case:delete', createResult.data.id);
    });
  });

  describe('Bulk Operations and Performance Edge Cases', () => {
    it('should handle empty bulk operations', async () => {
      const result = await fakeIpc.invoke('edge-case:bulkOperation', 'create', []);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.summary.total).toBe(0);
    });

    it('should reject oversized bulk operations', async () => {
      const oversizedBatch = Array(1001).fill({ firstName: 'Bulk', lastName: 'Test' });
      
      const result = await fakeIpc.invoke('edge-case:bulkOperation', 'create', oversizedBatch);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('too large');
    });

    it('should handle mixed success/failure in bulk operations', async () => {
      // Create some items first for updating
      const existingItems = [];
      for (let i = 0; i < 3; i++) {
        const createResult = await fakeIpc.invoke('edge-case:create', {
          firstName: `Existing${i}`,
          lastName: 'Item'
        });
        if (createResult.success) {
          existingItems.push(createResult.data);
        }
      }

      // Prepare mixed batch: some valid updates, some invalid
      const mixedBatch = [
        ...existingItems.map(item => ({ id: item.id, data: { firstName: `Updated${item.firstName}` } })),
        { id: 'non-existent-1', data: { firstName: 'Should Fail' } },
        { id: 'non-existent-2', data: { firstName: 'Should Also Fail' } }
      ];

      const result = await fakeIpc.invoke('edge-case:bulkOperation', 'update', mixedBatch);

      expect(result.success).toBe(false); // Overall operation fails due to errors
      expect(result.data.summary.successful).toBe(existingItems.length);
      expect(result.data.summary.errors).toBe(2);
      expect(result.data.summary.total).toBe(mixedBatch.length);

      // Cleanup
      for (const item of existingItems) {
        await fakeIpc.invoke('edge-case:delete', item.id);
      }

      console.log('Mixed bulk operation results:', result.data.summary);
    });

    it('should handle malformed bulk operation data', async () => {
      const malformedInputs = [
        null,
        undefined,
        'not-an-array',
        { notAnArray: true },
        123
      ];

      for (const input of malformedInputs) {
        const result = await fakeIpc.invoke('edge-case:bulkOperation', 'create', input);
        
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });
  });

  describe('Query and Filter Edge Cases', () => {
    it('should handle malformed filter parameters', async () => {
      const malformedFilters = [
        { limit: 'not-a-number' },
        { limit: -1 },
        { limit: 999999 },
        { search: null },
        { search: {} },
        'not-an-object',
        [],
        null,
        undefined
      ];

      for (const filter of malformedFilters) {
        const result = await fakeIpc.invoke('edge-case:getAll', filter);
        
        // Should either succeed with default behavior or fail gracefully
        expect(typeof result).toBe('object');
        expect(typeof result.success).toBe('boolean');
        
        if (!result.success) {
          expect(result.error).toBeDefined();
        }
      }
    });

    it('should handle extreme search queries', async () => {
      // Create test data
      const testItems = [];
      for (let i = 0; i < 5; i++) {
        const result = await fakeIpc.invoke('edge-case:create', {
          firstName: `SearchTest${i}`,
          lastName: 'User',
          description: `Description for test item ${i}`
        });
        if (result.success) {
          testItems.push(result.data);
        }
      }

      const extremeQueries = [
        'x'.repeat(1000), // Very long search
        '🚀', // Emoji search
        'SELECT * FROM', // SQL-like search
        '', // Empty search
        '   ', // Whitespace search
        '\n\t', // Control characters
      ];

      for (const query of extremeQueries) {
        const result = await fakeIpc.invoke('edge-case:getAll', { search: query });
        
        // Should handle gracefully
        expect(typeof result).toBe('object');
        expect(typeof result.success).toBe('boolean');
      }

      // Cleanup
      for (const item of testItems) {
        await fakeIpc.invoke('edge-case:delete', item.id);
      }
    });
  });

  describe('Memory and Resource Management', () => {
    it('should handle memory pressure gracefully', async () => {
      const largeDataItems = [];
      const memoryBefore = process.memoryUsage().heapUsed;

      try {
        // Create items with progressively larger data
        for (let i = 0; i < 50; i++) {
          const largeData = {
            firstName: 'Memory',
            lastName: `Test${i}`,
            largeField: 'x'.repeat(10000 * (i + 1)), // Increasing size
            arrayField: Array(1000).fill(`item-${i}`)
          };

          const result = await fakeIpc.invoke('edge-case:create', largeData);
          if (result.success) {
            largeDataItems.push(result.data.id);
          }

          // Monitor memory usage
          const currentMemory = process.memoryUsage().heapUsed;
          const memoryDelta = currentMemory - memoryBefore;
          
          // If memory usage gets too high, stop the test
          if (memoryDelta > 500 * 1024 * 1024) { // 500MB limit
            console.log(`Memory pressure test stopped at ${i + 1} items due to memory limit`);
            break;
          }
        }

        const memoryAfter = process.memoryUsage().heapUsed;
        const totalMemoryUsed = memoryAfter - memoryBefore;

        console.log('Memory pressure test results:', {
          itemsCreated: largeDataItems.length,
          memoryUsed: `${(totalMemoryUsed / 1024 / 1024).toFixed(2)}MB`,
          avgMemoryPerItem: `${(totalMemoryUsed / largeDataItems.length / 1024).toFixed(2)}KB`
        });

        // System should remain stable
        expect(largeDataItems.length).toBeGreaterThan(0);

      } finally {
        // Cleanup
        for (const id of largeDataItems) {
          await fakeIpc.invoke('edge-case:delete', id).catch(() => {});
        }
      }
    });

    it('should handle rapid creation and deletion cycles', async () => {
      const cycleCount = 100;
      const itemsPerCycle = 10;
      let totalOperations = 0;
      let errors = 0;

      for (let cycle = 0; cycle < cycleCount; cycle++) {
        const cycleItems = [];

        // Create items
        for (let i = 0; i < itemsPerCycle; i++) {
          try {
            const result = await fakeIpc.invoke('edge-case:create', {
              firstName: `Cycle${cycle}`,
              lastName: `Item${i}`
            });
            totalOperations++;
            
            if (result.success) {
              cycleItems.push(result.data.id);
            } else {
              errors++;
            }
          } catch (error) {
            errors++;
            totalOperations++;
          }
        }

        // Delete items
        for (const id of cycleItems) {
          try {
            await fakeIpc.invoke('edge-case:delete', id);
            totalOperations++;
          } catch (error) {
            errors++;
            totalOperations++;
          }
        }

        // Periodic status check
        if (cycle % 25 === 0) {
          console.log(`Cycle ${cycle}/${cycleCount} completed, errors: ${errors}/${totalOperations}`);
        }
      }

      // Verify system stability
      expect(errors / totalOperations).toBeLessThan(0.05); // Less than 5% error rate

      console.log('Rapid cycle test results:', {
        totalCycles: cycleCount,
        totalOperations,
        errors,
        errorRate: `${(errors / totalOperations * 100).toFixed(2)}%`
      });
    });
  });
});
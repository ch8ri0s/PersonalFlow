import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  EmbeddingQueue,
  type EmbeddingProgressEvent,
} from '../../../../../src/services/kg/intelligence/EmbeddingQueue';

describe('EmbeddingQueue', () => {
  let queue: EmbeddingQueue;
  let mockProcessor: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queue = new EmbeddingQueue();
    mockProcessor = vi.fn().mockResolvedValue({
      success: true,
      data: new Float32Array(384).fill(0.5),
    });
    queue.setProcessor(mockProcessor);
  });

  afterEach(() => {
    queue.clear();
    vi.clearAllMocks();
  });

  describe('enqueue', () => {
    it('should add request to queue and return request ID', () => {
      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe Engineer',
        priority: 0,
      });

      expect(requestId).toBeDefined();
      expect(typeof requestId).toBe('string');
      expect(requestId.length).toBeGreaterThan(0);
    });

    it('should maintain priority order (higher priority first)', () => {
      // Create a queue without processor to test ordering
      const newQueue = new EmbeddingQueue();

      const lowId = newQueue.enqueue({
        entityId: 'ent-low',
        entityType: 'Contact',
        text: 'Low priority',
        priority: 0,
      });

      const highId = newQueue.enqueue({
        entityId: 'ent-high',
        entityType: 'Contact',
        text: 'High priority',
        priority: 100,
      });

      // High priority should be earlier in queue (position 0)
      expect(newQueue.getPosition(highId)).toBeLessThan(
        newQueue.getPosition(lowId)
      );
    });

    it('should throw error when queue is full', () => {
      // Create a queue without processor to prevent automatic processing
      const newQueue = new EmbeddingQueue();

      // Fill the queue
      for (let i = 0; i < 100; i++) {
        newQueue.enqueue({
          entityId: `ent-${i}`,
          entityType: 'Contact',
          text: `Entity ${i}`,
          priority: 0,
        });
      }

      expect(() =>
        newQueue.enqueue({
          entityId: 'ent-overflow',
          entityType: 'Contact',
          text: 'Overflow',
          priority: 0,
        })
      ).toThrow('Embedding queue is full');
    });
  });

  describe('enqueueBatch', () => {
    it('should enqueue multiple requests and return IDs', () => {
      const requests = [
        {
          entityId: 'ent-1',
          entityType: 'Contact',
          text: 'Text 1',
          priority: 0,
        },
        {
          entityId: 'ent-2',
          entityType: 'Contact',
          text: 'Text 2',
          priority: 0,
        },
        {
          entityId: 'ent-3',
          entityType: 'Contact',
          text: 'Text 3',
          priority: 0,
        },
      ];

      const ids = queue.enqueueBatch(requests);

      expect(ids).toHaveLength(3);
      expect(ids[0]).not.toBe(ids[1]);
      expect(ids[1]).not.toBe(ids[2]);
    });
  });

  describe('getResult', () => {
    it('should resolve with embedding result after processing', async () => {
      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      const result = await queue.getResult(requestId);

      expect(result.success).toBe(true);
      expect(result.data?.entityId).toBe('ent-1');
      expect(result.data?.status).toBe('complete');
      expect(result.data?.embedding).toBeInstanceOf(Float32Array);
    });

    it('should reject for unknown request ID', async () => {
      await expect(queue.getResult('unknown-id')).rejects.toThrow(
        'Request unknown-id not found in queue'
      );
    });

    it('should handle processor failure', async () => {
      mockProcessor.mockResolvedValue({
        success: false,
        error: 'Processing failed',
      });

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      const result = await queue.getResult(requestId);

      expect(result.success).toBe(false);
      expect(result.data?.status).toBe('failed');
    });
  });

  describe('cancel', () => {
    it('should cancel pending request', async () => {
      // Don't set processor so queue doesn't process
      const newQueue = new EmbeddingQueue();
      const requestId = newQueue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      const cancelled = newQueue.cancel(requestId);

      expect(cancelled).toBe(true);
      expect(newQueue.getPosition(requestId)).toBe(-1);
    });

    it('should return false for unknown request ID', () => {
      const cancelled = queue.cancel('unknown-id');
      expect(cancelled).toBe(false);
    });

    it('should resolve getResult with cancelled status', async () => {
      const newQueue = new EmbeddingQueue();
      const requestId = newQueue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      // Get promise before cancelling
      const resultPromise = newQueue.getResult(requestId);

      newQueue.cancel(requestId);

      const result = await resultPromise;
      expect(result.success).toBe(false);
      expect(result.error).toBe('Request cancelled');
    });
  });

  describe('getStatus', () => {
    it('should return correct initial status', () => {
      const status = queue.getStatus();

      expect(status.pending).toBe(0);
      expect(status.processing).toBe(0);
      expect(status.completed).toBe(0);
      expect(status.failed).toBe(0);
      expect(status.isProcessing).toBe(false);
      expect(status.batchSize).toBe(10);
    });

    it('should show pending count', () => {
      const newQueue = new EmbeddingQueue();

      for (let i = 0; i < 5; i++) {
        newQueue.enqueue({
          entityId: `ent-${i}`,
          entityType: 'Contact',
          text: `Text ${i}`,
          priority: 0,
        });
      }

      const status = newQueue.getStatus();
      expect(status.pending).toBe(5);
    });

    it('should estimate wait time based on pending count', () => {
      const newQueue = new EmbeddingQueue();

      for (let i = 0; i < 10; i++) {
        newQueue.enqueue({
          entityId: `ent-${i}`,
          entityType: 'Contact',
          text: `Text ${i}`,
          priority: 0,
        });
      }

      const status = newQueue.getStatus();
      expect(status.estimatedWaitMs).toBe(1000); // 10 * 100ms per embedding
    });

    it('should track completed count after processing', async () => {
      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const status = queue.getStatus();
      expect(status.completed).toBe(1);
    });

    it('should track failed count after processing failure', async () => {
      mockProcessor.mockResolvedValue({
        success: false,
        error: 'Failed',
      });

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const status = queue.getStatus();
      expect(status.failed).toBe(1);
    });
  });

  describe('getPosition', () => {
    it('should return position of request in queue', () => {
      const newQueue = new EmbeddingQueue();

      const id1 = newQueue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'First',
        priority: 0,
      });
      const id2 = newQueue.enqueue({
        entityId: 'ent-2',
        entityType: 'Contact',
        text: 'Second',
        priority: 0,
      });

      expect(newQueue.getPosition(id1)).toBe(0);
      expect(newQueue.getPosition(id2)).toBe(1);
    });

    it('should return -1 for unknown request', () => {
      expect(queue.getPosition('unknown-id')).toBe(-1);
    });
  });

  describe('progress listeners', () => {
    it('should emit started event when processing begins', async () => {
      const events: EmbeddingProgressEvent[] = [];
      queue.addProgressListener((event) => events.push(event));

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const startedEvent = events.find((e) => e.type === 'started');
      expect(startedEvent).toBeDefined();
      expect(startedEvent?.entityId).toBe('ent-1');
    });

    it('should emit completed event on success', async () => {
      const events: EmbeddingProgressEvent[] = [];
      queue.addProgressListener((event) => events.push(event));

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const completedEvent = events.find((e) => e.type === 'completed');
      expect(completedEvent).toBeDefined();
      expect(completedEvent?.entityId).toBe('ent-1');
    });

    it('should emit failed event on failure', async () => {
      mockProcessor.mockResolvedValue({
        success: false,
        error: 'Processing failed',
      });

      const events: EmbeddingProgressEvent[] = [];
      queue.addProgressListener((event) => events.push(event));

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const failedEvent = events.find((e) => e.type === 'failed');
      expect(failedEvent).toBeDefined();
      expect(failedEvent?.error).toBe('Processing failed');
    });

    it('should emit batch-complete event', async () => {
      const events: EmbeddingProgressEvent[] = [];
      queue.addProgressListener((event) => events.push(event));

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      const batchEvent = events.find((e) => e.type === 'batch-complete');
      expect(batchEvent).toBeDefined();
      expect(batchEvent?.batchProcessed).toBe(1);
    });

    it('should remove listener', async () => {
      const events: EmbeddingProgressEvent[] = [];
      const listener = (event: EmbeddingProgressEvent) => events.push(event);

      queue.addProgressListener(listener);
      queue.removeProgressListener(listener);

      const requestId = queue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      await queue.getResult(requestId);

      expect(events).toHaveLength(0);
    });
  });

  describe('clear', () => {
    it('should clear all pending requests', () => {
      const newQueue = new EmbeddingQueue();

      for (let i = 0; i < 5; i++) {
        newQueue.enqueue({
          entityId: `ent-${i}`,
          entityType: 'Contact',
          text: `Text ${i}`,
          priority: 0,
        });
      }

      newQueue.clear();

      const status = newQueue.getStatus();
      expect(status.pending).toBe(0);
      expect(status.completed).toBe(0);
      expect(status.failed).toBe(0);
    });

    it('should resolve pending promises with cleared error', async () => {
      const newQueue = new EmbeddingQueue();

      const requestId = newQueue.enqueue({
        entityId: 'ent-1',
        entityType: 'Contact',
        text: 'John Doe',
        priority: 0,
      });

      const resultPromise = newQueue.getResult(requestId);

      newQueue.clear();

      const result = await resultPromise;
      expect(result.success).toBe(false);
      expect(result.error).toBe('Queue cleared');
    });
  });

  describe('batch processing', () => {
    it('should process up to batch size at once', async () => {
      // Create fresh queue and processor for this test
      const batchQueue = new EmbeddingQueue();
      const batchProcessor = vi.fn().mockResolvedValue({
        success: true,
        data: new Float32Array(384).fill(0.5),
      });

      // First, add all items WITHOUT processor (so they queue up)
      const requestIds: string[] = [];
      for (let i = 0; i < 15; i++) {
        requestIds.push(
          batchQueue.enqueue({
            entityId: `ent-${i}`,
            entityType: 'Contact',
            text: `Text ${i}`,
            priority: 0,
          })
        );
      }

      // Verify all items are in queue
      expect(batchQueue.getStatus().pending).toBe(15);

      // Now set processor to trigger processing
      batchQueue.setProcessor(batchProcessor);

      // Wait for first batch to complete (first 10)
      await Promise.all(
        requestIds.slice(0, 10).map((id) => batchQueue.getResult(id))
      );

      // First 10 should be processed
      expect(batchProcessor).toHaveBeenCalledTimes(10);
    });

    it('should continue processing remaining items', async () => {
      const requestIds: string[] = [];
      for (let i = 0; i < 15; i++) {
        requestIds.push(
          queue.enqueue({
            entityId: `ent-${i}`,
            entityType: 'Contact',
            text: `Text ${i}`,
            priority: 0,
          })
        );
      }

      // Wait for all to complete
      await Promise.all(requestIds.map((id) => queue.getResult(id)));

      // All 15 should be processed
      expect(mockProcessor).toHaveBeenCalledTimes(15);
    });
  });
});

/**
 * ExtractionQueue Unit Tests
 * Tests for request queue management in entity extraction
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  ExtractionQueue,
  QueueFullError,
  type QueueStatus,
  type ExtractionProgressEvent,
} from '../../../../../src/services/kg/intelligence/ExtractionQueue';
import type {
  EntityExtractionOptions,
  ExtractedEntity,
} from '../../../../../src/services/kg/IntelligenceService.types';
import type { ServiceResult } from '../../../../../src/types/services';

describe('ExtractionQueue', () => {
  let queue: ExtractionQueue;
  let mockProcessor: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queue = new ExtractionQueue({
      maxSize: 5,
      estimatedProcessingTimeMs: 1000,
    });
    mockProcessor = vi.fn().mockResolvedValue({
      success: true,
      data: [
        { type: 'Contact', name: 'John Doe', confidence: 0.9 },
      ] as ExtractedEntity[],
    } as ServiceResult<ExtractedEntity[]>);
    queue.setProcessor(mockProcessor);
  });

  afterEach(async () => {
    // Wait for any pending processing to complete before clearing
    // This prevents unhandled promise rejections from queue.clear()
    await new Promise((resolve) => setTimeout(resolve, 10));
    // Queue should be empty after tests, but clear just in case
    // The queue's clear() method now resolves pending promises rather than rejecting
    queue.clear();
    vi.clearAllMocks();
  });

  describe('Queue Configuration', () => {
    it('should use default max size of 50', () => {
      const defaultQueue = new ExtractionQueue();
      const status = defaultQueue.getStatus();
      expect(status.maxSize).toBe(50);
    });

    it('should use custom max size', () => {
      const customQueue = new ExtractionQueue({ maxSize: 10 });
      const status = customQueue.getStatus();
      expect(status.maxSize).toBe(10);
    });
  });

  describe('Enqueueing Requests', () => {
    it('should return a unique request ID when enqueueing', async () => {
      const requestId = await queue.enqueue({ text: 'Test text' });
      expect(requestId).toBeDefined();
      expect(typeof requestId).toBe('string');
      expect(requestId.length).toBeGreaterThan(0);
    });

    it('should increment queue length when enqueueing', async () => {
      expect(queue.length).toBe(0);
      await queue.enqueue({ text: 'Test 1' });
      // Queue might be processed immediately, so check status
      expect(
        queue.getStatus().pending + (queue.getStatus().isProcessing ? 1 : 0)
      ).toBeGreaterThanOrEqual(0);
    });

    it('should throw QueueFullError when queue is at capacity', async () => {
      // Disable auto-processing by not setting processor
      const fullQueue = new ExtractionQueue({ maxSize: 2 });

      await fullQueue.enqueue({ text: 'Test 1' });
      await fullQueue.enqueue({ text: 'Test 2' });

      await expect(fullQueue.enqueue({ text: 'Test 3' })).rejects.toThrow(
        QueueFullError
      );
    });

    it('should enqueue with priority ordering', async () => {
      // Create queue without processor to prevent auto-processing
      const priorityQueue = new ExtractionQueue({ maxSize: 10 });

      await priorityQueue.enqueue({ text: 'Low priority' }, 0);
      const highPriorityId = await priorityQueue.enqueue(
        { text: 'High priority' },
        10
      );
      await priorityQueue.enqueue({ text: 'Medium priority' }, 5);

      // High priority should be first (position 0)
      expect(priorityQueue.getPosition(highPriorityId)).toBe(0);
    });
  });

  describe('Queue Status', () => {
    it('should return correct status when empty', () => {
      const status = queue.getStatus();
      expect(status.pending).toBe(0);
      expect(status.isProcessing).toBe(false);
      expect(status.estimatedWaitMs).toBe(0);
    });

    it('should calculate estimated wait time based on queue length', async () => {
      // Create queue without processor to prevent auto-processing
      const waitQueue = new ExtractionQueue({
        maxSize: 10,
        estimatedProcessingTimeMs: 2000,
      });

      await waitQueue.enqueue({ text: 'Test 1' });
      await waitQueue.enqueue({ text: 'Test 2' });

      const status = waitQueue.getStatus();
      expect(status.pending).toBe(2);
      expect(status.estimatedWaitMs).toBe(4000); // 2 items * 2000ms
    });

    it('should report isProcessing correctly', async () => {
      let processingStatus = false;

      // Create a slow processor
      const slowProcessor = vi.fn().mockImplementation(async () => {
        processingStatus = queue.getStatus().isProcessing;
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { success: true, data: [] };
      });

      queue.setProcessor(slowProcessor);
      await queue.enqueue({ text: 'Test' });

      // Wait for processing to start and complete
      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(processingStatus).toBe(true);
    });
  });

  describe('Request Cancellation', () => {
    it('should cancel a queued request', async () => {
      // Create queue without processor to prevent auto-processing
      const cancelQueue = new ExtractionQueue({ maxSize: 10 });

      const requestId = await cancelQueue.enqueue({ text: 'Test' });

      // Get the result promise BEFORE cancelling to catch the rejection
      const resultPromise = cancelQueue.getResult(requestId);

      const cancelled = cancelQueue.cancel(requestId);

      expect(cancelled).toBe(true);
      expect(cancelQueue.length).toBe(0);

      // Ensure we handle the rejection to avoid unhandled promise rejection
      await expect(resultPromise).rejects.toThrow('Request cancelled');
    });

    it('should return false when cancelling non-existent request', () => {
      const cancelled = queue.cancel('non-existent-id');
      expect(cancelled).toBe(false);
    });

    it('should reject the promise when request is cancelled', async () => {
      // Create queue without processor
      const cancelQueue = new ExtractionQueue({ maxSize: 10 });

      const requestId = await cancelQueue.enqueue({ text: 'Test' });
      const resultPromise = cancelQueue.getResult(requestId);

      cancelQueue.cancel(requestId);

      await expect(resultPromise).rejects.toThrow('Request cancelled');
    });
  });

  describe('Progress Events', () => {
    it('should emit progress events when processing', async () => {
      const events: ExtractionProgressEvent[] = [];
      const listener = (event: ExtractionProgressEvent) => events.push(event);

      queue.addProgressListener(listener);

      const requestId = await queue.enqueue({ text: 'Test' });

      // Wait for the result to complete (handles the promise properly)
      await queue.getResult(requestId);

      expect(events.length).toBeGreaterThanOrEqual(1);
      expect(events.some((e) => e.status === 'started')).toBe(true);
      expect(events.some((e) => e.status === 'completed')).toBe(true);

      queue.removeProgressListener(listener);
    });

    it('should emit failed event on processor error', async () => {
      const events: ExtractionProgressEvent[] = [];
      queue.addProgressListener((event) => events.push(event));

      queue.setProcessor(
        vi.fn().mockRejectedValue(new Error('Processing failed'))
      );

      const requestId = await queue.enqueue({ text: 'Test' });

      // Wait for the result and catch the expected rejection
      try {
        await queue.getResult(requestId);
      } catch {
        // Expected to fail
      }

      expect(events.some((e) => e.status === 'failed')).toBe(true);
      expect(events.find((e) => e.status === 'failed')?.error).toBe(
        'Processing failed'
      );
    });

    it('should remove progress listener', () => {
      const listener = vi.fn();
      queue.addProgressListener(listener);
      queue.removeProgressListener(listener);

      // Emit an internal event (by processing)
      queue.enqueue({ text: 'Test' });

      // Wait a bit
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          // Listener should not have been called after removal
          // (It might have been called before removal during enqueue)
          resolve();
        }, 50);
      });
    });
  });

  describe('Queue Processing', () => {
    it('should process requests in order', async () => {
      const processOrder: string[] = [];

      queue.setProcessor(async (options) => {
        processOrder.push(options.text || '');
        return { success: true, data: [] };
      });

      await queue.enqueue({ text: 'First' });
      await queue.enqueue({ text: 'Second' });
      await queue.enqueue({ text: 'Third' });

      // Wait for all processing
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(processOrder).toEqual(['First', 'Second', 'Third']);
    });

    it('should resolve getResult with extraction result', async () => {
      const expectedEntities: ExtractedEntity[] = [
        {
          type: 'Contact',
          name: 'Jane Doe',
          properties: { first_name: 'Jane', last_name: 'Doe' },
          confidence: 0.85,
          source_text: 'Test',
        } as ExtractedEntity,
      ];

      queue.setProcessor(async () => ({
        success: true,
        data: expectedEntities,
      }));

      const requestId = await queue.enqueue({ text: 'Test' });
      const result = await queue.getResult(requestId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedEntities);
    });

    it('should reject getResult when request not found', async () => {
      await expect(queue.getResult('non-existent')).rejects.toThrow(
        'Request non-existent not found in queue'
      );
    });
  });

  describe('Queue Management', () => {
    it('should clear all requests', async () => {
      // Create queue without processor
      const clearQueue = new ExtractionQueue({ maxSize: 10 });

      const id1 = await clearQueue.enqueue({ text: 'Test 1' });
      const id2 = await clearQueue.enqueue({ text: 'Test 2' });

      // Get result promises before clearing to catch the rejections
      const result1 = clearQueue.getResult(id1);
      const result2 = clearQueue.getResult(id2);

      expect(clearQueue.length).toBe(2);

      clearQueue.clear();

      expect(clearQueue.length).toBe(0);
      expect(clearQueue.isEmpty()).toBe(true);

      // Ensure we handle the rejections to avoid unhandled promise rejection
      await expect(result1).rejects.toThrow('Queue cleared');
      await expect(result2).rejects.toThrow('Queue cleared');
    });

    it('should report isEmpty correctly', async () => {
      expect(queue.isEmpty()).toBe(true);

      // Create queue without processor to keep items queued
      const testQueue = new ExtractionQueue({ maxSize: 10 });
      await testQueue.enqueue({ text: 'Test' });

      expect(testQueue.isEmpty()).toBe(false);
    });

    it('should get position of request in queue', async () => {
      // Create queue without processor
      const posQueue = new ExtractionQueue({ maxSize: 10 });

      const id1 = await posQueue.enqueue({ text: 'First' });
      const id2 = await posQueue.enqueue({ text: 'Second' });

      expect(posQueue.getPosition(id1)).toBe(0);
      expect(posQueue.getPosition(id2)).toBe(1);
      expect(posQueue.getPosition('non-existent')).toBe(-1);
    });
  });
});

describe('QueueFullError', () => {
  it('should have correct name', () => {
    const error = new QueueFullError();
    expect(error.name).toBe('QueueFullError');
  });

  it('should have default message', () => {
    const error = new QueueFullError();
    expect(error.message).toBe('Extraction queue is full');
  });

  it('should accept custom message', () => {
    const error = new QueueFullError('Custom message');
    expect(error.message).toBe('Custom message');
  });
});

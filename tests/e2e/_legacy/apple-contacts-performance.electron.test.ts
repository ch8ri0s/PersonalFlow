import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';
import { AppleContactsMockData } from '../helpers/appleContactsMockData';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

/**
 * E2E Tests for Apple Contacts Performance Boundaries
 * Validates rate limiting, memory usage, and large dataset handling
 */

let electronApp: ElectronApplication;
let page: Page;

test.describe('Apple Contacts Performance Boundaries', () => {
  test.beforeEach(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [PROJECT_ROOT, '--no-sandbox', '--disable-setuid-sandbox'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TEST_MODE: 'true',
      },
    });

    page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // Setup mock IPC handlers
    await electronApp.evaluate(async ({ ipcMain }) => {
      const mockState = {
        authorized: true,
        contacts: [],
        importStartTime: null,
        importedCount: 0,
        batchTimes: [],
      };

      // Mock status handler
      ipcMain.handle('contactsNative:getStatus', () => ({
        success: true,
        data: {
          platform: 'darwin',
          supported: true,
          authorized: mockState.authorized,
          connected: mockState.authorized,
        },
      }));

      // Mock import handler with timing tracking
      ipcMain.handle('contactsNative:import', async (event, params) => {
        const batchSize = params?.limit || 50;
        const offset = params?.offset || 0;

        // Track batch timing
        const batchTime = Date.now();
        if (mockState.importStartTime === null) {
          mockState.importStartTime = batchTime;
        }
        mockState.batchTimes.push(batchTime);

        // Return batch of contacts
        const batch = mockState.contacts.slice(offset, offset + batchSize);
        mockState.importedCount += batch.length;

        return {
          success: true,
          data: {
            contacts: batch,
            total: mockState.contacts.length,
            hasMore: offset + batchSize < mockState.contacts.length,
          },
        };
      });

      // Handler to get performance metrics
      ipcMain.handle('test:getPerformanceMetrics', () => ({
        importStartTime: mockState.importStartTime,
        importedCount: mockState.importedCount,
        batchTimes: mockState.batchTimes,
        memoryUsage: process.memoryUsage(),
      }));

      global.mockAppleContactsState = mockState;
    });
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('should respect 2 contacts per second rate limit', async () => {
    // Generate 10 contacts for testing
    const testContacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 10,
    });

    // Setup mock contacts
    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
        global.mockAppleContactsState.importStartTime = null;
        global.mockAppleContactsState.importedCount = 0;
        global.mockAppleContactsState.batchTimes = [];
      },
      { contacts: testContacts }
    );

    // Navigate to import settings
    await page.goto('#/settings/integrations/apple-contacts');

    // Configure batch size and throttle (2 contacts/sec = 500ms per contact)
    await page.click('[data-testid="advanced-settings-button"]');
    await page.fill('[data-testid="batch-size-input"]', '2');
    await page.fill('[data-testid="throttle-ms-input"]', '1000'); // 1 second between batches
    await page.click('[data-testid="save-settings-button"]');

    // Start import
    await page.click('[data-testid="import-contacts-button"]');
    const importStartTime = Date.now();
    await page.click('[data-testid="start-import-button"]');

    // Wait for import to complete
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 30000,
    });
    const importEndTime = Date.now();

    // Get performance metrics
    const metrics = await electronApp.evaluate(async () => {
      return await global.electronAPI.invoke('test:getPerformanceMetrics');
    });

    // Calculate actual rate
    const totalDuration = importEndTime - importStartTime;
    const actualRate = (10 / totalDuration) * 1000; // contacts per second

    // Verify rate limiting (should be around 2 contacts/sec, allow some variance)
    expect(actualRate).toBeGreaterThanOrEqual(1.8);
    expect(actualRate).toBeLessThanOrEqual(2.2);

    // Verify batch timing
    if (metrics.batchTimes.length > 1) {
      for (let i = 1; i < metrics.batchTimes.length; i++) {
        const timeBetweenBatches =
          metrics.batchTimes[i] - metrics.batchTimes[i - 1];
        expect(timeBetweenBatches).toBeGreaterThanOrEqual(900); // Allow 100ms variance
      }
    }

    // Verify progress indicator updates
    const progressHistory = await page.evaluate(() => {
      return window.testProgressHistory || [];
    });
    expect(progressHistory.length).toBeGreaterThan(0);
  });

  test('should handle large dataset (1000+ contacts) without memory issues', async () => {
    // Generate large dataset
    const largeDataset = AppleContactsMockData.generateAppleContactsBatch({
      count: 1000,
    });

    // Get initial memory usage
    const initialMetrics = await electronApp.evaluate(async () => {
      return process.memoryUsage();
    });

    // Setup mock contacts
    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
      },
      { contacts: largeDataset }
    );

    // Navigate and start import
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');

    // Monitor memory during import
    const memoryMonitor = electronApp.evaluate(async () => {
      const samples = [];
      const interval = setInterval(() => {
        samples.push(process.memoryUsage().heapUsed);
      }, 1000);

      // Store cleanup function
      global.stopMemoryMonitor = () => {
        clearInterval(interval);
        return samples;
      };
    });

    // Start import
    await page.click('[data-testid="start-import-button"]');

    // Wait for completion (longer timeout for large dataset)
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 120000,
    });

    // Get memory samples
    const memorySamples = await electronApp.evaluate(async () => {
      return global.stopMemoryMonitor();
    });

    // Get final memory usage
    const finalMetrics = await electronApp.evaluate(async () => {
      return process.memoryUsage();
    });

    // Calculate memory increase
    const memoryIncreaseMB =
      (finalMetrics.heapUsed - initialMetrics.heapUsed) / 1024 / 1024;

    // Verify memory usage stays under 100MB limit
    expect(memoryIncreaseMB).toBeLessThan(100);

    // Verify no memory spikes during import
    const maxMemoryUsed = Math.max(...memorySamples);
    const maxIncreaseMB =
      (maxMemoryUsed - initialMetrics.heapUsed) / 1024 / 1024;
    expect(maxIncreaseMB).toBeLessThan(150); // Allow temporary spike up to 150MB

    // Verify all contacts imported
    await page.goto('#/contacts');
    const importSummary = await page.textContent(
      '[data-testid="contact-count"]'
    );
    expect(importSummary).toContain('1000');
  });

  test('should maintain UI responsiveness during large import', async () => {
    // Generate dataset
    const contacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 200,
    });

    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
      },
      { contacts }
    );

    // Navigate to import
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');

    // Start import
    await page.click('[data-testid="start-import-button"]');

    // Test UI responsiveness during import
    const responsivenessTimes = [];

    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(2000); // Wait 2 seconds between tests

      const startTime = Date.now();
      // Try to interact with UI
      await page.click('[data-testid="cancel-import-button"]', { trial: true });
      const responseTime = Date.now() - startTime;

      responsivenessTimes.push(responseTime);
    }

    // Verify UI remains responsive (interactions should complete within 200ms)
    for (const time of responsivenessTimes) {
      expect(time).toBeLessThan(200);
    }

    // Verify progress updates are smooth
    const progressValues = [];
    for (let i = 0; i < 3; i++) {
      const progress = await page.textContent(
        '[data-testid="import-progress"]'
      );
      progressValues.push(parseInt(progress?.replace('%', '') || '0'));
      await page.waitForTimeout(1000);
    }

    // Progress should be increasing
    for (let i = 1; i < progressValues.length; i++) {
      expect(progressValues[i]).toBeGreaterThanOrEqual(progressValues[i - 1]);
    }
  });

  test('should handle concurrent operations without performance degradation', async () => {
    const contacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 50,
    });

    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
      },
      { contacts }
    );

    // Start import
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Perform concurrent operations while import is running
    const operations = [];

    // Operation 1: Search contacts
    operations.push(
      page.evaluate(async () => {
        const startTime = Date.now();
        await window.electronAPI.invoke('contacts:search', { query: 'test' });
        return Date.now() - startTime;
      })
    );

    // Operation 2: Load contact details
    operations.push(
      page.evaluate(async () => {
        const startTime = Date.now();
        await window.electronAPI.invoke('contacts:get', { id: 1 });
        return Date.now() - startTime;
      })
    );

    // Operation 3: Navigate UI
    operations.push(
      (async () => {
        const startTime = Date.now();
        await page.goto('#/contacts');
        await page.goto('#/settings');
        return Date.now() - startTime;
      })()
    );

    // Wait for all operations
    const operationTimes = await Promise.all(operations);

    // Verify operations complete in reasonable time despite concurrent import
    for (const time of operationTimes) {
      expect(time).toBeLessThan(1000); // Each operation should complete within 1 second
    }

    // Wait for import to complete
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 60000,
    });
  });

  test('should properly throttle and batch with custom settings', async () => {
    const contacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 20,
    });

    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
        global.mockAppleContactsState.batchTimes = [];
      },
      { contacts }
    );

    // Configure custom batch size and throttle
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="advanced-settings-button"]');
    await page.fill('[data-testid="batch-size-input"]', '5'); // 5 contacts per batch
    await page.fill('[data-testid="throttle-ms-input"]', '2000'); // 2 seconds between batches
    await page.click('[data-testid="save-settings-button"]');

    // Start import
    const startTime = Date.now();
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Wait for completion
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 30000,
    });
    const endTime = Date.now();

    // Get batch timing info
    const metrics = await electronApp.evaluate(async () => {
      return global.mockAppleContactsState.batchTimes;
    });

    // Verify correct number of batches (20 contacts / 5 per batch = 4 batches)
    expect(metrics.length).toBe(4);

    // Verify throttling between batches
    for (let i = 1; i < metrics.length; i++) {
      const timeBetweenBatches = metrics[i] - metrics[i - 1];
      expect(timeBetweenBatches).toBeGreaterThanOrEqual(1900); // Allow 100ms variance
      expect(timeBetweenBatches).toBeLessThanOrEqual(2100);
    }

    // Verify total duration (3 gaps * 2 seconds = 6 seconds minimum)
    const totalDuration = endTime - startTime;
    expect(totalDuration).toBeGreaterThanOrEqual(6000);
  });

  test('should gracefully handle memory pressure scenarios', async () => {
    // Simulate low memory warning
    await electronApp.evaluate(async () => {
      // Mock memory pressure event
      process.emit('warning', new Error('Memory pressure detected'));
    });

    // Try to import large dataset
    const contacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 500,
    });

    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
      },
      { contacts }
    );

    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // System should automatically reduce batch size
    await page.waitForSelector('[data-testid="performance-warning"]', {
      timeout: 5000,
    });

    const warningText = await page.textContent(
      '[data-testid="performance-warning"]'
    );
    expect(warningText).toContain('Reduced batch size for optimal performance');

    // Import should still complete successfully
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 120000,
    });

    // Verify all contacts imported despite memory pressure
    const summary = await page.textContent('[data-testid="import-summary"]');
    expect(summary).toContain('500 contacts imported successfully');
  });

  test('should measure and report import performance metrics', async () => {
    const contacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 100,
    });

    await electronApp.evaluate(
      async ({ contacts }) => {
        global.mockAppleContactsState.contacts = contacts;
      },
      { contacts }
    );

    // Enable performance monitoring
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="advanced-settings-button"]');
    await page.click('[data-testid="enable-performance-monitoring"]');
    await page.click('[data-testid="save-settings-button"]');

    // Start import
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Wait for completion
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 60000,
    });

    // Check performance report
    await page.click('[data-testid="view-performance-report"]');
    await page.waitForSelector('[data-testid="performance-modal"]');

    // Verify metrics are displayed
    const metrics = {
      totalTime: await page.textContent('[data-testid="metric-total-time"]'),
      contactsPerSecond: await page.textContent('[data-testid="metric-rate"]'),
      memoryUsed: await page.textContent('[data-testid="metric-memory"]'),
      batchCount: await page.textContent('[data-testid="metric-batches"]'),
      avgBatchTime: await page.textContent(
        '[data-testid="metric-avg-batch-time"]'
      ),
    };

    // Verify metrics are reasonable
    expect(parseFloat(metrics.contactsPerSecond!)).toBeGreaterThan(0);
    expect(parseFloat(metrics.contactsPerSecond!)).toBeLessThanOrEqual(2.5);
    expect(parseFloat(metrics.memoryUsed!)).toBeLessThan(100); // MB
    expect(parseInt(metrics.batchCount!)).toBeGreaterThan(0);
    expect(parseFloat(metrics.avgBatchTime!)).toBeGreaterThan(0);
  });
});

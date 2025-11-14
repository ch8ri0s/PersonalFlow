/**
 * Basic validation test for CompanyDeduplicationService integration
 * This test verifies that our service registration and DI integration works correctly.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CompanyDeduplicationService } from '../../../../src/services/company/CompanyDeduplicationService';
import DatabaseService from '../../../../src/services/database';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('CompanyDeduplicationService - Basic Integration', () => {
  let dbService: DatabaseService;
  let companyDeduplicationService: CompanyDeduplicationService;
  let testDbPath: string;

  beforeEach(async () => {
    // Create a temporary database for testing
    testDbPath = path.join(os.tmpdir(), `test_company_dedup_${Date.now()}.db`);

    // Initialize database service
    dbService = await DatabaseService.getInstance(testDbPath);
    await dbService.initialize();

    // Create the service
    companyDeduplicationService = new CompanyDeduplicationService(dbService);
    await companyDeduplicationService.initialize();
  });

  afterEach(async () => {
    // Clean up
    await companyDeduplicationService.shutdown();
    await dbService.shutdown();

    // Remove test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  it('should instantiate CompanyDeduplicationService successfully', () => {
    expect(companyDeduplicationService).toBeDefined();
    expect(companyDeduplicationService).toBeInstanceOf(CompanyDeduplicationService);
  });

  it('should have the required findDuplicatesWithDecision method', () => {
    expect(typeof companyDeduplicationService.findDuplicatesWithDecision).toBe('function');
  });

  it('should return proper structure from findDuplicatesWithDecision', async () => {
    const testCompany = {
      id: 'test-1',
      name: 'Test Company Inc',
      domain: 'test.com',
      industry: 'Technology'
    };

    const result = await companyDeduplicationService.findDuplicatesWithDecision(testCompany);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.hasDuplicates).toBe(false); // No other companies in empty DB
    expect(result.data!.confidence).toBe(0);
    expect(result.data!.recommendedAction).toBe('proceed');
    expect(result.data!.shouldShowMergeScreen).toBe(false);
  });

  it('should handle company with minimal data', async () => {
    const minimalCompany = {
      id: 'minimal-1',
      name: 'Minimal Co'
    };

    const result = await companyDeduplicationService.findDuplicatesWithDecision(minimalCompany);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.hasDuplicates).toBe(false);
  });

  it('should gracefully handle background mode option', async () => {
    const testCompany = {
      id: 'test-bg',
      name: 'Background Test Company',
      domain: 'bgtest.com'
    };

    const result = await companyDeduplicationService.findDuplicatesWithDecision(
      testCompany,
      { backgroundMode: true }
    );

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
  });
});
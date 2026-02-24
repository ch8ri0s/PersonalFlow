/**
 * Tests for DataSourceConfig registry
 * Story 5.9 Task 6: DataSourceConfig registry
 */
import { describe, it, expect } from 'vitest';
import {
  getDataSourceConfig,
  getAllDataSourceConfigs,
} from '../../../src/types/dataSource';

describe('DataSourceConfig registry', () => {
  describe('getDataSourceConfig()', () => {
    it('returns Gmail config', () => {
      const config = getDataSourceConfig('gmail');
      expect(config).toBeDefined();
      expect(config.id).toBe('gmail');
      expect(config.display_name).toBe('Gmail');
      expect(config.source_type).toBe('email');
      expect(config.auth_method).toBe('oauth2');
      expect(config.source_context).toBe('gmail_scan');
    });

    it('returns config with capabilities', () => {
      const config = getDataSourceConfig('gmail');
      expect(config.capabilities).toBeDefined();
      expect(config.capabilities.supports_incremental_scan).toBe(true);
      expect(config.capabilities.supports_cancel).toBe(true);
      expect(config.capabilities.has_rate_limits).toBe(true);
      expect(config.capabilities.auth_method).toBe('oauth2');
    });
  });

  describe('getAllDataSourceConfigs()', () => {
    it('returns all registered configs', () => {
      const configs = getAllDataSourceConfigs();
      expect(configs).toBeInstanceOf(Array);
      expect(configs.length).toBeGreaterThanOrEqual(1);
    });

    it('includes Gmail in the list', () => {
      const configs = getAllDataSourceConfigs();
      const gmail = configs.find((c) => c.id === 'gmail');
      expect(gmail).toBeDefined();
    });
  });
});

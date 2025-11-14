/**
 * Integration test for CompanyDeduplicationService DI registration
 * This test verifies that our service is properly registered in the DI container.
 */

import { describe, it, expect } from 'vitest';
import { ServiceRegistry, ServiceCategory } from '../../../../src/services/di/ServiceRegistry';
import { DIContainer } from '../../../../src/services/di/DIContainer';

describe('CompanyDeduplicationService - DI Registration', () => {
  it('should register companyDeduplicationService in the DI container', async () => {
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    // Register all services
    await registry.registerAllServices();

    // Check if companyDeduplicationService is registered
    expect(container.isRegistered('companyDeduplicationService')).toBe(true);
  });

  it('should be categorized as a business service', async () => {
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    await registry.registerAllServices();

    const businessServices = registry.getServicesByCategory(ServiceCategory.BUSINESS);
    expect(businessServices).toContain('companyDeduplicationService');
  });

  it('should have correct dependencies', async () => {
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    await registry.registerAllServices();

    const serviceInfo = registry.getServiceInfo('companyDeduplicationService');
    expect(serviceInfo).toBeDefined();
    expect(serviceInfo!.dependencies).toEqual(['db']);
  });

  it('should have correct description and tags', async () => {
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    await registry.registerAllServices();

    const serviceInfo = registry.getServiceInfo('companyDeduplicationService');
    expect(serviceInfo).toBeDefined();
    expect(serviceInfo!.description).toBe('Company deduplication with fuzzy matching and vector similarity');
    expect(serviceInfo!.tags).toEqual(['business', 'companies', 'deduplication']);
  });

  it('should not be marked as optional', async () => {
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    await registry.registerAllServices();

    const serviceInfo = registry.getServiceInfo('companyDeduplicationService');
    expect(serviceInfo).toBeDefined();
    expect(serviceInfo!.optional).toBeUndefined(); // Should not be optional
  });
});
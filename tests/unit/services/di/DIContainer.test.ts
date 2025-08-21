/**
 * Unit tests for the DI Container
 */

import { DIContainer, ServiceLifecycle } from '../../../../src/services/di/DIContainer';
import { vi } from 'vitest';

describe('DIContainer', () => {
  let container: DIContainer;

  beforeEach(() => {
    container = new DIContainer();
  });

  afterEach(async () => {
    await container.shutdown();
  });

  describe('Service Registration', () => {
    it('should register a singleton service', () => {
      container.singleton('testService', () => ({ name: 'test' }));
      
      expect(container.isRegistered('testService')).toBe(true);
      expect(container.getServiceInfo('testService')).toMatchObject({
        id: 'testService',
        lifecycle: ServiceLifecycle.SINGLETON,
        dependencies: []
      });
    });

    it('should register a service with dependencies', () => {
      container.singleton('dependency', () => ({ value: 42 }));
      container.singleton('service', (dep) => ({ dep }), ['dependency']);
      
      expect(container.isRegistered('service')).toBe(true);
      const info = container.getServiceInfo('service');
      expect(info?.dependencies).toEqual(['dependency']);
    });

    it('should prevent duplicate registrations', () => {
      container.singleton('testService', () => ({ name: 'test' }));
      
      expect(() => {
        container.singleton('testService', () => ({ name: 'duplicate' }));
      }).toThrow('Service testService is already registered');
    });
  });

  describe('Service Resolution', () => {
    it('should resolve a simple singleton service', async () => {
      container.singleton('testService', () => ({ name: 'test', id: Math.random() }));
      
      const instance1 = await container.resolve('testService');
      const instance2 = await container.resolve('testService');
      
      expect(instance1).toBe(instance2); // Singleton should return same instance
      expect(instance1.name).toBe('test');
    });

    it('should resolve services with dependencies', async () => {
      container.singleton('config', () => ({ apiUrl: 'http://api.test' }));
      container.singleton('httpClient', (config) => ({ 
        config, 
        get: (url: string) => `GET ${url}` 
      }), ['config']);
      
      const httpClient = await container.resolve('httpClient');
      
      expect(httpClient.config.apiUrl).toBe('http://api.test');
      expect(httpClient.get('/users')).toBe('GET /users');
    });

    it('should resolve transient services as new instances', async () => {
      container.transient('transientService', () => ({ id: Math.random() }));
      
      const instance1 = await container.resolve('transientService');
      const instance2 = await container.resolve('transientService');
      
      expect(instance1).not.toBe(instance2);
      expect(instance1.id).not.toBe(instance2.id);
    });

    it('should handle service initialization', async () => {
      const initSpy = vi.fn();
      
      container.singleton('initService', () => ({
        initialized: false,
        async initialize() {
          initSpy();
          this.initialized = true;
        }
      }));
      
      const service = await container.resolve('initService');
      
      expect(initSpy).toHaveBeenCalled();
      expect(service.initialized).toBe(true);
    });

    it('should throw for unregistered services', async () => {
      await expect(container.resolve('nonexistent')).rejects.toThrow(
        'Service nonexistent is not registered'
      );
    });
  });

  describe('Circular Dependency Detection', () => {
    it('should detect circular dependencies', async () => {
      container.singleton('serviceA', (b) => ({ b }), ['serviceB']);
      container.singleton('serviceB', (a) => ({ a }), ['serviceA']);
      
      await expect(container.resolve('serviceA')).rejects.toThrow(
        /Circular dependency detected/
      );
    });

    it('should handle self-referencing services', async () => {
      container.singleton('selfRef', (self) => ({ self }), ['selfRef']);
      
      await expect(container.resolve('selfRef')).rejects.toThrow(
        /Circular dependency detected.*selfRef.*selfRef/
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle service factory errors', async () => {
      container.singleton('errorService', () => {
        throw new Error('Factory error');
      });
      
      await expect(container.resolve('errorService')).rejects.toThrow('Factory error');
    });

    it('should handle initialization errors', async () => {
      container.singleton('initErrorService', () => ({
        async initialize() {
          throw new Error('Init error');
        }
      }));
      
      await expect(container.resolve('initErrorService')).rejects.toThrow('Init error');
    });

    it('should use fallback when service fails and fallback is provided', async () => {
      const fallback = () => ({ name: 'fallback' });
      
      container.register('fallbackService', () => {
        throw new Error('Service failed');
      }, {
        lifecycle: ServiceLifecycle.SINGLETON,
        metadata: { fallback }
      });
      
      const service = await container.resolve('fallbackService');
      expect(service.name).toBe('fallback');
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize services only once for singletons', async () => {
      const initSpy = vi.fn();
      
      container.singleton('singletonService', () => ({
        async initialize() {
          initSpy();
        }
      }));
      
      await container.resolve('singletonService');
      await container.resolve('singletonService');
      await container.resolve('singletonService');
      
      expect(initSpy).toHaveBeenCalledTimes(1);
    });

    it('should handle concurrent resolution of the same service', async () => {
      const initSpy = vi.fn();
      
      container.singleton('concurrentService', () => ({
        async initialize() {
          initSpy();
          // Simulate async initialization
          await new Promise(resolve => setTimeout(resolve, 10));
        }
      }));
      
      // Resolve concurrently
      const promises = Array(5).fill(0).map(() => container.resolve('concurrentService'));
      const instances = await Promise.all(promises);
      
      // All should be the same instance
      instances.forEach(instance => expect(instance).toBe(instances[0]));
      
      // Should only initialize once
      expect(initSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Container Shutdown', () => {
    it('should shutdown services in reverse dependency order', async () => {
      const shutdownOrder: string[] = [];
      
      container.singleton('serviceA', () => ({
        name: 'A',
        async shutdown() {
          shutdownOrder.push('A');
        }
      }));
      
      container.singleton('serviceB', (a) => ({
        name: 'B',
        dependency: a,
        async shutdown() {
          shutdownOrder.push('B');
        }
      }), ['serviceA']);
      
      // Initialize services
      await container.resolve('serviceA');
      await container.resolve('serviceB');
      
      // Shutdown container
      await container.shutdown();
      
      // B should shutdown before A (dependents shutdown before dependencies)
      expect(shutdownOrder).toEqual(['B', 'A']);
    });

    it('should handle shutdown errors gracefully', async () => {
      container.singleton('errorShutdownService', () => ({
        async shutdown() {
          throw new Error('Shutdown error');
        }
      }));
      
      await container.resolve('errorShutdownService');
      
      // Should not throw, but log the error
      await expect(container.shutdown()).resolves.not.toThrow();
    });
  });

  describe('Container Statistics', () => {
    it('should provide container statistics', async () => {
      container.singleton('service1', () => ({ name: '1' }));
      container.singleton('service2', () => ({ name: '2' }));
      container.transient('service3', () => ({ name: '3' }));
      
      // Initialize some services
      await container.resolve('service1');
      await container.resolve('service2');
      
      const stats = container.getStats();
      
      expect(stats.registeredServices).toBe(3);
      expect(stats.initializedSingletons).toBe(2);
      expect(stats.failedServices).toBe(0);
    });
  });
});
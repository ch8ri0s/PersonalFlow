/**
 * Dependency Resolver
 * 
 * Handles dependency analysis, resolution ordering, and circular dependency detection
 * for service initialization. Groups services by dependency levels to enable safe
 * parallel initialization.
 */

import { ServiceRegistry } from './ServiceRegistry';
import { DIContainer } from './DIContainer';
import { logger } from '../../utils/logger';

export class DependencyResolver {
  private registry: ServiceRegistry;
  private container: DIContainer;

  constructor(registry: ServiceRegistry) {
    this.registry = registry;
    this.container = registry.getContainer();
  }

  /**
   * Group services by dependency level for parallel initialization
   * 
   * Services in the same group have no dependencies on each other and can
   * be safely initialized in parallel. Each group must complete before the
   * next group begins.
   * 
   * @param serviceIds Array of service IDs to group
   * @returns Array of service ID groups, ordered by dependency level
   */
  async groupServicesByDependencyLevel(serviceIds: string[]): Promise<string[][]> {
    const groups: string[][] = [];
    const resolved = new Set<string>();
    const serviceConfigs = new Map<string, any>();

    // Get service configurations
    for (const serviceId of serviceIds) {
      const config = this.registry.getServiceInfo(serviceId);
      if (config) {
        serviceConfigs.set(serviceId, config);
      }
    }

    // Group services by dependency level
    while (resolved.size < serviceIds.length) {
      const currentGroup: string[] = [];
      
      for (const serviceId of serviceIds) {
        if (resolved.has(serviceId)) continue;
        
        const config = serviceConfigs.get(serviceId);
        if (!config) {
          // No config found, assume no dependencies
          currentGroup.push(serviceId);
          resolved.add(serviceId);
          continue;
        }

        const dependencies = config.dependencies || [];
        const allDependenciesResolved = dependencies.every((dep: string) => 
          resolved.has(dep) || !serviceIds.includes(dep)
        );

        if (allDependenciesResolved) {
          currentGroup.push(serviceId);
          resolved.add(serviceId);
        }
      }

      if (currentGroup.length === 0) {
        // Circular dependency detected or unresolvable dependencies
        const remaining = serviceIds.filter(id => !resolved.has(id));
        logger.warn('Circular dependency detected or unresolvable dependencies', { remaining });
        
        // Perform circular dependency analysis
        const circularDependencies = this.detectCircularDependencies(remaining, serviceConfigs);
        if (circularDependencies.length > 0) {
          logger.error('Circular dependencies detected:', { circularDependencies });
        }
        
        // Add remaining services to avoid infinite loop
        groups.push(remaining);
        break;
      }

      groups.push(currentGroup);
    }

    logger.debug('Service dependency groups created', {
      totalGroups: groups.length,
      groups: groups.map((group, index) => ({
        level: index,
        services: group,
        count: group.length
      }))
    });

    return groups;
  }

  /**
   * Detect circular dependencies in a set of services
   * 
   * @param serviceIds Services to analyze for circular dependencies
   * @param serviceConfigs Service configuration map
   * @returns Array of circular dependency chains
   */
  private detectCircularDependencies(
    serviceIds: string[], 
    serviceConfigs: Map<string, any>
  ): string[][] {
    const circularDeps: string[][] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const dfs = (serviceId: string, path: string[]): boolean => {
      if (recursionStack.has(serviceId)) {
        // Found a cycle - extract the circular part
        const cycleStartIndex = path.indexOf(serviceId);
        const cycle = path.slice(cycleStartIndex);
        cycle.push(serviceId); // Complete the cycle
        circularDeps.push(cycle);
        return true;
      }

      if (visited.has(serviceId)) {
        return false;
      }

      visited.add(serviceId);
      recursionStack.add(serviceId);

      const config = serviceConfigs.get(serviceId);
      const dependencies = config?.dependencies || [];

      for (const dep of dependencies) {
        if (serviceIds.includes(dep)) {
          if (dfs(dep, [...path, serviceId])) {
            // Continue to find all cycles, don't return early
          }
        }
      }

      recursionStack.delete(serviceId);
      return false;
    };

    // Check each unvisited service for cycles
    for (const serviceId of serviceIds) {
      if (!visited.has(serviceId)) {
        dfs(serviceId, []);
      }
    }

    return circularDeps;
  }

  /**
   * Validate service dependencies exist and are properly configured
   * 
   * @param serviceIds Services to validate
   * @returns Validation results with any missing dependencies
   */
  validateDependencies(serviceIds: string[]): {
    valid: boolean;
    missingDependencies: Array<{ serviceId: string; missingDeps: string[] }>;
    circularDependencies: string[][];
  } {
    const missingDependencies: Array<{ serviceId: string; missingDeps: string[] }> = [];
    const serviceConfigs = new Map<string, any>();

    // Get all service configurations
    for (const serviceId of serviceIds) {
      const config = this.registry.getServiceInfo(serviceId);
      if (config) {
        serviceConfigs.set(serviceId, config);
      }
    }

    // Check for missing dependencies
    for (const serviceId of serviceIds) {
      const config = serviceConfigs.get(serviceId);
      if (!config) continue;

      const dependencies = config.dependencies || [];
      const missingDeps = dependencies.filter((dep: string) => 
        !serviceIds.includes(dep) && !this.container.isRegistered(dep)
      );

      if (missingDeps.length > 0) {
        missingDependencies.push({
          serviceId,
          missingDeps
        });
      }
    }

    // Check for circular dependencies
    const circularDependencies = this.detectCircularDependencies(serviceIds, serviceConfigs);

    const valid = missingDependencies.length === 0 && circularDependencies.length === 0;

    if (!valid) {
      logger.warn('Dependency validation failed', {
        missingDependencies,
        circularDependencies
      });
    }

    return {
      valid,
      missingDependencies,
      circularDependencies
    };
  }

  /**
   * Get the complete dependency tree for a service
   * 
   * @param serviceId Service to analyze
   * @param visited Set of already visited services (for cycle detection)
   * @returns Array of all dependencies (direct and transitive)
   */
  getDependencyTree(serviceId: string, visited: Set<string> = new Set()): string[] {
    if (visited.has(serviceId)) {
      // Prevent infinite recursion from circular dependencies
      return [];
    }

    visited.add(serviceId);
    const config = this.registry.getServiceInfo(serviceId);
    const directDependencies = config?.dependencies || [];
    
    const allDependencies = new Set<string>(directDependencies);

    // Recursively get transitive dependencies
    for (const dep of directDependencies) {
      const transitiveDeps = this.getDependencyTree(dep, new Set(visited));
      transitiveDeps.forEach(transitiveDep => allDependencies.add(transitiveDep));
    }

    visited.delete(serviceId);
    return Array.from(allDependencies);
  }

  /**
   * Calculate initialization order for services considering dependencies
   * 
   * @param serviceIds Services to order
   * @returns Services ordered for safe sequential initialization
   */
  async calculateInitializationOrder(serviceIds: string[]): Promise<string[]> {
    const groups = await this.groupServicesByDependencyLevel(serviceIds);
    return groups.flat();
  }

  /**
   * Get services that depend on a given service
   * 
   * @param targetServiceId Service to find dependents for
   * @param allServiceIds All services to search within
   * @returns Array of service IDs that depend on the target service
   */
  getDependentServices(targetServiceId: string, allServiceIds: string[]): string[] {
    const dependents: string[] = [];

    for (const serviceId of allServiceIds) {
      const config = this.registry.getServiceInfo(serviceId);
      const dependencies = config?.dependencies || [];
      
      if (dependencies.includes(targetServiceId)) {
        dependents.push(serviceId);
      }
    }

    return dependents;
  }

  /**
   * Check if a service can be safely removed without breaking dependencies
   * 
   * @param serviceId Service to check for removal
   * @param allServiceIds All services in the system
   * @returns Object with removal safety information
   */
  canSafelyRemoveService(serviceId: string, allServiceIds: string[]): {
    canRemove: boolean;
    dependentServices: string[];
    criticalDependents: string[];
  } {
    const dependentServices = this.getDependentServices(serviceId, allServiceIds);
    const criticalDependents = dependentServices.filter(depServiceId => {
      const config = this.registry.getServiceInfo(depServiceId);
      return !config?.optional;
    });

    return {
      canRemove: criticalDependents.length === 0,
      dependentServices,
      criticalDependents
    };
  }
}
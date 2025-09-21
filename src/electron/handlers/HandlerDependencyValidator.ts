/**
 * Handler Dependency Validator
 *
 * Validates that required services are available before registering handlers.
 * Provides retry mechanism for handlers that depend on services that may not be
 * immediately available.
 */

import { logger } from '../../utils/logger';
import { Services } from '../../types/services';

export interface HandlerRegistration {
  name: string;
  requires: string[];
  register: () => any[] | Promise<any[]>;
  retryable?: boolean;
  maxRetries?: number;
  retryDelay?: number;
}

export class HandlerDependencyValidator {
  private pendingRegistrations = new Map<string, HandlerRegistration>();
  private retryAttempts = new Map<string, number>();
  private registeredHandlers = new Set<string>();

  constructor(private services: Services) {}

  /**
   * Validate and register handlers with dependency checking
   */
  async validateAndRegister(registration: HandlerRegistration): Promise<any[]> {
    // Check if already registered
    if (this.registeredHandlers.has(registration.name)) {
      logger.debug(`Handler ${registration.name} already registered, skipping`);
      return [];
    }

    // Validate dependencies
    const missingServices = this.getMissingDependencies(registration);

    if (missingServices.length === 0) {
      // All dependencies satisfied, register immediately
      return this.registerHandler(registration);
    }

    // Dependencies not satisfied
    if (registration.retryable) {
      // Add to pending for retry
      this.pendingRegistrations.set(registration.name, registration);
      logger.info(
        `Handler ${registration.name} queued for retry - missing services: ${missingServices.join(', ')}`
      );
      return [];
    } else {
      // Not retryable, log warning
      logger.warn(
        `Skipping ${registration.name} handlers - missing required services: ${missingServices.join(', ')}`
      );
      return [];
    }
  }

  /**
   * Retry pending registrations
   */
  async retryPendingRegistrations(): Promise<void> {
    const pending = Array.from(this.pendingRegistrations.values());

    for (const registration of pending) {
      const attempts = this.retryAttempts.get(registration.name) || 0;
      const maxRetries = registration.maxRetries || 3;

      if (attempts >= maxRetries) {
        logger.warn(
          `Handler ${registration.name} exceeded max retry attempts (${maxRetries}), removing from queue`
        );
        this.pendingRegistrations.delete(registration.name);
        continue;
      }

      const missingServices = this.getMissingDependencies(registration);

      if (missingServices.length === 0) {
        // Dependencies now satisfied
        try {
          await this.registerHandler(registration);
          this.pendingRegistrations.delete(registration.name);
          this.retryAttempts.delete(registration.name);
        } catch (error) {
          logger.error(
            `Failed to register ${registration.name} handlers after retry`,
            { error, attempts: attempts + 1 }
          );
          this.retryAttempts.set(registration.name, attempts + 1);
        }
      } else {
        // Still missing dependencies
        this.retryAttempts.set(registration.name, attempts + 1);
        logger.debug(
          `Handler ${registration.name} still missing services after ${attempts + 1} attempts: ${missingServices.join(', ')}`
        );
      }
    }
  }

  /**
   * Start automatic retry timer
   */
  startRetryTimer(intervalMs: number = 5000): NodeJS.Timeout {
    return setInterval(() => {
      if (this.pendingRegistrations.size > 0) {
        this.retryPendingRegistrations().catch(error => {
          logger.error('Error retrying pending handler registrations', { error });
        });
      }
    }, intervalMs);
  }

  /**
   * Check if all handlers are registered
   */
  allHandlersRegistered(): boolean {
    return this.pendingRegistrations.size === 0;
  }

  /**
   * Get list of pending handlers
   */
  getPendingHandlers(): string[] {
    return Array.from(this.pendingRegistrations.keys());
  }

  /**
   * Get list of registered handlers
   */
  getRegisteredHandlers(): string[] {
    return Array.from(this.registeredHandlers);
  }

  /**
   * Update services reference (for when new services become available)
   */
  updateServices(services: Services): void {
    this.services = services;
  }

  /**
   * Clear all pending registrations
   */
  clearPending(): void {
    this.pendingRegistrations.clear();
    this.retryAttempts.clear();
  }

  /**
   * Get missing dependencies for a handler
   */
  private getMissingDependencies(registration: HandlerRegistration): string[] {
    return registration.requires.filter(
      (service) => !this.services[service as keyof Services]
    );
  }

  /**
   * Register a handler
   */
  private async registerHandler(registration: HandlerRegistration): Promise<any[]> {
    try {
      logger.info(`Registering ${registration.name} handlers`);
      const events = await registration.register();
      this.registeredHandlers.add(registration.name);
      logger.info(`${registration.name} handlers registered successfully`, {
        events: Array.isArray(events) ? events : ['unknown'],
      });
      return events || [];
    } catch (error) {
      logger.error(`Failed to register ${registration.name} handlers`, { error });
      throw error;
    }
  }

  /**
   * Get validation report
   */
  getValidationReport(): {
    registered: string[];
    pending: string[];
    pendingWithDeps: Array<{ name: string; missing: string[] }>;
    retryAttempts: Array<{ name: string; attempts: number }>;
  } {
    const pendingWithDeps = Array.from(this.pendingRegistrations.values()).map(reg => ({
      name: reg.name,
      missing: this.getMissingDependencies(reg)
    }));

    const retryAttempts = Array.from(this.retryAttempts.entries()).map(([name, attempts]) => ({
      name,
      attempts
    }));

    return {
      registered: this.getRegisteredHandlers(),
      pending: this.getPendingHandlers(),
      pendingWithDeps,
      retryAttempts
    };
  }
}
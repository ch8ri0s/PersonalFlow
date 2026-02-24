// SPDX-License-Identifier: EUPL-1.2
/**
 * PostHog Analytics Service for Knowledge Graph
 * Privacy-compliant analytics integrated with KG architecture
 */

import { PostHog } from 'posthog-node';
import { logger } from '../../../utils/logger';
import type { EntityType, EntityService } from '../EntityService.types';
import type { SettingsService } from '../SettingsService';
import { SecureConfigService } from '../SecureConfigService';

export class PostHogService {
  private client: PostHog | null = null;
  private enabled: boolean = false;
  private userId: string | null = null;
  private entityService: EntityService;
  private settingsService: SettingsService;
  private secureConfigService: SecureConfigService;
  private consentChecked: boolean = false;
  private loggingStartedAt: Date | null = null;
  private initialized: boolean = false;

  constructor(entityService: EntityService, settingsService: SettingsService) {
    if (!entityService)
      throw new Error('EntityService is required for PostHogService');
    if (!settingsService)
      throw new Error('SettingsService is required for PostHogService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    this.secureConfigService = new SecureConfigService(
      (entityService as any).db
    );
    // DO NOT call initialize() here - must be called explicitly
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('PostHogService already initialized');
      return;
    }
    const apiKey = await this.secureConfigService.getOAuthCredential(
      'posthog',
      'api_key'
    );
    const host =
      (await this.secureConfigService.getOAuthCredential('posthog', 'host')) ||
      'https://app.posthog.com';

    if (apiKey) {
      try {
        this.client = new PostHog(apiKey, { host });
        this.enabled = true;

        // Check for consent if services are available
        if (this.entityService && this.settingsService) {
          await this.checkOrCreateConsent();
        }

        logger.info('PostHog analytics initialized');
      } catch (error) {
        logger.error('Failed to initialize PostHog', error as Error);
      }
    } else {
      logger.info('PostHog analytics disabled (no API key)');
    }

    this.initialized = true;
  }

  /**
   * Check for existing consent or create new one
   */
  private async checkOrCreateConsent(): Promise<void> {
    if (!this.entityService || this.consentChecked) return;

    try {
      // Check for existing consent
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'posthog_analytics' },
      });

      if (
        !consents.success ||
        !consents.data ||
        consents.data.entities.length === 0
      ) {
        // Create consent entity
        await this.entityService.createEntity('Consent', {
          consent_type: 'posthog_analytics',
          granted: true,
          purpose: 'Privacy-compliant analytics and product improvement',
          data_categories: [
            'usage_analytics',
            'feature_usage',
            'performance_metrics',
          ],
          granted_at: new Date(),
          revocable: true,
          integration_name: 'PostHog',
          auto_granted: true, // Auto-granted based on API key presence
          notice: 'PostHog analytics enabled for product improvement',
          privacy_policy: 'https://posthog.com/privacy',
        });
        logger.info('Created PostHog analytics consent entity');
        this.loggingStartedAt = new Date();
        logger.info(
          `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
        );
      }

      this.consentChecked = true;
    } catch (error) {
      logger.error('Failed to check/create PostHog consent:', error as any);
    }
  }

  /**
   * Revoke consent and disable PostHog
   */
  async revokeConsent(): Promise<void> {
    if (!this.entityService) return;

    try {
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'posthog_analytics', granted: true },
      });

      if (
        consents.success &&
        consents.data &&
        consents.data.entities.length > 0
      ) {
        for (const consent of consents.data.entities) {
          await this.entityService.updateEntity(consent.id, {
            granted: false,
            revoked_at: new Date(),
            revoked_reason: 'User disabled PostHog analytics',
          });
        }
      }

      this.enabled = false;
      if (this.client) {
        await this.client.shutdown();
        this.client = null;
      }

      logger.info('PostHog analytics consent revoked');
    } catch (error) {
      logger.error('Failed to revoke PostHog consent:', error as any);
    }
  }

  /**
   * Check if consent is granted before tracking
   */
  private async hasConsent(): Promise<boolean> {
    if (!this.entityService) return this.enabled;

    try {
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'posthog_analytics', granted: true },
      });

      return !!(
        consents.success &&
        consents.data &&
        consents.data.entities.length > 0
      );
    } catch (error) {
      logger.error('Failed to check PostHog consent:', error as any);
      return false;
    }
  }

  // Track KG entity events
  async trackEntityEvent(
    event: string,
    entityType: EntityType,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client || !this.userId) return;

    // Check consent before tracking - if no consent, no logs
    const hasConsent = await this.hasConsent();
    if (!hasConsent) {
      // No consent = no logs
      return;
    }

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(
        `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    try {
      this.client.capture({
        distinctId: this.userId,
        event: `kg_${event}`,
        properties: {
          entity_type: entityType,
          ...properties,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error('PostHog tracking error', error as Error);
    }
  }

  // Track relationship events
  async trackRelationshipEvent(
    event: string,
    relationType: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client || !this.userId) return;

    // Check consent before tracking - if no consent, no logs
    const hasConsent = await this.hasConsent();
    if (!hasConsent) {
      // No consent = no logs
      return;
    }

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(
        `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    try {
      this.client.capture({
        distinctId: this.userId,
        event: `kg_relation_${event}`,
        properties: {
          relation_type: relationType,
          ...properties,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error('PostHog tracking error', error as Error);
    }
  }

  // Track search events
  async trackSearchEvent(
    searchType: 'keyword' | 'semantic' | 'hybrid',
    resultCount: number,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client || !this.userId) return;

    // Check consent before tracking - if no consent, no logs
    const hasConsent = await this.hasConsent();
    if (!hasConsent) {
      // No consent = no logs
      return;
    }

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(
        `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    try {
      this.client.capture({
        distinctId: this.userId,
        event: 'kg_search',
        properties: {
          search_type: searchType,
          result_count: resultCount,
          ...properties,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error('PostHog tracking error', error as Error);
    }
  }

  // Track page view events
  async trackPageView(
    userId: string,
    page: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client) return;

    // Check consent before tracking
    const hasConsent = await this.hasConsent();
    if (!hasConsent) return;

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(
        `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    try {
      this.client.capture({
        distinctId: userId,
        event: '$pageview',
        properties: {
          $current_url: page,
          ...properties,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error('PostHog page view tracking error', error as Error);
    }
  }

  // Track custom events
  async trackEvent(
    userId: string,
    event: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client) return;

    // Check consent before tracking
    const hasConsent = await this.hasConsent();
    if (!hasConsent) return;

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(
        `PostHog logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    try {
      this.client.capture({
        distinctId: userId,
        event,
        properties: {
          ...properties,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error('PostHog event tracking error', error as Error);
    }
  }

  // Set user for all events
  setUser(userId: string, properties?: Record<string, any>): void {
    this.userId = userId;

    if (this.enabled && this.client) {
      try {
        this.client.identify({
          distinctId: userId,
          properties: {
            ...properties,
            kg_enabled: true,
            app_version: process.env.npm_package_version,
          },
        });
      } catch (error) {
        logger.error('PostHog identify error', error as Error);
      }
    }
  }

  // Flush events before shutdown
  async flush(): Promise<void> {
    if (this.enabled && this.client) {
      try {
        await this.client.shutdown();
      } catch (error) {
        logger.error('PostHog flush error', error as Error);
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}

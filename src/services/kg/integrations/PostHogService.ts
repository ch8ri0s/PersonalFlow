/**
 * PostHog Analytics Service for Knowledge Graph
 * Privacy-compliant analytics integrated with KG architecture
 */

import { PostHog } from 'posthog-node';
import { logger } from '../../../utils/logger';
import { EntityType } from '../EntityService';

export class PostHogService {
  private client: PostHog | null = null;
  private enabled: boolean = false;
  private userId: string | null = null;

  constructor() {
    this.initialize();
  }

  private initialize(): void {
    const apiKey = process.env.POSTHOG_API_KEY;
    const host = process.env.POSTHOG_HOST || 'https://app.posthog.com';

    if (apiKey) {
      try {
        this.client = new PostHog(apiKey, { host });
        this.enabled = true;
        logger.info('PostHog analytics initialized');
      } catch (error) {
        logger.error('Failed to initialize PostHog', error as Error);
      }
    } else {
      logger.info('PostHog analytics disabled (no API key)');
    }
  }

  // Track KG entity events
  async trackEntityEvent(
    event: string,
    entityType: EntityType,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled || !this.client || !this.userId) return;

    try {
      this.client.capture({
        distinctId: this.userId,
        event: `kg_${event}`,
        properties: {
          entity_type: entityType,
          ...properties,
          timestamp: new Date().toISOString()
        }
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

    try {
      this.client.capture({
        distinctId: this.userId,
        event: `kg_relation_${event}`,
        properties: {
          relation_type: relationType,
          ...properties,
          timestamp: new Date().toISOString()
        }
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

    try {
      this.client.capture({
        distinctId: this.userId,
        event: 'kg_search',
        properties: {
          search_type: searchType,
          result_count: resultCount,
          ...properties,
          timestamp: new Date().toISOString()
        }
      });
    } catch (error) {
      logger.error('PostHog tracking error', error as Error);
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
            app_version: process.env.npm_package_version
          }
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
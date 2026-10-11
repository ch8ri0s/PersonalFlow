// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailScanAdapter - Gmail implementation of DataSourceScanAdapter
 * Story 5.9 Task 5: Wraps existing Gmail API client functions
 *
 * Delegates to gmailApiClient.ts (fetchMessageList, fetchBatchMetadata)
 * and emailParser.ts (parseEmailHeader, isHumanEmail, normalizeEmail).
 */
import type { GmailService } from '../services/GmailService';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type {
  DataSourceScanAdapter,
  ScanPage,
  ScanErrorCategory,
} from '../../../services/kg/integrations/scanning/DataSourceScanAdapter';
import type {
  DiscoveredContact,
  GmailMessageMetadata,
} from '../services/GmailScanService.types';
import { GMAIL_SCAN_CONFIG } from '../services/GmailScanService.types';
import {
  fetchMessageList,
  fetchBatchMetadata,
  selectMessagesAfter,
  isRateLimitError,
  isAuthError,
} from '../services/gmailApiClient';
import {
  parseEmailHeader,
  isHumanEmail,
  normalizeEmail,
} from '../services/emailParser';
import { CompanyExtractionService } from '../../../services/kg/integrations/CompanyExtractionService';
import {
  getLastScanTimestamp,
  storeLastScanTimestamp,
} from '../services/GmailScanHelpers';
import { resolveGmailAccessTokenOrThrow } from '../services/resolveGmailAccessToken';
import { ConsentGatedError } from '../../../services/kg/privacy/consentInterlock';

export class GmailScanAdapter implements DataSourceScanAdapter<GmailMessageMetadata> {
  readonly source_id = 'gmail';
  readonly source_context = 'gmail_scan';

  private readonly gmailService: GmailService;
  private readonly entityService: EntityService;
  private integrationId: string | null = null;
  private readonly companyExtractionService = new CompanyExtractionService();
  private userEmail: string | null = null;

  constructor(gmailService: GmailService, entityService: EntityService) {
    this.gmailService = gmailService;
    this.entityService = entityService;
  }

  async isReady(): Promise<boolean> {
    try {
      const result = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });

      if (result.success && result.data && result.data.entities.length > 0) {
        this.integrationId = result.data.entities[0].id;
        this.userEmail =
          result.data.entities[0].properties?.user_email?.toLowerCase() || null;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async getUserIdentifier(): Promise<string | null> {
    return this.userEmail;
  }

  async fetchPage(
    page_token?: string,
    after_timestamp?: string
  ): Promise<ScanPage<GmailMessageMetadata>> {
    if (!this.integrationId) {
      throw new Error('Gmail adapter not ready — call isReady() first');
    }

    const accessToken = await this.requireAccessToken();

    const listResult = await fetchMessageList(accessToken, {
      pageToken: page_token,
      maxResults: GMAIL_SCAN_CONFIG.max_results,
    });

    if (!listResult.messages || listResult.messages.length === 0) {
      return {
        items: [],
        total_estimate: listResult.resultSizeEstimate,
      };
    }

    const metadata = await fetchBatchMetadata(
      accessToken,
      listResult.messages.map((m) => m.id),
      () => false // cancellation handled by orchestrator
    );

    // `gmail.metadata` forbids `q=after:`, so the incremental window is applied
    // client-side on `internalDate`. Pages are newest-first: once one holds
    // nothing in-window, drop the page token so the orchestrator stops.
    const { messages, reachedCutoff } = selectMessagesAfter(
      metadata,
      after_timestamp ?? null
    );

    return {
      items: messages,
      next_page_token: reachedCutoff ? undefined : listResult.nextPageToken,
      total_estimate: listResult.resultSizeEstimate,
    };
  }

  extractContacts(items: GmailMessageMetadata[]): DiscoveredContact[] {
    const contactMap = new Map<string, DiscoveredContact>();

    for (const metadata of items) {
      this.extractFromMessage(metadata, contactMap);
    }

    return Array.from(contactMap.values());
  }

  private extractFromMessage(
    metadata: GmailMessageMetadata,
    contactMap: Map<string, DiscoveredContact>
  ): void {
    const contactHeaders = ['From', 'To', 'Cc'];
    const messageDate = metadata.internal_date
      ? new Date(Number(metadata.internal_date)).toISOString()
      : new Date().toISOString();

    for (const header of metadata.headers) {
      if (!contactHeaders.includes(header.name)) continue;
      const isFromHeader = header.name === 'From';
      this.processHeader(header.value, messageDate, contactMap, isFromHeader);
    }
  }

  private processHeader(
    value: string,
    messageDate: string,
    contactMap: Map<string, DiscoveredContact>,
    isFromHeader: boolean
  ): void {
    const parsed = parseEmailHeader(value);
    for (const { email, name } of parsed) {
      const normalized = normalizeEmail(email);
      if (!isHumanEmail(normalized)) continue;
      if (this.userEmail && normalized === this.userEmail) continue;

      const existing = contactMap.get(normalized);
      if (existing) {
        this.updateContact(existing, name, messageDate, isFromHeader);
      } else {
        contactMap.set(
          normalized,
          this.createContact(normalized, name, messageDate, isFromHeader)
        );
      }
    }
  }

  private updateContact(
    existing: DiscoveredContact,
    name: string | undefined,
    messageDate: string,
    isFromHeader: boolean
  ): void {
    existing.occurrence_count++;
    if (isFromHeader) existing.from_count++;
    else existing.to_count++;
    if (messageDate > existing.last_seen_at) {
      existing.last_seen_at = messageDate;
      if (name && !existing.name) existing.name = name;
    }
    if (messageDate < existing.first_seen_at) {
      existing.first_seen_at = messageDate;
    }
  }

  private createContact(
    email: string,
    name: string | undefined,
    messageDate: string,
    isFromHeader: boolean
  ): DiscoveredContact {
    const companyExtraction =
      this.companyExtractionService.extractCompanyFromEmail(email);
    return {
      email,
      name: name || undefined,
      first_seen_at: messageDate,
      last_seen_at: messageDate,
      occurrence_count: 1,
      from_count: isFromHeader ? 1 : 0,
      to_count: isFromHeader ? 0 : 1,
      company: companyExtraction
        ? {
            domain: companyExtraction.domain,
            company_name: companyExtraction.company_name,
            confidence: companyExtraction.confidence,
          }
        : undefined,
    };
  }

  classifyError(error: unknown): ScanErrorCategory {
    if (error instanceof ConsentGatedError) {
      return error.code;
    }
    if (isAuthError(error)) {
      return 'auth_expired';
    }
    if (isRateLimitError(error)) {
      return 'rate_limited';
    }
    return 'fatal';
  }

  async refreshAuth(): Promise<boolean> {
    if (!this.integrationId) return false;
    try {
      const result = await this.gmailService.refreshTokens(this.integrationId);
      return result.success;
    } catch {
      return false;
    }
  }

  async getLastScanTimestamp(): Promise<string | null> {
    return getLastScanTimestamp(this.entityService);
  }

  async storeLastScanTimestamp(): Promise<void> {
    await storeLastScanTimestamp(this.entityService);
  }

  private async requireAccessToken(): Promise<string> {
    if (!this.integrationId) {
      throw new Error('Gmail adapter not ready');
    }
    const tokenResult = await this.gmailService.getValidAccessToken(
      this.integrationId
    );
    return resolveGmailAccessTokenOrThrow(tokenResult);
  }
}

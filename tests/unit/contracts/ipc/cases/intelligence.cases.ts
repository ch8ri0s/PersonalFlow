// SPDX-License-Identifier: EUPL-1.2
/** kg:intelligence:* — `intelligenceDirectClient` (defaultConfig) over window.kg.intelligence. */
import { intelligenceDirectClient } from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { id, text } from '../sentinels';

const AI = 'src/renderer/src/hooks/ai';
const CI = 'src/renderer/src/components/ContactIntelligence/hooks';

export function intelligenceCases(): ContractCase[] {
  const c = (channel: string, method: string, source: string) => ({
    channel: `kg:intelligence:${channel}`,
    site: `intelligenceDirectClient.${method}`,
    source,
  });
  return [
    viaClient(
      c(
        'backfillCareerHistory',
        'backfillCareerHistory',
        'src/renderer/src/components/ContactDetail/tabs/useLinkedInEnrich.ts:92'
      ),
      intelligenceDirectClient.backfillCareerHistory,
      {
        contact_id: id(),
        experiences: [
          {
            company: text('company'),
            title: text('title'),
            start_date: '2020-01',
            end_date: '2023-06',
            is_current: false,
            location: text('location'),
          },
        ],
        source: 'linkedin_enrichment',
        confidence: 0.85,
      }
    ),
    viaClient(
      c(
        'embedding:status',
        'embeddingQueueStatus',
        `${AI}/useEmbeddingStatus.ts:77`
      ),
      intelligenceDirectClient.embeddingQueueStatus
    ),
    viaClient(
      c(
        'embedding:enqueue',
        'embeddingEnqueue',
        `${AI}/useEmbeddingStatus.ts:97`
      ),
      intelligenceDirectClient.embeddingEnqueue,
      { entity_id: id(), priority: 1 }
    ),
    viaClient(
      c(
        'embedding:cancel',
        'embeddingCancel',
        `${AI}/useEmbeddingStatus.ts:119`
      ),
      intelligenceDirectClient.embeddingCancel,
      { request_id: id() }
    ),
    viaClient(
      c(
        'embedding:result',
        'embeddingResult',
        `${AI}/useEmbeddingStatus.ts:140`
      ),
      intelligenceDirectClient.embeddingResult,
      { request_id: id() }
    ),
    viaClient(
      c(
        'extraction:status',
        'extractionQueueStatus',
        `${AI}/useExtractionStatus.ts:82`
      ),
      intelligenceDirectClient.extractionQueueStatus
    ),
    viaClient(
      c(
        'extraction:enqueue',
        'extractionEnqueue',
        `${AI}/useExtractionStatus.ts:102`
      ),
      intelligenceDirectClient.extractionEnqueue,
      {
        text: text('text'),
        entity_types: ['Contact'],
        context: text('context'),
        priority: 0,
      }
    ),
    viaClient(
      c(
        'extraction:cancel',
        'extractionCancel',
        `${AI}/useExtractionStatus.ts:126`
      ),
      intelligenceDirectClient.extractionCancel,
      { request_id: id() }
    ),
    viaClient(
      c(
        'extraction:result',
        'extractionResult',
        `${AI}/useExtractionStatus.ts:147`
      ),
      intelligenceDirectClient.extractionResult,
      { request_id: id() }
    ),
    viaClient(
      c('gapAnalysis', 'gapAnalysis', `${CI}/useProfileGaps.ts:176`),
      intelligenceDirectClient.gapAnalysis,
      { entityId: id(), includeDismissed: true }
    ),
    viaClient(
      c('gapDisposition', 'gapDisposition', `${CI}/useGapDispositions.ts:80`),
      intelligenceDirectClient.gapDisposition,
      {
        entityId: id(),
        gapType: 'missing_email',
        action: 'snooze',
        snoozeDays: 7,
        reason: text('reason'),
      }
    ),
    viaClient(
      c('gapReview', 'gapReview', `${CI}/useGapReview.ts:81`),
      intelligenceDirectClient.gapReview,
      { page: 1, focusEntityIds: [id()] }
    ),
    viaClient(
      c(
        'generateText',
        'generateText',
        'src/renderer/src/components/CompanyInsightsPanel/hooks/useCompanyInsights.ts:40'
      ),
      intelligenceDirectClient.generateText,
      text('prompt'),
      {
        context: {
          companyName: text('company'),
          contacts: [{ id: id(), name: text('name') }],
          observations: [],
          relationships: [],
        },
        format: 'company_insights',
      }
    ),
    viaClient(
      c('ai:status', 'getAIStatus', `${AI}/useAIStatus.ts:69`),
      intelligenceDirectClient.getAIStatus
    ),
    viaClient(
      c(
        'nlQuery',
        'nlQuery',
        'src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts:285'
      ),
      intelligenceDirectClient.nlQuery,
      text('query')
    ),
  ];
}

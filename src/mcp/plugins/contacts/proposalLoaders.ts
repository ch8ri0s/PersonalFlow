// SPDX-License-Identifier: EUPL-1.2
/**
 * The lazy loaders behind `propose-contact` / `propose-batch` (Stories
 * 77.1–77.3): the suggestion pipeline and the company extractor, each loaded
 * on first call and memoized. Split out of `tools/proposeContact.ts` (Story
 * 77.4) to keep that file within its size budget; `proposeContact.ts`
 * re-exports every name. Reaches no service.
 */
import type { ContactSuggestionPipeline } from '../../../services/kg/integrations/ContactSuggestionPipeline';
import { memoizeLoad, type CompanyExtractorLike } from './contactProposalInput';

/** The one pipeline method this tool needs; lets tests inject a stub. */
export type SuggestionPipelineLike = Pick<
  ContactSuggestionPipeline,
  'processDiscoveredContacts'
>;

/**
 * Loaded on first call rather than at registration: the pipeline's module
 * graph reaches the electron-log based logger, which must not be evaluated
 * when the tool catalog is collected outside Electron (`mcp:skill:gen`).
 *
 * (`proposeContact.ts` imports `isPublicEmailProvider`, `sanitizeEmail` and
 * `NameParser` eagerly on purpose — none of them imports anything, so they do
 * not reach the logger.)
 */
export async function loadDefaultPipeline(): Promise<SuggestionPipelineLike> {
  const mod =
    await import('../../../services/kg/integrations/ContactSuggestionPipeline');
  return new mod.ContactSuggestionPipeline();
}

/** Lazy for the same reason as the pipeline: the service imports the logger. */
export async function loadDefaultCompanyExtractor(): Promise<CompanyExtractorLike> {
  const mod =
    await import('../../../services/kg/integrations/CompanyExtractionService');
  return new mod.CompanyExtractionService();
}

/** Seams a test replaces; production loads each lazily, once. */
export interface ProposeContactLoaders {
  loadPipeline?: () => Promise<SuggestionPipelineLike>;
  loadCompanyExtractor?: () => Promise<CompanyExtractorLike>;
}

/** The memoized loaders one handler holds. */
export interface ProposalLoaderSeams {
  getPipeline: () => Promise<SuggestionPipelineLike>;
  getCompanyExtractor: () => Promise<CompanyExtractorLike>;
}

/** The lazy loaders of one handler, memoized. */
export function handlerLoaders(
  loaders: ProposeContactLoaders | (() => Promise<SuggestionPipelineLike>)
): ProposalLoaderSeams {
  const seams =
    typeof loaders === 'function' ? { loadPipeline: loaders } : loaders;
  return {
    getPipeline: memoizeLoad(seams.loadPipeline ?? loadDefaultPipeline),
    getCompanyExtractor: memoizeLoad(
      seams.loadCompanyExtractor ?? loadDefaultCompanyExtractor
    ),
  };
}

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { PromptManager } from '../ai/PromptManager';

type AnyRecord = Record<string, any>;

/**
 * Leverages public LinkedIn search results and an LLM to select the best profile
 * and extract lightweight enrichment (jobTitle, linkedinUrl, headline).
 */
export class PublicEnhancementLLMService {
  constructor(
    private aiService: any,
    private publicLinkedInScraperService: any,
    private promptManager?: PromptManager,
    private providers: Array<
      (
        query: string,
        contact: {
          first_name?: string;
          last_name?: string;
          company?: string | null;
        }
      ) => Promise<
        Array<{
          title?: string;
          url?: string;
          snippet?: string;
          source: string;
        }>
      >
    > = [],
    private providerWeights: Record<string, number> = {}
  ) {}

  async enhanceFromPublic(contact: {
    first_name?: string;
    last_name?: string;
    company?: string;
  }): Promise<
    ServiceResult<{
      jobTitle?: string;
      linkedinUrl?: string;
      headline?: string;
    }>
  > {
    try {
      const name =
        `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
      if (!name) {
        return { success: true, data: {} };
      }

      // Build mixed-source candidate list via providers registry (default to LinkedIn public)
      const query = contact.company ? `${name} ${contact.company}` : name;
      const activeProviders =
        this.providers.length > 0
          ? this.providers
          : [
              async (q: string) => {
                const res =
                  await this.publicLinkedInScraperService.searchLinkedInProfile(
                    q
                  );
                const arr = (res?.data?.items || res?.data || []) as Array<{
                  title?: string;
                  url?: string;
                  snippet?: string;
                }>;
                return (Array.isArray(arr) ? arr : []).map((i) => ({
                  ...i,
                  source: 'linkedin.com/pub/dir',
                }));
              },
            ];

      const allCandidates: Array<{
        title?: string;
        url?: string;
        snippet?: string;
        source: string;
      }> = [];
      for (const provider of activeProviders) {
        try {
          const got = await provider(query, {
            ...contact,
            company: contact.company || null,
          });
          if (Array.isArray(got)) allCandidates.push(...got);
        } catch (_) {
          // ignore provider errors
        }
      }

      const items = allCandidates.slice(0, 10);

      // If nothing found, bail early
      if (!Array.isArray(items) || items.length === 0) {
        return { success: true, data: {} };
      }

      const prompt = await this.getPrompt({
        name,
        company: contact.company || null,
        items,
      });
      const llm = await this.aiService.generateResponse(prompt, {
        temperature: 0.1,
        maxTokens: 600,
        feature: 'public-linkedin-enhancement',
      });

      if (!llm?.success || !llm.data) {
        return { success: true, data: {} };
      }

      const parsed = this.parseResponse(llm.data);
      return { success: true, data: parsed };
    } catch (error) {
      logger.warn(
        'PublicEnhancementLLMService failed, returning empty enrichment',
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return { success: true, data: {} };
    }
  }

  private async getPrompt(data: {
    name: string;
    company: string | null;
    items: Array<{
      title?: string;
      url?: string;
      snippet?: string;
      source?: string;
    }>;
  }): Promise<string> {
    // Try externalized prompt first
    if (
      this.promptManager &&
      typeof this.promptManager.getPrompt === 'function'
    ) {
      try {
        const tpl = await this.promptManager.getPrompt(
          'public-profile-enhancement',
          'prompt'
        );
        const providers = Array.from(
          new Set((data.items || []).map((i) => i.source || 'unknown'))
        );
        const defaultWeights: Record<string, number> = providers.reduce(
          (acc, p) => ({
            ...acc,
            [p]:
              this.providerWeights[p] ??
              (p.includes('linkedin.com/pub/dir') ? 1.0 : 0.8),
          }),
          {}
        );
        const vars = {
          target: `${data.name}${data.company ? ` at ${data.company}` : ''}`,
          candidates: JSON.stringify(
            data.items.slice(0, 5).map((i, idx) => ({
              idx,
              title: i.title,
              url: i.url,
              snippet: i.snippet,
              source: i.source || 'linkedin.com/pub/dir',
            })),
            null,
            2
          ),
          providers: JSON.stringify(providers),
          weights: JSON.stringify(defaultWeights),
        };
        return tpl
          .replace('{target}', vars.target)
          .replace('{candidates}', vars.candidates)
          .replace('{providers}', vars.providers)
          .replace('{weights}', vars.weights);
      } catch (_e) {
        // fallback
      }
    }

    // Inline fallback
    return [
      'You are selecting the best LinkedIn public profile match and extracting lightweight details.',
      'Respond strictly as JSON: { linkedinUrl?: string, jobTitle?: string, headline?: string }',
      `Target: ${data.name}${data.company ? ` at ${data.company}` : ''}`,
      'Candidates:',
      JSON.stringify(
        data.items.slice(0, 5).map((i, idx) => ({
          idx,
          title: i.title,
          url: i.url,
          snippet: i.snippet,
          source: i.source || 'linkedin',
        })),
        null,
        2
      ),
      'Choose the best candidate and extract jobTitle/headline if obvious from title/snippet.',
    ].join('\n');
  }

  private parseResponse(raw: any): {
    jobTitle?: string;
    linkedinUrl?: string;
    headline?: string;
  } {
    try {
      let text: string = raw.response || raw.text || raw;
      const codeBlock = /```(?:json)?\n([\s\S]*?)\n```/m.exec(text);
      if (codeBlock) text = codeBlock[1];
      const parsed = typeof text === 'string' ? JSON.parse(text) : text;
      const data: AnyRecord = {};
      if (parsed.linkedinUrl && typeof parsed.linkedinUrl === 'string')
        data.linkedinUrl = parsed.linkedinUrl;
      if (parsed.jobTitle && typeof parsed.jobTitle === 'string')
        data.jobTitle = parsed.jobTitle;
      if (parsed.headline && typeof parsed.headline === 'string')
        data.headline = parsed.headline;
      return data;
    } catch {
      return {};
    }
  }
}

export default PublicEnhancementLLMService;

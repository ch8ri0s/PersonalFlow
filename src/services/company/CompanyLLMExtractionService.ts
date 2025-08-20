import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';

type AnyRecord = Record<string, any>;

/**
 * Uses LLM to decide if a company already exists; creates a new one if not.
 * Keeps logic minimal and framework-agnostic (delegates provider to aiService).
 */
export class CompanyLLMExtractionService {
  private aiService: any;
  private companyService: any;

  constructor(
    aiService: any,
    companyService: any,
    private monitoringService?: ContactCreationMonitoringService
  ) {
    this.aiService = aiService;
    this.companyService = companyService;
  }

  /**
   * Extract or create a company from user input (email or name).
   */
  async extractOrCreateFromInput(input: {
    email?: string;
    company?: string;
  }): Promise<ServiceResult<{ id: string; name: string } | null>> {
    // Start monitoring
    const operationId = this.monitoringService
      ? await this.monitoringService.startOperation('company_extraction', {
          feature: 'company-llm-extraction',
          userId: 'system',
        })
      : null;

    const startTime = Date.now();

    try {
      const existingCompanies: AnyRecord[] = await this.companyService.getAll();

      const payload = {
        input,
        existing: (existingCompanies || []).map((c: AnyRecord) => ({
          id: c.id,
          name: c.name,
          domain: c.domain || null,
        })),
      };

      const prompt = this.buildPrompt(payload);
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: 800,
        temperature: 0.1,
        feature: 'company-llm-extraction',
      });

      const latencyMs = Date.now() - startTime;

      if (!response?.success || !response.data) {
        const result = { success: true, data: null };

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            result,
            undefined,
            {
              fallbackUsed: true,
              latencyMs,
              llmProvider: response?.provider,
              llmModel: response?.model,
            }
          );
        }

        return result; // Non-blocking fallback to legacy path
      }

      const decision = this.parseDecision(response.data);

      if (decision.matchedCompanyId && decision.confidence >= 85) {
        const existing = existingCompanies.find(
          (c: AnyRecord) => c.id === decision.matchedCompanyId
        );
        if (existing) {
          const result = {
            success: true,
            data: { id: existing.id, name: existing.name },
          };

          if (operationId && this.monitoringService) {
            await this.monitoringService.completeOperation(
              operationId,
              true,
              result,
              undefined,
              {
                confidenceScore: decision.confidence,
                latencyMs,
                llmProvider: response.provider,
                llmModel: response.model,
                inputTokens: response.usage?.input_tokens,
                outputTokens: response.usage?.output_tokens,
                cost: response.usage?.cost,
              }
            );
          }

          return result;
        }
      }

      if (decision.createNew && decision.suggestedName) {
        const created = await this.companyService.create({
          name: decision.suggestedName,
        });
        if (created?.success && created.data?.id) {
          const result = {
            success: true,
            data: { id: created.data.id, name: created.data.name },
          };

          if (operationId && this.monitoringService) {
            await this.monitoringService.completeOperation(
              operationId,
              true,
              result,
              undefined,
              {
                confidenceScore: decision.confidence,
                latencyMs,
                llmProvider: response.provider,
                llmModel: response.model,
                inputTokens: response.usage?.input_tokens,
                outputTokens: response.usage?.output_tokens,
                cost: response.usage?.cost,
              }
            );
          }

          return result;
        }
      }

      const result = { success: true, data: null };

      if (operationId && this.monitoringService) {
        await this.monitoringService.completeOperation(
          operationId,
          true,
          result,
          undefined,
          {
            confidenceScore: decision.confidence,
            latencyMs,
            llmProvider: response.provider,
            llmModel: response.model,
            inputTokens: response.usage?.input_tokens,
            outputTokens: response.usage?.output_tokens,
            cost: response.usage?.cost,
          }
        );
      }

      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const latencyMs = Date.now() - startTime;

      logger.warn(
        'CompanyLLMExtractionService failed, falling back to legacy extraction',
        {
          error: errorMessage,
        }
      );

      if (operationId && this.monitoringService) {
        await this.monitoringService.completeOperation(
          operationId,
          false,
          undefined,
          errorMessage,
          {
            latencyMs,
            fallbackUsed: true,
          }
        );
      }

      return { success: true, data: null };
    }
  }

  private buildPrompt(data: AnyRecord): string {
    return [
      'You are a data reconciliation assistant. Decide if the input refers to an existing company or a new one.',
      'Respond in JSON: { matchedCompanyId?: string, confidence: number (0-100), createNew: boolean, suggestedName?: string }',
      'Input:',
      JSON.stringify(
        {
          email: data.input.email || null,
          company: data.input.company || null,
        },
        null,
        2
      ),
      'Existing companies:',
      JSON.stringify(data.existing, null, 2),
    ].join('\n');
  }

  private parseDecision(raw: any): {
    matchedCompanyId?: string;
    confidence: number;
    createNew: boolean;
    suggestedName?: string;
  } {
    try {
      let text: string = raw.response || raw.text || raw;
      const codeBlock = /```(?:json)?\n([\s\S]*?)\n```/m.exec(text);
      if (codeBlock) text = codeBlock[1];
      const parsed = typeof text === 'string' ? JSON.parse(text) : text;
      return {
        matchedCompanyId: parsed.matchedCompanyId,
        confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
        createNew: Boolean(parsed.createNew),
        suggestedName: parsed.suggestedName,
      };
    } catch (_) {
      return { confidence: 0, createNew: false };
    }
  }
}

export default CompanyLLMExtractionService;

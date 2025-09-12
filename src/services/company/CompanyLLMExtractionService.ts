import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';
import { OpikService } from '../observability/OpikService';
import { TraceStatus } from '../observability/opik/types';
import { parseLLMExtraction } from '../../utils/jsonValidation';
import { AIService } from '../AIService';
import { CompanyService } from './CompanyService';

type AnyRecord = Record<string, any>;

/**
 * Uses LLM to decide if a company already exists; creates a new one if not.
 * Keeps logic minimal and framework-agnostic (delegates provider to aiService).
 */
export class CompanyLLMExtractionService {
  private aiService: AIService;
  private companyService: CompanyService;

  constructor(
    aiService: AIService,
    companyService: CompanyService,
    private monitoringService?: ContactCreationMonitoringService,
    private opikService?: OpikService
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
    // Start Opik trace for LLM operation
    let opikTrace: { id: string } | null = null;
    if (this.opikService) {
      opikTrace = await this.opikService.createTrace({
        name: 'company_llm_extraction',
        tags: ['llm', 'company-extraction'],
        metadata: {
          feature: 'company-llm-extraction',
          input: {
            hasEmail: !!input.email,
            hasCompany: !!input.company,
            emailDomain: input.email ? input.email.split('@')[1] : undefined
          }
        }
      });
    }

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
      
      // Opik tracing will be done after we get the response
      
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: 800,
        temperature: 0.1,
        feature: 'company-llm-extraction',
      });

      const latencyMs = Date.now() - startTime;

      // Trace LLM conversation with Opik
      if (opikTrace && this.opikService && response) {
        await this.opikService.traceLLMConversation({
          prompt,
          response: response.data || 'No response data',
          model: response.model || response.provider || 'unknown',
          metadata: {
            usage: response.usage,
            latencyMs,
            success: !!response.success,
            existingCompanyCount: (payload.existing || []).length
          },
          tags: ['company-extraction', 'llm-decision']
        });
      }

      if (!response?.success || !response.data) {
        const result = { success: true, data: null };

        // Log fallback to Opik
        if (opikTrace && this.opikService) {
          await this.opikService.updateTrace({
            traceId: opikTrace.id,
            status: TraceStatus.PENDING,
            metadata: {
              fallbackReason: 'LLM response invalid or empty',
              responseSuccess: !!response?.success,
              hasResponseData: !!response?.data
            }
          });
        }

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

      // Log decision parsing to Opik
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace({
          traceId: opikTrace.id,
          metadata: {
            decision: {
              matchedCompanyId: decision.matchedCompanyId,
              confidence: decision.confidence,
              createNew: decision.createNew,
              suggestedName: decision.suggestedName
            },
            decisionType: decision.matchedCompanyId && decision.confidence >= 85 ? 'match' : 
                         decision.createNew && decision.suggestedName ? 'create' : 'fallback'
          }
        });
      }

      if (decision.matchedCompanyId && decision.confidence >= 85) {
        const existing = existingCompanies.find(
          (c: AnyRecord) => c.id === decision.matchedCompanyId
        );
        if (existing) {
          const result = {
            success: true,
            data: { id: existing.id, name: existing.name },
          };

          // Log successful match to Opik
          if (opikTrace && this.opikService) {
            await this.opikService.updateTrace({
            traceId: opikTrace.id,
              status: TraceStatus.SUCCESS,
              output: result.data,
              metadata: {
                outcome: 'company_matched',
                matchedCompanyName: existing.name,
                confidenceScore: decision.confidence
              }
            });
          }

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

          // Log successful company creation to Opik
          if (opikTrace && this.opikService) {
            await this.opikService.updateTrace({
            traceId: opikTrace.id,
              status: TraceStatus.SUCCESS,
              output: result.data,
              metadata: {
                outcome: 'company_created',
                createdCompanyName: decision.suggestedName,
                confidenceScore: decision.confidence,
                companyId: created.data.id
              }
            });
          }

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

      // Log final fallback to Opik (no match, no creation)
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace({
          traceId: opikTrace.id,
          status: TraceStatus.SUCCESS,
          output: result.data,
          metadata: {
            outcome: 'no_action',
            reason: 'Decision did not meet criteria for match or creation',
            confidenceScore: decision.confidence,
            matchThreshold: 85
          }
        });
      }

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

      // Log error to Opik
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace({
          traceId: opikTrace.id,
          status: TraceStatus.ERROR,
          metadata: {
            outcome: 'error',
            fallbackUsed: true,
            latencyMs,
            error: {
              message: errorMessage,
              type: error instanceof Error ? error.constructor.name : 'UnknownError',
              stack: error instanceof Error ? error.stack : undefined
            }
          }
        });
      }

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
      const parsed = typeof text === 'string' ? parseLLMExtraction(text, {
        context: 'LLM company extraction response'
      }) : text;
      return {
        matchedCompanyId: typeof parsed.matchedCompanyId === 'string' ? parsed.matchedCompanyId : undefined,
        confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
        createNew: Boolean(parsed.createNew),
        suggestedName: typeof parsed.suggestedName === 'string' ? parsed.suggestedName : undefined,
      };
    } catch (_) {
      return { confidence: 0, createNew: false };
    }
  }
}

export default CompanyLLMExtractionService;

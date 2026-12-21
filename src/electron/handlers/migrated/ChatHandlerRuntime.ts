// SPDX-License-Identifier: EUPL-1.2
/**
 * Lazy chat-domain services for IPC handlers.
 * Handlers stay parse → delegate → wrap; construction lives here.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { RequestContext } from '../../../types/RequestContext';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { GraphChangePort } from '../../../services/kg/graphChange';
import { logger } from '../../../utils/logger';
import { ChatExtractionService } from '../../../services/kg/chat/ChatExtractionService';
import { ChatNoteService } from '../../../services/kg/chat/ChatNoteService';
import { ChatEnrichmentService } from '../../../services/kg/chat/ChatEnrichmentService';
import { ChatSessionService } from '../../../services/kg/chat/ChatSessionService';
import { ChatMessageRepository } from '../../../repositories/ChatMessageRepository';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import type { NLQueryService } from '../../../services/kg/intelligence/NLQueryService';
import {
  readinessFromLocalAIStatus,
  type LocalAIStatusReader,
} from '../../../services/ai/localAIReadiness';
import type { GenerationPort } from '../../../services/ai/GenerationPort';

export interface ChatHandlerDeps {
  kgIntelligenceService: any;
  kgSearchService: any;
  kgEntityService: any;
  kgRelationshipService: any;
  /** Generation port (stateless registry delegate over AIProviderManager). */
  llmRegistry: GenerationPort | null;
  db: IDatabaseAccess | null;
  noteFileService: { getNotesDir(): string } | null;
  repositoryManager?: RepositoryManager | null;
  /** AD-28: composition-root port; suggestion writes announce through it. */
  graphChangePort?: GraphChangePort | null;
  /** Local AI status reader for the NL query (91.5) and extraction (91.7) gates. */
  aiProviderManager?: LocalAIStatusReader | null;
}

type SessionAccessOk = {
  ok: true;
  svc: ChatSessionService;
  userId: string;
};
type SessionAccessErr = {
  ok: false;
  response: { success: false; error: string; error_code?: string };
};

export class ChatHandlerRuntime {
  private extraction: ChatExtractionService | null = null;
  private extractionRegistryRef: unknown = null;
  private nlQuery: NLQueryService | null = null;
  private nlQueryRegistryRef: unknown = null;
  private suggestionApproval: SuggestionApprovalService | null = null;
  private session: ChatSessionService | null = null;
  private note: ChatNoteService | null = null;
  private enrichment: ChatEnrichmentService | null = null;

  constructor(private readonly deps: ChatHandlerDeps) {}

  getExtractionService(): ChatExtractionService | null {
    const registry = this.deps.llmRegistry;
    if (this.extraction && this.extractionRegistryRef === registry) {
      return this.extraction;
    }
    if (!this.deps.kgIntelligenceService || !this.deps.kgSearchService) {
      return null;
    }
    this.extraction = new ChatExtractionService({
      intelligenceService: this.deps.kgIntelligenceService,
      searchService: this.deps.kgSearchService,
      entityService: this.deps.kgEntityService ?? undefined,
      llmRegistry: this.deps.llmRegistry ?? undefined,
      readiness: readinessFromLocalAIStatus(this.deps.aiProviderManager),
    });
    this.extractionRegistryRef = this.deps.llmRegistry;
    return this.extraction;
  }

  getSuggestionService(): SuggestionApprovalService | null {
    if (this.suggestionApproval) return this.suggestionApproval;
    if (!this.deps.db || !this.deps.kgEntityService) return null;
    this.suggestionApproval = new SuggestionApprovalService(this.deps.db, {
      entityService: this.deps.kgEntityService,
      relationshipService: this.deps.kgRelationshipService ?? undefined,
      graphChangePort: this.deps.graphChangePort ?? undefined,
    });
    return this.suggestionApproval;
  }

  getSessionService(): ChatSessionService | null {
    if (this.session) return this.session;
    const repo = this.chatMessageRepo();
    if (!repo) return null;
    this.session = new ChatSessionService(repo);
    return this.session;
  }

  getNoteService(): ChatNoteService | null {
    if (this.note) return this.note;
    if (!this.deps.noteFileService) return null;
    this.note = new ChatNoteService(this.deps.noteFileService.getNotesDir());
    return this.note;
  }

  getEnrichmentService(): ChatEnrichmentService | null {
    if (this.enrichment) return this.enrichment;
    if (
      !this.deps.kgEntityService ||
      !this.deps.kgRelationshipService ||
      !this.deps.kgSearchService
    ) {
      return null;
    }
    this.enrichment = new ChatEnrichmentService({
      entityService: this.deps.kgEntityService,
      relationshipService: this.deps.kgRelationshipService,
      searchService: this.deps.kgSearchService,
      noteService: this.getNoteService() ?? undefined,
      sessionService: this.getSessionService() ?? undefined,
    });
    return this.enrichment;
  }

  async requireSessionAccess(
    channel: string,
    session_id: string,
    context: RequestContext | undefined
  ): Promise<SessionAccessOk | SessionAccessErr> {
    const svc = this.getSessionService();
    if (!svc) {
      return {
        ok: false,
        response: {
          success: false,
          error: 'Session service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        },
      };
    }
    const userId = context?.userId || 'local-user';
    const ownership = await svc.sessionOwnership(session_id, userId);
    if (ownership === 'other') {
      logger.warn(`Chat: rejected cross-user ${channel}`, {
        session_id,
        user_id: userId,
      });
      return {
        ok: false,
        response: {
          success: false,
          error: 'Session does not belong to the current user',
        },
      };
    }
    return { ok: true, svc, userId };
  }

  async getNLQueryService(): Promise<
    | { ok: true; svc: NLQueryService }
    | {
        ok: false;
        response: { success: false; error: string; error_code?: string };
      }
  > {
    if (!this.deps.kgIntelligenceService) {
      return {
        ok: false,
        response: {
          success: false,
          error: 'Intelligence service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        },
      };
    }
    if (!this.deps.llmRegistry) {
      return {
        ok: false,
        response: {
          success: false,
          error: 'NL query requires a configured LLM provider',
          error_code: 'NL_QUERY_NO_PROVIDER',
        },
      };
    }
    if (this.nlQuery && this.nlQueryRegistryRef === this.deps.llmRegistry) {
      return { ok: true, svc: this.nlQuery };
    }
    if (!this.deps.kgSearchService || !this.deps.kgRelationshipService) {
      return {
        ok: false,
        response: {
          success: false,
          error: 'Search or Relationship service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        },
      };
    }
    const { NLQueryExecutor } =
      await import('../../../services/kg/intelligence/NLQueryExecutor');
    const { NLQueryService } =
      await import('../../../services/kg/intelligence/NLQueryService');
    const executor = new NLQueryExecutor(
      this.deps.kgSearchService,
      this.deps.kgRelationshipService
    );
    this.nlQuery = new NLQueryService(
      this.deps.llmRegistry,
      executor,
      readinessFromLocalAIStatus(this.deps.aiProviderManager)
    );
    this.nlQueryRegistryRef = this.deps.llmRegistry;
    return { ok: true, svc: this.nlQuery };
  }

  private chatMessageRepo(): ChatMessageRepository | null {
    if (this.deps.repositoryManager) {
      return this.deps.repositoryManager.getChatMessageRepository();
    }
    return this.deps.db ? new ChatMessageRepository(this.deps.db) : null;
  }
}

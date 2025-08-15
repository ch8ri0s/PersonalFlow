import { logger } from '../../utils/logger';

// Lazy imports to avoid heavy startup cost and to keep tests green without native deps
let transformers: any = null;
let embeddingsSvc: any = null;
let vectorStore: any = null;
let initialized = false;

async function ensureInitialized() {
  if (initialized) return;
  
  // Skip initialization if services are not available (deferred for faster startup)
  if (!process.env.ENABLE_EMBEDDINGS) {
    return;
  }
  
  try {
    const { default: TransformersService } = await import(
      '../../services/TransformersService'
    );
    const { EmbeddingsService } = await import(
      '../../services/EmbeddingsService'
    );
    const { default: VectorStoreService } = await import(
      '../../services/vector/VectorStoreService'
    );
    
    // Add timeout to prevent hanging
    const initPromise = (async () => {
      transformers = new (TransformersService as any)({ useLocalModels: false });
      embeddingsSvc = new (EmbeddingsService as any)(
        transformers,
        'intfloat/e5-small-v2'
      );
      vectorStore = new (VectorStoreService as any)();
      await vectorStore.initialize('intfloat/e5-small-v2', 384);
    })();
    
    // Timeout after 5 seconds to prevent startup hang
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Embedding initialization timeout')), 5000)
    );
    
    await Promise.race([initPromise, timeoutPromise]);
    initialized = true;
    if (logger?.info) {
      logger.info('EmbeddingCoordinator initialized');
    } else {
      console.log('EmbeddingCoordinator initialized');
    }
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    // Use console.warn as fallback if logger is not initialized
    if (logger?.warn) {
      logger.warn('EmbeddingCoordinator init failed; embeddings disabled', { error: errorMsg });
    } else {
      console.warn('EmbeddingCoordinator init failed; embeddings disabled', errorMsg);
    }
  }
}

export class EmbeddingCoordinator {
  static async upsertForContact(contact: any): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore || !embeddingsSvc) return;
      const vec = await embeddingsSvc.embedContact({
        first_name: contact.first_name,
        last_name: contact.last_name,
        emails:
          contact.emails || (contact.email ? [{ value: contact.email }] : []),
        phones:
          contact.phones || (contact.phone ? [{ value: contact.phone }] : []),
        company: contact.company,
        job_title: contact.job_title,
        notes: contact.notes,
      });
      await vectorStore.upsert(String(contact.id), vec.values);
    } catch (e) {
      logger.debug('Embedding upsert failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  static async upsertForCompany(company: any): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore || !embeddingsSvc) return;
      const parts: string[] = [];
      if (company.name) parts.push(company.name);
      if (company.domain) parts.push(company.domain);
      if (company.industry) parts.push(company.industry);
      if (company.sector) parts.push(company.sector);
      if (company.description) parts.push(company.description);
      const text = parts.join(' | ');
      const vec = await embeddingsSvc.embedText(text);
      await vectorStore.upsert(String(company.id), vec.values);
    } catch (e) {
      logger.debug('Company embedding upsert failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  static async removeForCompany(companyId: string): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore) return;
      await vectorStore.remove(String(companyId));
    } catch (e) {
      logger.debug('Company embedding remove failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  static async removeForContact(contactId: string): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore) return;
      await vectorStore.remove(String(contactId));
    } catch (e) {
      logger.debug('Embedding remove failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  static async backfill(contacts: any[]): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore || !embeddingsSvc) return;
      for (const c of contacts) {
        await EmbeddingCoordinator.upsertForContact(c);
      }
    } catch (e) {
      logger.debug('Embedding backfill failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}

export default EmbeddingCoordinator;

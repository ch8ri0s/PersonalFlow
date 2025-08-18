import { logger } from '../../utils/logger';

// Lazy imports to avoid heavy startup cost and to keep tests green without native deps
let transformers: any = null;
let embeddingsSvc: any = null;
let vectorStore: any = null;
let initialized = false;

async function ensureInitialized() {
  if (initialized) return;
  
  // Skip initialization only if explicitly disabled
  if (process.env.DISABLE_EMBEDDINGS === 'true') {
    return;
  }
  
  try {
    const { default: VectorStoreService } = await import(
      '../../services/vector/VectorStoreService'
    );
    
    // Add timeout to prevent hanging
    const initPromise = (async () => {
      // Initialize vector store with 384 dimensions (standard for efficient embedding models)
      vectorStore = new (VectorStoreService as any)();
      await vectorStore.initialize('Xenova/all-MiniLM-L6-v2', 384);
      
      // Try to initialize the proper embeddings service first
      try {
        const { default: TransformersService } = await import('../../services/TransformersService');
        const { EmbeddingsService } = await import('../../services/EmbeddingsService');
        
        // Initialize with efficient embedding model
        transformers = new TransformersService({ 
          useLocalModels: true,
          modelName: 'Xenova/all-MiniLM-L6-v2', // Well-supported by Xenova transformers
          cacheDir: './ai-models-cache'
        });
        
        await transformers.initialize();
        embeddingsSvc = new EmbeddingsService(transformers, 'Xenova/all-MiniLM-L6-v2');
        
        logger.info('Initialized production embeddings with Xenova/all-MiniLM-L6-v2 model');
      } catch (modelError) {
        logger.warn('Failed to initialize ML embeddings, falling back to hash-based approach', {
          error: modelError instanceof Error ? modelError.message : String(modelError)
        });
        
        // Fallback to hash-based embeddings if ML model fails
        embeddingsSvc = {
          embedContact: async (contact: any) => {
            const text = [
              contact.first_name,
              contact.last_name,
              contact.company,
              contact.job_title,
              ...(contact.emails || []).map((e: any) => typeof e === 'string' ? e : e?.value).filter(Boolean),
              ...(contact.phones || []).map((p: any) => typeof p === 'string' ? p : p?.value).filter(Boolean)
            ].filter(Boolean).join(' ').toLowerCase();
            
            // Simple hash to 384-dimensional vector (to match ML model dimensions)
            const vector = new Float32Array(384);
            for (let i = 0; i < text.length; i++) {
              const charCode = text.charCodeAt(i);
              vector[i % 384] += charCode / 1000;
            }
            
            // L2 normalize
            let norm = 0;
            for (let i = 0; i < vector.length; i++) {
              norm += vector[i] * vector[i];
            }
            norm = Math.sqrt(norm) || 1;
            for (let i = 0; i < vector.length; i++) {
              vector[i] /= norm;
            }
            
            return { values: vector, dim: 384, modelId: 'fallback-hash' };
          }
        };
      }
    })();
    
    // Timeout after 10 seconds to prevent startup hang
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Embedding initialization timeout')), 10000)
    );
    
    await Promise.race([initPromise, timeoutPromise]);
    initialized = true;
    if (logger?.info) {
      logger.info('EmbeddingCoordinator initialized with LanceDB support and simple hash embeddings');
    } else {
      console.log('EmbeddingCoordinator initialized with LanceDB support and simple hash embeddings');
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
      if (!initialized || !vectorStore || !embeddingsSvc) {
        logger.debug('Embedding services not initialized, skipping upsert');
        return;
      }
      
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
      
      if (!vec || !vec.values) {
        logger.debug('Invalid embedding vector returned, skipping upsert');
        return;
      }
      
      await vectorStore.upsert(String(contact.id), vec.values);
      logger.debug(`Successfully generated embedding for contact ${contact.id}`);
    } catch (e) {
      logger.debug('Embedding upsert failed (non-fatal)', {
        contactId: contact?.id,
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

  /**
   * Smart backfill that only processes contacts without existing embeddings
   * Uses throttled batch processing to prevent blocking the main thread
   */
  static async backfillThrottled(contacts: any[]): Promise<void> {
    try {
      logger.info(`Starting smart embeddings backfill for ${contacts.length} contacts`);
      
      await ensureInitialized();
      if (!initialized || !vectorStore || !embeddingsSvc) {
        logger.info('Embeddings services not available, skipping backfill');
        return;
      }

      // Get existing embeddings to avoid recomputation
      const existingEmbeddings = new Set(await vectorStore.getEmbeddedContactIds());
      const contactsNeedingEmbeddings = contacts.filter(contact => 
        !existingEmbeddings.has(String(contact.id))
      );

      if (contactsNeedingEmbeddings.length === 0) {
        logger.info('All contacts already have embeddings, skipping backfill');
        return;
      }

      logger.info(`Found ${contactsNeedingEmbeddings.length} contacts needing embeddings (${existingEmbeddings.size} already embedded)`);

      const BATCH_SIZE = 2; // Process 2 contacts at a time
      const DELAY_BETWEEN_BATCHES = 1000; // 1 second delay between batches
      
      for (let i = 0; i < contactsNeedingEmbeddings.length; i += BATCH_SIZE) {
        const batch = contactsNeedingEmbeddings.slice(i, i + BATCH_SIZE);
        
        // Process batch
        const promises = batch.map(contact => 
          EmbeddingCoordinator.upsertForContact(contact).catch(error => {
            logger.debug(`Failed to process contact ${contact.id}`, { error });
          })
        );
        
        await Promise.all(promises);
        
        logger.debug(`Processed batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(contactsNeedingEmbeddings.length / BATCH_SIZE)} (${batch.length} contacts)`);
        
        // Delay between batches to prevent blocking
        if (i + BATCH_SIZE < contactsNeedingEmbeddings.length) {
          await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
        }
      }
      
      logger.info(`Smart embeddings backfill completed - processed ${contactsNeedingEmbeddings.length} new contacts`);
    } catch (e) {
      logger.debug('Smart embedding backfill failed (non-fatal)', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Process a single contact for embeddings if it doesn't already exist
   */
  static async processContactIfNeeded(contact: any): Promise<void> {
    try {
      await ensureInitialized();
      if (!initialized || !vectorStore || !embeddingsSvc) return;

      const hasEmbedding = await vectorStore.hasEmbedding(String(contact.id));
      if (hasEmbedding) {
        logger.debug(`Contact ${contact.id} already has embedding, skipping`);
        return;
      }

      await EmbeddingCoordinator.upsertForContact(contact);
      logger.debug(`Generated embedding for contact ${contact.id}`);
    } catch (e) {
      logger.debug('Failed to process contact embedding (non-fatal)', {
        contactId: contact.id,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}

export default EmbeddingCoordinator;

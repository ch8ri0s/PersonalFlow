# PersonalFlow CRM - LLM Architecture Design

## Executive Summary

This document outlines the architecture for integrating Large Language Models (LLMs) into PersonalFlow CRM, supporting both embedded (local) and cloud-based models while maintaining privacy-first principles.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        Renderer Process                       │
├─────────────────────────────────────────────────────────────┤
│  UI Components → useAI Hook → IPC → AI Handlers             │
└─────────────────────────────────────────────────────────────┘
                               ↓
┌─────────────────────────────────────────────────────────────┐
│                         Main Process                          │
├─────────────────────────────────────────────────────────────┤
│  AIOrchestrator                                              │
│  ├── ModelManager (Model lifecycle)                          │
│  ├── PromptManager (Template management)                     │
│  ├── EmbeddedAIService (Local models)                       │
│  │   ├── LlamaService (llama.cpp)                          │
│  │   ├── TransformersService (ONNX/Transformers.js)        │
│  │   └── SpecializedModels (NER, Embeddings)               │
│  └── CloudAIService (OpenAI, Anthropic)                     │
└─────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. AI Orchestrator Service

```typescript
// src/services/ai/AIOrchestrator.ts
export class AIOrchestrator extends BaseService {
  private modelManager: ModelManager;
  private promptManager: PromptManager;
  private embeddedService: EmbeddedAIService;
  private cloudService: CloudAIService;
  private currentProvider: 'embedded' | 'openai' | 'anthropic';
  
  constructor(
    private db: DatabaseService,
    private settings: SettingsService,
    private opikService?: OpikService
  ) {
    super('AIOrchestrator');
  }

  async initializeService(): Promise<void> {
    this.modelManager = new ModelManager(this.settings);
    this.promptManager = new PromptManager();
    
    const aiMode = await this.settings.get('aiModel');
    await this.initializeProvider(aiMode);
  }

  async generateResponse(params: GenerateParams): Promise<AIResponse> {
    const provider = this.getActiveProvider();
    
    // Add telemetry if Opik is enabled
    if (this.opikService) {
      return this.opikService.traceGeneration(
        () => provider.generate(params),
        params
      );
    }
    
    return provider.generate(params);
  }

  async switchProvider(provider: AIProvider): Promise<void> {
    await this.cleanup();
    await this.initializeProvider(provider);
  }
}
```

### 2. Model Manager

```typescript
// src/services/ai/ModelManager.ts
export interface ModelConfig {
  id: string;
  type: 'text-generation' | 'embeddings' | 'ner' | 'classification';
  provider: 'llama' | 'transformers' | 'onnx';
  size: number; // Size in MB
  url?: string;
  localPath?: string;
  requirements: {
    minMemory: number;
    recommendedMemory: number;
    gpu?: boolean;
  };
}

export class ModelManager {
  private models: Map<string, ModelConfig> = new Map();
  private loadedModels: Map<string, any> = new Map();
  private memoryLimit: number;

  constructor(private settings: SettingsService) {
    this.memoryLimit = settings.get('aiMaxMemory') || 4096; // 4GB default
  }

  async loadModel(modelId: string): Promise<any> {
    const config = this.models.get(modelId);
    if (!config) throw new Error(`Model ${modelId} not found`);

    // Check if already loaded
    if (this.loadedModels.has(modelId)) {
      return this.loadedModels.get(modelId);
    }

    // Check memory availability
    await this.ensureMemoryAvailable(config.size);

    // Download if needed
    if (!config.localPath || !fs.existsSync(config.localPath)) {
      await this.downloadModel(config);
    }

    // Load based on provider
    const model = await this.loadModelByProvider(config);
    this.loadedModels.set(modelId, model);
    
    return model;
  }

  private async ensureMemoryAvailable(requiredMB: number): Promise<void> {
    const currentUsage = this.calculateMemoryUsage();
    
    while (currentUsage + requiredMB > this.memoryLimit) {
      const lruModel = this.getLeastRecentlyUsed();
      if (!lruModel) throw new Error('Insufficient memory for model');
      
      await this.unloadModel(lruModel);
    }
  }

  async downloadModel(config: ModelConfig): Promise<void> {
    const downloader = new ModelDownloader({
      url: config.url!,
      destination: path.join(app.getPath('userData'), 'models', config.id),
      onProgress: (progress) => {
        this.emit('download-progress', { modelId: config.id, progress });
      }
    });

    const localPath = await downloader.download();
    config.localPath = localPath;
    await this.saveModelConfig(config);
  }
}
```

### 3. Embedded AI Service

```typescript
// src/services/ai/EmbeddedAIService.ts
export class EmbeddedAIService extends BaseService {
  private llamaService?: LlamaService;
  private transformersService: TransformersService;
  private activeModel?: string;

  async initializeService(): Promise<void> {
    this.transformersService = new TransformersService();
    await this.transformersService.initialize();
  }

  async generate(params: GenerateParams): Promise<AIResponse> {
    const model = await this.selectBestModel(params);
    
    switch (model.type) {
      case 'llama':
        return this.generateWithLlama(params);
      case 'transformers':
        return this.generateWithTransformers(params);
      default:
        throw new Error(`Unsupported model type: ${model.type}`);
    }
  }

  private async selectBestModel(params: GenerateParams): Promise<ModelConfig> {
    // Intelligent model selection based on task
    if (params.task === 'contact-analysis' && params.maxTokens > 1000) {
      return this.modelManager.getModel('llama-3.2-1b');
    }
    
    if (params.task === 'entity-extraction') {
      return this.modelManager.getModel('bert-ner');
    }
    
    // Default to fastest available model
    return this.modelManager.getModel('minilm-flan-t5');
  }

  async analyzeContact(contact: Contact): Promise<ContactAnalysis> {
    const prompt = await this.promptManager.render('contact-analysis', { contact });
    
    const response = await this.generate({
      prompt,
      task: 'contact-analysis',
      maxTokens: 500,
      temperature: 0.3,
      responseFormat: 'json'
    });

    return this.parseContactAnalysis(response);
  }
}
```

### 4. LLaMA Integration Service

```typescript
// src/services/ai/LlamaService.ts
import { LlamaModel, LlamaContext } from 'node-llama-cpp';

export class LlamaService extends BaseService {
  private model?: LlamaModel;
  private context?: LlamaContext;
  private modelPath: string;

  async initializeService(): Promise<void> {
    this.modelPath = await this.modelManager.getModelPath('llama-3.2-1b');
    
    this.model = new LlamaModel({
      modelPath: this.modelPath,
      gpuLayers: 0, // CPU only for compatibility
    });

    this.context = new LlamaContext({
      model: this.model,
      contextSize: 2048,
      threads: os.cpus().length / 2,
    });
  }

  async generate(params: GenerateParams): Promise<string> {
    const session = new LlamaChatSession({
      context: this.context,
      systemPrompt: params.systemPrompt,
    });

    const response = await session.prompt(params.prompt, {
      maxTokens: params.maxTokens || 500,
      temperature: params.temperature || 0.7,
      topP: params.topP || 0.95,
      onToken: params.onToken, // Streaming support
    });

    return response;
  }

  async generateStream(
    params: GenerateParams,
    onToken: (token: string) => void
  ): Promise<void> {
    const session = new LlamaChatSession({ context: this.context });
    
    await session.prompt(params.prompt, {
      ...params,
      onToken: (tokenId) => {
        const token = this.model!.detokenize([tokenId]);
        onToken(token);
      }
    });
  }
}
```

### 5. Specialized Models Service

```typescript
// src/services/ai/SpecializedModelsService.ts
export class SpecializedModelsService {
  private models: Map<string, any> = new Map();

  async initialize(): Promise<void> {
    // Load small, specialized models
    await this.loadNERModel();
    await this.loadEmbeddingsModel();
    await this.loadClassificationModel();
  }

  async extractEntities(text: string): Promise<Entity[]> {
    const ner = this.models.get('ner');
    const results = await ner(text);
    
    return results.map(r => ({
      text: r.word,
      type: r.entity,
      confidence: r.score,
      start: r.start,
      end: r.end,
    }));
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const embedder = this.models.get('embeddings');
    const embeddings = await embedder(texts, { 
      pooling: 'mean',
      normalize: true 
    });
    
    return embeddings.tolist();
  }

  async classifyIntent(text: string): Promise<IntentClassification> {
    const classifier = this.models.get('intent-classifier');
    const result = await classifier(text);
    
    return {
      intent: result[0].label,
      confidence: result[0].score,
    };
  }
}
```

### 6. Prompt Manager

```typescript
// src/services/ai/PromptManager.ts
export class PromptManager {
  private templates: Map<string, PromptTemplate> = new Map();
  private customPrompts: Map<string, string> = new Map();

  async initialize(): Promise<void> {
    // Load default prompts from YAML
    await this.loadDefaultPrompts();
    
    // Load user customizations
    await this.loadCustomPrompts();
  }

  async render(
    templateId: string,
    variables: Record<string, any>
  ): Promise<string> {
    const template = this.customPrompts.get(templateId) 
      || this.templates.get(templateId)?.template;
      
    if (!template) {
      throw new Error(`Prompt template '${templateId}' not found`);
    }

    return Handlebars.compile(template)(variables);
  }

  async updatePrompt(templateId: string, newTemplate: string): Promise<void> {
    this.customPrompts.set(templateId, newTemplate);
    await this.saveCustomPrompts();
  }

  async resetToDefault(templateId: string): Promise<void> {
    this.customPrompts.delete(templateId);
    await this.saveCustomPrompts();
  }
}
```

### 7. Use Cases Implementation

#### Contact Intelligence

```typescript
// src/services/ai/usecases/ContactIntelligenceAI.ts
export class ContactIntelligenceAI {
  constructor(
    private aiOrchestrator: AIOrchestrator,
    private contactService: ContactService
  ) {}

  async analyzeDuplicates(
    contact1: Contact,
    contact2: Contact
  ): Promise<DuplicateAnalysis> {
    const prompt = await this.aiOrchestrator.promptManager.render(
      'duplicate-analysis',
      { contact1, contact2 }
    );

    const response = await this.aiOrchestrator.generate({
      prompt,
      task: 'duplicate-analysis',
      maxTokens: 300,
      temperature: 0.2,
      responseFormat: 'json'
    });

    return JSON.parse(response.text);
  }

  async extractContactInfo(emailBody: string): Promise<ContactInfo> {
    // First, use NER for entity extraction
    const entities = await this.aiOrchestrator.extractEntities(emailBody);
    
    // Then use LLM for relationship inference
    const prompt = await this.aiOrchestrator.promptManager.render(
      'contact-extraction',
      { emailBody, entities }
    );

    const response = await this.aiOrchestrator.generate({
      prompt,
      task: 'contact-extraction',
      maxTokens: 200,
    });

    return this.parseContactInfo(response.text, entities);
  }
}
```

#### Email Intelligence

```typescript
// src/services/ai/usecases/EmailIntelligenceAI.ts
export class EmailIntelligenceAI {
  async analyzeEmailImportance(email: Email): Promise<EmailAnalysis> {
    const prompt = await this.aiOrchestrator.promptManager.render(
      'email-importance',
      { 
        subject: email.subject,
        sender: email.from,
        preview: email.snippet,
        hasAttachments: email.attachments?.length > 0
      }
    );

    const response = await this.aiOrchestrator.generate({
      prompt,
      task: 'email-analysis',
      maxTokens: 150,
      temperature: 0.3,
    });

    return {
      importance: this.parseImportance(response.text),
      category: this.parseCategory(response.text),
      suggestedAction: this.parseAction(response.text),
    };
  }

  async generateEmailSummary(
    emails: Email[],
    maxLength: number = 200
  ): Promise<string> {
    const prompt = await this.aiOrchestrator.promptManager.render(
      'email-thread-summary',
      { 
        emails: emails.map(e => ({
          from: e.from,
          date: e.date,
          content: e.snippet
        })),
        maxWords: maxLength
      }
    );

    const response = await this.aiOrchestrator.generate({
      prompt,
      task: 'summarization',
      maxTokens: maxLength * 2, // Rough token estimate
      temperature: 0.5,
    });

    return response.text;
  }
}
```

### 8. IPC Handlers

```typescript
// src/electron/handlers/aiHandlers.ts
export function registerAIHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const handlers = [];

  // Model management
  handlers.push(
    ipcMain.handle('ai:listModels', async () => {
      return services.aiOrchestrator.modelManager.listAvailableModels();
    })
  );

  handlers.push(
    ipcMain.handle('ai:downloadModel', async (_, modelId: string) => {
      return services.aiOrchestrator.modelManager.downloadModel(modelId);
    })
  );

  handlers.push(
    ipcMain.handle('ai:switchProvider', async (_, provider: string) => {
      return services.aiOrchestrator.switchProvider(provider);
    })
  );

  // Generation
  handlers.push(
    ipcMain.handle('ai:generate', async (_, params: GenerateParams) => {
      return services.aiOrchestrator.generate(params);
    })
  );

  // Streaming generation
  handlers.push(
    ipcMain.handle('ai:generateStream', async (event, params: GenerateParams) => {
      const channel = `ai:stream:${Date.now()}`;
      
      services.aiOrchestrator.generateStream({
        ...params,
        onToken: (token) => {
          event.sender.send(channel, { token });
        }
      }).then(() => {
        event.sender.send(channel, { done: true });
      }).catch((error) => {
        event.sender.send(channel, { error: error.message });
      });

      return { channel };
    })
  );

  // Prompt management
  handlers.push(
    ipcMain.handle('ai:getPrompts', async () => {
      return services.aiOrchestrator.promptManager.listPrompts();
    })
  );

  handlers.push(
    ipcMain.handle('ai:updatePrompt', async (_, templateId: string, newTemplate: string) => {
      return services.aiOrchestrator.promptManager.updatePrompt(templateId, newTemplate);
    })
  );

  return handlers;
}
```

### 9. React Hook

```typescript
// src/renderer/src/hooks/useAI.ts
export function useAI() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');

  const generate = useCallback(async (params: GenerateParams) => {
    setIsGenerating(true);
    try {
      const response = await window.api.ai.generate(params);
      return response;
    } finally {
      setIsGenerating(false);
    }
  }, []);

  const generateStream = useCallback(async (
    params: GenerateParams,
    onToken?: (token: string) => void
  ) => {
    setIsGenerating(true);
    setStreamingText('');
    
    try {
      const { channel } = await window.api.ai.generateStream(params);
      
      return new Promise((resolve, reject) => {
        window.api.on(channel, (data) => {
          if (data.done) {
            setIsGenerating(false);
            resolve(streamingText);
          } else if (data.error) {
            setIsGenerating(false);
            reject(new Error(data.error));
          } else if (data.token) {
            setStreamingText(prev => prev + data.token);
            onToken?.(data.token);
          }
        });
      });
    } catch (error) {
      setIsGenerating(false);
      throw error;
    }
  }, []);

  const analyzeContact = useCallback(async (contact: Contact) => {
    return window.api.ai.analyzeContact(contact);
  }, []);

  return {
    generate,
    generateStream,
    analyzeContact,
    isGenerating,
    streamingText,
  };
}
```

## Performance Optimization

### 1. Model Loading Strategy

```typescript
export class LazyModelLoader {
  private loadPromises: Map<string, Promise<any>> = new Map();

  async loadModel(modelId: string): Promise<any> {
    // Prevent duplicate loading
    if (this.loadPromises.has(modelId)) {
      return this.loadPromises.get(modelId);
    }

    const loadPromise = this.actuallyLoadModel(modelId);
    this.loadPromises.set(modelId, loadPromise);
    
    try {
      const model = await loadPromise;
      return model;
    } catch (error) {
      this.loadPromises.delete(modelId);
      throw error;
    }
  }

  async preloadForFeature(feature: string): Promise<void> {
    const requiredModels = this.getModelsForFeature(feature);
    await Promise.all(requiredModels.map(m => this.loadModel(m)));
  }
}
```

### 2. Response Caching

```typescript
export class AIResponseCache {
  private cache: LRUCache<string, AIResponse>;
  
  constructor(maxSize: number = 100) {
    this.cache = new LRUCache({ max: maxSize });
  }

  getCacheKey(params: GenerateParams): string {
    return crypto.createHash('sha256')
      .update(JSON.stringify({
        prompt: params.prompt,
        model: params.model,
        temperature: params.temperature,
      }))
      .digest('hex');
  }

  async getOrGenerate(
    params: GenerateParams,
    generator: () => Promise<AIResponse>
  ): Promise<AIResponse> {
    const key = this.getCacheKey(params);
    
    if (this.cache.has(key)) {
      return this.cache.get(key)!;
    }

    const response = await generator();
    this.cache.set(key, response);
    return response;
  }
}
```

### 3. Batch Processing

```typescript
export class BatchProcessor {
  async processBatch<T, R>(
    items: T[],
    processor: (item: T) => Promise<R>,
    options: {
      batchSize: number;
      onProgress?: (completed: number, total: number) => void;
    }
  ): Promise<R[]> {
    const results: R[] = [];
    
    for (let i = 0; i < items.length; i += options.batchSize) {
      const batch = items.slice(i, i + options.batchSize);
      const batchResults = await Promise.all(
        batch.map(item => processor(item))
      );
      
      results.push(...batchResults);
      options.onProgress?.(results.length, items.length);
    }
    
    return results;
  }
}
```

## Security & Privacy

### 1. Data Sanitization

```typescript
export class PrivacyFilter {
  private patterns = {
    email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    phone: /[\+]?[(]?[0-9]{3}[)]?[-\s\.]?[(]?[0-9]{3}[)]?[-\s\.]?[0-9]{4,6}/g,
    ssn: /\d{3}-\d{2}-\d{4}/g,
    creditCard: /\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}/g,
  };

  sanitize(text: string, level: 'strict' | 'moderate' | 'minimal'): string {
    if (level === 'minimal') return text;
    
    let sanitized = text;
    
    // Replace sensitive patterns
    Object.entries(this.patterns).forEach(([type, pattern]) => {
      sanitized = sanitized.replace(pattern, `[${type.toUpperCase()}]`);
    });
    
    return sanitized;
  }
}
```

### 2. Local Model Verification

```typescript
export class ModelIntegrityChecker {
  async verifyModel(modelPath: string, expectedHash: string): Promise<boolean> {
    const fileBuffer = await fs.promises.readFile(modelPath);
    const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    return hash === expectedHash;
  }

  async verifyAndLoad(modelConfig: ModelConfig): Promise<any> {
    const isValid = await this.verifyModel(
      modelConfig.localPath!,
      modelConfig.sha256Hash!
    );
    
    if (!isValid) {
      throw new Error('Model integrity check failed');
    }
    
    return this.loadModel(modelConfig);
  }
}
```

## Model Registry

```typescript
export const MODEL_REGISTRY: Record<string, ModelConfig> = {
  // Text Generation
  'llama-3.2-1b-q4': {
    id: 'llama-3.2-1b-q4',
    type: 'text-generation',
    provider: 'llama',
    size: 650, // MB
    url: 'https://huggingface.co/lmstudio-ai/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    requirements: {
      minMemory: 1024,
      recommendedMemory: 2048,
    }
  },
  
  'phi-3-mini': {
    id: 'phi-3-mini',
    type: 'text-generation',
    provider: 'onnx',
    size: 2700,
    url: 'https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-onnx/resolve/main/onnx/model.onnx',
    requirements: {
      minMemory: 3072,
      recommendedMemory: 4096,
    }
  },

  // Embeddings
  'all-minilm-l6-v2': {
    id: 'all-minilm-l6-v2',
    type: 'embeddings',
    provider: 'transformers',
    size: 90,
    url: 'https://huggingface.co/Xenova/all-MiniLM-L6-v2',
    requirements: {
      minMemory: 256,
      recommendedMemory: 512,
    }
  },

  // NER
  'bert-base-ner': {
    id: 'bert-base-ner',
    type: 'ner',
    provider: 'transformers',
    size: 440,
    url: 'https://huggingface.co/Xenova/bert-base-NER',
    requirements: {
      minMemory: 512,
      recommendedMemory: 1024,
    }
  },

  // Classification
  'distilbert-intent': {
    id: 'distilbert-intent',
    type: 'classification',
    provider: 'transformers',
    size: 250,
    url: 'https://huggingface.co/Xenova/distilbert-base-uncased-finetuned-sst-2-english',
    requirements: {
      minMemory: 512,
      recommendedMemory: 768,
    }
  }
};
```

## Migration Strategy

### Phase 1: Foundation (Week 1-2)
1. Implement AIOrchestrator service
2. Create ModelManager with download capabilities
3. Integrate with existing TransformersService
4. Add basic IPC handlers

### Phase 2: LLaMA Integration (Week 3-4)
1. Add node-llama-cpp dependency
2. Implement LlamaService
3. Create model loading and memory management
4. Test with contact analysis use case

### Phase 3: Enhanced Features (Week 5-6)
1. Implement streaming generation
2. Add prompt management UI
3. Create specialized model services
4. Integrate with existing features

### Phase 4: Optimization (Week 7-8)
1. Implement caching layer
2. Add batch processing
3. Optimize memory usage
4. Performance testing

## Testing Strategy

```typescript
// tests/unit/services/ai/AIOrchestrator.test.ts
describe('AIOrchestrator', () => {
  it('should switch between providers', async () => {
    const orchestrator = new AIOrchestrator(mockDb, mockSettings);
    await orchestrator.initialize();
    
    await orchestrator.switchProvider('embedded');
    expect(orchestrator.currentProvider).toBe('embedded');
    
    await orchestrator.switchProvider('openai');
    expect(orchestrator.currentProvider).toBe('openai');
  });

  it('should handle model loading failures gracefully', async () => {
    const orchestrator = new AIOrchestrator(mockDb, mockSettings);
    await orchestrator.initialize();
    
    const result = await orchestrator.generate({
      prompt: 'test',
      model: 'non-existent-model'
    });
    
    expect(result.error).toBeDefined();
  });
});
```

## Monitoring & Telemetry

Integration with existing OpikService for LLM observability:

```typescript
// Automatic tracing for all AI operations
const response = await aiOrchestrator.generate({
  prompt: 'Analyze this contact',
  metadata: {
    feature: 'contact-analysis',
    userId: currentUser.id,
  }
});

// Opik automatically tracks:
// - Model used
// - Token count
// - Latency
// - Success/failure
// - Cost (for cloud models)
```

## Conclusion

This architecture provides a flexible, privacy-first LLM implementation that:
- Supports both local and cloud models
- Optimizes for desktop performance
- Maintains user privacy
- Scales with user needs
- Integrates seamlessly with existing PersonalFlow features

The modular design allows for incremental implementation while maintaining a clear path for future enhancements.
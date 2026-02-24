#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2

/**
 * PersonalFlow MCP Server (DEPRECATED)
 *
 * ⚠️ DEPRECATED: This MCP server uses legacy services and is no longer maintained.
 * It was designed for testing/debugging contact deduplication with the old service architecture.
 *
 * PersonalFlow now uses Knowledge Graph-first architecture with unified KG services.
 * This file is kept for reference only and will not work with current PersonalFlow versions.
 *
 * For KG-based deduplication testing, use:
 * - IntelligenceService.findDuplicateGroups()
 * - EntityMergeService.findMergeCandidates()
 * - SearchService.semanticSearch()
 *
 * To remove this file, delete:
 * - src/mcp/server.ts
 * - package.json scripts: mcp:build, mcp:start, mcp:dev
 */

// This file is intentionally left non-functional to preserve git history
process.exit(1); // Exit immediately if accidentally run

/* eslint-disable */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ToolSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';

// Import services
import { ContactDeduplicationService } from '../services/contact/ContactDeduplicationService.js';
import { ContactVectorDeduplicationService } from '../services/contact/ContactVectorDeduplicationService.js';
import { VectorStoreService } from '../services/VectorStoreService.js';
import { EmbeddingsService } from '../services/EmbeddingsService.js';
import { DatabaseService } from '../services/DatabaseService.js';
import { ContactService } from '../services/ContactService.js';
import { SettingsService } from '../services/SettingsService.js';
import { logger } from '../services/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Input schemas for tools
const ContactSchema = z.object({
  id: z.string().optional(),
  first_name: z.string(),
  last_name: z.string(),
  email: z.string().optional(),
  phone: z.string().optional(),
  company: z.string().optional(),
  job_title: z.string().optional(),
  linkedin: z.string().optional(),
  notes: z.string().optional(),
});

const FindDuplicatesInputSchema = z.object({
  contact: ContactSchema,
  useVector: z.boolean().default(true),
  threshold: z.number().min(0).max(100).default(70),
});

const TestDeduplicationInputSchema = z.object({
  testFile: z.string(),
  useVector: z.boolean().default(true),
  threshold: z.number().min(0).max(100).default(70),
});

const GenerateEmbeddingInputSchema = z.object({
  contact: ContactSchema,
});

const IndexContactsInputSchema = z.object({
  limit: z.number().optional().default(100),
  rebuildIndex: z.boolean().default(false),
});

const CompareContactsInputSchema = z.object({
  contact1: ContactSchema,
  contact2: ContactSchema,
  method: z.enum(['vector', 'llm', 'fuzzy']).default('vector'),
});

class PersonalFlowMCPServer {
  private server: Server;
  private deduplicationService?: ContactDeduplicationService;
  private vectorDeduplicationService?: ContactVectorDeduplicationService;
  private vectorStoreService?: VectorStoreService;
  private embeddingsService?: EmbeddingsService;
  private databaseService?: DatabaseService;
  private contactService?: ContactService;
  private settingsService?: SettingsService;

  constructor() {
    this.server = new Server(
      {
        name: 'personalflow-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
    this.initializeServices();
  }

  private async initializeServices() {
    try {
      // Initialize services in dependency order
      this.databaseService = new DatabaseService();
      await this.databaseService.initialize();

      this.settingsService = new SettingsService(this.databaseService);
      await this.settingsService.initialize();

      this.embeddingsService = new EmbeddingsService();
      await this.embeddingsService.initialize();

      this.vectorStoreService = new VectorStoreService();
      await this.vectorStoreService.initialize();

      this.contactService = new ContactService(
        this.databaseService,
        this.settingsService
      );

      this.deduplicationService = new ContactDeduplicationService(
        this.databaseService,
        this.settingsService
      );

      this.vectorDeduplicationService = new ContactVectorDeduplicationService(
        this.vectorStoreService,
        this.embeddingsService,
        this.deduplicationService
      );

      logger.info('MCP Server: All services initialized successfully');
    } catch (error) {
      logger.error('MCP Server: Failed to initialize services', { error });
      throw error;
    }
  }

  private setupHandlers() {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'find_duplicates',
          description:
            'Find duplicate contacts for a given contact using vector or LLM-based matching',
          inputSchema: FindDuplicatesInputSchema,
        },
        {
          name: 'test_deduplication',
          description: 'Test deduplication with contacts from a JSON file',
          inputSchema: TestDeduplicationInputSchema,
        },
        {
          name: 'generate_embedding',
          description: 'Generate embedding vector for a contact',
          inputSchema: GenerateEmbeddingInputSchema,
        },
        {
          name: 'index_contacts',
          description: 'Index existing contacts in the vector database',
          inputSchema: IndexContactsInputSchema,
        },
        {
          name: 'compare_contacts',
          description: 'Compare two contacts using different methods',
          inputSchema: CompareContactsInputSchema,
        },
        {
          name: 'list_contacts',
          description: 'List all contacts in the database',
          inputSchema: z.object({
            limit: z.number().optional().default(10),
          }),
        },
        {
          name: 'clear_vector_index',
          description: 'Clear the vector index for fresh testing',
          inputSchema: z.object({}),
        },
      ] as ToolSchema[],
    }));

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'find_duplicates':
            return await this.findDuplicates(args);

          case 'test_deduplication':
            return await this.testDeduplication(args);

          case 'generate_embedding':
            return await this.generateEmbedding(args);

          case 'index_contacts':
            return await this.indexContacts(args);

          case 'compare_contacts':
            return await this.compareContacts(args);

          case 'list_contacts':
            return await this.listContacts(args);

          case 'clear_vector_index':
            return await this.clearVectorIndex();

          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `Unknown tool: ${name}`
            );
        }
      } catch (error: any) {
        logger.error(`MCP Server: Error executing tool ${name}`, { error });
        throw new McpError(
          ErrorCode.InternalError,
          error.message || 'Tool execution failed'
        );
      }
    });
  }

  private async findDuplicates(args: any) {
    const input = FindDuplicatesInputSchema.parse(args);

    let duplicates;
    if (input.useVector && this.vectorDeduplicationService) {
      duplicates = await this.vectorDeduplicationService.findDuplicates(
        input.contact,
        input.threshold
      );
    } else if (this.deduplicationService) {
      duplicates = await this.deduplicationService.findDuplicates(
        input.contact,
        { confidenceThreshold: input.threshold }
      );
    } else {
      throw new Error('Deduplication services not initialized');
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              method: input.useVector ? 'vector' : 'llm',
              threshold: input.threshold,
              duplicates: duplicates,
              count: duplicates.length,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async testDeduplication(args: any) {
    const input = TestDeduplicationInputSchema.parse(args);

    // Load test file
    const testFilePath = path.resolve(
      __dirname,
      '../../tests/fixtures',
      input.testFile
    );
    const testData = JSON.parse(await fs.readFile(testFilePath, 'utf-8'));

    const results = [];

    for (const testCase of testData.testCases) {
      const { contact, expectedDuplicates } = testCase;

      let duplicates;
      if (input.useVector && this.vectorDeduplicationService) {
        duplicates = await this.vectorDeduplicationService.findDuplicates(
          contact,
          input.threshold
        );
      } else if (this.deduplicationService) {
        duplicates = await this.deduplicationService.findDuplicates(contact, {
          confidenceThreshold: input.threshold,
        });
      } else {
        throw new Error('Deduplication services not initialized');
      }

      const foundIds = duplicates.map((d: any) => d.id);
      const expectedIds = expectedDuplicates.map((d: any) => d.id);
      const success =
        foundIds.length === expectedIds.length &&
        foundIds.every((id: string) => expectedIds.includes(id));

      results.push({
        testName: testCase.name,
        success,
        found: foundIds,
        expected: expectedIds,
        duplicates,
      });
    }

    const allPassed = results.every((r) => r.success);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: allPassed,
              method: input.useVector ? 'vector' : 'llm',
              threshold: input.threshold,
              results,
              summary: {
                total: results.length,
                passed: results.filter((r) => r.success).length,
                failed: results.filter((r) => !r.success).length,
              },
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async generateEmbedding(args: any) {
    const input = GenerateEmbeddingInputSchema.parse(args);

    if (!this.embeddingsService) {
      throw new Error('Embeddings service not initialized');
    }

    const text =
      `${input.contact.first_name} ${input.contact.last_name} ${input.contact.email || ''} ${input.contact.company || ''} ${input.contact.job_title || ''}`.trim();
    const embedding = await this.embeddingsService.generateEmbedding(text);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              contact: input.contact,
              text,
              embedding: {
                dimensions: embedding.length,
                vector: embedding.slice(0, 10), // Show first 10 dimensions
                norm: Math.sqrt(
                  embedding.reduce((sum, val) => sum + val * val, 0)
                ),
              },
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async indexContacts(args: any) {
    const input = IndexContactsInputSchema.parse(args);

    if (
      !this.contactService ||
      !this.vectorStoreService ||
      !this.embeddingsService
    ) {
      throw new Error('Required services not initialized');
    }

    // Clear index if requested
    if (input.rebuildIndex) {
      await this.vectorStoreService.clearTable('contacts');
    }

    // Get contacts from database
    const result = await this.contactService.list({ limit: input.limit });
    const contacts = result.data || [];

    // Generate embeddings and index
    const indexed = [];
    for (const contact of contacts) {
      const text =
        `${contact.first_name} ${contact.last_name} ${contact.email || ''} ${contact.company || ''} ${contact.job_title || ''}`.trim();
      const embedding = await this.embeddingsService.generateEmbedding(text);

      await this.vectorStoreService.addVector('contacts', {
        id: contact.id,
        vector: embedding,
        metadata: {
          first_name: contact.first_name,
          last_name: contact.last_name,
          email: contact.email,
          company: contact.company,
        },
      });

      indexed.push({
        id: contact.id,
        name: `${contact.first_name} ${contact.last_name}`,
      });
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              indexed: indexed.length,
              contacts: indexed,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async compareContacts(args: any) {
    const input = CompareContactsInputSchema.parse(args);

    let similarity;
    let details: any = {};

    switch (input.method) {
      case 'vector':
        if (!this.embeddingsService) {
          throw new Error('Embeddings service not initialized');
        }

        const text1 =
          `${input.contact1.first_name} ${input.contact1.last_name} ${input.contact1.email || ''}`.trim();
        const text2 =
          `${input.contact2.first_name} ${input.contact2.last_name} ${input.contact2.email || ''}`.trim();

        const embedding1 =
          await this.embeddingsService.generateEmbedding(text1);
        const embedding2 =
          await this.embeddingsService.generateEmbedding(text2);

        // Cosine similarity
        const dotProduct = embedding1.reduce(
          (sum, val, i) => sum + val * embedding2[i],
          0
        );
        const norm1 = Math.sqrt(
          embedding1.reduce((sum, val) => sum + val * val, 0)
        );
        const norm2 = Math.sqrt(
          embedding2.reduce((sum, val) => sum + val * val, 0)
        );
        similarity = (dotProduct / (norm1 * norm2)) * 100;

        details = {
          text1,
          text2,
          cosineSimilarity: similarity,
        };
        break;

      case 'llm':
        if (!this.deduplicationService) {
          throw new Error('Deduplication service not initialized');
        }

        const llmResult = await this.deduplicationService.compareContacts(
          input.contact1,
          input.contact2
        );
        similarity = llmResult.confidence;
        details = llmResult;
        break;

      case 'fuzzy':
        // Simple fuzzy matching
        const name1 =
          `${input.contact1.first_name} ${input.contact1.last_name}`.toLowerCase();
        const name2 =
          `${input.contact2.first_name} ${input.contact2.last_name}`.toLowerCase();

        // Levenshtein distance-based similarity
        const maxLen = Math.max(name1.length, name2.length);
        const distance = this.levenshteinDistance(name1, name2);
        similarity = ((maxLen - distance) / maxLen) * 100;

        details = {
          name1,
          name2,
          levenshteinDistance: distance,
        };
        break;
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              method: input.method,
              contact1: input.contact1,
              contact2: input.contact2,
              similarity,
              isDuplicate: similarity >= 70,
              details,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async listContacts(args: any) {
    if (!this.contactService) {
      throw new Error('Contact service not initialized');
    }

    const result = await this.contactService.list({ limit: args.limit });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              count: result.data?.length || 0,
              contacts: result.data || [],
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private async clearVectorIndex() {
    if (!this.vectorStoreService) {
      throw new Error('Vector store service not initialized');
    }

    await this.vectorStoreService.clearTable('contacts');

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              message: 'Vector index cleared successfully',
            },
            null,
            2
          ),
        },
      ],
    };
  }

  private levenshteinDistance(str1: string, str2: string): number {
    const matrix = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    logger.info('PersonalFlow MCP Server started');
  }
}

// Start the server
const server = new PersonalFlowMCPServer();
server.run().catch((error) => {
  logger.error('Failed to start MCP server', { error });
  process.exit(1);
});

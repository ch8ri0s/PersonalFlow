import { logger } from '../utils/logger';
import TransformersService from './TransformersService';

export interface EmbeddingVector {
  values: Float32Array;
  dim: number;
  modelId: string;
}

/**
 * Local-only embeddings via @xenova/transformers feature-extraction.
 * Defaults to a small sentence model for speed and quality.
 */
export class EmbeddingsService {
  private transformers: TransformersService;
  private modelId: string;
  private featurePipeline: any | null = null;

  constructor(transformersService: TransformersService, modelId: string = 'intfloat/e5-small-v2') {
    this.transformers = transformersService;
    this.modelId = modelId;
  }

  /**
   * Embed a text string and L2-normalize the result.
   */
  async embedText(text: string): Promise<EmbeddingVector> {
    const pipeline = await this.ensureFeaturePipeline();
    const input = (text || '').trim();
    if (!input) {
      return { values: new Float32Array(384).fill(0), dim: 384, modelId: this.modelId };
    }
    const output = await pipeline(input);
    // output may be nested arrays (sequence x dim). Mean-pool if needed.
    const arr: number[] = Array.isArray(output)
      ? (Array.isArray(output[0]) ? meanPool(output as number[][]) : (output as number[]))
      : (output?.data || output?.values || []);
    const vec = l2normalize(new Float32Array(arr));
    return { values: vec, dim: vec.length, modelId: this.modelId };
  }

  /**
   * Embed a contact by composing salient fields.
   */
  async embedContact(contact: {
    first_name?: string;
    last_name?: string;
    emails?: Array<{ value?: string } | string>;
    phones?: Array<{ value?: string } | string>;
    company?: string;
    job_title?: string;
    notes?: string;
  }): Promise<EmbeddingVector> {
    const parts: string[] = [];
    if (contact.first_name || contact.last_name) parts.push(`${contact.first_name || ''} ${contact.last_name || ''}`.trim());
    const emails = (contact.emails || []).map((e: any) => (typeof e === 'string' ? e : e?.value)).filter(Boolean);
    const phones = (contact.phones || []).map((p: any) => (typeof p === 'string' ? p : p?.value)).filter(Boolean);
    if (emails.length) parts.push(emails.join(' '));
    if (phones.length) parts.push(phones.join(' '));
    if (contact.company) parts.push(contact.company);
    if (contact.job_title) parts.push(contact.job_title);
    if (contact.notes) parts.push(contact.notes);
    const text = parts.join(' | ');
    return this.embedText(text);
  }

  private async ensureFeaturePipeline(): Promise<any> {
    if (this.featurePipeline) return this.featurePipeline;
    try {
      // Build a feature-extraction pipeline for the chosen model
      this.featurePipeline = await this.transformers.pipeline('feature-extraction' as any, this.modelId, {
        cache_dir: this.transformers.cacheDir,
      } as any);
      return this.featurePipeline;
    } catch (e) {
      logger.error('Failed to initialize feature-extraction pipeline', { error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }
}

function meanPool(nested: number[][]): number[] {
  if (!nested.length) return [];
  const dim = nested[0].length;
  const acc = new Array(dim).fill(0);
  for (const row of nested) {
    for (let i = 0; i < dim; i++) acc[i] += row[i] || 0;
  }
  const inv = 1 / nested.length;
  for (let i = 0; i < dim; i++) acc[i] *= inv;
  return acc;
}

function l2normalize(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
}

export default EmbeddingsService;



// SPDX-License-Identifier: EUPL-1.2
/**
 * Headless LLM Synthesis Provider (Story 32.7)
 *
 * Ollama-backed text synthesis for the MCP `think` tool, designed to run in the
 * standalone headless MCP server WITHOUT Electron.
 *
 * Why not LLMProviderRegistry? That registry depends on SecureConfigService →
 * PlatformSecureStorage → keychain, which statically imports Electron
 * (`safeStorage`, `app`) and throws outside an Electron runtime. Cloud
 * providers are therefore unreachable headless anyway (their API keys live in
 * the OS keychain, which requires Electron to decrypt). This provider is the
 * lean, local-first headless path: Ollama over plain HTTP, no Electron.
 *
 * Retrieval is the caller's responsibility (SearchServiceFacade.hybridSearch);
 * this module is synthesis-only.
 */

/** A single retrieved source the answer must be grounded in. */
export interface SynthesisSource {
  entity_id: string;
  name: string;
  snippet: string;
}

/** Parameters for a synthesis request. */
export interface SynthesizeParams {
  question: string;
  sources: SynthesisSource[];
}

/** Construction options (env-overridable). */
export interface HeadlessSynthesisOptions {
  ollamaUrl?: string;
  model?: string;
}

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_OLLAMA_MODEL = 'llama3';
const AVAILABILITY_TIMEOUT_MS = 2000;

/**
 * System prompt enforcing the gbrain "honest uncertainty over hallucination"
 * contract: ground every claim in the provided sources, admit gaps, no invention.
 */
const SYNTHESIS_SYSTEM_PROMPT = [
  "You answer questions about the user's personal contact graph (PersonalFLOW).",
  'Use ONLY the numbered sources provided below. Ground every factual claim in those sources.',
  'If the sources do not contain the answer, say so plainly — never invent people, facts, companies, dates, or relationships.',
  'Be concise and refer to people by name.',
  'Do not output your own citation list; the system attaches citations separately.',
].join(' ');

/**
 * Resolve the Ollama base URL.
 * Priority: explicit option → PERSONALFLOW_OLLAMA_URL → OLLAMA_HOST → default.
 */
function resolveOllamaUrl(explicit?: string): string {
  return (
    explicit ??
    process.env.PERSONALFLOW_OLLAMA_URL ??
    process.env.OLLAMA_HOST ??
    DEFAULT_OLLAMA_URL
  );
}

/**
 * Resolve the Ollama model name.
 * Priority: explicit option → PERSONALFLOW_OLLAMA_MODEL → default.
 */
function resolveOllamaModel(explicit?: string): string {
  return explicit ?? process.env.PERSONALFLOW_OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL;
}

export class HeadlessSynthesisProvider {
  private readonly ollamaUrl: string;
  private readonly model: string;

  constructor(options: HeadlessSynthesisOptions = {}) {
    this.ollamaUrl = resolveOllamaUrl(options.ollamaUrl);
    this.model = resolveOllamaModel(options.model);
  }

  /**
   * Returns true if Ollama responds on `/api/tags`. Never throws — network
   * errors, timeouts, and DNS failures all resolve to false so callers can
   * degrade gracefully (Story 32.7 AC #3).
   */
  async isAvailable(): Promise<boolean> {
    try {
      const resp = await fetch(`${this.ollamaUrl}/api/tags`, {
        signal: AbortSignal.timeout(AVAILABILITY_TIMEOUT_MS),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  /**
   * Synthesize a concise, source-grounded answer via Ollama.
   *
   * The AI SDK (ESM-only) is lazy-imported so that importing this module stays
   * cheap and CommonJS-safe in the headless `dist-mcp` build — and so a missing
   * optional dependency can never crash the server at load time.
   *
   * @throws if Ollama is unreachable or generation fails (caller wraps in a
   *   structured MCP error).
   */
  async synthesize(params: SynthesizeParams): Promise<string> {
    const { generateText } = await import('ai');
    const { createOllama } = await import('ai-sdk-ollama');

    const ollama = createOllama({ baseURL: `${this.ollamaUrl}/api` });

    const { text } = await generateText({
      model: ollama(this.model),
      system: SYNTHESIS_SYSTEM_PROMPT,
      prompt: buildSynthesisPrompt(params),
    });

    return text.trim();
  }
}

/** Build the user prompt: the question plus numbered, named sources. */
function buildSynthesisPrompt(params: SynthesizeParams): string {
  const sourceLines = params.sources.map(
    (s, i) => `[${i + 1}] ${s.name}: ${s.snippet}`
  );
  return [
    `Question: ${params.question}`,
    '',
    'Sources from the contact graph:',
    ...sourceLines,
    '',
    'Answer the question using only these sources. If they are insufficient, say so.',
  ].join('\n');
}

/**
 * Claude API Client for the Exploratory Agent.
 * Sends page state and receives structured actions.
 */
import Anthropic from '@anthropic-ai/sdk';
import type {
  AgentAction,
  PageState,
  CoverageMap,
  ExplorationStep,
} from './types';

const SYSTEM_PROMPT = `You are a QA engineer testing a desktop CRM application called PersonalFLOW.
Your goal is to systematically explore the application, interact with UI elements, and find defects.

## Defect Categories
- crash: App crashes, unresponsive UI, white screen
- navigation: Broken links, wrong routes, 404 pages
- form: Validation failures, lost data, wrong defaults
- i18n: Untranslated text (dot.separated.keys), wrong language
- a11y: Missing labels, broken focus, no keyboard access
- visual: Overlapping elements, broken layouts, missing icons
- data: Wrong data displayed, stale data, missing data
- performance: Very slow renders, frozen UI (>3s)
- state: Stale state after actions, inconsistent UI

## Rules
1. Explore systematically — visit all routes before deep-diving into one
2. Test forms with valid data first, then boundary values
3. After creating data, verify it persists (navigate away and back)
4. Check that modals close properly after actions
5. Look for console errors after every action (reported separately)
6. When you find a defect, describe it clearly in your reasoning
7. Use data-testid selectors when available — they are the most reliable
8. Never get stuck in a loop — if an action fails twice, try something else

## Response Format
Respond with a JSON object (no markdown fencing):
{
  "type": "click" | "fill" | "navigate" | "keyboard" | "scroll" | "assert" | "screenshot" | "done",
  "selector": "CSS selector for click/fill",
  "value": "text for fill",
  "route": "route name for navigate",
  "key": "key for keyboard (e.g. Escape, Tab)",
  "direction": "up or down for scroll",
  "assertion": "description of what you observed/verified",
  "reasoning": "Why you chose this action and what you expect"
}`;

/**
 * Default model for the explorer. Override per run with `--model=<id>`.
 */
export const DEFAULT_EXPLORER_MODEL = 'claude-sonnet-5-5';

/**
 * Room for the reply. Current models think by default and thinking tokens
 * count against max_tokens, so 1024 could end a turn before the JSON action.
 */
const MAX_TOKENS = 4096;

export class AIClient {
  private client: Anthropic;
  private model: string;

  constructor(apiKey?: string, model = DEFAULT_EXPLORER_MODEL) {
    this.client = new Anthropic({
      apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY,
    });
    this.model = model;
  }

  /**
   * Ask the AI what action to take next.
   */
  async decideAction(
    pageState: PageState,
    coverage: CoverageMap,
    recentHistory: ExplorationStep[]
  ): Promise<AgentAction> {
    const userMessage = this.buildUserMessage(
      pageState,
      coverage,
      recentHistory
    );

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userMessage }],
    });

    // A refusal or a cut-off turn carries no usable action: say why
    // instead of letting the parser report "No JSON found".
    if (
      response.stop_reason === 'refusal' ||
      response.stop_reason === 'max_tokens'
    ) {
      return {
        type: 'screenshot',
        reasoning: `Model stopped with stop_reason "${response.stop_reason}" before giving an action. Taking screenshot for debugging.`,
      };
    }

    // Extract text from response
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    return this.parseAction(text);
  }

  private buildUserMessage(
    state: PageState,
    coverage: CoverageMap,
    history: ExplorationStep[]
  ): string {
    const lines: string[] = [];

    // Current state
    lines.push('## Current Page State');
    lines.push(`URL: ${state.url}`);
    lines.push(`Route: ${state.route}`);
    lines.push(`Title: ${state.title}`);
    if (state.hasModal) {
      lines.push(`MODAL OPEN: ${state.modalTitle ?? '(no title)'}`);
    }
    lines.push(`Headings: ${state.headings.join(', ')}`);
    lines.push('');

    // Interactive elements (compact)
    lines.push('## Interactive Elements');
    for (const el of state.interactiveElements.slice(0, 50)) {
      const parts = [el.role];
      if (el.testId) parts.push(`testid="${el.testId}"`);
      if (el.label) parts.push(`label="${el.label}"`);
      if (el.text) parts.push(`text="${el.text.slice(0, 40)}"`);
      if (el.type) parts.push(`type=${el.type}`);
      if (el.disabled) parts.push('DISABLED');
      if (el.expanded !== undefined) parts.push(`expanded=${el.expanded}`);
      lines.push(`  [${parts.join(' | ')}] → ${el.selector}`);
    }
    lines.push('');

    // Coverage
    lines.push('## Coverage');
    lines.push(
      `Routes visited: ${[...coverage.routesVisited].join(', ')} (${coverage.routesVisited.size}/18)`
    );
    lines.push(`Actions performed: ${coverage.actionsPerformed}`);
    lines.push(`Forms submitted: ${coverage.formsSubmitted}`);
    lines.push(`Modals opened: ${coverage.modalsOpened}`);
    lines.push('');

    // Recent history (last 15 steps)
    const recent = history.slice(-15);
    if (recent.length > 0) {
      lines.push('## Recent Actions');
      for (const step of recent) {
        lines.push(
          `  Step ${step.stepNumber}: ${step.action.type} → ${step.result}${step.error ? ` (${step.error})` : ''}`
        );
      }
    }

    lines.push('');
    lines.push('What should I do next? Respond with a JSON action object.');

    return lines.join('\n');
  }

  private parseAction(text: string): AgentAction {
    try {
      // Try to extract JSON from the response
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }
      const parsed = JSON.parse(jsonMatch[0]);

      // Validate required fields
      if (!parsed.type || !parsed.reasoning) {
        throw new Error('Missing required fields: type, reasoning');
      }

      return parsed as AgentAction;
    } catch (error) {
      // Fallback: take a screenshot as a safe action
      return {
        type: 'screenshot',
        reasoning: `Failed to parse AI response: ${error instanceof Error ? error.message : 'unknown error'}. Taking screenshot for debugging.`,
      };
    }
  }
}

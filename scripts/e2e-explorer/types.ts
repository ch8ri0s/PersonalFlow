/**
 * Types for the AI Exploratory Agent.
 */

export type ActionType =
  | 'click'
  | 'fill'
  | 'navigate'
  | 'keyboard'
  | 'scroll'
  | 'assert'
  | 'screenshot'
  | 'done';

export interface AgentAction {
  type: ActionType;
  selector?: string;
  value?: string;
  route?: string;
  key?: string;
  direction?: 'up' | 'down';
  assertion?: string;
  reasoning: string;
}

export interface ExplorationStep {
  stepNumber: number;
  timestamp: number;
  action: AgentAction;
  result: 'success' | 'failure' | 'error';
  error?: string;
  screenshotPath?: string | null;
  defectsFound: string[]; // defect IDs
}

export interface CoverageMap {
  routesVisited: Set<string>;
  selectorsInteracted: Set<string>;
  actionsPerformed: number;
  formsSubmitted: number;
  modalsOpened: number;
}

export interface ExplorerConfig {
  maxSteps: number;
  screenshotEveryNSteps: number;
  i18nScanEveryNSteps: number;
  model: string;
  apiKey?: string;
}

export interface PageState {
  url: string;
  route: string;
  title: string;
  interactiveElements: InteractiveElement[];
  headings: string[];
  hasModal: boolean;
  modalTitle?: string;
  visibleText: string;
}

export interface InteractiveElement {
  role: string;
  testId?: string;
  label?: string;
  text?: string;
  type?: string;
  value?: string;
  disabled?: boolean;
  expanded?: boolean;
  selected?: boolean;
  selector: string;
}

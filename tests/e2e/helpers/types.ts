// tests/e2e/helpers/types.ts

export type DefectSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type DefectCategory =
  | 'crash'
  | 'navigation'
  | 'form'
  | 'i18n'
  | 'a11y'
  | 'visual'
  | 'data'
  | 'performance'
  | 'state';

export interface Defect {
  id: string;
  severity: DefectSeverity;
  category: DefectCategory;
  title: string;
  description: string;
  route: string;
  action_that_triggered: string;
  steps_to_reproduce: string[];
  evidence: DefectEvidence;
  auto_detected: boolean;
  detector: string;
  timestamp: number;
}

export interface DefectEvidence {
  screenshot: string | null;
  console_log: string;
  main_process_log: string;
  network_log: string | null;
  app_log_excerpt: string;
  dom_snapshot: string | null;
}

export interface ConsoleEntry {
  text: string;
  type: 'error' | 'warning' | 'info' | 'log';
  location?: { url: string; lineNumber: number; columnNumber: number };
  stack?: string;
  timestamp: number;
}

export interface NetworkEntry {
  url: string;
  method: string;
  status: number | null;
  timing: number;
  failure: string | null;
  timestamp: number;
}

export interface E2EReport {
  meta: {
    type: 'exploratory' | 'deterministic';
    timestamp: string;
    duration_seconds: number;
    app_version: string;
    git_branch: string;
    git_sha: string;
    steps_executed: number;
    coverage: {
      routes_visited: number;
      routes_total: number;
      actions_performed: number;
      unique_selectors_interacted: number;
    };
  };
  defects: Defect[];
  summary: {
    total_defects: number;
    by_severity: Record<DefectSeverity, number>;
    by_category: Record<DefectCategory, number>;
  };
}

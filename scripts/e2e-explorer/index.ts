/**
 * AI E2E Explorer — Main Loop
 *
 * Launches the Electron app, sets up monitors, then loops:
 *   extract page state → AI decides → execute action → record
 *
 * Usage: npx tsx scripts/e2e-explorer.ts [--max-steps=100] [--model=<model id>]
 * (default model: DEFAULT_EXPLORER_MODEL in ./ai-client)
 */
import { electronFixture } from '../../tests/e2e/fixtures/electron-app.fixture';
import { ConsoleMonitor } from '../../tests/e2e/helpers/console-monitor';
import { NetworkMonitor } from '../../tests/e2e/helpers/network-monitor';
import { LogCapture } from '../../tests/e2e/helpers/log-capture';
import { scanForRawTranslationKeys } from '../../tests/e2e/helpers/i18n-scanner';
import { takeScreenshot } from '../../tests/e2e/helpers/screenshot';
import { generateReport } from '../../tests/e2e/helpers/report-generator';
import { TOTAL_ROUTES } from '../../tests/e2e/helpers/seed-data';
import type { Defect, DefectEvidence } from '../../tests/e2e/helpers/types';
import { extractPageState } from './page-state';
import { executeAction } from './action-executor';
import { AIClient, DEFAULT_EXPLORER_MODEL } from './ai-client';
import type { ExplorationStep, CoverageMap, ExplorerConfig } from './types';

// ─── CLI Args ─────────────────────────────────────────────────────

function parseArgs(): ExplorerConfig {
  const args = process.argv.slice(2);
  let maxSteps = 100;
  let model = DEFAULT_EXPLORER_MODEL;

  for (const arg of args) {
    if (arg.startsWith('--max-steps=')) {
      maxSteps = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--model=')) {
      model = arg.split('=')[1];
    }
  }

  return {
    maxSteps,
    screenshotEveryNSteps: 10,
    i18nScanEveryNSteps: 10,
    model,
    apiKey: process.env.ANTHROPIC_API_KEY,
  };
}

// ─── Defect creation ──────────────────────────────────────────────

let defectCounter = 0;

function createDefect(
  title: string,
  description: string,
  category: Defect['category'],
  severity: Defect['severity'],
  route: string,
  trigger: string,
  evidence: DefectEvidence,
  steps: string[]
): Defect {
  defectCounter++;
  return {
    id: `exp-${String(defectCounter).padStart(4, '0')}`,
    severity,
    category,
    title,
    description,
    route,
    action_that_triggered: trigger,
    steps_to_reproduce: steps,
    evidence,
    auto_detected: true,
    detector: 'ai-explorer',
    timestamp: Date.now(),
  };
}

// ─── Main ─────────────────────────────────────────────────────────

async function main() {
  const config = parseArgs();
  console.log(
    `AI E2E Explorer starting — max ${config.maxSteps} steps, model: ${config.model}`
  );

  // Launch the app
  const {
    electronApp,
    mainWindow,
    consoleMonitor,
    networkMonitor,
    logCapture,
    cleanup,
  } = await electronFixture.launch();

  const aiClient = new AIClient(config.apiKey, config.model);
  const history: ExplorationStep[] = [];
  const defects: Defect[] = [];
  const coverage: CoverageMap = {
    routesVisited: new Set(),
    selectorsInteracted: new Set(),
    actionsPerformed: 0,
    formsSubmitted: 0,
    modalsOpened: 0,
  };

  const startTime = Date.now();

  try {
    for (let step = 1; step <= config.maxSteps; step++) {
      console.log(`\n--- Step ${step}/${config.maxSteps} ---`);

      // 1. Extract page state
      const pageState = extractPageState(mainWindow);
      const state = await pageState;
      coverage.routesVisited.add(state.route);

      // 2. Periodic scans
      if (step % config.i18nScanEveryNSteps === 0) {
        await runI18nScan(
          mainWindow,
          state.route,
          defects,
          consoleMonitor,
          logCapture
        );
      }

      // 3. Check for console errors since last step
      const recentErrors = consoleMonitor.getErrorsSince(
        history.length > 0 ? history[history.length - 1].timestamp : startTime
      );
      for (const error of recentErrors) {
        if (/DevTools|React DevTools|React does not recognize/.test(error.text))
          continue;
        defects.push(
          createDefect(
            `Console error on ${state.route}`,
            error.text,
            'crash',
            error.text.includes('TypeError') ||
              error.text.includes('Cannot read')
              ? 'high'
              : 'medium',
            state.route,
            `Step ${step - 1}`,
            {
              screenshot: null,
              console_log: consoleMonitor.formatErrors(),
              main_process_log: logCapture.getLinesAround(error.timestamp),
              network_log: networkMonitor.formatFailures() || null,
              app_log_excerpt: '',
              dom_snapshot: null,
            },
            history
              .slice(-5)
              .map(
                (h) =>
                  `${h.action.type}: ${h.action.selector ?? h.action.route ?? ''}`
              )
          )
        );
      }

      // 4. Check for network failures
      const recentNetworkIssues = [
        ...networkMonitor.failures,
        ...networkMonitor.serverErrors,
      ];
      // (network issues logged but not necessarily defects for Electron local apps)

      // 5. AI decides next action
      let action;
      try {
        action = await aiClient.decideAction(state, coverage, history);
      } catch (err) {
        console.error('AI decision error:', err);
        break;
      }

      console.log(
        `  Action: ${action.type} ${action.selector ?? action.route ?? ''}`
      );
      console.log(`  Reason: ${action.reasoning}`);

      if (action.type === 'done') {
        console.log('Agent signaled done. Ending exploration.');
        history.push({
          stepNumber: step,
          timestamp: Date.now(),
          action,
          result: 'success',
          defectsFound: [],
        });
        break;
      }

      // 6. Execute action
      let result: 'success' | 'failure' | 'error' = 'success';
      let error: string | undefined;
      let screenshotPath: string | null = null;

      try {
        await executeAction(mainWindow, action);
        coverage.actionsPerformed++;

        if (action.selector) coverage.selectorsInteracted.add(action.selector);
        if (action.type === 'fill') coverage.formsSubmitted++;
        if (action.type === 'click') {
          // Check if a modal appeared
          const modalCount = await mainWindow
            .locator('[role="dialog"]')
            .count()
            .catch(() => 0);
          if (modalCount > 0 && !state.hasModal) {
            coverage.modalsOpened++;
          }
        }
      } catch (err) {
        result = 'error';
        error = err instanceof Error ? err.message : String(err);
        console.error(`  Error: ${error}`);
      }

      // 7. Periodic screenshot
      if (
        step % config.screenshotEveryNSteps === 0 ||
        action.type === 'screenshot'
      ) {
        try {
          screenshotPath = await takeScreenshot(
            mainWindow,
            `explore-step-${String(step).padStart(4, '0')}`
          );
        } catch {
          // screenshot failure is non-fatal
        }
      }

      history.push({
        stepNumber: step,
        timestamp: Date.now(),
        action,
        result,
        error,
        screenshotPath,
        defectsFound: [],
      });
    }
  } finally {
    // Generate report
    const durationSeconds = Math.round((Date.now() - startTime) / 1000);
    console.log(
      `\nExploration complete. ${history.length} steps, ${defects.length} defects found.`
    );

    const { jsonPath, mdPath } = generateReport({
      type: 'exploratory',
      defects,
      durationSeconds,
      stepsExecuted: history.length,
      coverage: {
        routes_visited: coverage.routesVisited.size,
        routes_total: TOTAL_ROUTES,
        actions_performed: coverage.actionsPerformed,
        unique_selectors_interacted: coverage.selectorsInteracted.size,
      },
    });

    console.log(`Report: ${jsonPath}`);
    console.log(`Markdown: ${mdPath}`);

    await cleanup();
  }
}

async function runI18nScan(
  page: import('@playwright/test').Page,
  route: string,
  defects: Defect[],
  consoleMonitor: ConsoleMonitor,
  logCapture: LogCapture
): Promise<void> {
  try {
    const keys = await scanForRawTranslationKeys(page);
    if (keys.length > 0) {
      defects.push(
        createDefect(
          `Untranslated keys on ${route}`,
          `Found ${keys.length} raw i18n keys: ${keys.slice(0, 5).join(', ')}`,
          'i18n',
          'medium',
          route,
          'i18n scan',
          {
            screenshot: null,
            console_log: consoleMonitor.formatErrors(),
            main_process_log: logCapture.getLinesAround(Date.now()),
            network_log: null,
            app_log_excerpt: '',
            dom_snapshot: null,
          },
          [`Navigate to ${route}`, 'Look for dot.separated.key text in DOM']
        )
      );
    }
  } catch {
    // scan failure is non-fatal
  }
}

main().catch((err) => {
  console.error('Fatal explorer error:', err);
  process.exit(1);
});

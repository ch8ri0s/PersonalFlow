// SPDX-License-Identifier: EUPL-1.2
/**
 * The local AI guide's rows (Story 91.9, EXPERIENCE › Local AI guide,
 * UX-DR47): one pure mapping from the one AD-29 status to three setup rows
 * (install, start, model), or to the one statement that replaces them.
 *
 * - `null` (first check): all Waiting, the install row says "Checking".
 * - `os_unsupported` / `below_memory_floor`: the `localAiStatus.sentence.*`
 *   statement replaces the rows and "Check again" (UX-DR48).
 * - Model tags and versions come from the status, as i18n values; they are
 *   never written into a translation (UX-DR49).
 * - Offline: the install row (`not_installed`) and the model row
 *   (`model_missing`) add "needs an internet connection". Nothing else.
 *
 * Returns i18n descriptors, not strings, so it stays pure and testable.
 */
import type { LocalAIState, LocalAIStatus } from '../../../ipc/events/aiEvents';
import type { SetupRowState } from '../../setup';
import { localAIStatusSentence } from '../LocalAIStatusNotice';

export interface GuideText {
  key: string;
  values?: Record<string, string>;
}

export type LocalAIGuideRowId = 'install' | 'start' | 'model';

export interface LocalAIGuideRow {
  id: LocalAIGuideRowId;
  state: SetupRowState;
  title: GuideText;
  /** Sentences of the detail line, in order. */
  details: GuideText[];
  /** Words of the Needs attention chip, when not the state name. */
  chip?: GuideText;
  /** The row's one action, if any. */
  action?: 'useThisModel';
}

export type LocalAIGuideView =
  | { kind: 'statement'; statement: GuideText }
  | { kind: 'rows'; rows: LocalAIGuideRow[]; showCheckAgain: boolean };

export interface LocalAIGuideRowContext {
  online: boolean;
  /** `window.electron.platform` (`darwin`, `win32`, `linux`, or `''`). */
  platform: string;
}

/** States whose statement replaces the rows (UX-DR48). */
export const STATEMENT_STATES: ReadonlySet<LocalAIState> = new Set([
  'os_unsupported',
  'below_memory_floor',
]);

const K = 'onboarding.localAi';

const text = (key: string, values?: Record<string, string>): GuideText =>
  values ? { key: `${K}.${key}`, values } : { key: `${K}.${key}` };

const TITLES: Record<LocalAIGuideRowId, GuideText> = {
  install: text('rows.install.title'),
  start: text('rows.start.title'),
  model: text('rows.model.title'),
};

function row(
  id: LocalAIGuideRowId,
  state: SetupRowState,
  details: GuideText[] = [],
  extra: Pick<LocalAIGuideRow, 'chip' | 'action'> = {}
): LocalAIGuideRow {
  return { id, state, title: TITLES[id], details, ...extra };
}

const WORKS_WITHOUT = text('worksWithout');
const NEEDS_INTERNET = text('needsInternet');

/** How to start Ollama on this platform. */
function startHow(platform: string): GuideText {
  if (platform === 'darwin') return text('rows.start.notRunning.darwin');
  if (platform === 'win32') return text('rows.start.notRunning.win32');
  return text('rows.start.notRunning.other');
}

const INSTALL_DONE = row('install', 'done', [text('rows.install.found')]);
const START_DONE = row('start', 'done', [text('rows.start.running')]);

function rowsFor(
  status: LocalAIStatus,
  context: LocalAIGuideRowContext
): LocalAIGuideRow[] {
  const model = { model: status.model };
  switch (status.state) {
    case 'not_installed':
      return [
        row('install', 'inProgress', [
          text('rows.install.notInstalled'),
          ...(context.online ? [] : [NEEDS_INTERNET]),
        ]),
        row('start', 'waiting', [text('rows.start.waitingInstall')]),
        row('model', 'waiting', [text('rows.model.waitingStart')]),
      ];
    case 'not_running':
      return [
        INSTALL_DONE,
        row(
          'start',
          'needsAttention',
          [startHow(context.platform), WORKS_WITHOUT],
          {
            chip: text('rows.start.notRunningChip'),
          }
        ),
        row('model', 'waiting', [text('rows.model.waitingStart')]),
      ];
    case 'ollama_outdated':
      return [
        row(
          'install',
          'needsAttention',
          [
            status.ollamaVersion
              ? text('rows.install.outdated', {
                  version: status.ollamaVersion,
                  minVersion: status.minVersion,
                })
              : text('rows.install.outdatedUnknown', {
                  minVersion: status.minVersion,
                }),
            WORKS_WITHOUT,
          ],
          { chip: text('rows.install.outdatedChip') }
        ),
        START_DONE,
        row('model', 'waiting', [text('rows.model.waitingUpdate')]),
      ];
    case 'model_missing':
      return [
        INSTALL_DONE,
        START_DONE,
        row('model', 'inProgress', [
          text('rows.model.missing', model),
          ...(context.online ? [] : [NEEDS_INTERNET]),
        ]),
      ];
    case 'other_model_available':
      return [
        INSTALL_DONE,
        START_DONE,
        row(
          'model',
          'needsAttention',
          [
            text('rows.model.other', {
              model: status.model,
              foundModel: status.foundModel ?? '',
            }),
          ],
          { chip: text('rows.model.otherChip'), action: 'useThisModel' }
        ),
      ];
    case 'ready':
      return [
        INSTALL_DONE,
        START_DONE,
        row('model', 'done', [text('rows.model.using', model)]),
      ];
    case 'os_unsupported':
    case 'below_memory_floor':
      // Replaced by the statement before rows are derived.
      return [];
    default: {
      const unhandled: never = status.state;
      throw new Error(`Unhandled local AI state: ${String(unhandled)}`);
    }
  }
}

/** The guide's rows (or statement) for a status; `null` is the first check. */
export function deriveLocalAIGuideRows(
  status: LocalAIStatus | null,
  context: LocalAIGuideRowContext
): LocalAIGuideView {
  if (!status) {
    return {
      kind: 'rows',
      rows: [
        row('install', 'waiting', [text('rows.install.checking')]),
        row('start', 'waiting'),
        row('model', 'waiting'),
      ],
      showCheckAgain: true,
    };
  }
  if (STATEMENT_STATES.has(status.state)) {
    const sentence = localAIStatusSentence(status);
    return {
      kind: 'statement',
      statement: { key: sentence.key, values: sentence.values },
    };
  }
  return {
    kind: 'rows',
    rows: rowsFor(status, context),
    showCheckAgain: status.state !== 'ready',
  };
}

/** What makes two statuses "the same" for announcements (state, model, found model). */
export function localAIStatusKey(status: LocalAIStatus | null): string | null {
  return status
    ? `${status.state}|${status.model}|${status.foundModel ?? ''}`
    : null;
}

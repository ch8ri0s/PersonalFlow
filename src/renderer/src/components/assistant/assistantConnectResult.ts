// SPDX-License-Identifier: EUPL-1.2
/**
 * The connect results (Story 92.5, UX-DR42/43) as pure data: the
 * `kg:settings:connectAssistant` (or `registerAssistant`) answer → the setup
 * rows to show and their i18n keys. Rendering and wording live in
 * `AssistantConnectResults`.
 *
 * - Server registered / up to date / already present → "Connected", with the
 *   restart line only when `restart_required` (D4).
 * - Skills installed / up to date → "Skills added" with the skills link;
 *   Claude Desktop's `one_step_left` → its guided step, with "Show the ZIP
 *   file" revealing the saved Skill Pack (Claude Desktop has no way to add
 *   a chat skill for the user, so the upload stays theirs);
 *   a skills failure → Failed with "Try again" when retryable.
 * - A failed consent, switch or server step (or an IPC failure) → one Failed
 *   row with the reason and "Try again" when retryable, plus the local-AI
 *   link. Nothing else: no manual steps.
 */
import type {
  AssistantConnectResult,
  AssistantRegistrationFailure,
  AssistantRegistrationResult,
} from '../../ipc/operations';

const RESULT_KEY = 'onboarding.assistant.result';
const REASON_KEY = `${RESULT_KEY}.reasons`;

/** Codes whose reason names the file concerned. */
const PATH_REASONS: ReadonlySet<string> = new Set([
  'CONFIG_MALFORMED',
  'CONFIG_SYMLINK',
  'CONFIG_READ_ONLY',
  'CONFIG_UNSUPPORTED_LAYOUT',
  'WRITE_FAILED',
]);

/** Codes whose reason stands without a path. */
const PLAIN_REASONS: ReadonlySet<string> = new Set([
  'ENTRY_LOST_RESTART',
  'LAUNCH_REFUSED',
  'UNSUPPORTED_PLATFORM',
]);

export type ConnectResultRowId = 'server' | 'skills' | 'failure';

export interface ConnectResultRow {
  id: ConnectResultRowId;
  state: 'done' | 'needsAttention' | 'failed';
  titleKey: string;
  /** Detail lines, in order (each with its own values). */
  details: { key: string; values?: Record<string, string> }[];
  /** Words of the Needs attention chip. */
  chipKey?: string;
  action: 'skillsLink' | 'revealSkillPack' | 'retry' | null;
}

export interface ConnectResultView {
  rows: ConnectResultRow[];
  /** A consent, switch or server failure: shows the local-AI link. */
  failed: boolean;
  /** How the outcome is announced (failures are assertive). */
  announcement: { key: string; assertive: boolean };
}

/** The reason key (and values) of a writer step failure. */
export function failureReason(failure: AssistantRegistrationFailure): {
  key: string;
  values?: Record<string, string>;
} {
  if (PATH_REASONS.has(failure.code) && failure.path) {
    return {
      key: `${REASON_KEY}.${failure.code}`,
      values: { path: failure.path },
    };
  }
  if (PLAIN_REASONS.has(failure.code)) {
    return { key: `${REASON_KEY}.${failure.code}` };
  }
  return { key: `${REASON_KEY}.unknown` };
}

function failureView(
  reason: { key: string; values?: Record<string, string> },
  retryable: boolean
): ConnectResultView {
  return {
    rows: [
      {
        id: 'failure',
        state: 'failed',
        titleKey: `${RESULT_KEY}.failed`,
        details: [reason],
        action: retryable ? 'retry' : null,
      },
    ],
    failed: true,
    announcement: { key: `${RESULT_KEY}.announce.failed`, assertive: true },
  };
}

function serverRow(
  registration: AssistantRegistrationResult
): ConnectResultRow {
  const details: ConnectResultRow['details'] = [
    registration.server.status === 'already_present'
      ? { key: `${RESULT_KEY}.alreadyPresent` }
      : { key: `${RESULT_KEY}.connectedDetail` },
  ];
  if (registration.restart_required) {
    details.push({ key: `${RESULT_KEY}.restart` });
  }
  return {
    id: 'server',
    state: 'done',
    titleKey: `${RESULT_KEY}.connected`,
    details,
    action: null,
  };
}

/** The last segment of a main-built path, on either separator. */
function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function skillsRow(
  skills: AssistantRegistrationResult['skills']
): ConnectResultRow | null {
  switch (skills.status) {
    case 'installed':
    case 'up_to_date':
      return {
        id: 'skills',
        state: 'done',
        titleKey: `${RESULT_KEY}.skillsAdded`,
        details: [{ key: `${RESULT_KEY}.skillsAddedDetail` }],
        action: 'skillsLink',
      };
    case 'one_step_left':
      return {
        id: 'skills',
        state: 'needsAttention',
        titleKey: `${RESULT_KEY}.skillsOneStepLeft`,
        chipKey: `${RESULT_KEY}.oneStepLeft`,
        details: [
          {
            key: `${RESULT_KEY}.skillsOneStepLeftDetail`,
            values: { file: fileNameOf(skills.path) },
          },
        ],
        action: 'revealSkillPack',
      };
    case 'failed':
      return {
        id: 'skills',
        state: 'failed',
        titleKey: `${RESULT_KEY}.skillsFailed`,
        details: [failureReason(skills)],
        action: skills.retryable ? 'retry' : null,
      };
    default:
      // `skipped` happens only after a failed server step.
      return null;
  }
}

/** The rows for one connect (or register-only) answer. */
export function toConnectResultView(
  result: { success: boolean; data?: AssistantConnectResult | null } | null
): ConnectResultView {
  const data = result?.success ? result.data : null;
  if (!data) return failureView({ key: `${REASON_KEY}.unknown` }, true);
  if (data.consent.status !== 'granted') {
    return failureView({ key: `${REASON_KEY}.consent` }, true);
  }
  if (data.access.status === 'failed' || data.access.status === 'skipped') {
    return failureView({ key: `${REASON_KEY}.access` }, true);
  }
  const registration = data.registration;
  if (!registration) return failureView({ key: `${REASON_KEY}.unknown` }, true);
  if (registration.server.status === 'failed') {
    return failureView(
      failureReason(registration.server),
      registration.server.retryable
    );
  }

  const skills = skillsRow(registration.skills);
  const rows = skills
    ? [serverRow(registration), skills]
    : [serverRow(registration)];
  const skillsFailed = skills?.state === 'failed';
  return {
    rows,
    failed: false,
    announcement: skillsFailed
      ? { key: `${RESULT_KEY}.announce.skillsFailed`, assertive: true }
      : { key: `${RESULT_KEY}.announce.connected`, assertive: false },
  };
}

/** A register-only answer (a Connected entry) in the connect shape. */
export function registrationAsConnectResult(
  registration: AssistantRegistrationResult
): AssistantConnectResult {
  return {
    consent: { status: 'granted', outcome: 'kept' },
    access: { status: 'already_on' },
    registration,
  };
}

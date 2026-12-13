// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.5: the connect answer → result rows (UX-DR42/43). Every server
 * and skills code maps to a row; consent, switch and server failures are one
 * Failed row (retry only when retryable) with the local-AI link; a skills
 * failure keeps "Connected".
 */
import { describe, it, expect } from 'vitest';
import {
  registrationAsConnectResult,
  toConnectResultView,
} from '../../../../src/renderer/src/components/assistant/assistantConnectResult';
import type {
  AssistantConnectResult,
  AssistantRegistrationResult,
} from '../../../../src/renderer/src/ipc/operations';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const R = 'onboarding.assistant.result';

function registration(
  overrides: Partial<AssistantRegistrationResult> = {}
): AssistantRegistrationResult {
  return {
    host_id: 'codex-cli',
    server: {
      status: 'registered',
      path: '/h/.codex/config.toml',
      backup_path: null,
    },
    skills: { status: 'installed', path: '/h/.agents/skills' },
    restart_required: true,
    ...overrides,
  };
}

function ok(reg: AssistantRegistrationResult | null): {
  success: true;
  data: AssistantConnectResult;
} {
  return {
    success: true,
    data: {
      consent: { status: 'granted', outcome: 'created' },
      access: { status: 'turned_on' },
      registration: reg,
    },
  };
}

/** Resolves a dotted key in en.json (every key the mapper emits must exist). */
function enValue(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      en
    );
}

describe('toConnectResultView', () => {
  it.each(['registered', 'up_to_date'] as const)(
    'server %s → Connected (done), with the restart line when restart_required',
    (status) => {
      const server =
        status === 'registered'
          ? { status, path: '/p', backup_path: null }
          : { status, path: '/p' };
      const view = toConnectResultView(ok(registration({ server })));
      expect(view.failed).toBe(false);
      expect(view.rows[0]).toMatchObject({
        id: 'server',
        state: 'done',
        titleKey: `${R}.connected`,
        action: null,
      });
      expect(view.rows[0].details.map((d) => d.key)).toEqual([
        `${R}.connectedDetail`,
        `${R}.restart`,
      ]);
    }
  );

  it('no restart line when nothing changed (D4)', () => {
    const view = toConnectResultView(
      ok(
        registration({
          server: { status: 'up_to_date', path: '/p' },
          skills: { status: 'up_to_date', path: '/s' },
          restart_required: false,
        })
      )
    );
    expect(view.rows[0].details.map((d) => d.key)).toEqual([
      `${R}.connectedDetail`,
    ]);
  });

  it('server already_present → Connected with the already-present line', () => {
    const view = toConnectResultView(
      ok(
        registration({
          server: { status: 'already_present', path: '/p', existing_key: 'pf' },
          restart_required: false,
        })
      )
    );
    expect(view.rows[0].state).toBe('done');
    expect(view.rows[0].details[0].key).toBe(`${R}.alreadyPresent`);
  });

  it.each(['installed', 'up_to_date'] as const)(
    'skills %s → "Skills added" with the skills link',
    (status) => {
      const view = toConnectResultView(
        ok(registration({ skills: { status, path: '/s' } }))
      );
      expect(view.rows[1]).toMatchObject({
        id: 'skills',
        state: 'done',
        titleKey: `${R}.skillsAdded`,
        action: 'skillsLink',
      });
      expect(view.announcement).toEqual({
        key: `${R}.announce.connected`,
        assertive: false,
      });
    }
  );

  it.each([
    ['C:\\Users\\me\\Downloads\\use-personalflow.zip', 'use-personalflow.zip'],
    ['/Users/me/Downloads/use-personalflow.zip', 'use-personalflow.zip'],
  ])('names only the ZIP file of %s', (path, file) => {
    const view = toConnectResultView(
      ok(registration({ skills: { status: 'one_step_left', path } }))
    );
    expect(view.rows[1].details[0].values).toEqual({ file });
  });

  it('skills one_step_left (Claude) → its guided step with Show the ZIP file', () => {
    const view = toConnectResultView(
      ok(
        registration({
          host_id: 'claude-desktop',
          skills: { status: 'one_step_left', path: '/d/PersonalFLOW.zip' },
          restart_required: true,
        })
      )
    );
    expect(view.rows[1]).toMatchObject({
      state: 'needsAttention',
      titleKey: `${R}.skillsOneStepLeft`,
      chipKey: `${R}.oneStepLeft`,
      action: 'revealSkillPack',
      details: [
        {
          key: `${R}.skillsOneStepLeftDetail`,
          values: { file: 'PersonalFLOW.zip' },
        },
      ],
    });
  });

  it('skills failed → Connected plus Failed skills with Try again, announced assertively', () => {
    const view = toConnectResultView(
      ok(
        registration({
          skills: {
            status: 'failed',
            code: 'WRITE_FAILED',
            retryable: true,
            path: '/s/x.md',
          },
        })
      )
    );
    expect(view.failed).toBe(false);
    expect(view.rows.map((r) => [r.id, r.state])).toEqual([
      ['server', 'done'],
      ['skills', 'failed'],
    ]);
    expect(view.rows[1]).toMatchObject({
      titleKey: `${R}.skillsFailed`,
      action: 'retry',
      details: [
        { key: `${R}.reasons.WRITE_FAILED`, values: { path: '/s/x.md' } },
      ],
    });
    expect(view.announcement).toEqual({
      key: `${R}.announce.skillsFailed`,
      assertive: true,
    });
  });

  it.each([
    ['CONFIG_MALFORMED', true, '/c.json', `${R}.reasons.CONFIG_MALFORMED`],
    ['CONFIG_SYMLINK', true, '/c.json', `${R}.reasons.CONFIG_SYMLINK`],
    ['CONFIG_READ_ONLY', true, '/c.json', `${R}.reasons.CONFIG_READ_ONLY`],
    [
      'CONFIG_UNSUPPORTED_LAYOUT',
      true,
      '/c.toml',
      `${R}.reasons.CONFIG_UNSUPPORTED_LAYOUT`,
    ],
    ['WRITE_FAILED', true, '/c.json', `${R}.reasons.WRITE_FAILED`],
    ['ENTRY_LOST_RESTART', true, '/c.json', `${R}.reasons.ENTRY_LOST_RESTART`],
    ['LAUNCH_REFUSED', false, '/c.json', `${R}.reasons.LAUNCH_REFUSED`],
    ['UNSUPPORTED_PLATFORM', false, null, `${R}.reasons.UNSUPPORTED_PLATFORM`],
    ['WRITE_FAILED', true, null, `${R}.reasons.unknown`],
  ] as const)(
    'server failed %s (retryable %s) → one Failed row with its reason',
    (code, retryable, path, reasonKey) => {
      const view = toConnectResultView(
        ok(
          registration({
            server: { status: 'failed', code, retryable, path },
            skills: { status: 'skipped' },
            restart_required: false,
          })
        )
      );
      expect(view.failed).toBe(true);
      expect(view.rows).toHaveLength(1);
      expect(view.rows[0]).toMatchObject({
        id: 'failure',
        state: 'failed',
        titleKey: `${R}.failed`,
        action: retryable ? 'retry' : null,
      });
      expect(view.rows[0].details[0].key).toBe(reasonKey);
      expect(enValue(reasonKey)).toEqual(expect.any(String));
      expect(view.announcement.assertive).toBe(true);
    }
  );

  it('consent failed → one Failed row (consent reason, retryable)', () => {
    const view = toConnectResultView({
      success: true,
      data: {
        consent: { status: 'failed' },
        access: { status: 'skipped' },
        registration: null,
      },
    });
    expect(view.failed).toBe(true);
    expect(view.rows).toHaveLength(1);
    expect(view.rows[0].details[0].key).toBe(`${R}.reasons.consent`);
    expect(view.rows[0].action).toBe('retry');
  });

  it('switch failed → one Failed row (access reason, retryable)', () => {
    const view = toConnectResultView({
      success: true,
      data: {
        consent: { status: 'granted', outcome: 'created' },
        access: { status: 'failed' },
        registration: null,
      },
    });
    expect(view.rows[0].details[0].key).toBe(`${R}.reasons.access`);
    expect(view.rows[0].action).toBe('retry');
  });

  it.each([
    ['an IPC failure', { success: false }],
    ['no answer', null],
  ])('%s → one Failed row (unknown reason, retryable)', (_label, result) => {
    const view = toConnectResultView(result as never);
    expect(view.failed).toBe(true);
    expect(view.rows[0].details[0].key).toBe(`${R}.reasons.unknown`);
    expect(view.rows[0].action).toBe('retry');
  });

  it('every emitted key exists in en.json', () => {
    const view = toConnectResultView(
      ok(
        registration({
          skills: { status: 'one_step_left', path: '/z.zip' },
        })
      )
    );
    for (const row of view.rows) {
      expect(enValue(row.titleKey)).toEqual(expect.any(String));
      for (const detail of row.details) {
        expect(enValue(detail.key)).toEqual(expect.any(String));
      }
      if (row.chipKey) expect(enValue(row.chipKey)).toEqual(expect.any(String));
    }
    expect(enValue(view.announcement.key)).toEqual(expect.any(String));
  });
});

describe('registrationAsConnectResult', () => {
  it('wraps a register-only answer (Connected entry) without a consent write', () => {
    const reg = registration();
    expect(registrationAsConnectResult(reg)).toEqual({
      consent: { status: 'granted', outcome: 'kept' },
      access: { status: 'already_on' },
      registration: reg,
    });
  });
});

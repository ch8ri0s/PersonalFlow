import { describe, expect, it, vi } from 'vitest';
import {
  cachedConfigLoader,
  decideLaunch,
  extractStatusChange,
  handleWebhook,
  verifySignature,
  type FetchLike,
  type IssueSnapshot,
  type KanbanConfig,
  type RelayEnv,
} from '../../../supabase/functions/github-kanban-relay/relay';

const REPO = 'ch8ri0s/PersonalFlow';

const config: KanbanConfig = {
  project: { owner: 'ch8ri0s', ownerType: 'user', number: 1 },
  statusField: 'Status',
  labelPrefix: 'agent:',
  launchColumns: { '▶ Frame': 'frame', '▶ Ship': 'ship' },
};

const env: RelayEnv = {
  githubToken: 'ghp_test',
  webhookSecret: 'topsecret',
  repo: REPO,
  configRef: 'dev',
  configPath: '.github/kanban.json',
};

async function sign(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  );
  return `sha256=${Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

function snapshot(overrides: Partial<IssueSnapshot> = {}): IssueSnapshot {
  return {
    number: 42,
    state: 'OPEN',
    repo: REPO,
    labels: ['agent-task'],
    status: '▶ Frame',
    projectNumber: 1,
    ...overrides,
  };
}

function cardMove(
  action: string,
  toStatus: string | null,
  extra: Record<string, unknown> = {}
) {
  return {
    action,
    projects_v2_item: {
      node_id: 'PVTI_1',
      content_node_id: 'I_1',
      content_type: 'Issue',
      project_node_id: 'PVT_1',
    },
    changes:
      toStatus === null
        ? undefined
        : {
            field_value: {
              field_name: 'Status',
              field_type: 'single_select',
              to: { name: toStatus },
            },
          },
    ...extra,
  };
}

describe('kanban relay — signature', () => {
  it('accepts a correctly signed body and rejects tampering or malformed headers', async () => {
    const body = '{"a":1}';
    const good = await sign('topsecret', body);
    expect(await verifySignature('topsecret', body, good)).toBe(true);
    expect(await verifySignature('topsecret', '{"a":2}', good)).toBe(false);
    expect(await verifySignature('other', body, good)).toBe(false);
    expect(await verifySignature('topsecret', body, null)).toBe(false);
    expect(await verifySignature('topsecret', body, 'sha1=abc')).toBe(false);
    expect(await verifySignature('topsecret', body, 'sha256=zz')).toBe(false);
  });
});

describe('kanban relay — extractStatusChange', () => {
  it('keeps Status-field edits and reads the target column from the payload', () => {
    expect(
      extractStatusChange(
        'projects_v2_item',
        'edited',
        cardMove('edited', '▶ Ship'),
        'Status'
      )
    ).toEqual({
      itemNodeId: 'PVTI_1',
      contentNodeId: 'I_1',
      contentType: 'Issue',
      toStatus: '▶ Ship',
    });
  });

  it('keeps created/restored items with an unknown target column', () => {
    expect(
      extractStatusChange(
        'projects_v2_item',
        'created',
        cardMove('created', null),
        'Status'
      )?.toStatus
    ).toBeNull();
    expect(
      extractStatusChange(
        'projects_v2_item',
        'restored',
        cardMove('restored', null),
        'Status'
      )?.toStatus
    ).toBeNull();
  });

  it('drops other events, other actions and edits of other fields', () => {
    expect(
      extractStatusChange(
        'issues',
        'edited',
        cardMove('edited', '▶ Ship'),
        'Status'
      )
    ).toBeNull();
    expect(
      extractStatusChange(
        'projects_v2_item',
        'reordered',
        cardMove('reordered', null),
        'Status'
      )
    ).toBeNull();
    expect(
      extractStatusChange(
        'projects_v2_item',
        'deleted',
        cardMove('deleted', null),
        'Status'
      )
    ).toBeNull();
    const priority = cardMove('edited', 'P1');
    (priority.changes as any).field_value.field_name = 'Priority';
    expect(
      extractStatusChange('projects_v2_item', 'edited', priority, 'Status')
    ).toBeNull();
    expect(
      extractStatusChange(
        'projects_v2_item',
        'edited',
        { action: 'edited' },
        'Status'
      )
    ).toBeNull();
  });

  it('falls back to the field type when the payload carries no field name', () => {
    const anonymous = cardMove('edited', '▶ Ship');
    delete (anonymous.changes as any).field_value.field_name;
    expect(
      extractStatusChange('projects_v2_item', 'edited', anonymous, 'Status')
        ?.toStatus
    ).toBe('▶ Ship');
  });
});

describe('kanban relay — decideLaunch', () => {
  it('launches an open issue of this repo sitting in a launch column', () => {
    expect(decideLaunch(snapshot(), config, REPO)).toEqual({
      kind: 'launched',
      number: 42,
      phase: 'frame',
      label: 'agent:frame',
    });
  });

  it('ignores drafts, other boards, other repos and non-launch columns', () => {
    expect(decideLaunch(null, config, REPO).kind).toBe('ignored');
    expect(
      decideLaunch(snapshot({ projectNumber: 7 }), config, REPO).kind
    ).toBe('ignored');
    expect(
      decideLaunch(snapshot({ repo: 'someone/else' }), config, REPO).kind
    ).toBe('ignored');
    expect(decideLaunch(snapshot({ status: 'Inbox' }), config, REPO).kind).toBe(
      'ignored'
    );
    expect(decideLaunch(snapshot({ status: null }), config, REPO).kind).toBe(
      'ignored'
    );
  });

  it('skips closed issues and cards already carrying an agent label', () => {
    expect(
      decideLaunch(snapshot({ state: 'CLOSED' }), config, REPO)
    ).toMatchObject({ kind: 'skipped', number: 42 });
    expect(
      decideLaunch(snapshot({ labels: ['agent:ship'] }), config, REPO)
    ).toMatchObject({ kind: 'skipped', number: 42 });
  });
});

describe('kanban relay — handleWebhook', () => {
  function fakeGitHub(issue: IssueSnapshot | null) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchFn: FetchLike = async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/graphql')) {
        const node = issue
          ? {
              project: { number: issue.projectNumber },
              fieldValueByName: issue.status ? { name: issue.status } : null,
              content: {
                number: issue.number,
                state: issue.state,
                repository: { nameWithOwner: issue.repo },
                labels: { nodes: issue.labels.map((name) => ({ name })) },
              },
            }
          : { project: { number: 1 }, fieldValueByName: null, content: {} };
        return new Response(JSON.stringify({ data: { node } }), {
          status: 200,
        });
      }
      if (url.includes('/labels')) return new Response('{}', { status: 200 });
      return new Response('not found', { status: 404 });
    };
    return { fetchFn, calls };
  }

  async function post(
    body: unknown,
    headers: Record<string, string>,
    fetchFn: FetchLike
  ) {
    const raw = JSON.stringify(body);
    const request = new Request('https://relay.test/github-kanban-relay', {
      method: 'POST',
      body: raw,
      headers: {
        'x-hub-signature-256': await sign(env.webhookSecret, raw),
        'x-github-delivery': 'd-1',
        ...headers,
      },
    });
    const log = vi.fn();
    const res = await handleWebhook(request, {
      env,
      fetchFn,
      loadConfig: async () => config,
      log,
    });
    return { status: res.status, body: await res.json(), log };
  }

  it('labels the issue when a card is dropped into a launch column', async () => {
    const gh = fakeGitHub(snapshot({ status: '▶ Ship' }));
    const { status, body } = await post(
      cardMove('edited', '▶ Ship'),
      { 'x-github-event': 'projects_v2_item' },
      gh.fetchFn
    );
    expect(status).toBe(200);
    expect(body.outcome).toEqual({
      kind: 'launched',
      number: 42,
      phase: 'ship',
      label: 'agent:ship',
    });
    const labelCall = gh.calls.find((c) =>
      c.url.endsWith('/repos/ch8ri0s/PersonalFlow/issues/42/labels')
    );
    expect(labelCall?.init?.method).toBe('POST');
    expect(JSON.parse(String(labelCall?.init?.body))).toEqual({
      labels: ['agent:ship'],
    });
  });

  it('does not write when the card is in a non-launch column or already labelled', async () => {
    const review = fakeGitHub(snapshot({ status: '👀 Review' }));
    const a = await post(
      cardMove('edited', '👀 Review'),
      { 'x-github-event': 'projects_v2_item' },
      review.fetchFn
    );
    expect(a.body.outcome.kind).toBe('ignored');
    expect(review.calls.some((c) => c.url.includes('/labels'))).toBe(false);

    const labelled = fakeGitHub(snapshot({ labels: ['agent:frame'] }));
    const b = await post(
      cardMove('edited', '▶ Frame'),
      { 'x-github-event': 'projects_v2_item' },
      labelled.fetchFn
    );
    expect(b.body.outcome.kind).toBe('skipped');
    expect(labelled.calls.some((c) => c.url.includes('/labels'))).toBe(false);
  });

  it('rejects bad signatures and non-POST, answers ping, ignores unrelated events', async () => {
    const gh = fakeGitHub(snapshot());
    const raw = JSON.stringify(cardMove('edited', '▶ Frame'));
    const forged = new Request('https://relay.test/x', {
      method: 'POST',
      body: raw,
      headers: {
        'x-hub-signature-256': 'sha256=' + '0'.repeat(64),
        'x-github-event': 'projects_v2_item',
      },
    });
    const deps = {
      env,
      fetchFn: gh.fetchFn,
      loadConfig: async () => config,
      log: vi.fn(),
    };
    expect((await handleWebhook(forged, deps)).status).toBe(401);
    expect(
      (
        await handleWebhook(
          new Request('https://relay.test/x', { method: 'GET' }),
          deps
        )
      ).status
    ).toBe(405);

    const ping = await post(
      { zen: 'hi' },
      { 'x-github-event': 'ping' },
      gh.fetchFn
    );
    expect(ping.body.pong).toBe(true);

    const issues = await post(
      { action: 'opened' },
      { 'x-github-event': 'issues' },
      gh.fetchFn
    );
    expect(issues.body.outcome.kind).toBe('ignored');
    expect(gh.calls).toHaveLength(0);
  });

  it('ignores draft items and pull requests on the board', async () => {
    const gh = fakeGitHub(null);
    const pr = cardMove('edited', '▶ Ship');
    pr.projects_v2_item.content_type = 'PullRequest';
    const a = await post(
      pr,
      { 'x-github-event': 'projects_v2_item' },
      gh.fetchFn
    );
    expect(a.body.outcome.reason).toContain('PullRequest');
    const draft = await post(
      cardMove('created', null),
      { 'x-github-event': 'projects_v2_item' },
      gh.fetchFn
    );
    expect(draft.body.outcome).toEqual({
      kind: 'ignored',
      reason: 'item is not an issue',
    });
  });
});

describe('kanban relay — config cache', () => {
  it('reads the contract from the repo once per TTL', async () => {
    let hits = 0;
    const fetchFn: FetchLike = async (url) => {
      hits += 1;
      expect(url).toContain(
        '/repos/ch8ri0s/PersonalFlow/contents/.github/kanban.json?ref=dev'
      );
      return new Response(JSON.stringify(config), { status: 200 });
    };
    const load = cachedConfigLoader(fetchFn, env, 60_000);
    expect((await load()).launchColumns['▶ Ship']).toBe('ship');
    await load();
    expect(hits).toBe(1);
    const failing: FetchLike = async () =>
      new Response('nope', { status: 404 });
    await expect(cachedConfigLoader(failing, env)()).rejects.toThrow(
      /Config fetch failed \(404\)/
    );
  });
});

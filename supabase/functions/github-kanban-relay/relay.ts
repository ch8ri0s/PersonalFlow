/**
 * relay.ts — runtime-agnostic core of the GitHub → Kanban relay.
 *
 * A GitHub App webhook delivers `projects_v2_item` events here the instant a
 * card moves. The relay verifies the HMAC signature, keeps only Status-field
 * changes on the configured board, resolves the card's issue over GraphQL and
 * applies the `agent:<phase>` label that `agent-dispatch.yml` listens for.
 * It is the event-driven replacement for the 5-minute `kanban-poll.yml`.
 *
 * The decision rule is the same as scripts/kanban/board.cjs `decideLaunches`:
 * open issue · in this repo · Status is a launch column · no `agent:*` label.
 * The board ↔ phase contract is read from `.github/kanban.json` on the
 * integration branch, so there is one source of truth.
 *
 * Only Web APIs (fetch, crypto.subtle, TextEncoder) — runs on Deno (Supabase
 * Edge) and on Node 22 (unit tests). No imports.
 */

export interface KanbanConfig {
  project: {
    owner: string;
    ownerType: 'user' | 'organization';
    number: number;
  };
  statusField: string;
  labelPrefix: string;
  launchColumns: Record<string, string>;
}

export interface RelayEnv {
  githubToken: string;
  webhookSecret: string;
  repo: string; // owner/repo
  configRef: string; // branch the contract is read from
  configPath: string;
}

export interface IssueSnapshot {
  number: number;
  state: string;
  repo: string;
  labels: string[];
  status: string | null;
  projectNumber: number | null;
}

export type RelayOutcome =
  | { kind: 'ignored'; reason: string }
  | { kind: 'launched'; number: number; phase: string; label: string }
  | { kind: 'skipped'; number: number; reason: string };

// ---------------------------------------------------------------------------
// Signature verification (X-Hub-Signature-256)
// ---------------------------------------------------------------------------

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i += 1)
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function verifySignature(
  secret: string,
  rawBody: string,
  header: string | null
): Promise<boolean> {
  if (!header || !header.startsWith('sha256=')) return false;
  const expectedHex = header.slice('sha256='.length);
  if (!/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  // crypto.subtle.verify is constant-time; it replaces a manual byte compare.
  return crypto.subtle.verify(
    'HMAC',
    key,
    hexToBytes(expectedHex),
    new TextEncoder().encode(rawBody)
  );
}

// ---------------------------------------------------------------------------
// Event filtering
// ---------------------------------------------------------------------------

export interface StatusChange {
  itemNodeId: string;
  contentNodeId: string | null;
  contentType: string | null;
  toStatus: string | null;
}

/**
 * Extract the card move from a `projects_v2_item` payload. Returns null for
 * anything that is not a Status-field edit (or a freshly created item, whose
 * Status is read from the board instead of the payload).
 */
export function extractStatusChange(
  event: string,
  action: string | undefined,
  payload: any,
  statusField: string
): StatusChange | null {
  if (event !== 'projects_v2_item') return null;
  const item = payload?.projects_v2_item;
  if (!item?.node_id) return null;
  const base = {
    itemNodeId: item.node_id as string,
    contentNodeId: (item.content_node_id as string) ?? null,
    contentType: (item.content_type as string) ?? null,
  };
  if (action === 'created' || action === 'restored')
    return { ...base, toStatus: null };
  if (action !== 'edited') return null;
  const change = payload?.changes?.field_value;
  if (!change) return null;
  const isStatus =
    change.field_name === statusField ||
    (change.field_name === undefined && change.field_type === 'single_select');
  if (!isStatus) return null;
  return { ...base, toStatus: (change.to?.name as string) ?? null };
}

/** Same rule as board.cjs `decideLaunches`, for one card. */
export function decideLaunch(
  issue: IssueSnapshot | null,
  config: KanbanConfig,
  repo: string
): RelayOutcome {
  if (!issue) return { kind: 'ignored', reason: 'item is not an issue' };
  if (
    issue.projectNumber !== null &&
    issue.projectNumber !== config.project.number
  ) {
    return {
      kind: 'ignored',
      reason: `project #${issue.projectNumber} is not the pipeline board`,
    };
  }
  if (issue.repo.toLowerCase() !== repo.toLowerCase())
    return { kind: 'ignored', reason: `issue belongs to ${issue.repo}` };
  const phase = issue.status ? config.launchColumns[issue.status] : undefined;
  if (!phase)
    return {
      kind: 'ignored',
      reason: `column "${issue.status ?? '∅'}" is not a launch column`,
    };
  if (issue.state !== 'OPEN')
    return { kind: 'skipped', number: issue.number, reason: 'issue is closed' };
  if (issue.labels.some((l) => l.startsWith(config.labelPrefix))) {
    return {
      kind: 'skipped',
      number: issue.number,
      reason: 'already carries an agent:* label',
    };
  }
  return {
    kind: 'launched',
    number: issue.number,
    phase,
    label: `${config.labelPrefix}${phase}`,
  };
}

// ---------------------------------------------------------------------------
// GitHub access (injected fetch so tests never touch the network)
// ---------------------------------------------------------------------------

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

const API = 'https://api.github.com';

function headersFor(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'personalflow-kanban-relay',
    'Content-Type': 'application/json',
  };
}

const ITEM_QUERY = `
  query ($id: ID!, $field: String!) {
    node(id: $id) {
      ... on ProjectV2Item {
        project { number }
        fieldValueByName(name: $field) {
          ... on ProjectV2ItemFieldSingleSelectValue { name }
        }
        content {
          ... on Issue {
            number
            state
            repository { nameWithOwner }
            labels(first: 50) { nodes { name } }
          }
        }
      }
    }
  }`;

export async function fetchIssueSnapshot(
  fetchFn: FetchLike,
  token: string,
  itemNodeId: string,
  statusField: string
): Promise<IssueSnapshot | null> {
  const res = await fetchFn(`${API}/graphql`, {
    method: 'POST',
    headers: headersFor(token),
    body: JSON.stringify({
      query: ITEM_QUERY,
      variables: { id: itemNodeId, field: statusField },
    }),
  });
  const body = await res.json();
  if (!res.ok || body.errors)
    throw new Error(
      `GraphQL failed (${res.status}): ${JSON.stringify(body.errors ?? body)}`
    );
  const node = body.data?.node;
  const content = node?.content;
  if (!content || typeof content.number !== 'number') return null;
  return {
    number: content.number,
    state: content.state,
    repo: content.repository?.nameWithOwner ?? '',
    labels: (content.labels?.nodes ?? []).map((l: { name: string }) => l.name),
    status: node.fieldValueByName?.name ?? null,
    projectNumber: node.project?.number ?? null,
  };
}

export async function addLabel(
  fetchFn: FetchLike,
  token: string,
  repo: string,
  number: number,
  label: string
): Promise<void> {
  const res = await fetchFn(`${API}/repos/${repo}/issues/${number}/labels`, {
    method: 'POST',
    headers: headersFor(token),
    body: JSON.stringify({ labels: [label] }),
  });
  if (!res.ok)
    throw new Error(`Label write failed (${res.status}): ${await res.text()}`);
}

export async function fetchConfig(
  fetchFn: FetchLike,
  env: RelayEnv
): Promise<KanbanConfig> {
  const url = `${API}/repos/${env.repo}/contents/${env.configPath}?ref=${encodeURIComponent(env.configRef)}`;
  const res = await fetchFn(url, {
    headers: {
      ...headersFor(env.githubToken),
      Accept: 'application/vnd.github.raw+json',
    },
  });
  if (!res.ok)
    throw new Error(
      `Config fetch failed (${res.status}) for ${env.configPath}@${env.configRef}`
    );
  return JSON.parse(await res.text()) as KanbanConfig;
}

// ---------------------------------------------------------------------------
// Request handler (framework-free: Request in, Response out)
// ---------------------------------------------------------------------------

export interface RelayDeps {
  env: RelayEnv;
  fetchFn: FetchLike;
  loadConfig: () => Promise<KanbanConfig>;
  log: (line: string) => void;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function handleWebhook(
  request: Request,
  deps: RelayDeps
): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'POST only' });
  const rawBody = await request.text();
  const ok = await verifySignature(
    deps.env.webhookSecret,
    rawBody,
    request.headers.get('x-hub-signature-256')
  );
  if (!ok) return json(401, { error: 'bad signature' });

  const event = request.headers.get('x-github-event') ?? '';
  const delivery = request.headers.get('x-github-delivery') ?? '';
  if (event === 'ping') return json(200, { ok: true, pong: true });

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json(400, { error: 'invalid JSON' });
  }

  const config = await deps.loadConfig();
  const change = extractStatusChange(
    event,
    payload?.action,
    payload,
    config.statusField
  );
  if (!change)
    return json(200, {
      ok: true,
      outcome: {
        kind: 'ignored',
        reason: `${event}.${payload?.action ?? '?'} is not a card move`,
      },
    });
  if (change.contentType && change.contentType !== 'Issue') {
    return json(200, {
      ok: true,
      outcome: {
        kind: 'ignored',
        reason: `content type ${change.contentType}`,
      },
    });
  }

  const issue = await fetchIssueSnapshot(
    deps.fetchFn,
    deps.env.githubToken,
    change.itemNodeId,
    config.statusField
  );
  const outcome = decideLaunch(issue, config, deps.env.repo);
  if (outcome.kind === 'launched') {
    await addLabel(
      deps.fetchFn,
      deps.env.githubToken,
      deps.env.repo,
      outcome.number,
      outcome.label
    );
  }
  deps.log(`[${delivery}] ${JSON.stringify(outcome)}`);
  return json(200, { ok: true, outcome });
}

/** Small in-memory cache so a burst of card moves does not re-fetch the contract. */
export function cachedConfigLoader(
  fetchFn: FetchLike,
  env: RelayEnv,
  ttlMs = 5 * 60 * 1000
): () => Promise<KanbanConfig> {
  let cached: { at: number; config: KanbanConfig } | null = null;
  return async () => {
    if (cached && Date.now() - cached.at < ttlMs) return cached.config;
    const config = await fetchConfig(fetchFn, env);
    cached = { at: Date.now(), config };
    return config;
  };
}

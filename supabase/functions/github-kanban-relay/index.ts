/**
 * github-kanban-relay — Supabase Edge Function.
 *
 * GitHub App webhook (projects_v2_item) → verify → resolve card → apply the
 * `agent:<phase>` label → agent-dispatch.yml runs the phase. Replaces the
 * 5-minute poll with an instant drag-to-run.
 *
 * Deploy (no Supabase JWT — GitHub signs with its own secret):
 *   supabase secrets set GITHUB_TOKEN=… GITHUB_WEBHOOK_SECRET=… GITHUB_REPOSITORY=ch8ri0s/PersonalFlow
 *   supabase functions deploy github-kanban-relay --no-verify-jwt
 *
 * Secrets:
 *   GITHUB_TOKEN           the same fine-grained PAT as the PROJECT_TOKEN
 *                          repository secret (Projects RW, Issues RW, Contents R)
 *   GITHUB_WEBHOOK_SECRET  the secret configured on the GitHub App webhook
 *   GITHUB_REPOSITORY      owner/repo the board serves
 *   KANBAN_CONFIG_REF      branch holding .github/kanban.json (default: dev)
 *
 * Runbook: docs/05-implementation/agentic-kanban-pipeline.md
 */
import { cachedConfigLoader, handleWebhook, type RelayEnv } from './relay.ts';

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing secret ${name}`);
  return value;
}

const env: RelayEnv = {
  githubToken: required('GITHUB_TOKEN'),
  webhookSecret: required('GITHUB_WEBHOOK_SECRET'),
  repo: required('GITHUB_REPOSITORY'),
  configRef: Deno.env.get('KANBAN_CONFIG_REF') ?? 'dev',
  configPath: '.github/kanban.json',
};

const loadConfig = cachedConfigLoader(fetch, env);

Deno.serve(async (request: Request) => {
  try {
    return await handleWebhook(request, {
      env,
      fetchFn: fetch,
      loadConfig,
      log: console.log,
    });
  } catch (err) {
    console.error(
      '[github-kanban-relay]',
      err instanceof Error ? err.message : err
    );
    // 500 makes the failed delivery visible (and redeliverable) in the GitHub
    // App's "Recent deliveries"; the hourly kanban-poll sweep is the backstop.
    return new Response(JSON.stringify({ error: 'relay failure' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

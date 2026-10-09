#!/usr/bin/env node
/**
 * board.cjs — the bridge between the GitHub Projects (v2) Kanban and the
 * agentic pipeline (.github/workflows/agent-dispatch.yml).
 *
 * GitHub Actions cannot trigger on a Projects v2 column move, so this script
 * translates the board into the one trigger the pipeline understands: an
 * `agent:<phase>` label on the issue. Dropping a card into a "▶ …" column is
 * the human's explicit, auditable act of launching that phase — nothing starts
 * on its own.
 *
 *   node scripts/kanban/board.cjs poll [--dry-run]
 *       Read the board; for every open issue sitting in a launch column with no
 *       `agent:*` label yet, apply the matching label (which fires dispatch).
 *   node scripts/kanban/board.cjs status <issue-number> <column>
 *       Move the card for <issue-number> to <column> (a state key such as
 *       `running` / `review`, or an exact column name). Adds the issue to the
 *       project first if it is not on the board yet.
 *   node scripts/kanban/board.cjs bootstrap [--write-fields]
 *       Create the labels from .github/kanban.json and report the Status
 *       options the board is missing. With --write-fields, append them.
 *
 * Env: PROJECT_TOKEN (fine-grained PAT: Projects RW, Issues RW, Metadata R;
 *      GITHUB_TOKEN cannot read user projects and its label writes do not
 *      trigger workflows) · GITHUB_REPOSITORY (owner/repo) · KANBAN_CONFIG
 *      (optional path override).
 *
 * Node stdlib only (global fetch). The decision logic is exported and unit
 * tested in tests/unit/scripts/kanban-board.test.ts.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CONFIG = path.join(
  __dirname,
  '..',
  '..',
  '.github',
  'kanban.json'
);
const API = 'https://api.github.com';

// --------------------------------------------------------------------------
// Pure decision logic (tested)
// --------------------------------------------------------------------------

/**
 * Decide which board items must be launched.
 * @param {Array<{status: string|null, issue: {number:number, state:string, labels:string[], repo:string}|null}>} items
 * @param {{launchColumns: Record<string,string>, labelPrefix: string}} config
 * @param {string} repo owner/repo this pipeline serves
 * @returns {Array<{number:number, phase:string, label:string}>}
 */
function decideLaunches(items, config, repo) {
  const launches = [];
  for (const item of items) {
    const phase = item.status ? config.launchColumns[item.status] : undefined;
    if (!phase || !isLaunchableIssue(item.issue, config.labelPrefix, repo))
      continue;
    launches.push({
      number: item.issue.number,
      phase,
      label: `${config.labelPrefix}${phase}`,
    });
  }
  return launches;
}

function isLaunchableIssue(issue, labelPrefix, repo) {
  if (!issue || issue.state !== 'OPEN') return false;
  if (repo && issue.repo && issue.repo.toLowerCase() !== repo.toLowerCase())
    return false;
  return !issue.labels.some((name) => name.startsWith(labelPrefix));
}

/**
 * Resolve a column argument (state key or literal column name) to the exact
 * Status option name. Unknown keys are returned as-is so a literal name works.
 */
function resolveColumn(config, key) {
  if (Object.hasOwn(config.stateColumns, key)) return config.stateColumns[key];
  return key;
}

/** Every column name the board needs, launch columns first. */
function requiredColumns(config) {
  return [
    ...Object.keys(config.launchColumns),
    ...Object.values(config.stateColumns),
  ];
}

/**
 * Merge the required column names into the existing single-select options,
 * preserving existing options verbatim and appending the missing ones.
 * @returns {{options: Array<{name:string,color:string,description:string}>, missing: string[]}}
 */
function mergeStatusOptions(existing, required) {
  const have = new Set(existing.map((o) => o.name));
  const missing = required.filter((name) => !have.has(name));
  const options = [
    ...existing.map((o) => ({
      name: o.name,
      color: o.color || 'GRAY',
      description: o.description || '',
    })),
    ...missing.map((name) => ({
      name,
      color: name.startsWith('▶') ? 'BLUE' : 'GRAY',
      description: '',
    })),
  ];
  return { options, missing };
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (const token of argv) {
    if (token.startsWith('--')) flags[token.slice(2)] = true;
    else positional.push(token);
  }
  return { command: positional[0], args: positional.slice(1), flags };
}

// --------------------------------------------------------------------------
// GitHub client (thin; no SDK)
// --------------------------------------------------------------------------

function createClient(token) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'personalflow-kanban-board',
  };

  async function graphql(query, variables) {
    const res = await fetch(`${API}/graphql`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const body = await res.json();
    if (!res.ok || body.errors) {
      throw new Error(
        `GraphQL failed (${res.status}): ${JSON.stringify(body.errors || body)}`
      );
    }
    return body.data;
  }

  async function rest(method, route, payload) {
    const res = await fetch(`${API}${route}`, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error(
        `REST ${method} ${route} failed (${res.status}): ${text}`
      );
      err.status = res.status;
      throw err;
    }
    return body;
  }

  return { graphql, rest };
}

// --------------------------------------------------------------------------
// Board access
// --------------------------------------------------------------------------

const PROJECT_QUERY = `
  query ($login: String!, $number: Int!) {
    __OWNER__(login: $login) {
      projectV2(number: $number) {
        id
        title
        field(name: "__FIELD__") {
          ... on ProjectV2SingleSelectField {
            id
            name
            options { id name color description }
          }
        }
      }
    }
  }`;

const ITEMS_QUERY = `
  query ($id: ID!, $after: String) {
    node(id: $id) {
      ... on ProjectV2 {
        items(first: 100, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id
            fieldValueByName(name: "__FIELD__") {
              ... on ProjectV2ItemFieldSingleSelectValue { name }
            }
            content {
              ... on Issue {
                id
                number
                state
                repository { nameWithOwner }
                labels(first: 50) { nodes { name } }
              }
            }
          }
        }
      }
    }
  }`;

async function loadProject(client, config) {
  const ownerKind =
    config.project.ownerType === 'organization' ? 'organization' : 'user';
  const query = PROJECT_QUERY.replace('__OWNER__', ownerKind).replace(
    '__FIELD__',
    config.statusField
  );
  const data = await client.graphql(query, {
    login: config.project.owner,
    number: config.project.number,
  });
  const project = data[ownerKind]?.projectV2;
  if (!project)
    throw new Error(
      `Project #${config.project.number} not found for ${ownerKind} ${config.project.owner}`
    );
  if (!project.field?.options)
    throw new Error(
      `Field "${config.statusField}" is not a single-select field on ${project.title}`
    );
  return project;
}

function normaliseItem(node) {
  const content =
    node.content && typeof node.content.number === 'number'
      ? node.content
      : null;
  return {
    itemId: node.id,
    status: node.fieldValueByName?.name ?? null,
    issue: content
      ? {
          id: content.id,
          number: content.number,
          state: content.state,
          repo: content.repository?.nameWithOwner ?? '',
          labels: (content.labels?.nodes ?? []).map((l) => l.name),
        }
      : null,
  };
}

async function loadItems(client, config, projectId) {
  const query = ITEMS_QUERY.replace('__FIELD__', config.statusField);
  const items = [];
  let after = null;
  do {
    const data = await client.graphql(query, { id: projectId, after });
    const page = data.node.items;
    items.push(...page.nodes.map(normaliseItem));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}

async function setItemStatus(client, { project, itemId, column }) {
  const option = project.field.options.find((o) => o.name === column);
  if (!option) {
    throw new Error(
      `Column "${column}" does not exist on ${project.title}. Run \`board.cjs bootstrap --write-fields\`.`
    );
  }
  await client.graphql(
    `mutation ($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
       updateProjectV2ItemFieldValue(input: {
         projectId: $projectId, itemId: $itemId, fieldId: $fieldId,
         value: { singleSelectOptionId: $optionId }
       }) { projectV2Item { id } }
     }`,
    {
      projectId: project.id,
      itemId,
      fieldId: project.field.id,
      optionId: option.id,
    }
  );
}

async function ensureItemForIssue(client, { project, items, repo, number }) {
  const found = items.find(
    (it) =>
      it.issue &&
      it.issue.number === number &&
      it.issue.repo.toLowerCase() === repo.toLowerCase()
  );
  if (found) return found.itemId;
  const issue = await client.rest('GET', `/repos/${repo}/issues/${number}`);
  const data = await client.graphql(
    `mutation ($projectId: ID!, $contentId: ID!) {
       addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) { item { id } }
     }`,
    { projectId: project.id, contentId: issue.node_id }
  );
  return data.addProjectV2ItemById.item.id;
}

// --------------------------------------------------------------------------
// Commands
// --------------------------------------------------------------------------

async function cmdPoll(ctx) {
  const project = await loadProject(ctx.client, ctx.config);
  const items = await loadItems(ctx.client, ctx.config, project.id);
  const launches = decideLaunches(items, ctx.config, ctx.repo);
  for (const launch of launches) {
    if (ctx.flags['dry-run']) {
      ctx.log(`[dry-run] #${launch.number} → ${launch.label}`);
      continue;
    }
    await ctx.client.rest(
      'POST',
      `/repos/${ctx.repo}/issues/${launch.number}/labels`,
      { labels: [launch.label] }
    );
    ctx.log(`#${launch.number} → ${launch.label}`);
  }
  ctx.log(
    JSON.stringify({
      project: project.title,
      items: items.length,
      launches: launches.length,
    })
  );
  return launches;
}

async function cmdStatus(ctx) {
  const [rawNumber, rawColumn] = ctx.args;
  const number = Number.parseInt(rawNumber, 10);
  if (!Number.isInteger(number) || !rawColumn)
    throw new Error('usage: board.cjs status <issue-number> <column>');
  const column = resolveColumn(ctx.config, rawColumn);
  const project = await loadProject(ctx.client, ctx.config);
  const items = await loadItems(ctx.client, ctx.config, project.id);
  const itemId = await ensureItemForIssue(ctx.client, {
    project,
    items,
    repo: ctx.repo,
    number,
  });
  await setItemStatus(ctx.client, { project, itemId, column });
  ctx.log(`#${number} → ${column}`);
  return { number, column };
}

async function ensureLabel(client, repo, name, spec) {
  try {
    await client.rest('POST', `/repos/${repo}/labels`, {
      name,
      color: spec.color,
      description: spec.description,
    });
    return 'created';
  } catch (err) {
    if (err.status !== 422) throw err;
    await client.rest(
      'PATCH',
      `/repos/${repo}/labels/${encodeURIComponent(name)}`,
      {
        color: spec.color,
        description: spec.description,
      }
    );
    return 'updated';
  }
}

async function cmdBootstrap(ctx) {
  for (const [name, spec] of Object.entries(ctx.config.labels)) {
    const outcome = await ensureLabel(ctx.client, ctx.repo, name, spec);
    ctx.log(`label ${name}: ${outcome}`);
  }
  const project = await loadProject(ctx.client, ctx.config);
  const { options, missing } = mergeStatusOptions(
    project.field.options,
    requiredColumns(ctx.config)
  );
  if (missing.length === 0) {
    ctx.log(`Status options complete on "${project.title}".`);
    return { missing };
  }
  if (!ctx.flags['write-fields']) {
    ctx.log(
      `Missing Status options on "${project.title}": ${missing.join(' · ')}`
    );
    ctx.log(
      'Re-run with --write-fields to append them (existing options are kept verbatim).'
    );
    return { missing };
  }
  await ctx.client.graphql(
    `mutation ($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
       updateProjectV2Field(input: { fieldId: $fieldId, singleSelectOptions: $options }) {
         projectV2Field { ... on ProjectV2SingleSelectField { id } }
       }
     }`,
    { fieldId: project.field.id, options }
  );
  ctx.log(`Appended Status options: ${missing.join(' · ')}`);
  return { missing };
}

const COMMANDS = { poll: cmdPoll, status: cmdStatus, bootstrap: cmdBootstrap };

async function main(argv, env) {
  const { command, args, flags } = parseArgs(argv);
  const run = COMMANDS[command];
  if (!run) {
    console.error(
      'usage: board.cjs <poll [--dry-run] | status <issue> <column> | bootstrap [--write-fields]>'
    );
    process.exitCode = 2;
    return;
  }
  const token = env.PROJECT_TOKEN || env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!token)
    throw new Error(
      'PROJECT_TOKEN is required (fine-grained PAT with Projects + Issues write).'
    );
  const repo = env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY (owner/repo) is required.');
  const config = JSON.parse(
    fs.readFileSync(env.KANBAN_CONFIG || DEFAULT_CONFIG, 'utf8')
  );
  await run({
    client: createClient(token),
    config,
    repo,
    args,
    flags,
    log: console.log,
  });
}

module.exports = {
  decideLaunches,
  isLaunchableIssue,
  resolveColumn,
  requiredColumns,
  mergeStatusOptions,
  parseArgs,
  normaliseItem,
};

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

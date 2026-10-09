import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const board =
  require('../../../scripts/kanban/board.cjs') as typeof import('../../../scripts/kanban/board.cjs');

const config = {
  launchColumns: { '▶ Frame': 'frame', '▶ Ship': 'ship' },
  stateColumns: { inbox: 'Inbox', running: '⏳ Running', review: '👀 Review' },
  labelPrefix: 'agent:',
};

const REPO = 'ch8ri0s/PersonalFlow';

function issue(
  number: number,
  labels: string[] = [],
  state = 'OPEN',
  repo = REPO
) {
  return { id: `I_${number}`, number, state, labels, repo };
}

describe('kanban board — decideLaunches', () => {
  it('launches an open issue sitting in a launch column with no agent label', () => {
    const items = [{ status: '▶ Frame', issue: issue(12) }];
    expect(board.decideLaunches(items, config, REPO)).toEqual([
      { number: 12, phase: 'frame', label: 'agent:frame' },
    ]);
  });

  it('ignores cards in non-launch columns', () => {
    const items = [
      { status: 'Inbox', issue: issue(1) },
      { status: '👀 Review', issue: issue(2) },
      { status: null, issue: issue(3) },
    ];
    expect(board.decideLaunches(items, config, REPO)).toEqual([]);
  });

  it('does not re-launch a card that already carries any agent:* label', () => {
    const items = [
      { status: '▶ Ship', issue: issue(5, ['agent:ship']) },
      { status: '▶ Ship', issue: issue(6, ['agent:frame', 'agent-task']) },
    ];
    expect(board.decideLaunches(items, config, REPO)).toEqual([]);
  });

  it('skips closed issues, draft items and issues from other repositories', () => {
    const items = [
      { status: '▶ Frame', issue: issue(7, [], 'CLOSED') },
      { status: '▶ Frame', issue: null },
      { status: '▶ Frame', issue: issue(8, [], 'OPEN', 'someone/else') },
    ];
    expect(board.decideLaunches(items, config, REPO)).toEqual([]);
  });

  it('compares the repository case-insensitively', () => {
    const items = [
      { status: '▶ Ship', issue: issue(9, [], 'OPEN', 'ch8ri0s/personalflow') },
    ];
    expect(board.decideLaunches(items, config, REPO)).toHaveLength(1);
  });
});

describe('kanban board — columns', () => {
  it('resolves state keys to column names and passes literal names through', () => {
    expect(board.resolveColumn(config, 'running')).toBe('⏳ Running');
    expect(board.resolveColumn(config, '▶ Ship')).toBe('▶ Ship');
  });

  it('lists launch columns before state columns', () => {
    expect(board.requiredColumns(config)).toEqual([
      '▶ Frame',
      '▶ Ship',
      'Inbox',
      '⏳ Running',
      '👀 Review',
    ]);
  });

  it('appends missing options without touching existing ones', () => {
    const existing = [
      { name: 'Inbox', color: 'GREEN', description: 'new cards' },
      { name: '▶ Frame', color: 'PURPLE', description: '' },
    ];
    const { options, missing } = board.mergeStatusOptions(
      existing,
      board.requiredColumns(config)
    );
    expect(missing).toEqual(['▶ Ship', '⏳ Running', '👀 Review']);
    expect(options[0]).toEqual({
      name: 'Inbox',
      color: 'GREEN',
      description: 'new cards',
    });
    expect(options[1].color).toBe('PURPLE');
    expect(options.find((o) => o.name === '▶ Ship')?.color).toBe('BLUE');
    expect(options.find((o) => o.name === '⏳ Running')?.color).toBe('GRAY');
  });
});

describe('kanban board — item normalisation and args', () => {
  it('normalises a GraphQL item node into the decision shape', () => {
    const node = {
      id: 'PVTI_1',
      fieldValueByName: { name: '▶ Frame' },
      content: {
        id: 'I_kw',
        number: 42,
        state: 'OPEN',
        repository: { nameWithOwner: REPO },
        labels: { nodes: [{ name: 'agent-task' }] },
      },
    };
    expect(board.normaliseItem(node)).toEqual({
      itemId: 'PVTI_1',
      status: '▶ Frame',
      issue: {
        id: 'I_kw',
        number: 42,
        state: 'OPEN',
        repo: REPO,
        labels: ['agent-task'],
      },
    });
  });

  it('treats draft issues and pull requests as non-issues', () => {
    expect(
      board.normaliseItem({ id: 'PVTI_2', fieldValueByName: null, content: {} })
        .issue
    ).toBeNull();
    expect(
      board.normaliseItem({
        id: 'PVTI_3',
        fieldValueByName: null,
        content: null,
      }).status
    ).toBeNull();
  });

  it('parses a command, positional args and boolean flags', () => {
    expect(board.parseArgs(['status', '12', 'review', '--dry-run'])).toEqual({
      command: 'status',
      args: ['12', 'review'],
      flags: { 'dry-run': true },
    });
  });
});

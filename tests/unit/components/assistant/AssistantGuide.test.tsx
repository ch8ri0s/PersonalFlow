// SPDX-License-Identifier: EUPL-1.2
/**
 * The Connect an assistant guide (Story 92.4): the title takes focus on open,
 * the rows come from `kg:settings:listAssistants` and the grants from
 * `kg:privacy:listAgentHostGrants`, the footer (Back) sits outside the list,
 * and failures degrade (list failure → Other only; grant failure → no
 * Connected). The IPC bridge is mocked; the platform is `window.electron`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  render,
  screen,
  within,
  waitFor,
  fireEvent,
} from '@testing-library/react';
import { AssistantGuide } from '../../../../src/renderer/src/components/assistant/AssistantGuide';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;
const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;

const darwinRows = [
  {
    host_id: 'claude-desktop',
    label_host_id: 'claude-desktop',
    verification: 'verified',
    registration: 'self',
    entry_present: null,
  },
  {
    host_id: 'codex-cli',
    label_host_id: 'chatgpt-desktop',
    verification: 'verified',
    registration: 'self',
    entry_present: null,
  },
];

function grant(host_id: string, state: string) {
  return {
    host_id,
    state,
    display_name: null,
    tool_modes: [],
    merge_mode: 'propose',
    redacted_fields: [],
    summaries_only: false,
  };
}

interface IpcOptions {
  rows?: unknown;
  grants?: unknown;
}

function mockIpc({
  rows = { success: true, data: darwinRows },
  grants = { success: true, data: [] },
}: IpcOptions = {}) {
  mockInvoke.mockImplementation(async (channel: string) => {
    if (channel === 'kg:settings:listAssistants') return rows;
    if (channel === 'kg:privacy:listAgentHostGrants') return grants;
    return { success: true, data: null };
  });
}

const originalElectron = window.electron;

function setPlatform(platform: string) {
  Object.defineProperty(window, 'electron', {
    value: { platform },
    configurable: true,
    writable: true,
  });
}

async function renderGuide() {
  const onBack = vi.fn();
  const onPick = vi.fn();
  render(<AssistantGuide onBack={onBack} onPick={onPick} />);
  await screen.findByRole('list');
  return { onBack, onPick };
}

describe('AssistantGuide', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    setPlatform('darwin');
  });

  afterEach(() => {
    Object.defineProperty(window, 'electron', {
      value: originalElectron,
      configurable: true,
      writable: true,
    });
  });

  it('focuses its h2 title on open and names the list by it', async () => {
    mockIpc();
    await renderGuide();
    const title = screen.getByRole('heading', { level: 2, name: copy.title });
    expect(title).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(title);
    expect(screen.getByRole('list', { name: copy.title })).toBeTruthy();
    expect(screen.getByText(copy.lede)).toBeTruthy();
  });

  it('lists the table rows for this platform, then Other last', async () => {
    mockIpc();
    await renderGuide();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Claude Desktop'),
      expect.stringContaining('ChatGPT'),
      expect.stringContaining(copy.other),
    ]);
    expect(
      within(items[1]).getByText(copy.needs.chatgptDesktop.mac)
    ).toBeTruthy();
    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:listAssistants', {});
  });

  it('puts the footer and its Back button outside the list, after it', async () => {
    mockIpc();
    const { onBack } = await renderGuide();
    const list = screen.getByRole('list');
    const footer = screen.getByTestId('assistant-guide-footer');
    expect(list.contains(footer)).toBe(false);
    expect(
      list.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(footer).toHaveClass('sticky', 'bottom-0', 'border-t');

    fireEvent.click(within(footer).getByRole('button', { name: copy.back }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('an enabled codex-cli grant shows the ChatGPT desktop app as Connected', async () => {
    mockIpc({
      grants: { success: true, data: [grant('codex-cli', 'enabled')] },
    });
    await renderGuide();
    const items = screen.getAllByRole('listitem');
    await waitFor(() =>
      expect(within(items[1]).getByText(copy.statuses.connected)).toBeTruthy()
    );
  });

  it('waits for the grants: no list while they load, then Connected routed to result', async () => {
    let resolveGrants: (value: unknown) => void = () => {};
    const pendingGrants = new Promise((resolve) => {
      resolveGrants = resolve;
    });
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:listAssistants') {
        return { success: true, data: darwinRows };
      }
      if (channel === 'kg:privacy:listAgentHostGrants') return pendingGrants;
      return { success: true, data: null };
    });
    const onPick = vi.fn();
    render(<AssistantGuide onBack={vi.fn()} onPick={onPick} />);

    // The rows have resolved; the grants have not.
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith('kg:settings:listAssistants', {})
    );
    await act(async () => {});
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(copy.statuses.supported)).toBeNull();

    await act(async () => {
      resolveGrants({ success: true, data: [grant('codex-cli', 'enabled')] });
    });
    const items = within(await screen.findByRole('list')).getAllByRole(
      'listitem'
    );
    expect(within(items[1]).getByText(copy.statuses.connected)).toBeTruthy();

    fireEvent.click(within(items[1]).getAllByRole('button')[0]);
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'codex-cli', route: 'result' })
    );
  });

  it('a grant read failure shows no Connected; the table rows still render', async () => {
    mockIpc({ grants: { success: false, error: 'boom' } });
    await renderGuide();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText(copy.statuses.connected)).toBeNull();
  });

  it('a list failure leaves only Other and the cannot-connect line', async () => {
    mockIpc({ rows: { success: false, error: 'boom' } });
    await renderGuide();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(copy.other);
    expect(screen.getByText(copy.cannotConnect)).toBeTruthy();
  });

  it('Linux: only Other', async () => {
    setPlatform('linux');
    mockIpc({ rows: { success: true, data: [] } });
    await renderGuide();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('a pick hands the entry to the caller', async () => {
    mockIpc();
    const { onPick } = await renderGuide();
    fireEvent.click(screen.getByRole('button', { name: 'Claude Desktop' }));
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'claude-desktop', route: 'confirm' })
    );
  });
});

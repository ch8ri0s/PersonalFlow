// SPDX-License-Identifier: EUPL-1.2
/**
 * "Open at login" row (Settings → General): shown only where the OS supports
 * it, and always showing what the OS answered. Copy comes from the shipped
 * en locale.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OpenAtLoginRow } from '../../../../../../src/renderer/src/components/settings/panels/OpenAtLoginRow';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const copy = en.settings.openAtLogin;
const testId = (suffix: string) => `general-${suffix}`;

type State = {
  supported: boolean;
  enabled: boolean;
  requires_approval: boolean;
};

const OFF: State = {
  supported: true,
  enabled: false,
  requires_approval: false,
};
const ON: State = { supported: true, enabled: true, requires_approval: false };

/** Serves `get`; `set` answers with `afterSet` (or fails). */
function serve(initial: State, afterSet?: State | 'fail') {
  mockInvoke.mockImplementation(async (channel: string) => {
    if (channel === 'kg:settings:getOpenAtLogin') {
      return { success: true, data: initial };
    }
    if (channel === 'kg:settings:setOpenAtLogin') {
      if (afterSet === 'fail') {
        return { success: false, error: 'refused', code: 'NOT_SUPPORTED' };
      }
      return { success: true, data: afterSet };
    }
    return { success: true, data: null };
  });
}

async function findSwitch() {
  return screen.findByRole('switch', { name: copy.label });
}

beforeEach(() => {
  mockInvoke.mockReset();
});

describe('OpenAtLoginRow', () => {
  it('renders nothing where the OS has no login item for the app', async () => {
    serve({ supported: false, enabled: false, requires_approval: false });
    render(<OpenAtLoginRow testId={testId} />);

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith('kg:settings:getOpenAtLogin', {})
    );
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText(copy.label)).toBeNull();
  });

  it('renders nothing when the state cannot be read', async () => {
    mockInvoke.mockRejectedValue(new Error('ipc down'));
    render(<OpenAtLoginRow testId={testId} />);

    await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('shows the OS state with its description', async () => {
    serve(ON);
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(copy.description)).toBeInTheDocument();
    expect(screen.queryByText(copy.requiresApproval)).toBeNull();
  });

  it('turning it on asks main, then shows the OS answer', async () => {
    serve(OFF, ON);
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:setOpenAtLogin', {
      enabled: true,
    });
    expect(screen.queryByText(copy.updateFailed)).toBeNull();
  });

  it('an OS that refused: the switch stays off and the row says so', async () => {
    serve(OFF, OFF);
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    fireEvent.click(toggle);

    expect(await screen.findByText(copy.updateFailed)).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('a failed call says so and keeps the last known state', async () => {
    serve(ON, 'fail');
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    fireEvent.click(toggle);

    expect(await screen.findByText(copy.updateFailed)).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('a call that throws says so too', async () => {
    serve(OFF);
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:settings:getOpenAtLogin') {
        return { success: true, data: OFF };
      }
      throw new Error('ipc down');
    });
    render(<OpenAtLoginRow testId={testId} />);

    fireEvent.click(await findSwitch());

    expect(await screen.findByText(copy.updateFailed)).toBeInTheDocument();
  });

  it('macOS waiting for approval: the switch is on and the note describes it', async () => {
    serve({ supported: true, enabled: true, requires_approval: true });
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    const note = screen.getByText(copy.requiresApproval);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle.getAttribute('aria-describedby')?.split(' ')).toContain(
      note.id
    );
  });

  it('ignores a second change while the first is in flight', async () => {
    let finish: (value: unknown) => void = () => {};
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'kg:settings:getOpenAtLogin') {
        return Promise.resolve({ success: true, data: OFF });
      }
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    render(<OpenAtLoginRow testId={testId} />);

    const toggle = await findSwitch();
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeDisabled());
    fireEvent.click(toggle);
    finish({ success: true, data: ON });

    await waitFor(() => expect(toggle).not.toBeDisabled());
    const sets = mockInvoke.mock.calls.filter(
      ([channel]) => channel === 'kg:settings:setOpenAtLogin'
    );
    expect(sets).toHaveLength(1);
  });
});

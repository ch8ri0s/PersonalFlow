// SPDX-License-Identifier: EUPL-1.2
/**
 * Skills link and read-only skill view (Story 92.2).
 *
 * Copy is read from the SHIPPED en and fr locales, and the text shown is the
 * committed SKILL.md served by the real handler shape, so the test fails when
 * the product drifts rather than when a copy of itself does.
 */
import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import i18n from 'i18next';
import {
  AgentSkillDialog,
  AgentSkillLink,
} from '../../../../../../src/renderer/src/components/settings/panels/AgentSkillView';
import { SKILL_MD } from '../../../../../../src/mcp/skill/skillContent';
import en from '../../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../../src/renderer/src/i18n/locales/fr.json';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
const enSkill = en.settings.integrations.mcp.skill;
const frSkill = fr.settings.integrations.mcp.skill;

function serveSkill() {
  mockInvoke.mockImplementation(async (channel: string) => {
    if (channel === 'kg:settings:getAgentSkill') {
      return {
        success: true,
        data: { skill_md: SKILL_MD, skill_name: 'use-personalflow' },
      };
    }
    return { success: true, data: null };
  });
}

async function openFromLink() {
  render(<AgentSkillLink />);
  const link = screen.getByRole('button', { name: enSkill.link });
  act(() => link.focus());
  fireEvent.click(link);
  await screen.findByRole('dialog');
  return link;
}

beforeEach(() => {
  mockInvoke.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AgentSkillLink', () => {
  it('is a button announcing a dialog, with a hidden icon', () => {
    render(<AgentSkillLink />);
    const link = screen.getByRole('button', { name: enSkill.link });

    expect(link).toHaveAttribute('aria-haspopup', 'dialog');
    expect(link.className).toContain('min-h-[24px]');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('AgentSkillDialog', () => {
  it('shows the rendered SKILL.md in a focusable, labelled region', async () => {
    serveSkill();
    await openFromLink();

    const text = await screen.findByTestId('agent-skill-text');
    expect(text.textContent).toBe(SKILL_MD);
    expect(text).toHaveAttribute('tabindex', '0');
    expect(text).toHaveAttribute(
      'aria-label',
      enSkill.textLabel.replace('{{name}}', 'use-personalflow')
    );
    expect(mockInvoke.mock.calls[0][0]).toBe('kg:settings:getAgentSkill');
  });

  it('has a title and a description', async () => {
    serveSkill();
    await openFromLink();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName(enSkill.title);
    expect(dialog).toHaveAccessibleDescription(enSkill.description);
  });

  it('shows the loading line until the skill arrives', async () => {
    let resolve: (value: unknown) => void = () => {};
    mockInvoke.mockImplementation(
      () => new Promise((r) => (resolve = r as (value: unknown) => void))
    );
    await openFromLink();

    expect(screen.getByTestId('agent-skill-loading')).toHaveTextContent(
      enSkill.loading
    );
    await act(async () =>
      resolve({
        success: true,
        data: { skill_md: '# skill', skill_name: 'use-personalflow' },
      })
    );
    expect(screen.queryByTestId('agent-skill-loading')).toBeNull();
    expect(screen.getByTestId('agent-skill-text')).toHaveTextContent('# skill');
  });

  it('shows an error line, not a crash, when the call fails', async () => {
    mockInvoke.mockResolvedValue({
      success: false,
      error: 'boom',
      code: 'INTERNAL',
    });
    await openFromLink();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      enSkill.loadFailed
    );
    expect(screen.queryByTestId('agent-skill-text')).toBeNull();
    expect(screen.getByTestId('agent-skill-copy')).toBeDisabled();
  });

  it('shows the error line when the call rejects', async () => {
    mockInvoke.mockRejectedValue(new Error('ipc down'));
    await openFromLink();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      enSkill.loadFailed
    );
  });

  it('copies the text and says "Copied" for two seconds', async () => {
    serveSkill();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await openFromLink();
    await screen.findByTestId('agent-skill-text');
    vi.useFakeTimers();

    const copy = screen.getByRole('button', { name: enSkill.copyLabel });
    await act(async () => {
      fireEvent.click(copy);
    });

    expect(writeText).toHaveBeenCalledWith(SKILL_MD);
    expect(copy).toHaveTextContent(enSkill.copied);
    const live = document.querySelector('[aria-live="polite"]');
    expect(live).toHaveTextContent(enSkill.copied);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(copy).toHaveTextContent(enSkill.copy);
    expect(live?.textContent).toBe('');
  });

  it('does not say "Copied" when the clipboard refuses', async () => {
    serveSkill();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.assign(navigator, { clipboard: { writeText } });
    await openFromLink();
    await screen.findByTestId('agent-skill-text');

    const copy = screen.getByRole('button', { name: enSkill.copyLabel });
    await act(async () => {
      fireEvent.click(copy);
    });

    expect(writeText).toHaveBeenCalledWith(SKILL_MD);
    expect(copy).toHaveTextContent(enSkill.copy);
    expect(copy).not.toHaveTextContent(enSkill.copied);
    const live = document.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe('');
  });

  it('closes on Escape and gives focus back to the link', async () => {
    serveSkill();
    const link = await openFromLink();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('fetches nothing while closed', () => {
    render(<AgentSkillDialog open={false} onOpenChange={vi.fn()} />);

    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('locales', () => {
  it('ships every skill string in en and fr, none empty', () => {
    expect(Object.keys(frSkill).sort()).toEqual(Object.keys(enSkill).sort());
    for (const value of [...Object.values(enSkill), ...Object.values(frSkill)])
      expect(value.trim()).not.toBe('');
    expect(frSkill.textLabel).toContain('{{name}}');
  });

  it('renders the view in French from the shipped fr locale', async () => {
    serveSkill();
    i18n.addResourceBundle(
      'fr',
      'translation',
      { settings: { integrations: { mcp: { skill: frSkill } } } },
      true,
      true
    );
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    try {
      render(<AgentSkillLink />);
      fireEvent.click(screen.getByRole('button', { name: frSkill.link }));

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveAccessibleName(frSkill.title);
      expect(dialog).toHaveAccessibleDescription(frSkill.description);
      expect(
        await screen.findByRole('button', { name: frSkill.copyLabel })
      ).toBeInTheDocument();
    } finally {
      await act(async () => {
        await i18n.changeLanguage('en');
      });
    }
  });
});

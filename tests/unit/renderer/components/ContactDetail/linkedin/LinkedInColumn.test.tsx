// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.5 — the LinkedIn column and its owner (`useLinkedInColumn`):
 * open / close and focus, `Esc`, the `enhancementSidebarOpen` flag, session
 * memory, the AI chat panel exclusion below 1400px, the width tokens and the
 * `--linkedin-column-inset` publication. The column body is stubbed; it has
 * its own suite (`LinkedInColumnContent.test.tsx`).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from '@testing-library/react';

vi.mock(
  '../../../../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumnContent',
  () => ({
    LinkedInColumnContent: (props: {
      contactId: string;
      isOnline: boolean;
      isActive?: boolean;
      contactLinkedInUrl?: string | null;
      onUrlSaved?: (url: string) => void;
      onContactRefreshed?: () => void;
    }) => (
      <div
        data-testid="column-body-stub"
        data-contact-id={props.contactId}
        data-online={String(props.isOnline)}
        data-active={String(props.isActive)}
        data-linkedin-url={props.contactLinkedInUrl ?? ''}
      >
        {/* A field that handles Esc itself (defaultPrevented). */}
        <input
          data-testid="column-field"
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.preventDefault();
          }}
        />
        <button type="button" data-testid="column-control">
          control
        </button>
        <button
          type="button"
          data-testid="stub-url-saved"
          onClick={() => props.onUrlSaved?.('https://www.linkedin.com/in/x')}
        >
          saved
        </button>
        <button
          type="button"
          data-testid="stub-refreshed"
          onClick={() => props.onContactRefreshed?.()}
        >
          refreshed
        </button>
      </div>
    ),
  })
);

const network = vi.hoisted(() => ({
  isOnline: true,
  isLoading: false,
  options: [] as unknown[],
}));
vi.mock('../../../../../../src/renderer/src/hooks/useNetworkStatus', () => ({
  useNetworkStatus: (options: unknown) => {
    network.options.push(options);
    return { isOnline: network.isOnline, isLoading: network.isLoading };
  },
}));

import { LinkedInColumn } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumn';
import { useLinkedInColumn } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/useLinkedInColumn';
import {
  isLinkedInColumnRemembered,
  rememberLinkedInColumn,
} from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/linkedInColumnSession';
import { useUIStore } from '../../../../../../src/renderer/src/stores/uiStore';
import { TooltipProvider } from '../../../../../../src/renderer/src/ui/Tooltip';

// ── The viewport: `navRailSlice`'s `viewportCompact` (Story 87.6), which
// the shell's resize listener drives; here `viewportResized` directly.
// Reduced motion (matchMedia) defaults on, so a close unmounts at once; the
// animated close has its own tests.
const media = {
  wide: false,
  reducedMotion: true,
  listeners: new Set<() => void>(),
};
const setWide = (wide: boolean) => {
  media.wide = wide;
  useUIStore.getState().viewportResized(wide ? 1440 : 1200);
};

// ── ResizeObserver: record instances so tests can fire them ─────────────
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed = new Set<Element>();
  constructor(readonly callback: () => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.observed.add(target);
  }
  unobserve(target: Element) {
    this.observed.delete(target);
  }
  disconnect() {
    this.observed.clear();
  }
}

let columnLeft = 1060;
const WINDOW_WIDTH = 1440;

const originalMatchMedia = globalThis.window.matchMedia;
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalInnerWidth = Object.getOwnPropertyDescriptor(
  globalThis.window,
  'innerWidth'
);
const originalResizeObserver = (globalThis as any).ResizeObserver;

beforeEach(() => {
  media.wide = false;
  media.reducedMotion = true;
  media.listeners.clear();
  globalThis.window.matchMedia = vi.fn().mockImplementation((query) => ({
    get matches() {
      return query.includes('reduced-motion')
        ? media.reducedMotion
        : media.wide;
    },
    addEventListener: (_: string, cb: () => void) => media.listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) =>
      media.listeners.delete(cb),
  })) as unknown as typeof window.matchMedia;
  FakeResizeObserver.instances = [];
  (globalThis as any).ResizeObserver = FakeResizeObserver;
  Object.defineProperty(globalThis.window, 'innerWidth', {
    configurable: true,
    value: WINDOW_WIDTH,
  });
  columnLeft = 1060;
  HTMLElement.prototype.getBoundingClientRect = function () {
    const isColumn = this.getAttribute('data-testid') === 'linkedin-column';
    const left = isColumn ? columnLeft : 0;
    return {
      left,
      x: left,
      top: 0,
      y: 0,
      width: 100,
      height: 100,
      right: left + 100,
      bottom: 100,
      toJSON: () => ({}),
    } as DOMRect;
  };
  useUIStore.getState().viewportResized(1200);
  rememberLinkedInColumn(false);
  network.isOnline = true;
  network.isLoading = false;
  network.options = [];
  useUIStore.setState({
    aiAssistantOpen: false,
    enhancementSidebarOpen: false,
  });
  document.documentElement.style.removeProperty('--linkedin-column-inset');
});

afterEach(() => {
  rememberLinkedInColumn(false);
  globalThis.window.matchMedia = originalMatchMedia;
  HTMLElement.prototype.getBoundingClientRect = originalRect;
  if (originalInnerWidth) {
    Object.defineProperty(globalThis.window, 'innerWidth', originalInnerWidth);
  }
  (globalThis as any).ResizeObserver = originalResizeObserver;
  vi.useRealTimers();
});

const inset = () =>
  document.documentElement.style.getPropertyValue('--linkedin-column-inset');

const Harness: React.FC<{
  contactId?: string;
  contactLinkedInUrl?: string | null;
  onUrlSaved?: (url: string) => void;
  onContactRefreshed?: () => void;
}> = ({
  contactId = 'c-1',
  contactLinkedInUrl = null,
  onUrlSaved = vi.fn(),
  onContactRefreshed = vi.fn(),
}) => {
  const column = useLinkedInColumn();
  return (
    <TooltipProvider>
      <button
        type="button"
        ref={column.enrichButtonRef}
        onClick={column.toggle}
        aria-expanded={column.isOpen}
        data-testid="enrich"
      >
        Enrich
      </button>
      <button type="button" data-testid="outside">
        outside
      </button>
      {column.isMounted && (
        <LinkedInColumn
          column={column}
          contactId={contactId}
          contactLinkedInUrl={contactLinkedInUrl}
          onUrlSaved={onUrlSaved}
          onContactRefreshed={onContactRefreshed}
        />
      )}
    </TooltipProvider>
  );
};

const openByEnrich = async () => {
  fireEvent.click(screen.getByTestId('enrich'));
  await screen.findByTestId('linkedin-column');
};

describe('LinkedInColumn — open and close', () => {
  it('opens on Enrich: mounted landmark, focus on the heading, flag true, inset > 0', async () => {
    render(<Harness />);
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    await openByEnrich();

    const column = screen.getByTestId('linkedin-column');
    expect(column.tagName).toBe('ASIDE');
    expect(column).toHaveAttribute('id', 'linkedin-column');
    const heading = screen.getByRole('heading', { name: 'LinkedIn' });
    expect(column).toHaveAttribute('aria-labelledby', heading.id);
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('complementary', { name: 'LinkedIn' })).toBe(
      column
    );
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);
    expect(inset()).toBe('380px');
    expect(screen.getByTestId('enrich')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('names the icon-only close button', async () => {
    render(<Harness />);
    await openByEnrich();
    expect(screen.getByTestId('linkedin-column-close')).toHaveAccessibleName(
      'Close LinkedIn column'
    );
  });

  it.each([
    [
      'the close button',
      () => fireEvent.click(screen.getByTestId('linkedin-column-close')),
    ],
    ['Enrich', () => fireEvent.click(screen.getByTestId('enrich'))],
    [
      'Esc inside the column',
      () =>
        fireEvent.keyDown(screen.getByTestId('column-control'), {
          key: 'Escape',
        }),
    ],
  ])(
    'closes with %s: focus to Enrich, flag false, inset 0px',
    async (_n, act_) => {
      render(<Harness />);
      await openByEnrich();
      screen.getByTestId('column-control').focus();

      act(() => act_());

      expect(screen.queryByTestId('linkedin-column')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByTestId('enrich'))
      );
      expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
      expect(inset()).toBe('0px');
      expect(isLinkedInColumnRemembered()).toBe(false);
    }
  );

  it('ignores Esc a field inside the column already handled (defaultPrevented)', async () => {
    render(<Harness />);
    await openByEnrich();
    fireEvent.keyDown(screen.getByTestId('column-field'), { key: 'Escape' });
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
  });

  it('ignores an auto-repeating Esc inside the column (Story 87.12)', async () => {
    render(<Harness />);
    await openByEnrich();
    fireEvent.keyDown(screen.getByTestId('column-control'), {
      key: 'Escape',
      repeat: true,
    });
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('column-control'), { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('linkedin-column')).not.toBeInTheDocument()
    );
  });

  it('ignores Esc outside the column', async () => {
    render(<Harness />);
    await openByEnrich();
    fireEvent.keyDown(screen.getByTestId('outside'), { key: 'Escape' });
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
  });

  it('ignores other keys inside the column', async () => {
    render(<Harness />);
    await openByEnrich();
    fireEvent.keyDown(screen.getByTestId('column-control'), { key: 'Enter' });
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
  });

  it('writes the flag false when the page unmounts while open', async () => {
    const { unmount } = render(<Harness />);
    await openByEnrich();
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);
    unmount();
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
    expect(inset()).toBe('0px');
  });

  it('asks the network hook not to toast on reconnect, and passes offline down', async () => {
    network.isOnline = false;
    render(<Harness />);
    await openByEnrich();
    expect(network.options).toContainEqual({ notifyOnReconnect: false });
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-online',
      'false'
    );
    // Enrich stays enabled offline.
    expect(screen.getByTestId('enrich')).toBeEnabled();
  });
});

describe('LinkedInColumn — width and inset', () => {
  it('is 380px (token) at 1400px and wider, 350px below', async () => {
    setWide(true);
    const { unmount } = render(<Harness />);
    await openByEnrich();
    await waitFor(() =>
      expect(screen.getByTestId('linkedin-column').className).toContain(
        'w-shell-linkedin-column-width'
      )
    );
    expect(screen.getByTestId('linkedin-column').className).not.toContain(
      'compact'
    );
    unmount();

    rememberLinkedInColumn(false);
    setWide(false);
    render(<Harness />);
    await openByEnrich();
    await waitFor(() =>
      expect(screen.getByTestId('linkedin-column').className).toContain(
        'w-shell-linkedin-column-width-compact'
      )
    );
  });

  it('animates the width from 0 on a user open, and only the width', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('enrich'));
    const column = screen.getByTestId('linkedin-column');
    expect(column.className).toContain('w-0');
    expect(column.className).toContain('transition-[width]');
    expect(column.className).toContain('motion-reduce:transition-none');
    await waitFor(() => expect(column.className).not.toContain('w-0'));
  });

  it('publishes the inset at 380px, 350px and 0px when closed', async () => {
    render(<Harness />);
    columnLeft = WINDOW_WIDTH - 380;
    await openByEnrich();
    expect(inset()).toBe('380px');

    // Narrowing to the compact width: the column's observer re-publishes.
    columnLeft = WINDOW_WIDTH - 350;
    const column = screen.getByTestId('linkedin-column');
    const observer = FakeResizeObserver.instances.find((o) =>
      o.observed.has(column)
    );
    act(() => observer!.callback());
    expect(inset()).toBe('350px');

    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    expect(inset()).toBe('0px');
  });

  it('also observes <main id="shell-main"> (the column moves when the chat panel opens)', async () => {
    const main = document.createElement('main');
    main.id = 'shell-main';
    document.body.appendChild(main);
    try {
      render(<Harness />);
      await openByEnrich();
      const column = screen.getByTestId('linkedin-column');
      const observer = FakeResizeObserver.instances.find((o) =>
        o.observed.has(column)
      );
      expect(observer!.observed.has(main)).toBe(true);
      columnLeft = 700;
      act(() => observer!.callback());
      expect(inset()).toBe(`${WINDOW_WIDTH - 700}px`);
    } finally {
      main.remove();
    }
  });
});

describe('LinkedInColumn — session memory', () => {
  it('reopens on the next contact without moving focus, and a close ends it', async () => {
    const first = render(<Harness contactId="c-1" />);
    await openByEnrich();
    expect(isLinkedInColumnRemembered()).toBe(true);
    first.unmount();

    const second = render(<Harness contactId="c-2" />);
    const outside = screen.getByTestId('outside');
    outside.focus();
    const column = screen.getByTestId('linkedin-column');
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-contact-id',
      'c-2'
    );
    // Not animated, and focus did not move.
    expect(column.className).not.toContain('w-0');
    await act(async () => {});
    expect(document.activeElement).toBe(outside);
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);

    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    second.unmount();
    render(<Harness contactId="c-3" />);
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
  });

  it('does not reopen below 1400px while the chat panel is open, and the memory ends', () => {
    rememberLinkedInColumn(true);
    useUIStore.setState({ aiAssistantOpen: true });
    const { unmount } = render(<Harness />);
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    expect(isLinkedInColumnRemembered()).toBe(false);
    expect(useUIStore.getState().aiAssistantOpen).toBe(true);
    unmount();

    useUIStore.setState({ aiAssistantOpen: false });
    render(<Harness />);
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
  });

  it('reopens at 1400px and wider even with the chat panel open', () => {
    setWide(true);
    rememberLinkedInColumn(true);
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
  });
});

describe('LinkedInColumn — AI chat panel exclusion', () => {
  it('below 1400px, opening the column closes the chat panel; focus goes to the heading', async () => {
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    await openByEnrich();
    expect(useUIStore.getState().aiAssistantOpen).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'LinkedIn' })
      )
    );
  });

  it('below 1400px, opening the chat panel closes the column; focus is not sent to Enrich', async () => {
    render(<Harness />);
    await openByEnrich();
    const outside = screen.getByTestId('outside');
    outside.focus(); // stands in for the chat panel taking focus

    act(() => useUIStore.getState().toggleAiAssistant());

    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    expect(useUIStore.getState().aiAssistantOpen).toBe(true);
    expect(document.activeElement).toBe(outside);
    expect(isLinkedInColumnRemembered()).toBe(false);
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
  });

  it('at 1400px and wider both stay open', async () => {
    setWide(true);
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    await openByEnrich();
    expect(useUIStore.getState().aiAssistantOpen).toBe(true);
    act(() => {
      useUIStore.getState().setAiAssistantOpen(false);
      useUIStore.getState().setAiAssistantOpen(true);
    });
    expect(screen.getByTestId('linkedin-column')).toBeInTheDocument();
  });

  it('narrowing below 1400px with both open closes the column; focus to Enrich when it was inside', async () => {
    setWide(true);
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    await openByEnrich();
    screen.getByTestId('column-control').focus();

    act(() => setWide(false));

    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    expect(useUIStore.getState().aiAssistantOpen).toBe(true);
    expect(isLinkedInColumnRemembered()).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('enrich'))
    );
  });

  it('narrowing with focus outside the column leaves focus where it is', async () => {
    setWide(true);
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    await openByEnrich();
    const outside = screen.getByTestId('outside');
    outside.focus();

    act(() => setWide(false));

    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    await act(async () => {});
    expect(document.activeElement).toBe(outside);
  });
});

const afterEachCleanups: Array<() => void> = [];
afterEach(() => {
  afterEachCleanups.splice(0).forEach((cleanup) => cleanup());
});

/** Every announcement key made from now on, in order. */
const recordAnnouncements = (): string[] => {
  const keys: string[] = [];
  const unsubscribe = useUIStore.subscribe((state, previous) => {
    if (state.announcement && state.announcement !== previous.announcement) {
      keys.push(state.announcement.key);
    }
  });
  afterEachCleanups.push(unsubscribe);
  return keys;
};

describe('LinkedInColumn — exclusion announcements (Story 87.8)', () => {
  it('opening the column below 1400px announces closedChatForLinkedIn once', async () => {
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    const keys = recordAnnouncements();
    await openByEnrich();
    expect(keys).toEqual(['shell.closedChatForLinkedIn']);
  });

  it('opening the chat panel below 1400px announces closedLinkedInForChat once', async () => {
    render(<Harness />);
    await openByEnrich();
    const keys = recordAnnouncements();
    act(() => useUIStore.getState().toggleAiAssistant());
    expect(keys).toEqual(['shell.closedLinkedInForChat']);
  });

  it('narrowing below 1400px with both open announces closedLinkedInForChat once', async () => {
    setWide(true);
    useUIStore.setState({ aiAssistantOpen: true });
    render(<Harness />);
    await openByEnrich();
    const keys = recordAnnouncements();
    act(() => setWide(false));
    await act(async () => {});
    expect(keys).toEqual(['shell.closedLinkedInForChat']);
  });

  it('announces nothing at 1400px and wider, on a user close, or for the memory veto', async () => {
    const keys = recordAnnouncements();
    setWide(true);
    useUIStore.setState({ aiAssistantOpen: true });
    const wide = render(<Harness />);
    await openByEnrich();
    act(() => {
      useUIStore.getState().setAiAssistantOpen(false);
      useUIStore.getState().setAiAssistantOpen(true);
    });
    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    wide.unmount();

    setWide(false);
    rememberLinkedInColumn(true);
    render(<Harness />);
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    expect(keys).toEqual([]);
  });
});

const widthEnd = (propertyName: string) => {
  const event = new Event('transitionend', { bubbles: true });
  Object.defineProperty(event, 'propertyName', { value: propertyName });
  return event;
};

describe('LinkedInColumn — animated close', () => {
  beforeEach(() => {
    media.reducedMotion = false;
  });

  it('animates the width to 0, then unmounts; the flag drops at once', async () => {
    render(<Harness />);
    await openByEnrich();
    const column = screen.getByTestId('linkedin-column');
    await waitFor(() => expect(column.className).not.toContain('w-0'));

    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    expect(screen.getByTestId('linkedin-column')).toBe(column);
    expect(column).toHaveAttribute('data-state', 'closing');
    expect(column.className).toContain('w-0');
    expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
    expect(screen.getByTestId('enrich')).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    // The view is taken down while the column shrinks.
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-active',
      'false'
    );

    act(() => {
      column.dispatchEvent(widthEnd('width'));
    });
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    expect(inset()).toBe('0px');
  });

  it('ignores a transitionend for another property, and falls back to a timer', async () => {
    render(<Harness />);
    await openByEnrich();
    const column = screen.getByTestId('linkedin-column');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    act(() => {
      column.dispatchEvent(widthEnd('opacity'));
    });
    expect(screen.getByTestId('linkedin-column')).toBe(column);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
  });

  it('reopening during the close animation keeps the same column', async () => {
    render(<Harness />);
    await openByEnrich();
    const column = screen.getByTestId('linkedin-column');
    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    fireEvent.click(screen.getByTestId('enrich'));
    expect(screen.getByTestId('linkedin-column')).toBe(column);
    expect(column).toHaveAttribute('data-state', 'open');
    await waitFor(() => expect(column.className).not.toContain('w-0'));
  });
});

describe('LinkedInColumn — view activity and forwarding', () => {
  it('keeps the view inactive while the network status is loading', async () => {
    network.isLoading = true;
    render(<Harness />);
    await openByEnrich();
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-active',
      'false'
    );
  });

  it('is active once open and the network status is known', async () => {
    render(<Harness />);
    await openByEnrich();
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-active',
      'true'
    );
  });

  it('forwards the contact LinkedIn URL and both callbacks to the body', async () => {
    const onUrlSaved = vi.fn();
    const onContactRefreshed = vi.fn();
    render(
      <Harness
        contactLinkedInUrl="https://www.linkedin.com/in/jane"
        onUrlSaved={onUrlSaved}
        onContactRefreshed={onContactRefreshed}
      />
    );
    await openByEnrich();
    expect(screen.getByTestId('column-body-stub')).toHaveAttribute(
      'data-linkedin-url',
      'https://www.linkedin.com/in/jane'
    );
    fireEvent.click(screen.getByTestId('stub-url-saved'));
    expect(onUrlSaved).toHaveBeenCalledWith('https://www.linkedin.com/in/x');
    fireEvent.click(screen.getByTestId('stub-refreshed'));
    expect(onContactRefreshed).toHaveBeenCalledTimes(1);
  });
});

describe('LinkedInColumn — pending focus requests', () => {
  it('drops a pending heading focus when an exclusion closes the column first', async () => {
    render(<Harness />);
    // Open and, in the same batch, the chat panel opens: the heading focus
    // is still pending when the exclusion closes the column.
    act(() => {
      fireEvent.click(screen.getByTestId('enrich'));
      useUIStore.getState().setAiAssistantOpen(true);
    });
    expect(screen.queryByTestId('linkedin-column')).toBeNull();
    const outside = screen.getByTestId('outside');
    outside.focus();

    // Narrowing/closing the chat later must not replay the stale request.
    act(() => useUIStore.getState().setAiAssistantOpen(false));
    await act(async () => {});
    expect(document.activeElement).toBe(outside);
    expect(isLinkedInColumnRemembered()).toBe(false);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 91.4 — one sentence per local AI state, a setup link except for
 * `os_unsupported` / `below_memory_floor`, the model named on `ready`.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { LocalAIStatusNotice } from '../../../../../src/renderer/src/components/ai/LocalAIStatusNotice';
import type {
  LocalAIState,
  LocalAIStatus,
} from '../../../../../src/renderer/src/ipc/events/aiEvents';

function makeStatus(
  state: LocalAIState,
  overrides: Partial<LocalAIStatus> = {}
): LocalAIStatus {
  return {
    state,
    model: 'qwen3.5:4b-q4_K_M',
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

const LINK = 'Set up local AI';

const cases: Array<{
  state: LocalAIState;
  sentence: string;
  link: boolean;
  overrides?: Partial<LocalAIStatus>;
}> = [
  {
    state: 'ready',
    sentence: 'Local AI is ready, using qwen3.5:4b-q4_K_M.',
    link: false,
  },
  {
    state: 'os_unsupported',
    sentence: 'Local AI is not available on this operating system.',
    link: false,
  },
  {
    state: 'below_memory_floor',
    sentence: 'Local AI needs more memory than this computer has.',
    link: false,
  },
  {
    state: 'not_installed',
    sentence: 'Local AI needs Ollama, which is not installed yet.',
    link: true,
  },
  {
    state: 'not_running',
    sentence:
      'Local AI is not running: start Ollama to use it (your contacts work without it).',
    link: true,
  },
  {
    state: 'ollama_outdated',
    sentence:
      'Your version of Ollama is too old for local AI and needs an update.',
    link: true,
  },
  {
    state: 'model_missing',
    sentence:
      'Local AI needs the model qwen3.5:4b-q4_K_M, which is not downloaded yet.',
    link: true,
  },
  {
    state: 'other_model_available',
    sentence:
      'Local AI found the model llama3.2:3b instead of the one it expects.',
    link: true,
    overrides: { foundModel: 'llama3.2:3b' },
  },
];

describe('LocalAIStatusNotice (Story 91.4)', () => {
  it.each(cases)(
    '$state: one sentence, link=$link',
    ({ state, sentence, link, overrides }) => {
      render(
        <LocalAIStatusNotice
          status={makeStatus(state, overrides)}
          onOpenSetup={vi.fn()}
        />
      );
      expect(screen.getByRole('status')).toHaveTextContent(sentence);
      if (link) {
        expect(screen.getByRole('button', { name: LINK })).toBeInTheDocument();
      } else {
        expect(screen.queryByRole('button', { name: LINK })).toBeNull();
      }
    }
  );

  it('interpolates the model from the status, not from the catalog', () => {
    render(
      <LocalAIStatusNotice
        status={makeStatus('ready', { model: 'qwen3.5:9b-q4_K_M' })}
        onOpenSetup={vi.fn()}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Local AI is ready, using qwen3.5:9b-q4_K_M.'
    );
  });

  it('calls onOpenSetup from the link', () => {
    const onOpenSetup = vi.fn();
    render(
      <LocalAIStatusNotice
        status={makeStatus('not_running')}
        onOpenSetup={onOpenSetup}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: LINK }));
    expect(onOpenSetup).toHaveBeenCalledTimes(1);
  });

  it('renders an empty polite live region and no link for a null status', () => {
    render(<LocalAIStatusNotice status={null} onOpenSetup={vi.fn()} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

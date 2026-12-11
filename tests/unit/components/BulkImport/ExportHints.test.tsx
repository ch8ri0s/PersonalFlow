// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * ExportHints (Story 90.2, FR-L5): per-source export steps for Outlook,
 * Outlook.com, Google Contacts and iCloud — shown at once when not
 * collapsible (off macOS), behind a collapsed disclosure when collapsible
 * (macOS).
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ExportHints,
  EXPORT_HINT_SOURCES,
} from '../../../../src/renderer/src/components/BulkImport/ExportHints';

const SOURCE_NAMES = ['Outlook', 'Outlook.com', 'Google Contacts', 'iCloud'];

describe('ExportHints', () => {
  describe('not collapsible (off macOS)', () => {
    it('shows the heading, the intro and every source with its steps', () => {
      render(<ExportHints collapsible={false} />);
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'Export your contacts from another app',
        })
      ).toBeInTheDocument();
      expect(screen.getByText(/CSV or vCard file/)).toBeInTheDocument();
      expect(
        screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
      ).toEqual(SOURCE_NAMES);
      for (const source of EXPORT_HINT_SOURCES) {
        const block = screen.getByTestId(`import-export-hints-${source.id}`);
        expect(within(block).getAllByRole('listitem')).toHaveLength(
          source.steps.length
        );
      }
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('names the region by its heading', () => {
      render(<ExportHints collapsible={false} />);
      expect(
        screen.getByRole('region', {
          name: 'Export your contacts from another app',
        })
      ).toBeInTheDocument();
    });

    it('takes a lower heading level inside a titled dialog', () => {
      render(<ExportHints collapsible={false} headingLevel={3} />);
      expect(
        screen.getByRole('heading', {
          level: 3,
          name: 'Export your contacts from another app',
        })
      ).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(4);
    });
  });

  describe('collapsible (macOS)', () => {
    it('shows only a collapsed "Exporting from another app" trigger', () => {
      render(<ExportHints collapsible />);
      const toggle = screen.getByRole('button', {
        name: 'Exporting from another app',
      });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Outlook.com')).not.toBeInTheDocument();
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
      // No reference to a panel that is not mounted.
      expect(toggle).not.toHaveAttribute('aria-controls');
    });

    it('reveals the steps when opened and hides them again', async () => {
      const user = userEvent.setup();
      render(<ExportHints collapsible />);
      const toggle = screen.getByRole('button', {
        name: 'Exporting from another app',
      });

      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const panelId = toggle.getAttribute('aria-controls');
      expect(panelId).toBeTruthy();
      const panel = document.getElementById(panelId!);
      expect(panel).not.toBeNull();
      expect(
        within(panel!)
          .getAllByRole('heading', { level: 3 })
          .map((h) => h.textContent)
      ).toEqual(SOURCE_NAMES);

      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    });

    it('opens from the keyboard', async () => {
      const user = userEvent.setup();
      render(<ExportHints collapsible />);
      await user.tab();
      const toggle = screen.getByRole('button', {
        name: 'Exporting from another app',
      });
      expect(toggle).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });

    it('marks the chevron decorative', () => {
      render(<ExportHints collapsible />);
      const toggle = screen.getByRole('button');
      expect(toggle.querySelector('svg')).toHaveAttribute(
        'aria-hidden',
        'true'
      );
    });
  });
});

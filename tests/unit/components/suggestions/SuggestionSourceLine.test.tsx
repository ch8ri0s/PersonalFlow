/**
 * Story 77.1 — the source line on a suggestion card: host and origin labels,
 * the reserved `legacy-unnamed` host, an `agent:` source with no host, and
 * the French rendering from the real locale file.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { SuggestionSourceLine } from '../../../../src/renderer/src/components/suggestions/SuggestionSourceLine';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

const provenance = (origin: string) => ({ provenance: { origin } });

describe('SuggestionSourceLine', () => {
  it('labels the reserved legacy-unnamed host', () => {
    render(
      <SuggestionSourceLine
        sourceContext="agent:legacy-unnamed"
        payload={provenance('host_connector')}
      />
    );
    expect(
      screen.getByText(
        "via an unnamed assistant, from the assistant's connector"
      )
    ).toBeInTheDocument();
  });

  it('keeps the raw source line for an agent: source with no host', () => {
    // `agent:` alone is not an agent source (`isAgentSource` needs a host id).
    render(<SuggestionSourceLine sourceContext="agent:" payload={{}} />);
    expect(screen.getByText('Source: agent:')).toBeInTheDocument();
  });

  it('renders nothing without a source', () => {
    const { container } = render(<SuggestionSourceLine payload={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders in French', async () => {
    const instance = i18next.createInstance();
    await instance.use(initReactI18next).init({
      lng: 'fr',
      resources: { fr: { translation: fr } },
      interpolation: { escapeValue: false },
    });
    const { rerender } = render(
      <I18nextProvider i18n={instance}>
        <SuggestionSourceLine
          sourceContext="agent:claude-code"
          payload={provenance('user_request')}
        />
      </I18nextProvider>
    );
    expect(
      screen.getByText("via Claude Code, depuis une demande de l'utilisateur")
    ).toBeInTheDocument();

    rerender(
      <I18nextProvider i18n={instance}>
        <SuggestionSourceLine sourceContext="mcp-agent" payload={{}} />
      </I18nextProvider>
    );
    expect(
      screen.getByText('via un assistant (avant la mise à jour)')
    ).toBeInTheDocument();
  });
});

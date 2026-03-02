// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import DuplicateContactsPanel from '../DuplicateContactsPanel';
import GmailSuggestionsPanel from '../GmailSuggestionsPanel';
import ContactEnhancementPanel from '../ContactEnhancementPanel';
import ProfileDataPanel from '../ProfileDataPanel';

// Ensure IPC methods used by panels are safely mocked for Storybook
if (typeof window !== 'undefined') {
  const api = (window as any).api || {};
  // Minimal gmail mocks to avoid runtime errors
  if (!api['gmail:getStatus']) {
    api['gmail:getStatus'] = async () => ({
      success: true,
      data: { isConnected: false, userEmail: undefined },
    });
  }
  if (!api['gmail:startOAuth']) {
    api['gmail:startOAuth'] = async () => ({ success: true });
  }
  (window as any).api = api;
}

const meta: Meta = {
  title: 'Panels/Contact Intelligence',
};
export default meta;

// DuplicateContactsPanel
export const Duplicates: StoryObj = {
  render: () => (
    <div className="p-4 bg-[var(--surface-default)]">
      <DuplicateContactsPanel
        duplicates={
          [
            {
              id: 'dup-1',
              name: 'Alex Johnson',
              email: 'alex@example.com',
              company: 'Acme Inc',
              confidence: 88,
              conflictFields: ['email', 'company'],
            },
            {
              id: 'dup-2',
              name: 'Sam Taylor',
              email: 'sam@example.com',
              company: 'Globex',
              confidence: 62,
              conflictFields: ['email'],
            },
          ] as any
        }
        isLoading={false}
        isScanning={false}
        mergeInProgress={null}
        scannedContactsCount={200}
        error={null}
        onLoadDuplicates={async () => {}}
        onPreviewMerge={() => {}}
        onStartMerge={() => {}}
      />
    </div>
  ),
};

// GmailSuggestionsPanel
export const GmailDisconnected: StoryObj = {
  render: () => (
    <div className="p-4 bg-[var(--surface-default)]">
      <GmailSuggestionsPanel
        suggestions={[]}
        isLoading={false}
        loadingMore={false}
        hasMore={false}
        offset={0}
        blacklistedIds={new Set()}
        recentlyRejected={null}
        successMessage={null}
        error={null}
        onLoadSuggestions={async () => {}}
        onLoadMore={async () => {}}
        onContactClick={() => {}}
        onAddContact={() => {}}
        onRejectSuggestion={async () => {}}
        onUndoRejection={() => {}}
        onResetBlacklist={() => {}}
      />
    </div>
  ),
};

export const GmailWithSuggestions: StoryObj = {
  render: () => {
    // Override gmail status to connected for this story
    if (typeof window !== 'undefined') {
      (window as any).api['gmail:getStatus'] = async () => ({
        success: true,
        data: { isConnected: true, userEmail: 'you@example.com' },
      });
    }
    return (
      <div className="p-4 bg-[var(--surface-default)]">
        <GmailSuggestionsPanel
          suggestions={
            [
              {
                id: 's1',
                name: 'Jordan Lee',
                email: 'jordan@example.com',
                source: 'gmail',
                frequency: 5,
                lastContact: new Date().toISOString(),
                additionalData: { company: 'Acme' },
                relevanceScore: 0.78,
              },
              {
                id: 's2',
                name: 'Morgan Yu',
                email: 'morgan@example.com',
                source: 'gmail',
                frequency: 2,
                lastContact: new Date().toISOString(),
                additionalData: { company: 'Globex' },
              },
            ] as any
          }
          isLoading={false}
          loadingMore={false}
          hasMore={false}
          offset={0}
          blacklistedIds={new Set()}
          recentlyRejected={null}
          successMessage={null}
          error={null}
          onLoadSuggestions={async () => {}}
          onLoadMore={async () => {}}
          onContactClick={() => {}}
          onAddContact={() => {}}
          onRejectSuggestion={async () => {}}
          onUndoRejection={() => {}}
          onResetBlacklist={() => {}}
        />
      </div>
    );
  },
};

// ContactEnhancementPanel
export const EnhancementForContact: StoryObj = {
  render: () => (
    <div className="p-4 bg-[var(--surface-default)]">
      <ContactEnhancementPanel
        contact={
          {
            first_name: 'Avery',
            last_name: 'Stone',
            email: 'avery@example.com',
            company: 'Acme',
            job_title: 'PM',
            phone: '+1 555 0100',
          } as any
        }
        loadingProfile={false}
        lastEnhanced={new Date()}
        debugInfo={[
          'Fetched: LinkedIn OK',
          'Gmail headers parsed',
          'Heuristics matched 3 signals',
        ]}
        error={null}
        onLoadContact={async () => {}}
        onEnhanceContact={async () => {}}
        selectedContactId={'contact-1'}
      />
    </div>
  ),
};

// ProfileDataPanel
export const PublicProfileData: StoryObj = {
  render: () => (
    <div className="p-4 bg-[var(--surface-default)]">
      <ProfileDataPanel
        profileData={
          {
            confidence: 86,
            sources: ['linkedin', 'wikipedia'],
            linkedin: {
              name: 'Riley Chen',
              headline: 'Engineering Manager @ Acme',
              company: 'Acme',
              location: 'Paris, FR',
              imageUrl: '',
              summary:
                'Engineering leader with a focus on developer experience and platform reliability.',
              experience: [
                { title: 'EM', company: 'Acme', duration: '2022–Present' },
                {
                  title: 'Senior SWE',
                  company: 'Globex',
                  duration: '2019–2022',
                },
                { title: 'SWE', company: 'Hooli', duration: '2016–2019' },
              ],
              education: [
                { school: 'MIT', degree: 'MEng', field: 'CS' },
                { school: 'MIT', degree: 'BSc', field: 'CS' },
              ],
            },
            wikipedia: {
              name: 'Riley Chen',
              url: 'https://example.com',
              occupation: 'Engineer',
              birthDate: '1990-01-01',
              nationality: 'French',
              knownFor: ['OSS', 'DX'],
            },
          } as any
        }
        loadingProfile={false}
        profileError={null}
        contact={{ id: 'contact-1' } as any}
        onLoadProfile={async () => {}}
      />
    </div>
  ),
};

// SPDX-License-Identifier: EUPL-1.2
/**
 * Where the Tasks UI plugs in (M9): sidebar entry, `/tasks` route, the shell's
 * composer dialog, the Dashboard card and the contact / company Tasks tabs.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet } from 'react-router-dom';
import '@testing-library/jest-dom';

// ── stubs for everything that is not under test ──────────────────────────
vi.mock('../../../../src/renderer/src/components/tasks/RecordTasksTab', () => ({
  RecordTasksTab: ({ recordId }: { recordId: string }) => (
    <div data-testid="record-tasks-stub">{recordId}</div>
  ),
}));
vi.mock('../../../../src/renderer/src/components/tasks/DueTasksCard', () => ({
  DueTasksCard: () => <div data-testid="due-tasks-card-stub" />,
}));
vi.mock(
  '../../../../src/renderer/src/components/tasks/TaskComposerDialog',
  () => ({
    TaskComposerDialog: () => <div data-testid="task-composer-stub" />,
  })
);
vi.mock('../../../../src/renderer/src/pages/Tasks', () => ({
  default: () => <div data-testid="tasks-page-stub" />,
}));

// Contact detail tabs collaborators
vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/tabs/ContactInfoTab',
  () => ({ ContactInfoTab: () => <div /> })
);
vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/tabs/LinkedInTab',
  () => ({ LinkedInTab: () => <div /> })
);
vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/CompanyTab',
  () => ({ CompanyTab: () => <div /> })
);
vi.mock('../../../../src/renderer/src/components/Notes', () => ({
  EntityNotesTab: () => <div />,
}));
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/ProfileGapsPanel',
  () => ({ ProfileGapsPanel: () => <div /> })
);

// Company detail tabs collaborators
vi.mock(
  '../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyInfoTab',
  () => ({ CompanyInfoTab: () => <div /> })
);
vi.mock(
  '../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyContactsTab',
  () => ({ CompanyContactsTab: () => <div /> })
);
vi.mock(
  '../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyNotesTab',
  () => ({ CompanyNotesTab: () => <div /> })
);

// Dashboard collaborators
vi.mock('../../../../src/renderer/src/hooks/domain/useRecentEntities', () => ({
  useRecentEntities: () => ({
    entities: [],
    loading: false,
    error: null,
    totalContacts: 0,
    totalCompanies: 0,
  }),
}));
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useStaleContactsCount',
  () => ({ useStaleContactsCount: () => ({ count: 0, error: null }) })
);
vi.mock('../../../../src/renderer/src/hooks/domain/useGapReviewCount', () => ({
  useGapReviewCount: () => ({ count: 0, error: null }),
}));
vi.mock('../../../../src/renderer/src/services/AnalyticsService', () => ({
  analyticsService: { trackPageView: vi.fn() },
}));

// Shell collaborators
vi.mock('../../../../src/renderer/src/layout/AppShell', () => ({
  AppShell: () => <Outlet />,
}));
vi.mock('../../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({ isCompleted: true, loading: false }),
}));
vi.mock('../../../../src/renderer/src/components/ErrorBoundary', () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock('../../../../src/renderer/src/components/CommandPalette', () => ({
  CommandPalette: () => <div />,
}));
vi.mock('../../../../src/renderer/src/components/FeedbackWidget', () => ({
  default: () => <div />,
}));
vi.mock('../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: () => <div />,
}));
vi.mock('../../../../src/renderer/src/components/CompanyModal', () => ({
  CompanyModal: () => <div />,
}));
vi.mock('../../../../src/renderer/src/components/UpdateNotification', () => ({
  UpdateNotification: () => <div />,
}));

import { buildNavItems } from '../../../../src/renderer/src/components/sidebar/components';
import { AppRoutes } from '../../../../src/renderer/src/layout/AppRoutes';
import { ShellOverlays } from '../../../../src/renderer/src/layout/ShellOverlays';
import { Dashboard } from '../../../../src/renderer/src/pages/Dashboard';
import { ContactDetailTabs } from '../../../../src/renderer/src/components/ContactDetail/ContactDetailTabs';
import { CompanyDetailTabs } from '../../../../src/renderer/src/components/CompanyDetail/CompanyDetailTabs';

describe('sidebar', () => {
  it('lists Tasks among the main views with a /tasks path', () => {
    const items = buildNavItems((key) => key);
    const tasks = items.find((item) => item.path === '/tasks');
    expect(tasks).toMatchObject({ label: 'tasks', section: 'views' });
  });
});

describe('/tasks route', () => {
  it('renders the Tasks page inside the shell', async () => {
    render(
      <MemoryRouter initialEntries={['/tasks']}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('tasks-page-stub')).toBeInTheDocument();
  });
});

describe('shell overlays', () => {
  it('mount the task composer once', async () => {
    render(
      <MemoryRouter>
        <ShellOverlays />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('task-composer-stub')).toBeInTheDocument();
  });
});

describe('Dashboard', () => {
  it('shows the due tasks card', () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
    expect(screen.getByTestId('due-tasks-card-stub')).toBeInTheDocument();
  });
});

describe('contact detail tabs', () => {
  const t = (key: string) => key;
  const renderTabs = (activeTab: string) =>
    render(
      <ContactDetailTabs
        activeTab={activeTab}
        onTabChange={vi.fn()}
        contactId="c1"
        contact={{ id: 'c1' } as never}
        setContact={vi.fn()}
        displayName="Anna"
        company={null}
        employment={null}
        employmentHistory={[]}
        onEdit={vi.fn()}
        onRefresh={vi.fn()}
        notes={[]}
        isLoadingNotes={false}
        isNoteDialogOpen={false}
        onOpenNoteDialog={vi.fn()}
        onCloseNoteDialog={vi.fn()}
        onNoteAdded={vi.fn()}
        onNoteDeleted={vi.fn()}
        onEditNote={vi.fn()}
        profileGapActions={{} as never}
        t={t}
      />
    );

  it('has a Tasks tab', () => {
    renderTabs('information');
    expect(
      screen.getByRole('tab', { name: 'tasks.tab.label' })
    ).toBeInTheDocument();
  });

  it("shows this contact's tasks on the Tasks tab", () => {
    renderTabs('tasks');
    expect(screen.getByTestId('record-tasks-stub')).toHaveTextContent('c1');
  });
});

describe('company detail tabs', () => {
  const renderTabs = (activeTab: string) =>
    render(
      <CompanyDetailTabs
        activeTab={activeTab}
        setActiveTab={vi.fn()}
        company={{ id: 'k1', name: 'Acme' } as never}
        setCompany={vi.fn()}
        contacts={[]}
        currentContacts={[]}
        formerContacts={[]}
        totalCurrent={0}
        totalFormer={0}
        notes={[]}
        isLoadingNotes={false}
        onAddContact={vi.fn()}
        onContactClick={vi.fn()}
        onAddNote={vi.fn()}
        onEditNote={vi.fn()}
        onNoteDeleted={vi.fn()}
      />
    );

  it('has a Tasks tab', () => {
    renderTabs('information');
    expect(screen.getByRole('tab', { name: 'Tasks' })).toBeInTheDocument();
  });

  it("shows this company's tasks on the Tasks tab", () => {
    renderTabs('tasks');
    expect(screen.getByTestId('record-tasks-stub')).toHaveTextContent('k1');
  });
});

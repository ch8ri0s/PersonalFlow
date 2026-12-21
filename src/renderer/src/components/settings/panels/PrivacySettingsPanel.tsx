// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useEffect, useState } from 'react';
import {
  HardDrive,
  BarChart3,
  ClipboardList,
  ChevronRight,
} from 'lucide-react';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import DataStoragePanel from './DataStoragePanel';
import TelemetrySettings from '../privacy/TelemetrySettings';
import AuditLogView from '../privacy/AuditLogView';

interface Section {
  id: string;
  icon: React.ElementType;
  labelKey: string;
  content: React.ReactNode;
}

export interface PrivacySettingsPanelProps {
  'data-testid'?: string;
  /**
   * Section a deep link asked for (Story 69.9). Passed down by the Settings
   * page because this panel is unmounted while another tab is active.
   */
  openSectionRequest?: string;
  /** Audit entry to highlight when the Audit Log opens. */
  highlightedAuditEntryId?: string;
  /** Changes on every request, so repeating one re-opens the section. */
  requestId?: number;
}

const PrivacySettingsPanel: FC<PrivacySettingsPanelProps> = ({
  'data-testid': dataTestId,
  openSectionRequest,
  highlightedAuditEntryId,
  requestId,
}) => {
  const { tSettings } = useTranslation();
  const [openSection, setOpenSection] = useState<string | null>(
    openSectionRequest ?? null
  );

  useEffect(() => {
    if (openSectionRequest) setOpenSection(openSectionRequest);
  }, [openSectionRequest, requestId]);

  const toggle = (id: string) =>
    setOpenSection((prev) => (prev === id ? null : id));

  const sections: Section[] = [
    {
      id: 'data-storage',
      icon: HardDrive,
      labelKey: 'dataStorage',
      content: <DataStoragePanel />,
    },
    {
      id: 'analytics',
      icon: BarChart3,
      labelKey: 'telemetry.title',
      content: <TelemetrySettings />,
    },
    {
      id: 'audit',
      icon: ClipboardList,
      labelKey: 'auditLog.title',
      content: <AuditLogView highlightedEntryId={highlightedAuditEntryId} />,
    },
  ];

  return (
    <div
      className="space-y-2"
      data-testid={dataTestId || 'privacy-settings-panel'}
    >
      {sections.map(({ id, icon: Icon, labelKey, content }) => (
        <Collapsible
          key={id}
          open={openSection === id}
          onOpenChange={() => toggle(id)}
          data-testid={`privacy-section-${id}`}
        >
          <CollapsibleTrigger className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 hover:bg-accent/50 transition-colors">
            <Icon className="h-8 w-8 text-foreground" />
            <span className="font-medium text-foreground">
              {tSettings(labelKey)}
            </span>
            <ChevronRight
              className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${
                openSection === id ? 'rotate-90' : ''
              }`}
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2">{content}</CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
};

export default PrivacySettingsPanel;

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Label } from '../../../ui';

interface SettingsRowProps {
  label: string;
  description: string;
  children: React.ReactNode;
  'data-testid'?: string;
  /** Id for the description, so a control can be `aria-describedby` it. */
  descriptionId?: string;
}

/**
 * Reusable settings row component following Figma design patterns
 * Provides consistent spacing and layout for settings items
 */
export const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  description,
  children,
  'data-testid': dataTestId,
  descriptionId,
}) => {
  return (
    <div className="flex items-center justify-between" data-testid={dataTestId}>
      <div className="space-y-0.5">
        <Label className="text-foreground font-medium">{label}</Label>
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
};

export default SettingsRow;

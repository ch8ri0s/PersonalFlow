import React from 'react';
import { Label } from '../../../ui';

interface SettingsRowProps {
  label: string;
  description: string;
  children: React.ReactNode;
}

/**
 * Reusable settings row component following Figma design patterns
 * Provides consistent spacing and layout for settings items
 */
export const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  description,
  children,
}) => {
  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label className="text-foreground font-medium">{label}</Label>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
};

export default SettingsRow;
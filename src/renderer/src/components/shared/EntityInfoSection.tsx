// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityInfoSection Component
 *
 * Card wrapper with a titled header for grouping entity info fields.
 */

import React from 'react';
import { Card, CardContent, CardHeader } from '../../ui';

export interface EntityInfoSectionProps {
  /** Section title */
  title: string;
  /** Content */
  children: React.ReactNode;
  /** Test ID */
  'data-testid'?: string;
}

export const EntityInfoSection: React.FC<EntityInfoSectionProps> = ({
  title,
  children,
  'data-testid': dataTestId,
}) => {
  return (
    <Card data-testid={dataTestId}>
      <CardHeader>
        <h2 className="text-lg font-semibold">{title}</h2>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
};

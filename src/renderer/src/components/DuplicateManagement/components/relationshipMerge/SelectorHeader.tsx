// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaInfoCircle } from 'react-icons/fa';

export const SelectorHeader: React.FC = () => {
  return (
    <div className="flex items-start gap-3 p-4 rounded-lg border bg-muted/30">
      <FaInfoCircle className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
      <div className="text-sm">
        <p className="font-medium">Relationship Merge Strategy</p>
        <p className="text-muted-foreground mt-1">
          Choose how to handle related records (emails, phones, companies)
          during the merge.
        </p>
      </div>
    </div>
  );
};

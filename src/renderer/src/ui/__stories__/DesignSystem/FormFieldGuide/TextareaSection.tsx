// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { StateLabel, fieldBase } from './shared';

export const TextareaSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Textarea
    </h3>
    <div className="grid grid-cols-2 gap-6">
      <div>
        <StateLabel label="Default" />
        <textarea
          placeholder="Add notes..."
          rows={3}
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
            resize: 'vertical' as const,
          }}
        />
      </div>
      <div>
        <StateLabel label="Filled" />
        <textarea
          defaultValue="Met at the conference in Berlin. Follow up next week."
          rows={3}
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
            resize: 'vertical' as const,
          }}
        />
      </div>
    </div>
  </div>
);

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Bot } from 'lucide-react';

export const LoadingIndicator: React.FC = () => (
  <div className="flex justify-start">
    <div className="flex space-x-2">
      <div className="w-8 h-8 rounded-full flex items-center justify-center bg-muted">
        <Bot className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="bg-background rounded-md px-3 py-2">
        <div className="flex space-x-1">
          <div
            className="w-2 h-2 rounded-full animate-bounce bg-muted-foreground"
            style={{ animationDelay: '0ms' }}
          ></div>
          <div
            className="w-2 h-2 rounded-full animate-bounce bg-muted-foreground"
            style={{ animationDelay: '150ms' }}
          ></div>
          <div
            className="w-2 h-2 rounded-full animate-bounce bg-muted-foreground"
            style={{ animationDelay: '300ms' }}
          ></div>
        </div>
      </div>
    </div>
  </div>
);

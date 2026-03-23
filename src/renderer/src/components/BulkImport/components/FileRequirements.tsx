// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const FileRequirements: React.FC = () => {
  return (
    <div
      data-testid="csv-upload-zone-requirements"
      className="bg-muted rounded-lg p-4"
    >
      <h4 className="text-sm font-medium text-foreground mb-2">
        CSV File Requirements
      </h4>
      <ul className="text-sm text-muted-foreground space-y-1">
        <li>• Must be a valid CSV file (.csv extension)</li>
        <li>• Maximum file size: 50MB</li>
        <li>• Should include a header row with column names</li>
        <li>• Supported delimiters: comma (,), semicolon (;), tab</li>
        <li>• Encoding: UTF-8, UTF-16, ISO-8859-1, Windows-1252</li>
      </ul>
    </div>
  );
};

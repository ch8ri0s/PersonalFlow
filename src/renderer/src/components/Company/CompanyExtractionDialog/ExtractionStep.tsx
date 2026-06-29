// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { Button } from '../../../ui';

interface ExtractionStepProps {
  isExtracting: boolean;
  onExtract: () => void;
}

const ExtractionStep: React.FC<ExtractionStepProps> = ({
  isExtracting,
  onExtract,
}) => (
  <div className="space-y-6">
    <div className="text-center space-y-4">
      <Building2 className="w-16 h-16 mx-auto text-muted-foreground" />
      <div>
        <h3 className="text-lg font-semibold">
          Extract Companies from Contacts
        </h3>
        <p className="text-sm text-muted-foreground mt-2">
          Analyze all contact email addresses to identify and extract company
          information. Duplicate companies will be automatically filtered out.
        </p>
      </div>
    </div>

    <div className="flex justify-center">
      <Button
        data-testid="company-extraction-dialog-start"
        onClick={onExtract}
        disabled={isExtracting}
        className="min-w-[200px]"
      >
        {isExtracting ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Extracting...
          </>
        ) : (
          <>
            <Building2 className="w-4 h-4 mr-2" />
            Start Extraction
          </>
        )}
      </Button>
    </div>

    {isExtracting && (
      <div className="text-center text-sm text-muted-foreground">
        This may take a few moments...
      </div>
    )}
  </div>
);

export default ExtractionStep;

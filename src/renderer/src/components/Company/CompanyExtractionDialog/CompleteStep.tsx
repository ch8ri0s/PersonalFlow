// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle2 } from 'lucide-react';

const CompleteStep: React.FC = () => (
  <div className="text-center space-y-4">
    <CheckCircle2 className="w-16 h-16 mx-auto text-success-600" />
    <div>
      <h3 className="text-lg font-semibold">Companies Created Successfully</h3>
      <p className="text-sm text-muted-foreground mt-2">
        The selected companies have been added to your database and linked to
        their respective contacts.
      </p>
    </div>
  </div>
);

export default CompleteStep;

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Info, Mail, Phone, Building } from 'lucide-react';

/**
 * Returns an icon for a given field name.
 */
export function getFieldIcon(field: string): React.ReactElement {
  switch (field.toLowerCase()) {
    case 'email':
      return <Mail className="h-3 w-3" />;
    case 'phone':
      return <Phone className="h-3 w-3" />;
    case 'company':
      return <Building className="h-3 w-3" />;
    default:
      return <Info className="h-3 w-3" />;
  }
}

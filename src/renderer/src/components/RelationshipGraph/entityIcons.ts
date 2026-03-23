// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Icons
 *
 * Maps entity types to their corresponding Lucide icons.
 */

import {
  Users,
  Building2,
  Mail,
  Phone,
  Calendar,
  FileText,
  Tag,
} from 'lucide-react';

export const getEntityIcon = (type: string) => {
  switch (type) {
    case 'Contact':
      return Users;
    case 'Company':
      return Building2;
    case 'Email':
      return Mail;
    case 'Phone':
      return Phone;
    case 'Meeting':
      return Calendar;
    case 'Note':
      return FileText;
    case 'Tag':
      return Tag;
    default:
      return Users;
  }
};

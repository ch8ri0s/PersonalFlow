// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  Users,
  Building2,
  Mail,
  Phone,
  Calendar,
  FileText,
  Tag,
} from 'lucide-react';
import { getEntityIcon } from '../entityIcons';

describe('getEntityIcon', () => {
  it.each([
    ['Contact', Users],
    ['Company', Building2],
    ['Email', Mail],
    ['Phone', Phone],
    ['Meeting', Calendar],
    ['Note', FileText],
    ['Tag', Tag],
  ])('maps %s to its icon', (type, icon) => {
    expect(getEntityIcon(type)).toBe(icon);
  });

  it('falls back to Users for unknown types', () => {
    expect(getEntityIcon('Mystery')).toBe(Users);
    expect(getEntityIcon('')).toBe(Users);
  });
});

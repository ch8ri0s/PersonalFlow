// SPDX-License-Identifier: EUPL-1.2
import { formatShortDate } from '../../../utils/dateFormatters';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Short date for a relation row. A date-only value (an end date, stored as
 * the local calendar day) is read as that local day, not UTC midnight, so
 * it never shows the day before west of Greenwich.
 */
export function formatRelationDate(value: string): string {
  const match = DATE_ONLY.exec(value);
  if (!match) return formatShortDate(value);
  const [, year, month, day] = match;
  return formatShortDate(
    new Date(Number(year), Number(month) - 1, Number(day))
  );
}

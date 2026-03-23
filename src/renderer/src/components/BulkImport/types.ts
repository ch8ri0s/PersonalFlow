// SPDX-License-Identifier: EUPL-1.2
export interface ImportProgress {
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  total_rows: number;
}

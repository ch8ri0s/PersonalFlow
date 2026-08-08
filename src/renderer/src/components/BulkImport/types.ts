// SPDX-License-Identifier: EUPL-1.2
export interface ImportProgress {
  processedRows: number;
  successfulRows: number;
  failedRows: number;
  totalRows: number;
}

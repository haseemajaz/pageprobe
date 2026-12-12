import type { AuditReport } from '../types.js';

/**
 * Formats an AuditReport as pretty-printed JSON.
 */
export function formatJsonReport(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

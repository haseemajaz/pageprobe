import type { AuditReport, SitemapAuditReport } from '../types.js';

/**
 * Formats an AuditReport as pretty-printed JSON.
 */
export function formatJsonReport(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

/**
 * Formats a SitemapAuditReport as pretty-printed JSON.
 */
export function formatSitemapJsonReport(report: SitemapAuditReport): string {
  return JSON.stringify(report, null, 2);
}

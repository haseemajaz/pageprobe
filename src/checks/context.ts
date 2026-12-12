import type { FetchedPage } from '../fetcher.js';
import type { ParsedHtml } from '../html.js';
import type { AuditOptions } from '../types.js';

export interface AuditContext {
  inputUrl: string;
  page: FetchedPage;
  url: URL;
  parsed: ParsedHtml;
  options: AuditOptions;
}

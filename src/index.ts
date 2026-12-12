export { ALL_CATEGORIES, PACKAGE_VERSION, auditUrl } from './auditor.js';
export { normalizeUrl } from './fetcher.js';
export { decodeHtmlEntities, parseHtml } from './html.js';
export type {
  HtmlAnchor,
  HtmlButton,
  HtmlFormControl,
  HtmlHeading,
  HtmlImage,
  HtmlLinkTag,
  HtmlMetaTag,
  HtmlScript,
  ParsedHtml,
} from './html.js';
export { formatHtmlReport } from './reporters/html.js';
export { formatJsonReport } from './reporters/json.js';
export { formatMarkdownReport } from './reporters/markdown.js';
export { formatTerminalReport } from './reporters/terminal.js';
export type { TerminalReporterOptions } from './reporters/terminal.js';
export { CATEGORY_LABELS, CATEGORY_WEIGHTS, calculateOverallScore, scoreCategory, scoreToGrade } from './scoring.js';
export type {
  AuditCategory,
  AuditOptions,
  AuditReport,
  CategoryResult,
  CheckResult,
  CheckStatus,
  LetterGrade,
  RedirectHop,
} from './types.js';

#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_CATEGORIES, PACKAGE_VERSION, auditSitemap, auditUrl, auditUrls } from './auditor.js';
import { loadConfig } from './config.js';
import { formatHtmlReport, formatSitemapHtmlReport } from './reporters/html.js';
import { formatJsonReport, formatSitemapJsonReport } from './reporters/json.js';
import { formatMarkdownReport, formatSitemapMarkdownReport } from './reporters/markdown.js';
import { formatSitemapTerminalReport, formatTerminalReport } from './reporters/terminal.js';
import type { AuditCategory, AuditOptions, SitemapAuditOptions } from './types.js';

type OutputFormat = 'terminal' | 'json' | 'markdown' | 'html';
type FailOnLevel = 'fail' | 'warn';

interface ParsedCliArgs {
  urls: string[];
  urlsFile?: string;
  headers: Record<string, string>;
  format: OutputFormat;
  output?: string;
  minScore?: number;
  failOn?: FailOnLevel;
  only?: AuditCategory[];
  skip?: AuditCategory[];
  maxLinks?: number;
  maxPages?: number;
  sitemap: boolean;
  configPath?: string;
  timeoutMs?: number;
  concurrency?: number;
  noColor: boolean;
  help: boolean;
  version: boolean;
}

const VALID_FORMATS = new Set<OutputFormat>(['terminal', 'json', 'markdown', 'html']);
const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

function printHelp(): void {
  const helpText = `
pageprobe v${PACKAGE_VERSION} — Zero-dependency pre-launch web auditor

Usage:
  pageprobe <url...> [options]

Options:
  -f, --format <fmt>       Output format: terminal | json | markdown | html (default: terminal)
  -o, --output <path>      Write report to a file instead of stdout
  -H, --header <Name: Val> Custom HTTP header for same-origin requests (repeatable)
      --urls-file <path>   Audit newline-separated URLs from a text file (# comments ignored)
      --sitemap            Discover and audit multiple pages from sitemap.xml
      --max-pages <n>      Maximum sitemap pages to audit (default: 10)
      --config <path>      Path to config JSON file (auto-loads pageprobe.config.json)
      --min-score <0-100>  Exit with code 1 if score is below threshold
      --fail-on <level>    Exit with code 1 on any 'fail' or 'warn' check (fail | warn)
      --only <list>        Comma-separated categories (${ALL_CATEGORIES.join(',')})
      --skip <list>        Comma-separated categories to skip
      --max-links <n>      Maximum unique page links to check (default: 30, 0 to skip)
      --timeout <ms>       Per-request HTTP timeout in ms (default: 10000)
      --concurrency <n>    Concurrent link-check requests (default: 6)
      --no-color           Disable ANSI colors in terminal output
  -v, --version            Show version
  -h, --help               Show this help message

Examples:
  pageprobe https://example.com
  pageprobe https://example.com https://example.com/pricing
  pageprobe https://staging.example.com -H "Authorization: Bearer token123"
  pageprobe https://example.com --sitemap --max-pages 5
  pageprobe --urls-file urls.txt --format markdown -o audit.md
`;
  process.stdout.write(helpText.trimStart());
}

function parseCategoryList(raw: string, flagName: string): AuditCategory[] {
  const items = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (items.length === 0) {
    throw new Error(`${flagName} requires at least one category.`);
  }
  for (const item of items) {
    if (!VALID_CATEGORIES.has(item)) {
      throw new Error(
        `Invalid category "${item}" for ${flagName}. Valid categories: ${ALL_CATEGORIES.join(', ')}`,
      );
    }
  }
  return items as AuditCategory[];
}

function parsePositiveInt(raw: string, flagName: string, allowZero = false): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || (allowZero ? num < 0 : num <= 0)) {
    throw new Error(`${flagName} must be an integer ${allowZero ? '>= 0' : '> 0'}.`);
  }
  return num;
}

function parseHeaderEntry(raw: string): [string, string] {
  const idx = raw.indexOf(':');
  if (idx <= 0) {
    throw new Error(`Invalid header "${raw}". Expected "Header-Name: value".`);
  }
  const name = raw.slice(0, idx).trim();
  const value = raw.slice(idx + 1).trim();
  if (!name) {
    throw new Error(`Invalid header "${raw}". Header name cannot be empty.`);
  }
  return [name, value];
}

function readUrlsFile(filePath: string): string[] {
  const resolved = resolve(filePath);
  const content = readFileSync(resolved, 'utf8');
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    urls: [],
    headers: {},
    format: 'terminal',
    sitemap: false,
    noColor: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    const takeValue = (flag: string): string => {
      const next = argv[++i];
      if (next === undefined) {
        throw new Error(`Missing value for ${flag}`);
      }
      return next;
    };

    if (arg === '-h' || arg === '--help') {
      parsed.help = true;
    } else if (arg === '-v' || arg === '--version') {
      parsed.version = true;
    } else if (arg === '--no-color') {
      parsed.noColor = true;
    } else if (arg === '--sitemap') {
      parsed.sitemap = true;
    } else if (arg === '-f' || arg === '--format') {
      const val = takeValue(arg).toLowerCase() as OutputFormat;
      if (!VALID_FORMATS.has(val)) {
        throw new Error(`Invalid format "${val}". Expected: terminal, json, markdown, or html.`);
      }
      parsed.format = val;
    } else if (arg === '-o' || arg === '--output') {
      parsed.output = takeValue(arg);
    } else if (arg === '-H' || arg === '--header') {
      const [name, value] = parseHeaderEntry(takeValue(arg));
      parsed.headers[name] = value;
    } else if (arg === '--urls-file') {
      parsed.urlsFile = takeValue(arg);
    } else if (arg === '--config') {
      parsed.configPath = takeValue(arg);
    } else if (arg === '--min-score') {
      const val = Number(takeValue(arg));
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        throw new Error('--min-score must be a number between 0 and 100.');
      }
      parsed.minScore = val;
    } else if (arg === '--fail-on') {
      const val = takeValue(arg).toLowerCase();
      if (val !== 'fail' && val !== 'warn') {
        throw new Error('--fail-on must be either "fail" or "warn".');
      }
      parsed.failOn = val;
    } else if (arg === '--only') {
      parsed.only = parseCategoryList(takeValue(arg), '--only');
    } else if (arg === '--skip') {
      parsed.skip = parseCategoryList(takeValue(arg), '--skip');
    } else if (arg === '--max-links') {
      parsed.maxLinks = parsePositiveInt(takeValue(arg), '--max-links', true);
    } else if (arg === '--max-pages') {
      parsed.maxPages = parsePositiveInt(takeValue(arg), '--max-pages');
    } else if (arg === '--timeout') {
      parsed.timeoutMs = parsePositiveInt(takeValue(arg), '--timeout');
    } else if (arg === '--concurrency') {
      parsed.concurrency = parsePositiveInt(takeValue(arg), '--concurrency');
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      parsed.urls.push(arg);
    }
  }

  return parsed;
}

async function main(): Promise<void> {
  let args: ParsedCliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.stderr.write('Run "pageprobe --help" for usage information.\n');
    process.exitCode = 2;
    return;
  }

  if (args.help) {
    printHelp();
    return;
  }

  if (args.version) {
    process.stdout.write(`${PACKAGE_VERSION}\n`);
    return;
  }

  try {
    const targetUrls = [...args.urls];
    if (args.urlsFile) {
      targetUrls.push(...readUrlsFile(args.urlsFile));
    }

    if (targetUrls.length === 0) {
      process.stderr.write('Error: Missing target <url> (or --urls-file).\n');
      process.stderr.write('Run "pageprobe --help" for usage information.\n');
      process.exitCode = 2;
      return;
    }

    const fileConfig = loadConfig(args.configPath);
    const minScore = args.minScore ?? fileConfig?.minScore;
    const failOn = args.failOn ?? fileConfig?.failOn;
    const mergedHeaders =
      fileConfig?.headers || Object.keys(args.headers).length > 0
        ? { ...(fileConfig?.headers ?? {}), ...args.headers }
        : undefined;

    const baseOptions: AuditOptions = {
      categories: args.only ?? fileConfig?.categories,
      skipCategories: args.skip ?? fileConfig?.skipCategories,
      ignoreChecks: fileConfig?.ignoreChecks,
      maxLinks: args.maxLinks ?? fileConfig?.maxLinks,
      timeoutMs: args.timeoutMs ?? fileConfig?.timeoutMs,
      concurrency: args.concurrency ?? fileConfig?.concurrency,
      userAgent: fileConfig?.userAgent,
      headers: mergedHeaders,
    };

    let rendered: string;
    let score: number;
    let summary: { fail: number; warn: number };

    if (args.sitemap) {
      const sitemapOptions: SitemapAuditOptions = {
        ...baseOptions,
        maxPages: args.maxPages ?? fileConfig?.maxPages,
      };
      const report = await auditSitemap(targetUrls[0]!, sitemapOptions);
      score = report.averageScore;
      summary = report.summary;

      switch (args.format) {
        case 'json':
          rendered = formatSitemapJsonReport(report);
          break;
        case 'markdown':
          rendered = formatSitemapMarkdownReport(report);
          break;
        case 'html':
          rendered = formatSitemapHtmlReport(report);
          break;
        case 'terminal':
        default:
          rendered = formatSitemapTerminalReport(report, { noColor: args.noColor });
          break;
      }
    } else if (targetUrls.length > 1 || args.urlsFile) {
      const report = await auditUrls(targetUrls, {
        ...baseOptions,
        sourceLabel: args.urlsFile ? args.urlsFile : `${targetUrls.length} URL(s)`,
      });
      score = report.averageScore;
      summary = report.summary;

      switch (args.format) {
        case 'json':
          rendered = formatSitemapJsonReport(report);
          break;
        case 'markdown':
          rendered = formatSitemapMarkdownReport(report);
          break;
        case 'html':
          rendered = formatSitemapHtmlReport(report);
          break;
        case 'terminal':
        default:
          rendered = formatSitemapTerminalReport(report, { noColor: args.noColor });
          break;
      }
    } else {
      const report = await auditUrl(targetUrls[0]!, baseOptions);
      score = report.score;
      summary = report.summary;

      switch (args.format) {
        case 'json':
          rendered = formatJsonReport(report);
          break;
        case 'markdown':
          rendered = formatMarkdownReport(report);
          break;
        case 'html':
          rendered = formatHtmlReport(report);
          break;
        case 'terminal':
        default:
          rendered = formatTerminalReport(report, { noColor: args.noColor });
          break;
      }
    }

    if (args.output) {
      const targetPath = resolve(args.output);
      writeFileSync(targetPath, rendered, 'utf8');
      process.stderr.write(`Report written to ${targetPath}\n`);
    } else {
      process.stdout.write(`${rendered}\n`);
    }

    let gateFailed = false;
    if (minScore !== undefined && score < minScore) {
      process.stderr.write(`Gate failed: score ${score} is below --min-score ${minScore}.\n`);
      gateFailed = true;
    }
    if (failOn === 'fail' && summary.fail > 0) {
      process.stderr.write(
        `Gate failed: found ${summary.fail} failing check(s) (--fail-on fail).\n`,
      );
      gateFailed = true;
    }
    if (failOn === 'warn' && (summary.fail > 0 || summary.warn > 0)) {
      process.stderr.write(
        `Gate failed: found ${summary.fail} fail and ${summary.warn} warn check(s) (--fail-on warn).\n`,
      );
      gateFailed = true;
    }

    if (gateFailed) {
      process.exitCode = 1;
    }
  } catch (err) {
    process.stderr.write(`Audit failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}

void main();

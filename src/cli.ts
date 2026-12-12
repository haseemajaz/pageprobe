#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_CATEGORIES, PACKAGE_VERSION, auditUrl } from './auditor.js';
import { formatHtmlReport } from './reporters/html.js';
import { formatJsonReport } from './reporters/json.js';
import { formatMarkdownReport } from './reporters/markdown.js';
import { formatTerminalReport } from './reporters/terminal.js';
import type { AuditCategory, AuditOptions } from './types.js';

type OutputFormat = 'terminal' | 'json' | 'markdown' | 'html';
type FailOnLevel = 'fail' | 'warn';

interface ParsedCliArgs {
  url?: string;
  format: OutputFormat;
  output?: string;
  minScore?: number;
  failOn?: FailOnLevel;
  only?: AuditCategory[];
  skip?: AuditCategory[];
  maxLinks?: number;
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
  pageprobe <url> [options]

Options:
  -f, --format <fmt>       Output format: terminal | json | markdown | html (default: terminal)
  -o, --output <path>      Write report to a file instead of stdout
      --min-score <0-100>  Exit with code 1 if overall score is below threshold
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
  pageprobe example.com --format markdown -o audit.md
  pageprobe http://localhost:3000 --skip links --min-score 80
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

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    format: 'terminal',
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
    } else if (arg === '-f' || arg === '--format') {
      const val = takeValue(arg).toLowerCase() as OutputFormat;
      if (!VALID_FORMATS.has(val)) {
        throw new Error(`Invalid format "${val}". Expected: terminal, json, markdown, or html.`);
      }
      parsed.format = val;
    } else if (arg === '-o' || arg === '--output') {
      parsed.output = takeValue(arg);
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
    } else if (arg === '--timeout') {
      parsed.timeoutMs = parsePositiveInt(takeValue(arg), '--timeout');
    } else if (arg === '--concurrency') {
      parsed.concurrency = parsePositiveInt(takeValue(arg), '--concurrency');
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!parsed.url) {
      parsed.url = arg;
    } else {
      throw new Error(`Unexpected extra positional argument: ${arg}`);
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

  if (!args.url) {
    process.stderr.write('Error: Missing target <url>.\n');
    process.stderr.write('Run "pageprobe --help" for usage information.\n');
    process.exitCode = 2;
    return;
  }

  const options: AuditOptions = {
    categories: args.only,
    skipCategories: args.skip,
    maxLinks: args.maxLinks,
    timeoutMs: args.timeoutMs,
    concurrency: args.concurrency,
  };

  try {
    const report = await auditUrl(args.url, options);

    let rendered: string;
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

    if (args.output) {
      const targetPath = resolve(args.output);
      writeFileSync(targetPath, rendered, 'utf8');
      process.stderr.write(`Report written to ${targetPath}\n`);
    } else {
      process.stdout.write(`${rendered}\n`);
    }

    let gateFailed = false;
    if (args.minScore !== undefined && report.score < args.minScore) {
      process.stderr.write(
        `Gate failed: score ${report.score} is below --min-score ${args.minScore}.\n`,
      );
      gateFailed = true;
    }
    if (args.failOn === 'fail' && report.summary.fail > 0) {
      process.stderr.write(
        `Gate failed: found ${report.summary.fail} failing check(s) (--fail-on fail).\n`,
      );
      gateFailed = true;
    }
    if (args.failOn === 'warn' && (report.summary.fail > 0 || report.summary.warn > 0)) {
      process.stderr.write(
        `Gate failed: found ${report.summary.fail} fail and ${report.summary.warn} warn check(s) (--fail-on warn).\n`,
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

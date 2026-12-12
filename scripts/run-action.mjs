import { appendFileSync } from 'node:fs';
import {
  auditSitemap,
  auditUrl,
  formatMarkdownReport,
  formatSitemapMarkdownReport,
  formatSitemapTerminalReport,
  formatTerminalReport,
  loadConfig,
} from '../dist/index.js';

function parseList(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  return trimmed
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function parseOptionalInt(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 0) {
    throw new Error(`Expected non-negative integer, received "${raw}".`);
  }
  return num;
}

function parseHeadersInput(raw) {
  const headers = {};
  for (const line of (raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(':');
    if (idx <= 0) {
      throw new Error(`Invalid header line "${trimmed}". Expected "Header-Name: value".`);
    }
    headers[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return headers;
}

async function main() {
  const url = (process.env.INPUT_URL || '').trim();
  if (!url) {
    throw new Error('Input "url" is required.');
  }

  const configPath = (process.env.INPUT_CONFIG || '').trim() || undefined;
  const fileConfig = loadConfig(configPath);

  const isSitemap = (process.env.INPUT_SITEMAP || '').trim().toLowerCase() === 'true';
  const maxPages = parseOptionalInt(process.env.INPUT_MAX_PAGES) ?? fileConfig?.maxPages;
  const minScoreRaw = (process.env.INPUT_MIN_SCORE || '').trim();
  const minScore = minScoreRaw ? Number(minScoreRaw) : fileConfig?.minScore;
  const failOn = ((process.env.INPUT_FAIL_ON || '').trim().toLowerCase() ||
    fileConfig?.failOn ||
    '') || undefined;
  const only = parseList(process.env.INPUT_ONLY) ?? fileConfig?.categories;
  const skip = parseList(process.env.INPUT_SKIP) ?? fileConfig?.skipCategories;
  const maxLinks = parseOptionalInt(process.env.INPUT_MAX_LINKS) ?? fileConfig?.maxLinks;
  const inputHeaders = parseHeadersInput(process.env.INPUT_HEADERS);
  const mergedHeaders =
    fileConfig?.headers || Object.keys(inputHeaders).length > 0
      ? { ...(fileConfig?.headers ?? {}), ...inputHeaders }
      : undefined;
  const writeSummary = (process.env.INPUT_WRITE_SUMMARY || 'true').trim().toLowerCase() !== 'false';

  const options = {
    categories: only,
    skipCategories: skip,
    ignoreChecks: fileConfig?.ignoreChecks,
    maxLinks,
    timeoutMs: fileConfig?.timeoutMs,
    concurrency: fileConfig?.concurrency,
    userAgent: fileConfig?.userAgent,
    headers: mergedHeaders,
  };

  let score;
  let grade;
  let summary;
  let terminalOutput;
  let markdownOutput;

  if (isSitemap) {
    const report = await auditSitemap(url, { ...options, maxPages });
    score = report.averageScore;
    grade = report.grade;
    summary = report.summary;
    terminalOutput = formatSitemapTerminalReport(report);
    markdownOutput = formatSitemapMarkdownReport(report);
  } else {
    const report = await auditUrl(url, options);
    score = report.score;
    grade = report.grade;
    summary = report.summary;
    terminalOutput = formatTerminalReport(report);
    markdownOutput = formatMarkdownReport(report);
  }

  process.stdout.write(`${terminalOutput}\n`);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `score=${score}\ngrade=${grade}\nfail-count=${summary.fail}\nwarn-count=${summary.warn}\n`,
      'utf8',
    );
  }

  if (writeSummary && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdownOutput}\n`, 'utf8');
  }

  let gateFailed = false;
  if (minScore !== undefined && Number.isFinite(minScore) && score < minScore) {
    process.stderr.write(`pageprobe gate failed: score ${score} is below min-score ${minScore}.\n`);
    gateFailed = true;
  }
  if (failOn === 'fail' && summary.fail > 0) {
    process.stderr.write(`pageprobe gate failed: ${summary.fail} failing check(s) found.\n`);
    gateFailed = true;
  }
  if (failOn === 'warn' && (summary.fail > 0 || summary.warn > 0)) {
    process.stderr.write(
      `pageprobe gate failed: ${summary.fail} fail and ${summary.warn} warn check(s) found.\n`,
    );
    gateFailed = true;
  }

  if (gateFailed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`pageprobe action error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});

import { describe, expect, it } from 'vitest';
import { formatHtmlReport } from '../src/reporters/html.js';
import { formatJsonReport } from '../src/reporters/json.js';
import { formatMarkdownReport } from '../src/reporters/markdown.js';
import { formatTerminalReport } from '../src/reporters/terminal.js';
import type { AuditReport } from '../src/types.js';

const sampleReport: AuditReport = {
  version: '0.1.0',
  inputUrl: 'https://example.com',
  finalUrl: 'https://example.com/?q=<script>alert(1)</script>',
  auditedAt: '2026-12-12T18:00:00.000Z',
  durationMs: 140,
  httpStatus: 200,
  ttfbMs: 42,
  htmlBytes: 4096,
  redirects: [],
  score: 82,
  grade: 'B',
  summary: { pass: 1, warn: 1, fail: 1, info: 0, total: 3 },
  categories: [
    {
      category: 'seo',
      label: 'SEO',
      score: 82,
      grade: 'B',
      checks: [
        {
          id: 'title-tag',
          category: 'seo',
          title: 'Title <Tag>',
          status: 'pass',
          weight: 20,
          message: 'Title is valid.',
        },
        {
          id: 'meta-description',
          category: 'seo',
          title: 'Meta Description',
          status: 'warn',
          weight: 18,
          message: 'Meta description is short.',
          recommendation: 'Make it longer.',
        },
        {
          id: 'h1-heading',
          category: 'seo',
          title: 'Primary H1',
          status: 'fail',
          weight: 15,
          message: 'Missing <h1> tag.',
          recommendation: 'Add <h1>.',
        },
      ],
    },
  ],
};

describe('reporters', () => {
  it('formats terminal output with and without ANSI colors', () => {
    const colored = formatTerminalReport(sampleReport, { noColor: false });
    const plain = formatTerminalReport(sampleReport, { noColor: true });

    expect(plain).toContain('Overall Score: 82/100 (B)');
    expect(plain).toContain('[FAIL] Primary H1');
    expect(plain).not.toContain('\x1b[');
    if (!process.env.NO_COLOR) {
      expect(colored).toContain('\x1b[');
    }
  });

  it('formats valid JSON output', () => {
    const raw = formatJsonReport(sampleReport);
    const parsed = JSON.parse(raw) as AuditReport;
    expect(parsed.score).toBe(82);
    expect(parsed.categories[0]?.checks).toHaveLength(3);
  });

  it('formats GitHub-flavored Markdown tables and findings', () => {
    const md = formatMarkdownReport(sampleReport);
    expect(md).toContain('# pageprobe Audit Report');
    expect(md).toContain('| SEO | 82/100 | B | 1 | 1 | 1 |');
    expect(md).toContain('**[FAIL] Primary H1**');
  });

  it('formats self-contained HTML and escapes dynamic content against XSS', () => {
    const html = formatHtmlReport(sampleReport);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Title &lt;Tag&gt;');
  });
});

import type { AuditReport, CheckStatus } from '../types.js';

function statusEmoji(status: CheckStatus): string {
  switch (status) {
    case 'pass':
      return 'PASS';
    case 'warn':
      return 'WARN';
    case 'fail':
      return 'FAIL';
    case 'info':
      return 'INFO';
  }
}

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/**
 * Formats an AuditReport as GitHub-flavored Markdown suitable for PR comments or job summaries.
 */
export function formatMarkdownReport(report: AuditReport): string {
  const lines: string[] = [];

  lines.push(`# pageprobe Audit Report`);
  lines.push('');
  lines.push(`- **Target:** ${report.finalUrl}`);
  lines.push(`- **Score:** **${report.score}/100 (${report.grade})**`);
  lines.push(
    `- **Summary:** ${report.summary.pass} passed · ${report.summary.warn} warnings · ${report.summary.fail} failed · ${report.summary.info} info`,
  );
  lines.push(
    `- **Metrics:** HTTP \`${report.httpStatus}\` · TTFB \`${report.ttfbMs}ms\` · HTML \`${(report.htmlBytes / 1024).toFixed(1)} KB\` · Duration \`${report.durationMs}ms\``,
  );
  lines.push('');

  lines.push('## Categories');
  lines.push('');
  lines.push('| Category | Score | Grade | Pass | Warn | Fail |');
  lines.push('|---|---:|:---:|---:|---:|---:|');
  for (const cat of report.categories) {
    const p = cat.checks.filter((c) => c.status === 'pass').length;
    const w = cat.checks.filter((c) => c.status === 'warn').length;
    const f = cat.checks.filter((c) => c.status === 'fail').length;
    lines.push(`| ${escapeMdCell(cat.label)} | ${cat.score}/100 | ${cat.grade} | ${p} | ${w} | ${f} |`);
  }
  lines.push('');

  const issues = report.categories.flatMap((cat) =>
    cat.checks
      .filter((c) => c.status === 'fail' || c.status === 'warn')
      .map((c) => ({ cat: cat.label, check: c })),
  );

  if (issues.length > 0) {
    lines.push('## Findings & Recommendations');
    lines.push('');
    for (const { cat, check } of issues) {
      lines.push(`- **[${statusEmoji(check.status)}] ${check.title}** (*${cat}*): ${check.message}`);
      if (check.recommendation) {
        lines.push(`  - *Fix:* ${check.recommendation}`);
      }
    }
    lines.push('');
  }

  lines.push('## All Checks');
  lines.push('');
  lines.push('| Status | Category | Check | Details |');
  lines.push('|:---:|---|---|---|');
  for (const cat of report.categories) {
    for (const check of cat.checks) {
      lines.push(
        `| ${statusEmoji(check.status)} | ${escapeMdCell(cat.label)} | ${escapeMdCell(check.title)} | ${escapeMdCell(check.message)} |`,
      );
    }
  }
  lines.push('');

  return lines.join('\n');
}

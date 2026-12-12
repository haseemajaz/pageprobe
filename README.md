# pageprobe

[![CI](https://github.com/kayo-benjamin/pageprobe/actions/workflows/ci.yml/badge.svg)](https://github.com/kayo-benjamin/pageprobe/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org/)

**Zero-dependency pre-launch web auditor CLI & TypeScript SDK.**

Inspect any URL in seconds across **Security, SEO, Social Previews, Accessibility, Links & Assets, and Performance** — with Terminal, JSON, GitHub-flavored Markdown, and self-contained HTML reports.

No headless browser required. No bloated dependency tree. Just fast, deterministic checks built for local development and CI/CD quality gates.

---

## Quick Start

Run directly with `npx` (no installation needed):

```bash
npx pageprobe https://example.com
```

Or install globally:

```bash
npm install -g pageprobe
pageprobe https://example.com
```

---

## What It Checks

| Category | Checks Included |
|---|---|
| **Security** | HTTPS enforcement, HSTS, Content-Security-Policy, `X-Content-Type-Options`, Clickjacking (`X-Frame-Options` / `frame-ancestors`), `Referrer-Policy`, `Permissions-Policy`, `X-Powered-By` exposure, mixed content (`http://` assets on HTTPS) |
| **SEO** | `<title>` length, `<meta name="description">`, canonical link, single `<h1>`, `/robots.txt` crawlability, `/sitemap.xml` validation, JSON-LD (`application/ld+json`) syntax |
| **Social Previews** | `og:title`, `og:description`, `og:url`, `og:type`, `twitter:card`, and live HTTP + `image/*` verification of `og:image` |
| **Accessibility** | `<html lang>`, viewport pinch-to-zoom restrictions, `img[alt]`, accessible names on links/buttons, `<label>` associations on form controls, sequential heading hierarchy, `<main>` landmark |
| **Links & Assets** | Favicon resolution, Web App Manifest JSON validation, concurrent broken-link checker across page anchors |
| **Performance** | TTFB latency, Brotli/gzip/zstd compression, `Cache-Control` / `ETag`, HTML payload size, render-blocking `<head>` scripts, explicit `width`/`height` on images (CLS prevention) |

---

## CLI Usage

```bash
pageprobe <url> [options]
```

### Options

| Flag | Description | Default |
|---|---|---|
| `-f, --format <fmt>` | Output format: `terminal`, `json`, `markdown`, `html` | `terminal` |
| `-o, --output <path>` | Write report to a file instead of stdout | stdout |
| `--min-score <0-100>` | Exit with code `1` if overall score is below threshold | — |
| `--fail-on <level>` | Exit with code `1` on any `fail` or `warn` check (`fail` \| `warn`) | — |
| `--only <list>` | Comma-separated categories to run (`security,seo,social,accessibility,links,performance`) | all |
| `--skip <list>` | Comma-separated categories to skip | — |
| `--max-links <n>` | Maximum unique page links to check (`0` disables link checking) | `30` |
| `--timeout <ms>` | Per-request HTTP timeout in milliseconds | `10000` |
| `--concurrency <n>` | Maximum concurrent requests when verifying links | `6` |
| `--no-color` | Disable ANSI colors in terminal output | `false` |
| `-v, --version` | Print version | — |
| `-h, --help` | Print help | — |

### Examples

```bash
# Audit a local dev server (skipping outbound link checks)
pageprobe http://localhost:3000 --skip links

# Generate a self-contained interactive HTML report
pageprobe https://example.com --format html -o report.html

# Enforce a minimum score of 85 in CI/CD
pageprobe https://staging.example.com --min-score 85 --fail-on fail

# Emit Markdown for GitHub Job Summaries or PR comments
pageprobe https://example.com --format markdown >> "$GITHUB_STEP_SUMMARY"
```

---

## Programmatic SDK (TypeScript / ESM)

Install as a library:

```bash
npm install pageprobe
```

```ts
import { auditUrl, formatMarkdownReport } from 'pageprobe';

const report = await auditUrl('https://example.com', {
  maxLinks: 20,
  timeoutMs: 8000,
  skipCategories: ['links'],
});

console.log(`Score: ${report.score}/100 (${report.grade})`);

if (report.summary.fail > 0) {
  console.error(formatMarkdownReport(report));
  process.exitCode = 1;
}
```

---

## GitHub Actions Integration

Add a post-deploy quality gate to any repository:

```yaml
name: Website Audit

on:
  deployment_status:

jobs:
  pageprobe:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    steps:
      - name: Run pageprobe audit
        run: |
          npx --yes pageprobe "${{ github.event.deployment_status.target_url }}" \
            --min-score 80 \
            --format markdown >> "$GITHUB_STEP_SUMMARY"
```

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## Security

Please report security issues responsibly following [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Kayo Vinícius

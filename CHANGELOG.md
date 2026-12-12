# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-12

### Added
- **Multi-page Sitemap Auditing** (`--sitemap`, `--max-pages`, and `auditSitemap()` SDK API) supporting `<urlset>` and `<sitemapindex>` discovery via `robots.txt` or `/sitemap.xml`.
- **Configuration File Support** (`pageprobe.config.json` auto-discovery and `--config <path>`), including `ignoreChecks` filtering before category scoring.
- **Reusable GitHub Action** (`action.yml` + `scripts/run-action.mjs`) with `score`, `grade`, `fail-count`, and `warn-count` outputs and automatic GitHub Job Summary Markdown reporting.
- **New Security Checks**:
  - `unsafe-target-blank`: detects external `target="_blank"` links missing `rel="noopener"` or `rel="noreferrer"`.
  - `security-txt`: validates RFC 9116 `/.well-known/security.txt` presence.
- **Sitemap Reporters**: `formatSitemapTerminalReport`, `formatSitemapJsonReport`, `formatSitemapMarkdownReport`, and `formatSitemapHtmlReport`.
- Terminal SVG demo preview in `README.md`.

## [0.1.0] - 2026-12-12

### Added
- Zero-dependency HTML parser (`parseHtml`, `decodeHtmlEntities`) and HTTP fetcher with redirect chain tracking.
- Six audit suites:
  - **Security**: HTTPS, HSTS, CSP, `X-Content-Type-Options`, frame protection, `Referrer-Policy`, `Permissions-Policy`, server tech leak, mixed content.
  - **SEO**: `<title>`, meta description, canonical link, `<h1>`, `robots.txt`, `sitemap.xml`, JSON-LD structured data.
  - **Social**: Open Graph (`og:title`, `og:description`, `og:url`, `og:type`, `og:image` live check) and Twitter Card tags.
  - **Accessibility**: `html[lang]`, viewport zoom restrictions, `img[alt]`, accessible names for links/buttons, form labels, heading hierarchy, `<main>` landmark.
  - **Links & Assets**: favicon detection, web app manifest validation, concurrent broken link checker.
  - **Performance**: TTFB, HTTP compression (`br`/`gzip`/`zstd`), `Cache-Control`/`ETag`, HTML payload size, render-blocking scripts, image dimensions.
- Four report formats: ANSI terminal dashboard, JSON, GitHub-flavored Markdown, and self-contained interactive HTML.
- CLI (`pageprobe`) with CI gating (`--min-score`, `--fail-on`), category filters (`--only`, `--skip`), and file output (`-o`).
- Programmatic TypeScript SDK (`auditUrl`) with full `.d.ts` type definitions.

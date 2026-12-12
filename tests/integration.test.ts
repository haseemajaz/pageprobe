import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditUrl } from '../src/auditor.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = resolve('dist/cli.js');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    const reqUrl = req.url ?? '/';

    if (reqUrl === '/redirect') {
      res.writeHead(301, { Location: '/good' });
      res.end();
      return;
    }

    if (reqUrl === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('User-agent: *\nAllow: /\nSitemap: /sitemap.xml\n');
      return;
    }

    if (reqUrl === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>${baseUrl}/good</loc></url></urlset>`);
      return;
    }

    if (reqUrl === '/og.png' || reqUrl === '/favicon.ico') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end('PNG');
      return;
    }

    if (reqUrl === '/about') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>About</body></html>');
      return;
    }

    if (reqUrl === '/good') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'self'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(`<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Pageprobe Integration Test Page</title>
          <meta name="description" content="A well-configured test page covering SEO, Open Graph, accessibility, security, and links." />
          <link rel="canonical" href="${baseUrl}/good" />
          <link rel="icon" href="/favicon.ico" />
          <meta property="og:title" content="Pageprobe Test" />
          <meta property="og:description" content="Social description for preview cards." />
          <meta property="og:url" content="${baseUrl}/good" />
          <meta property="og:type" content="website" />
          <meta property="og:image" content="/og.png" />
          <meta name="twitter:card" content="summary_large_image" />
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage"}</script>
        </head>
        <body>
          <main>
            <h1>Pageprobe Good Page</h1>
            <p>Welcome to our verified endpoint.</p>
            <img src="/og.png" alt="Preview graphic" width="1200" height="630" />
            <a href="/about">About Page</a>
          </main>
        </body>
      </html>`);
      return;
    }

    if (reqUrl === '/bad') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Powered-By': 'LegacyPHP',
      });
      res.end(`<html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
          <script src="/blocking.js"></script>
        </head>
        <body>
          <img src="/missing.png">
          <a href="/does-not-exist">Broken link</a>
          <input type="text">
        </body>
      </html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolveListen) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolveListen();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolveClose, rejectClose) => {
    server.close((err) => (err ? rejectClose(err) : resolveClose()));
  });
});

describe('auditUrl integration', () => {
  it('scores a well-configured page highly and tracks redirects', async () => {
    const report = await auditUrl(`${baseUrl}/redirect`);
    expect(report.redirects).toHaveLength(1);
    expect(report.finalUrl).toBe(`${baseUrl}/good`);
    expect(report.score).toBeGreaterThanOrEqual(85);
    expect(report.summary.fail).toBe(0);
  });

  it('detects failures on a poorly configured page', async () => {
    const report = await auditUrl(`${baseUrl}/bad`);
    expect(report.score).toBeLessThan(65);
    expect(report.summary.fail).toBeGreaterThanOrEqual(4);
  });
});

describe('CLI integration', () => {
  it('supports --version and --help', async () => {
    const ver = await execFileAsync(process.execPath, [CLI_PATH, '--version']);
    expect(ver.stdout.trim()).toBe('0.1.0');

    const help = await execFileAsync(process.execPath, [CLI_PATH, '--help']);
    expect(help.stdout).toContain('Usage:');
    expect(help.stdout).toContain('--min-score');
  });

  it('outputs JSON, Markdown, and writes HTML report file', async () => {
    const jsonRes = await execFileAsync(process.execPath, [
      CLI_PATH,
      `${baseUrl}/good`,
      '--format',
      'json',
    ]);
    const parsed = JSON.parse(jsonRes.stdout);
    expect(parsed.score).toBeGreaterThanOrEqual(85);

    const mdRes = await execFileAsync(process.execPath, [
      CLI_PATH,
      `${baseUrl}/good`,
      '--format',
      'markdown',
    ]);
    expect(mdRes.stdout).toContain('# pageprobe Audit Report');

    const tmpDir = mkdtempSync(join(tmpdir(), 'pageprobe-test-'));
    try {
      const outPath = join(tmpDir, 'report.html');
      await execFileAsync(process.execPath, [
        CLI_PATH,
        `${baseUrl}/good`,
        '--format',
        'html',
        '-o',
        outPath,
      ]);
      const html = readFileSync(outPath, 'utf8');
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('pageprobe Report');
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces --min-score exit codes (0 pass, 1 fail)', async () => {
    const ok = await execFileAsync(process.execPath, [
      CLI_PATH,
      `${baseUrl}/good`,
      '--min-score',
      '80',
      '--no-color',
    ]);
    expect(ok.stdout).toContain('Overall Score:');

    let exitCode = 0;
    try {
      await execFileAsync(process.execPath, [
        CLI_PATH,
        `${baseUrl}/bad`,
        '--min-score',
        '90',
        '--no-color',
      ]);
    } catch (err) {
      exitCode = (err as { code?: number }).code ?? 0;
    }
    expect(exitCode).toBe(1);
  });
});

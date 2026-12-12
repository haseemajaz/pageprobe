import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditUrl, auditUrls } from '../src/auditor.js';
import { loadConfig } from '../src/config.js';
import { filterHeadersForOrigin } from '../src/fetcher.js';

describe('filterHeadersForOrigin', () => {
  it('attaches custom headers only to same-origin requests and strips cross-origin', () => {
    const headers = { Authorization: 'Bearer secret', 'X-Bypass': '1' };
    expect(filterHeadersForOrigin(headers, 'https://staging.example.com/page', 'https://staging.example.com')).toEqual(
      headers,
    );
    expect(filterHeadersForOrigin(headers, 'https://other.example.com/page', 'https://staging.example.com')).toEqual(
      {},
    );
  });
});

describe('custom headers same-origin enforcement in auditUrl', () => {
  it('forwards custom headers to same-origin assets but never leaks them to external links', async () => {
    const seenAuthByHost: Record<string, string | null> = {};

    const mockFetch: typeof fetch = async (input, init) => {
      const target = String(input);
      const host = new URL(target).hostname;
      const reqHeaders = new Headers(init?.headers);
      seenAuthByHost[host] = reqHeaders.get('authorization');

      if (target === 'https://staging.example.com/') {
        return new Response(
          '<html lang="en"><head><title>Staging Protected Page</title></head><body><main><h1>Staging</h1><a href="https://thirdparty.example.org/doc">Ext</a></main></body></html>',
          { status: 200, headers: { 'content-type': 'text/html' } },
        );
      }
      return new Response('', { status: 200 });
    };

    await auditUrl('https://staging.example.com/', {
      categories: ['links'],
      headers: { Authorization: 'Bearer top-secret' },
      fetchImpl: mockFetch,
    });

    expect(seenAuthByHost['staging.example.com']).toBe('Bearer top-secret');
    expect(seenAuthByHost['thirdparty.example.org']).toBeNull();
  });
});

describe('auditUrls', () => {
  it('deduplicates and audits multiple explicit URLs', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const target = String(input);
      if (target.endsWith('/a') || target.endsWith('/b')) {
        return new Response(
          '<html lang="en"><head><title>Multi URL Valid Title</title><meta name="description" content="A valid description with enough characters for SEO checks to pass cleanly."></head><body><main><h1>Page</h1></main></body></html>',
          { status: 200, headers: { 'content-type': 'text/html' } },
        );
      }
      return new Response('', { status: 404 });
    };

    const report = await auditUrls(
      ['https://example.com/a', 'https://example.com/b', 'https://example.com/a'],
      { categories: ['accessibility'], fetchImpl: mockFetch },
    );

    expect(report.auditedPages).toBe(2);
    expect(report.pages).toHaveLength(2);
    expect(report.averageScore).toBeGreaterThan(0);
  });
});

describe('loadConfig headers validation', () => {
  it('rejects non-string header values in config file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pageprobe-hdr-cfg-'));
    try {
      const cfgPath = join(dir, 'bad.json');
      writeFileSync(cfgPath, JSON.stringify({ headers: { Authorization: 123 } }));
      expect(() => loadConfig(cfgPath, dir)).toThrow(/"headers" must be an object/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditUrl } from '../src/auditor.js';
import { loadConfig } from '../src/config.js';
import { parseSitemapXml } from '../src/sitemap.js';

describe('parseSitemapXml', () => {
  it('parses urlset entries and decodes XML entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/</loc></url>
      <url><loc>https://example.com/search?a=1&amp;b=2</loc></url>
    </urlset>`;
    const parsed = parseSitemapXml(xml);
    expect(parsed.urls).toEqual([
      'https://example.com/',
      'https://example.com/search?a=1&b=2',
    ]);
    expect(parsed.nestedSitemaps).toEqual([]);
  });

  it('parses sitemapindex entries', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sitemap><loc>https://example.com/sitemap-posts.xml</loc></sitemap>
      <sitemap><loc>https://example.com/sitemap-pages.xml</loc></sitemap>
    </sitemapindex>`;
    const parsed = parseSitemapXml(xml);
    expect(parsed.urls).toEqual([]);
    expect(parsed.nestedSitemaps).toEqual([
      'https://example.com/sitemap-posts.xml',
      'https://example.com/sitemap-pages.xml',
    ]);
  });
});

describe('loadConfig', () => {
  it('loads default pageprobe.config.json from cwd and errors on missing explicit path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pageprobe-cfg-'));
    try {
      expect(loadConfig(undefined, dir)).toBeUndefined();

      writeFileSync(
        join(dir, 'pageprobe.config.json'),
        JSON.stringify({ minScore: 85, ignoreChecks: ['permissions-policy'] }),
      );
      const loaded = loadConfig(undefined, dir);
      expect(loaded).toEqual({ minScore: 85, ignoreChecks: ['permissions-policy'] });

      expect(() => loadConfig('non-existent.json', dir)).toThrow(/Config file not found/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('ignoreChecks', () => {
  it('excludes ignored check IDs before computing category scores', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const target = String(input);
      if (target === 'https://example.com/') {
        return new Response('<html lang="en"><head><title>Valid Page Title Here</title></head><body><h1>Hi</h1></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response('', { status: 404 });
    };

    const withAll = await auditUrl('https://example.com/', {
      categories: ['seo'],
      fetchImpl: mockFetch,
    });
    const withIgnored = await auditUrl('https://example.com/', {
      categories: ['seo'],
      ignoreChecks: ['meta-description', 'canonical-link', 'robots-txt', 'sitemap-xml'],
      fetchImpl: mockFetch,
    });

    expect(withAll.score).toBeLessThan(100);
    expect(withIgnored.score).toBe(100);
  });
});

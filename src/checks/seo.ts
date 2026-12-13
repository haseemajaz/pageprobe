import { fetchResource } from '../fetcher.js';
import type { CheckResult } from '../types.js';
import type { AuditContext } from './context.js';

function parseRobotsTxt(content: string): { blocksAll: boolean; sitemapUrls: string[] } {
  const lines = content.split(/\r?\n/);
  let currentAgents: string[] = [];
  let inStarGroup = false;
  let blocksAll = false;
  const sitemapUrls: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      currentAgents = [];
      inStarGroup = false;
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === 'user-agent') {
      currentAgents.push(value);
      inStarGroup = currentAgents.some((agent) => agent === '*');
    } else if (field === 'disallow' && inStarGroup && value === '/') {
      blocksAll = true;
    } else if (field === 'sitemap' && value) {
      sitemapUrls.push(value);
    }
  }

  return { blocksAll, sitemapUrls };
}

/**
 * Runs on-page and technical SEO checks (title, description, canonical, H1, robots.txt, sitemap, JSON-LD).
 */
export async function runSeoChecks(ctx: AuditContext): Promise<CheckResult[]> {
  const { url, parsed, options } = ctx;
  const checks: CheckResult[] = [];

  // 1. <title> tag
  const title = parsed.title?.trim() ?? '';
  if (!title) {
    checks.push({
      id: 'title-tag',
      category: 'seo',
      title: 'Title Tag',
      status: 'fail',
      weight: 20,
      message: 'Missing or empty <title> tag.',
      recommendation: 'Add a unique, descriptive <title> between 15 and 65 characters.',
    });
  } else if (title.length < 15 || title.length > 65) {
    checks.push({
      id: 'title-tag',
      category: 'seo',
      title: 'Title Tag',
      status: 'warn',
      weight: 20,
      message: `<title> length is ${title.length} chars (recommended: 15-65).`,
      recommendation: 'Keep the <title> concise and descriptive (15-65 characters) to avoid SERP truncation.',
      details: { length: title.length, title },
    });
  } else {
    checks.push({
      id: 'title-tag',
      category: 'seo',
      title: 'Title Tag',
      status: 'pass',
      weight: 20,
      message: `<title> is well-sized (${title.length} chars).`,
      details: { length: title.length, title },
    });
  }

  // 2. Meta description
  const description =
    parsed.metas.find((m) => m.name === 'description')?.content?.trim() ?? '';
  if (!description) {
    checks.push({
      id: 'meta-description',
      category: 'seo',
      title: 'Meta Description',
      status: 'fail',
      weight: 18,
      message: 'Missing <meta name="description"> tag.',
      recommendation: 'Add a compelling meta description between 50 and 165 characters.',
    });
  } else if (description.length < 50 || description.length > 165) {
    checks.push({
      id: 'meta-description',
      category: 'seo',
      title: 'Meta Description',
      status: 'warn',
      weight: 18,
      message: `Meta description length is ${description.length} chars (recommended: 50-165).`,
      recommendation: 'Adjust meta description length to 50-165 characters for optimal search snippets.',
      details: { length: description.length },
    });
  } else {
    checks.push({
      id: 'meta-description',
      category: 'seo',
      title: 'Meta Description',
      status: 'pass',
      weight: 18,
      message: `Meta description is well-sized (${description.length} chars).`,
      details: { length: description.length },
    });
  }

  // 3. Canonical link: present, and pointing at this page's final URL
  const canonical = parsed.links.find((l) => l.rel.split(/\s+/).includes('canonical'));
  if (canonical?.href?.trim()) {
    const normalizePath = (pathname: string): string =>
      pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    let resolved: URL | undefined;
    try {
      resolved = new URL(canonical.href.trim(), url);
    } catch {
      resolved = undefined;
    }
    if (!resolved || (resolved.protocol !== 'http:' && resolved.protocol !== 'https:')) {
      checks.push({
        id: 'canonical-link',
        category: 'seo',
        title: 'Canonical URL',
        status: 'warn',
        weight: 12,
        message: `Canonical link is not a valid http(s) URL (${canonical.href}).`,
        recommendation:
          'Set <link rel="canonical"> to the absolute http(s) URL of the preferred version of this page.',
        details: { canonical: canonical.href, finalUrl: url.toString() },
      });
    } else if (
      resolved.origin === url.origin &&
      normalizePath(resolved.pathname) === normalizePath(url.pathname) &&
      resolved.search === url.search
    ) {
      checks.push({
        id: 'canonical-link',
        category: 'seo',
        title: 'Canonical URL',
        status: 'pass',
        weight: 12,
        message: `Canonical link matches the final URL (${resolved.toString()}).`,
        details: { canonical: resolved.toString(), finalUrl: url.toString() },
      });
    } else {
      checks.push({
        id: 'canonical-link',
        category: 'seo',
        title: 'Canonical URL',
        status: 'warn',
        weight: 12,
        message: `Canonical link points to ${resolved.toString()}, which differs from the final URL ${url.toString()}.`,
        recommendation:
          'Point the canonical at the preferred URL for this page, or remove it if this page should be indexed as-is. A canonical to another origin or path tells search engines to index that URL instead.',
        details: { canonical: resolved.toString(), finalUrl: url.toString() },
      });
    }
  } else {
    checks.push({
      id: 'canonical-link',
      category: 'seo',
      title: 'Canonical URL',
      status: 'warn',
      weight: 12,
      message: 'Missing <link rel="canonical"> tag.',
      recommendation: 'Add <link rel="canonical" href="..."> to prevent duplicate-content indexing issues.',
    });
  }

  // 4. H1 heading
  const nonEmptyH1s = parsed.headings.filter((h) => h.level === 1 && h.text.trim().length > 0);
  if (nonEmptyH1s.length === 0) {
    checks.push({
      id: 'h1-heading',
      category: 'seo',
      title: 'Primary H1 Heading',
      status: 'fail',
      weight: 15,
      message: 'No non-empty <h1> heading found.',
      recommendation: 'Include a single clear <h1> describing the main topic of the page.',
    });
  } else if (nonEmptyH1s.length > 1) {
    checks.push({
      id: 'h1-heading',
      category: 'seo',
      title: 'Primary H1 Heading',
      status: 'warn',
      weight: 15,
      message: `Found ${nonEmptyH1s.length} <h1> headings (recommended: 1).`,
      recommendation: 'Prefer a single primary <h1> and use <h2>-<h6> for subsections.',
    });
  } else {
    checks.push({
      id: 'h1-heading',
      category: 'seo',
      title: 'Primary H1 Heading',
      status: 'pass',
      weight: 15,
      message: 'Single non-empty <h1> heading present.',
    });
  }

  // 5. robots.txt + 6. sitemap.xml
  const robotsUrl = new URL('/robots.txt', url.origin).toString();
  const robotsRes = await fetchResource(robotsUrl, {
    ...options,
    needBody: true,
    allowedOrigin: url.origin,
  });

  let discoveredSitemaps: string[] = [];
  if (robotsRes.status >= 200 && robotsRes.status < 300 && robotsRes.body !== undefined) {
    const parsedRobots = parseRobotsTxt(robotsRes.body);
    discoveredSitemaps = parsedRobots.sitemapUrls;
    if (parsedRobots.blocksAll) {
      checks.push({
        id: 'robots-txt',
        category: 'seo',
        title: 'robots.txt',
        status: 'fail',
        weight: 15,
        message: 'robots.txt blocks all crawlers (User-agent: * / Disallow: /).',
        recommendation: 'Update robots.txt if this site is meant to be indexed by search engines.',
      });
    } else {
      checks.push({
        id: 'robots-txt',
        category: 'seo',
        title: 'robots.txt',
        status: 'pass',
        weight: 15,
        message: 'robots.txt is accessible and permits crawling.',
      });
    }
  } else {
    checks.push({
      id: 'robots-txt',
      category: 'seo',
      title: 'robots.txt',
      status: 'warn',
      weight: 15,
      message: `robots.txt not found (status ${robotsRes.status || 'network error'}).`,
      recommendation: 'Add a /robots.txt file at your domain root referencing your sitemap.',
    });
  }

  const sitemapTarget = discoveredSitemaps[0]
    ? new URL(discoveredSitemaps[0], url.origin).toString()
    : new URL('/sitemap.xml', url.origin).toString();
  const sitemapRes = await fetchResource(sitemapTarget, {
    ...options,
    needBody: true,
    allowedOrigin: url.origin,
  });

  if (
    sitemapRes.status >= 200 &&
    sitemapRes.status < 300 &&
    sitemapRes.body &&
    /<(urlset|sitemapindex)\b/i.test(sitemapRes.body)
  ) {
    checks.push({
      id: 'sitemap-xml',
      category: 'seo',
      title: 'XML Sitemap',
      status: 'pass',
      weight: 12,
      message: `Valid XML sitemap found at ${sitemapTarget}.`,
    });
  } else {
    checks.push({
      id: 'sitemap-xml',
      category: 'seo',
      title: 'XML Sitemap',
      status: 'warn',
      weight: 12,
      message: `Valid XML sitemap not found at ${sitemapTarget}.`,
      recommendation: 'Publish a valid /sitemap.xml and declare it in robots.txt.',
    });
  }

  // 7. JSON-LD Structured Data
  const jsonLdScripts = parsed.scripts.filter(
    (s) => s.type?.toLowerCase().trim() === 'application/ld+json',
  );
  if (jsonLdScripts.length === 0) {
    checks.push({
      id: 'structured-data',
      category: 'seo',
      title: 'Structured Data (JSON-LD)',
      status: 'info',
      weight: 0,
      message: 'No <script type="application/ld+json"> blocks found.',
      recommendation: 'Consider adding Schema.org JSON-LD markup for richer search results.',
    });
  } else {
    let invalidCount = 0;
    for (const script of jsonLdScripts) {
      try {
        JSON.parse(script.textContent);
      } catch {
        invalidCount++;
      }
    }

    if (invalidCount > 0) {
      checks.push({
        id: 'structured-data',
        category: 'seo',
        title: 'Structured Data (JSON-LD)',
        status: 'fail',
        weight: 10,
        message: `${invalidCount} of ${jsonLdScripts.length} JSON-LD script(s) contain invalid JSON.`,
        recommendation: 'Fix syntax errors in your <script type="application/ld+json"> blocks.',
      });
    } else {
      checks.push({
        id: 'structured-data',
        category: 'seo',
        title: 'Structured Data (JSON-LD)',
        status: 'pass',
        weight: 10,
        message: `Found ${jsonLdScripts.length} valid JSON-LD structured data block(s).`,
      });
    }
  }

  // 8. Client-side rendered (SPA) shell advisory
  const hasJsBundle = parsed.scripts.some(
    (s) => Boolean(s.src) || s.type?.toLowerCase().trim() === 'module',
  );
  if (
    parsed.bodyTextLength < 80 &&
    hasJsBundle &&
    (parsed.hasSpaMountRoot || parsed.headings.length === 0)
  ) {
    checks.push({
      id: 'csr-shell',
      category: 'seo',
      title: 'Client-Side Rendering (SPA Shell)',
      status: 'info',
      weight: 0,
      message: `Minimal initial HTML detected (${parsed.bodyTextLength} chars of body text) with JS bundle scripts — page likely renders on the client. Static checks (H1, landmarks, links) may not reflect JS-rendered DOM.`,
      recommendation:
        'Consider SSR, SSG, or prerendering for public pages that depend on search engine indexing and social previews.',
    });
  }

  return checks;
}

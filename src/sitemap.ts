import { fetchResource, normalizeUrl } from './fetcher.js';
import { decodeHtmlEntities } from './html.js';
import type { AuditOptions } from './types.js';

export interface ParsedSitemap {
  urls: string[];
  nestedSitemaps: string[];
}

const MAX_NESTED_SITEMAPS = 3;

function extractLocs(block: string): string[] {
  const locs: string[] = [];
  const locRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(block)) !== null) {
    const raw = decodeHtmlEntities(match[1] ?? '').trim();
    if (raw) locs.push(raw);
  }
  return locs;
}

/**
 * Parses `<urlset>` and `<sitemapindex>` XML documents into page URLs and nested sitemap URLs.
 */
export function parseSitemapXml(xml: string): ParsedSitemap {
  const urls: string[] = [];
  const nestedSitemaps: string[] = [];

  const sitemapBlockRegex = /<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi;
  let smMatch: RegExpExecArray | null;
  while ((smMatch = sitemapBlockRegex.exec(xml)) !== null) {
    nestedSitemaps.push(...extractLocs(smMatch[1] ?? ''));
  }

  const urlBlockRegex = /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = urlBlockRegex.exec(xml)) !== null) {
    urls.push(...extractLocs(urlMatch[1] ?? ''));
  }

  // Fallback for minimal <urlset> without standard <url> wrappers
  if (urls.length === 0 && nestedSitemaps.length === 0 && /<urlset\b/i.test(xml)) {
    urls.push(...extractLocs(xml));
  }

  return { urls, nestedSitemaps };
}

function extractRobotsSitemap(robotsBody: string): string | undefined {
  for (const line of robotsBody.split(/\r?\n/)) {
    const cleaned = line.replace(/#.*$/, '').trim();
    const match = /^sitemap\s*:\s*(.+)$/i.exec(cleaned);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

/**
 * Discovers unique page URLs from a site's robots.txt / sitemap.xml or an explicit sitemap XML URL.
 */
export async function discoverSitemapUrls(
  siteOrSitemapUrl: string,
  options: AuditOptions & { maxPages?: number } = {},
): Promise<{ sitemapUrl: string; urls: string[] }> {
  const normalized = normalizeUrl(siteOrSitemapUrl);
  const parsedUrl = new URL(normalized);
  const maxPages = options.maxPages ?? 10;

  let sitemapUrl: string;
  if (parsedUrl.pathname.toLowerCase().endsWith('.xml')) {
    sitemapUrl = parsedUrl.toString();
  } else {
    const robotsUrl = new URL('/robots.txt', parsedUrl.origin).toString();
    const robotsRes = await fetchResource(robotsUrl, {
      ...options,
      needBody: true,
      allowedOrigin: parsedUrl.origin,
    });
    const declaredSitemap =
      robotsRes.ok && robotsRes.body ? extractRobotsSitemap(robotsRes.body) : undefined;
    sitemapUrl = declaredSitemap
      ? new URL(declaredSitemap, parsedUrl.origin).toString()
      : new URL('/sitemap.xml', parsedUrl.origin).toString();
  }

  const rootRes = await fetchResource(sitemapUrl, {
    ...options,
    needBody: true,
    allowedOrigin: parsedUrl.origin,
  });
  if (!rootRes.ok || !rootRes.body) {
    throw new Error(
      `Failed to fetch sitemap at ${sitemapUrl} (status ${rootRes.status || rootRes.error || 'unknown'}).`,
    );
  }

  const rootParsed = parseSitemapXml(rootRes.body);
  const collected: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (rawUrl: string): void => {
    try {
      const resolved = new URL(rawUrl, sitemapUrl).toString();
      if (!seen.has(resolved)) {
        seen.add(resolved);
        collected.push(resolved);
      }
    } catch {
      // Skip malformed URLs inside sitemap
    }
  };

  for (const u of rootParsed.urls) {
    pushUnique(u);
    if (collected.length >= maxPages) break;
  }

  if (collected.length < maxPages && rootParsed.nestedSitemaps.length > 0) {
    for (const childRaw of rootParsed.nestedSitemaps.slice(0, MAX_NESTED_SITEMAPS)) {
      if (collected.length >= maxPages) break;
      let childUrl: string;
      try {
        childUrl = new URL(childRaw, sitemapUrl).toString();
      } catch {
        continue;
      }
      const childRes = await fetchResource(childUrl, {
        ...options,
        needBody: true,
        allowedOrigin: parsedUrl.origin,
      });
      if (!childRes.ok || !childRes.body) continue;
      const childParsed = parseSitemapXml(childRes.body);
      for (const u of childParsed.urls) {
        pushUnique(u);
        if (collected.length >= maxPages) break;
      }
    }
  }

  if (collected.length === 0) {
    throw new Error(`No page URLs found in sitemap at ${sitemapUrl}.`);
  }

  return { sitemapUrl: rootRes.finalUrl || sitemapUrl, urls: collected };
}

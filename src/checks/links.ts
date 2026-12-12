import { fetchResource, mapWithConcurrency } from '../fetcher.js';
import type { CheckResult } from '../types.js';
import type { AuditContext } from './context.js';

const DEFAULT_MAX_LINKS = 30;
const DEFAULT_CONCURRENCY = 6;

/**
 * Checks favicon availability, web app manifest validity, and broken page links.
 */
export async function runLinksChecks(ctx: AuditContext): Promise<CheckResult[]> {
  const { url, parsed, options } = ctx;
  const checks: CheckResult[] = [];

  // 1. Favicon check
  const iconLink = parsed.links.find((l) => {
    const tokens = l.rel.split(/\s+/);
    return tokens.includes('icon') || tokens.includes('apple-touch-icon');
  });

  const faviconCandidate = iconLink?.href
    ? new URL(iconLink.href, url.toString()).toString()
    : new URL('/favicon.ico', url.origin).toString();

  if (faviconCandidate.startsWith('data:')) {
    checks.push({
      id: 'favicon',
      category: 'links',
      title: 'Favicon',
      status: 'pass',
      weight: 15,
      message: 'Inline data-URI favicon is declared.',
    });
  } else {
    const favRes = await fetchResource(faviconCandidate, {
      ...options,
      needBody: false,
      allowedOrigin: url.origin,
    });
    if (favRes.ok) {
      checks.push({
        id: 'favicon',
        category: 'links',
        title: 'Favicon',
        status: 'pass',
        weight: 15,
        message: `Favicon resolved (${favRes.status} at ${faviconCandidate}).`,
      });
    } else {
      checks.push({
        id: 'favicon',
        category: 'links',
        title: 'Favicon',
        status: 'warn',
        weight: 15,
        message: `Favicon missing or unreachable (status ${favRes.status || 'network error'}).`,
        recommendation: 'Add a <link rel="icon" href="/favicon.ico"> or serve /favicon.ico.',
      });
    }
  }

  // 2. Web App Manifest
  const manifestLink = parsed.links.find((l) => l.rel.split(/\s+/).includes('manifest'));
  if (!manifestLink?.href) {
    checks.push({
      id: 'web-manifest',
      category: 'links',
      title: 'Web App Manifest',
      status: 'info',
      weight: 0,
      message: 'No <link rel="manifest"> declared (optional).',
    });
  } else {
    const manifestUrl = new URL(manifestLink.href, url.toString()).toString();
    const manifestRes = await fetchResource(manifestUrl, {
      ...options,
      needBody: true,
      allowedOrigin: url.origin,
    });
    let validJson = false;
    if (manifestRes.ok && manifestRes.body) {
      try {
        JSON.parse(manifestRes.body);
        validJson = true;
      } catch {
        validJson = false;
      }
    }

    if (manifestRes.ok && validJson) {
      checks.push({
        id: 'web-manifest',
        category: 'links',
        title: 'Web App Manifest',
        status: 'pass',
        weight: 10,
        message: `Valid web manifest found (${manifestUrl}).`,
      });
    } else {
      checks.push({
        id: 'web-manifest',
        category: 'links',
        title: 'Web App Manifest',
        status: 'warn',
        weight: 10,
        message: `Declared web manifest is invalid or unreachable (${manifestUrl}).`,
        recommendation: 'Ensure the manifest URL returns HTTP 200 with valid JSON.',
      });
    }
  }

  // 3. Broken links check
  const maxLinks = options.maxLinks ?? DEFAULT_MAX_LINKS;
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();

  for (const anchor of parsed.anchors) {
    const rawHref = anchor.href?.trim();
    if (!rawHref) continue;
    if (
      rawHref.startsWith('#') ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('tel:') ||
      rawHref.startsWith('javascript:')
    ) {
      continue;
    }

    try {
      const resolved = new URL(rawHref, url.toString());
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      resolved.hash = '';
      const normalized = resolved.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        uniqueUrls.push(normalized);
      }
    } catch {
      // Ignore unparseable hrefs
    }

    if (uniqueUrls.length >= maxLinks) break;
  }

  if (uniqueUrls.length === 0 || maxLinks <= 0) {
    checks.push({
      id: 'broken-links',
      category: 'links',
      title: 'Page Links',
      status: 'info',
      weight: 0,
      message: maxLinks <= 0 ? 'Link checking disabled (--max-links 0).' : 'No HTTP(S) links found to verify.',
    });
    return checks;
  }

  const linkResults = await mapWithConcurrency(uniqueUrls, concurrency, async (targetUrl) => {
    const res = await fetchResource(targetUrl, {
      ...options,
      needBody: false,
      allowedOrigin: url.origin,
    });
    const isExternal = new URL(targetUrl).origin !== url.origin;
    return { targetUrl, res, isExternal };
  });

  const broken: Array<{ url: string; status: number; error?: string }> = [];
  const restrictedExternal: Array<{ url: string; status: number }> = [];

  for (const item of linkResults) {
    const { status, ok, error } = item.res;
    if (ok) continue;

    // External sites commonly return 403/429 to automated link checkers (anti-bot protection)
    if (item.isExternal && (status === 403 || status === 429)) {
      restrictedExternal.push({ url: item.targetUrl, status });
      continue;
    }

    broken.push({ url: item.targetUrl, status, error });
  }

  if (broken.length > 0) {
    checks.push({
      id: 'broken-links',
      category: 'links',
      title: 'Page Links',
      status: 'fail',
      weight: 75,
      message: `${broken.length} of ${uniqueUrls.length} checked link(s) are broken.`,
      recommendation: 'Fix or remove broken href targets returning 4xx/5xx or network errors.',
      details: { checked: uniqueUrls.length, broken: broken.slice(0, 15), restrictedExternal },
    });
  } else if (restrictedExternal.length > 0) {
    checks.push({
      id: 'broken-links',
      category: 'links',
      title: 'Page Links',
      status: 'pass',
      weight: 75,
      message: `All ${uniqueUrls.length} checked link(s) passed (${restrictedExternal.length} external link(s) returned 403/429 bot-protection).`,
      details: { checked: uniqueUrls.length, restrictedExternal },
    });
  } else {
    checks.push({
      id: 'broken-links',
      category: 'links',
      title: 'Page Links',
      status: 'pass',
      weight: 75,
      message: `All ${uniqueUrls.length} checked link(s) returned healthy responses.`,
      details: { checked: uniqueUrls.length },
    });
  }

  return checks;
}

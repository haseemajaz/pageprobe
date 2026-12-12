import { fetchResource } from '../fetcher.js';
import type { CheckResult } from '../types.js';
import type { AuditContext } from './context.js';

function getMetaContent(ctx: AuditContext, key: string): string {
  const target = key.toLowerCase();
  const match = ctx.parsed.metas.find(
    (m) => m.property === target || m.name === target,
  );
  return match?.content?.trim() ?? '';
}

/**
 * Runs Open Graph and Twitter/X social card checks, including live og:image verification.
 */
export async function runSocialChecks(ctx: AuditContext): Promise<CheckResult[]> {
  const { url, options } = ctx;
  const checks: CheckResult[] = [];

  // 1. og:title
  const ogTitle = getMetaContent(ctx, 'og:title');
  checks.push(
    ogTitle
      ? {
          id: 'og-title',
          category: 'social',
          title: 'Open Graph Title (og:title)',
          status: 'pass',
          weight: 20,
          message: 'og:title is present.',
        }
      : {
          id: 'og-title',
          category: 'social',
          title: 'Open Graph Title (og:title)',
          status: 'warn',
          weight: 20,
          message: 'Missing <meta property="og:title">.',
          recommendation: 'Add og:title so link previews display an accurate headline.',
        },
  );

  // 2. og:description
  const ogDescription = getMetaContent(ctx, 'og:description');
  checks.push(
    ogDescription
      ? {
          id: 'og-description',
          category: 'social',
          title: 'Open Graph Description (og:description)',
          status: 'pass',
          weight: 18,
          message: 'og:description is present.',
        }
      : {
          id: 'og-description',
          category: 'social',
          title: 'Open Graph Description (og:description)',
          status: 'warn',
          weight: 18,
          message: 'Missing <meta property="og:description">.',
          recommendation: 'Add og:description to improve social share cards.',
        },
  );

  // 3. og:url & og:type
  const ogUrl = getMetaContent(ctx, 'og:url');
  const ogType = getMetaContent(ctx, 'og:type');
  if (ogUrl && ogType) {
    checks.push({
      id: 'og-url-type',
      category: 'social',
      title: 'Open Graph URL & Type',
      status: 'pass',
      weight: 12,
      message: `og:url and og:type (${ogType}) are set.`,
    });
  } else {
    const missing = [!ogUrl && 'og:url', !ogType && 'og:type'].filter(Boolean).join(', ');
    checks.push({
      id: 'og-url-type',
      category: 'social',
      title: 'Open Graph URL & Type',
      status: 'warn',
      weight: 12,
      message: `Missing Open Graph metadata: ${missing}.`,
      recommendation: 'Include og:url and og:type (e.g., "website" or "article").',
    });
  }

  // 4. Twitter Card
  const twitterCard = getMetaContent(ctx, 'twitter:card');
  checks.push(
    twitterCard
      ? {
          id: 'twitter-card',
          category: 'social',
          title: 'Twitter / X Card',
          status: 'pass',
          weight: 15,
          message: `twitter:card is set (${twitterCard}).`,
        }
      : {
          id: 'twitter-card',
          category: 'social',
          title: 'Twitter / X Card',
          status: 'warn',
          weight: 15,
          message: 'Missing <meta name="twitter:card">.',
          recommendation: 'Add <meta name="twitter:card" content="summary_large_image">.',
        },
  );

  // 5. og:image live verification
  const ogImage = getMetaContent(ctx, 'og:image') || getMetaContent(ctx, 'og:image:url');
  if (!ogImage) {
    checks.push({
      id: 'og-image',
      category: 'social',
      title: 'Open Graph Image (og:image)',
      status: 'fail',
      weight: 30,
      message: 'Missing <meta property="og:image">.',
      recommendation: 'Add a 1200x630 og:image URL for rich previews on Slack, Discord, X, and LinkedIn.',
    });
  } else {
    let resolvedImageUrl: string;
    try {
      resolvedImageUrl = new URL(ogImage, url.toString()).toString();
    } catch {
      checks.push({
        id: 'og-image',
        category: 'social',
        title: 'Open Graph Image (og:image)',
        status: 'fail',
        weight: 30,
        message: `Invalid og:image URL: "${ogImage}".`,
        recommendation: 'Provide a valid absolute or root-relative image URL in og:image.',
      });
      return checks;
    }

    const res = await fetchResource(resolvedImageUrl, {
      ...options,
      needBody: false,
      allowedOrigin: url.origin,
    });
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const isImageType = !contentType || contentType.startsWith('image/');

    if (res.ok && isImageType) {
      checks.push({
        id: 'og-image',
        category: 'social',
        title: 'Open Graph Image (og:image)',
        status: 'pass',
        weight: 30,
        message: `og:image is reachable (${res.status}${contentType ? `, ${contentType.split(';')[0]}` : ''}).`,
        details: { url: resolvedImageUrl },
      });
    } else {
      checks.push({
        id: 'og-image',
        category: 'social',
        title: 'Open Graph Image (og:image)',
        status: 'fail',
        weight: 30,
        message: `og:image failed verification (status ${res.status || 'network error'}, content-type: ${contentType || 'unknown'}).`,
        recommendation: 'Ensure og:image returns HTTP 200 with a valid image/* Content-Type.',
        details: { url: resolvedImageUrl, status: res.status, contentType },
      });
    }
  }

  return checks;
}

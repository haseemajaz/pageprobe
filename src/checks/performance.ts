import type { CheckResult } from '../types.js';
import type { AuditContext } from './context.js';

/**
 * Runs network and document-level performance best-practice checks.
 */
export async function runPerformanceChecks(ctx: AuditContext): Promise<CheckResult[]> {
  const { page, parsed } = ctx;
  const checks: CheckResult[] = [];

  // 1. TTFB
  const ttfb = page.ttfbMs;
  if (ttfb <= 600) {
    checks.push({
      id: 'ttfb',
      category: 'performance',
      title: 'Time to First Byte (TTFB)',
      status: 'pass',
      weight: 25,
      message: `Fast server response (${ttfb} ms).`,
      details: { ttfbMs: ttfb },
    });
  } else if (ttfb <= 1500) {
    checks.push({
      id: 'ttfb',
      category: 'performance',
      title: 'Time to First Byte (TTFB)',
      status: 'warn',
      weight: 25,
      message: `Moderate TTFB (${ttfb} ms; target < 600 ms).`,
      recommendation: 'Enable edge caching, CDN, or optimize server rendering latency.',
      details: { ttfbMs: ttfb },
    });
  } else {
    checks.push({
      id: 'ttfb',
      category: 'performance',
      title: 'Time to First Byte (TTFB)',
      status: 'fail',
      weight: 25,
      message: `Slow TTFB (${ttfb} ms; target < 600 ms).`,
      recommendation: 'Investigate slow backend queries or missing CDN caching.',
      details: { ttfbMs: ttfb },
    });
  }

  // 2. HTTP Compression
  const encoding = (page.headers.get('content-encoding') ?? '').toLowerCase();
  if (page.bytes < 1024) {
    checks.push({
      id: 'compression',
      category: 'performance',
      title: 'HTTP Compression',
      status: 'info',
      weight: 0,
      message: `HTML payload is small (${page.bytes} bytes); compression optional.`,
    });
  } else if (/\b(br|gzip|zstd|deflate)\b/.test(encoding)) {
    checks.push({
      id: 'compression',
      category: 'performance',
      title: 'HTTP Compression',
      status: 'pass',
      weight: 18,
      message: `Response compressed with ${encoding}.`,
    });
  } else {
    checks.push({
      id: 'compression',
      category: 'performance',
      title: 'HTTP Compression',
      status: 'warn',
      weight: 18,
      message: 'No Brotli or gzip Content-Encoding header detected.',
      recommendation: 'Enable Brotli (br) or gzip compression on your server or CDN.',
    });
  }

  // 3. Cache-Control / ETag
  const cacheControl = page.headers.get('cache-control');
  const etag = page.headers.get('etag');
  if (cacheControl || etag) {
    checks.push({
      id: 'cache-control',
      category: 'performance',
      title: 'Caching Headers',
      status: 'pass',
      weight: 15,
      message: cacheControl
        ? `Cache-Control configured (${cacheControl}).`
        : 'ETag validation header present.',
    });
  } else {
    checks.push({
      id: 'cache-control',
      category: 'performance',
      title: 'Caching Headers',
      status: 'warn',
      weight: 15,
      message: 'Missing Cache-Control and ETag headers.',
      recommendation: 'Set Cache-Control or ETag headers to improve repeat-visit performance.',
    });
  }

  // 4. HTML document size
  const kb = Math.round((page.bytes / 1024) * 10) / 10;
  if (page.bytes <= 150 * 1024) {
    checks.push({
      id: 'html-size',
      category: 'performance',
      title: 'HTML Payload Size',
      status: 'pass',
      weight: 15,
      message: `HTML size is lightweight (${kb} KB).`,
      details: { bytes: page.bytes },
    });
  } else if (page.bytes <= 500 * 1024) {
    checks.push({
      id: 'html-size',
      category: 'performance',
      title: 'HTML Payload Size',
      status: 'warn',
      weight: 15,
      message: `HTML size is large (${kb} KB; recommended <= 150 KB).`,
      recommendation: 'Reduce inline scripts/SVGs or oversized serialized hydration payloads.',
      details: { bytes: page.bytes },
    });
  } else {
    checks.push({
      id: 'html-size',
      category: 'performance',
      title: 'HTML Payload Size',
      status: 'fail',
      weight: 15,
      message: `HTML size is excessive (${kb} KB; recommended <= 150 KB).`,
      recommendation: 'Trim inline data blobs and split heavy scripts out of the initial HTML.',
      details: { bytes: page.bytes },
    });
  }

  // 5. Render-blocking <head> scripts
  const blockingScripts = parsed.scripts.filter(
    (s) =>
      s.inHead &&
      Boolean(s.src) &&
      !s.async &&
      !s.defer &&
      s.type?.toLowerCase().trim() !== 'module',
  );
  if (blockingScripts.length > 0) {
    checks.push({
      id: 'render-blocking-scripts',
      category: 'performance',
      title: 'Render-Blocking Scripts',
      status: 'warn',
      weight: 15,
      message: `Found ${blockingScripts.length} synchronous <script src> tag(s) in <head>.`,
      recommendation: 'Add defer, async, or type="module" to non-critical scripts in <head>.',
      details: { scripts: blockingScripts.map((s) => s.src) },
    });
  } else {
    checks.push({
      id: 'render-blocking-scripts',
      category: 'performance',
      title: 'Render-Blocking Scripts',
      status: 'pass',
      weight: 15,
      message: 'No synchronous render-blocking scripts detected in <head>.',
    });
  }

  // 6. Image dimensions (CLS prevention)
  if (parsed.images.length === 0) {
    checks.push({
      id: 'image-dimensions',
      category: 'performance',
      title: 'Image Dimensions (CLS)',
      status: 'info',
      weight: 0,
      message: 'No <img> elements found to check for explicit dimensions.',
    });
  } else {
    const missingDimensions = parsed.images.filter((img) => !img.width || !img.height);
    if (missingDimensions.length > 0) {
      checks.push({
        id: 'image-dimensions',
        category: 'performance',
        title: 'Image Dimensions (CLS)',
        status: 'warn',
        weight: 12,
        message: `${missingDimensions.length} of ${parsed.images.length} <img> element(s) lack width/height attributes.`,
        recommendation: 'Set explicit width and height attributes on images to prevent Cumulative Layout Shift.',
      });
    } else {
      checks.push({
        id: 'image-dimensions',
        category: 'performance',
        title: 'Image Dimensions (CLS)',
        status: 'pass',
        weight: 12,
        message: `All ${parsed.images.length} <img> element(s) declare width and height.`,
      });
    }
  }

  return checks;
}

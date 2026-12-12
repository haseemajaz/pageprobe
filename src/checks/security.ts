import { fetchResource, isLocalHost } from '../fetcher.js';
import type { CheckResult } from '../types.js';
import type { AuditContext } from './context.js';

/**
 * Runs security hygiene checks against HTTP response headers and HTML assets.
 */
export async function runSecurityChecks(ctx: AuditContext): Promise<CheckResult[]> {
  const { page, url, parsed } = ctx;
  const headers = page.headers;
  const isHttps = url.protocol === 'https:';
  const local = isLocalHost(url);
  const checks: CheckResult[] = [];

  // 1. HTTPS enabled
  if (isHttps) {
    checks.push({
      id: 'https-enabled',
      category: 'security',
      title: 'HTTPS Encryption',
      status: 'pass',
      weight: 20,
      message: 'Page is served over HTTPS.',
    });
  } else if (local) {
    checks.push({
      id: 'https-enabled',
      category: 'security',
      title: 'HTTPS Encryption',
      status: 'warn',
      weight: 20,
      message: 'Local target is served over HTTP.',
      recommendation: 'Ensure production deployments enforce HTTPS.',
    });
  } else {
    checks.push({
      id: 'https-enabled',
      category: 'security',
      title: 'HTTPS Encryption',
      status: 'fail',
      weight: 20,
      message: 'Page is served over unencrypted HTTP.',
      recommendation: 'Serve the site over HTTPS and redirect all HTTP traffic to HTTPS.',
    });
  }

  // 2. HSTS header
  const hsts = headers.get('strict-transport-security');
  if (!isHttps || local) {
    checks.push({
      id: 'hsts-header',
      category: 'security',
      title: 'Strict-Transport-Security (HSTS)',
      status: 'info',
      weight: 0,
      message: 'HSTS check skipped for non-HTTPS or local targets.',
    });
  } else if (hsts && /max-age=\d+/i.test(hsts)) {
    checks.push({
      id: 'hsts-header',
      category: 'security',
      title: 'Strict-Transport-Security (HSTS)',
      status: 'pass',
      weight: 12,
      message: `HSTS header configured (${hsts}).`,
    });
  } else {
    checks.push({
      id: 'hsts-header',
      category: 'security',
      title: 'Strict-Transport-Security (HSTS)',
      status: 'warn',
      weight: 12,
      message: 'Missing Strict-Transport-Security header.',
      recommendation: 'Add "Strict-Transport-Security: max-age=31536000; includeSubDomains" over HTTPS.',
    });
  }

  // 3. Content-Security-Policy (header or meta http-equiv)
  const cspHeader = headers.get('content-security-policy');
  const cspMeta = parsed.metas.find(
    (m) => m.httpEquiv === 'content-security-policy' && Boolean(m.content?.trim()),
  )?.content;
  const cspValue = cspHeader || cspMeta || '';

  if (cspValue.trim()) {
    checks.push({
      id: 'csp-header',
      category: 'security',
      title: 'Content-Security-Policy (CSP)',
      status: 'pass',
      weight: 15,
      message: cspHeader ? 'CSP header is present.' : 'CSP meta policy is present.',
    });
  } else {
    checks.push({
      id: 'csp-header',
      category: 'security',
      title: 'Content-Security-Policy (CSP)',
      status: 'warn',
      weight: 15,
      message: 'No Content-Security-Policy header or meta tag found.',
      recommendation: 'Configure a Content-Security-Policy to mitigate XSS and data injection attacks.',
    });
  }

  // 4. X-Content-Type-Options
  const xcto = headers.get('x-content-type-options');
  if (xcto?.toLowerCase().includes('nosniff')) {
    checks.push({
      id: 'x-content-type-options',
      category: 'security',
      title: 'X-Content-Type-Options',
      status: 'pass',
      weight: 10,
      message: 'X-Content-Type-Options is set to nosniff.',
    });
  } else {
    checks.push({
      id: 'x-content-type-options',
      category: 'security',
      title: 'X-Content-Type-Options',
      status: 'warn',
      weight: 10,
      message: 'Missing "X-Content-Type-Options: nosniff" header.',
      recommendation: 'Add "X-Content-Type-Options: nosniff" to prevent MIME-type sniffing.',
    });
  }

  // 5. Frame protection (X-Frame-Options or CSP frame-ancestors)
  const xfo = headers.get('x-frame-options');
  const hasFrameAncestors = /frame-ancestors\s+/i.test(cspValue);
  if (xfo || hasFrameAncestors) {
    checks.push({
      id: 'frame-protection',
      category: 'security',
      title: 'Clickjacking Protection',
      status: 'pass',
      weight: 10,
      message: hasFrameAncestors
        ? 'Protected via CSP frame-ancestors directive.'
        : `Protected via X-Frame-Options (${xfo}).`,
    });
  } else {
    checks.push({
      id: 'frame-protection',
      category: 'security',
      title: 'Clickjacking Protection',
      status: 'warn',
      weight: 10,
      message: 'Missing X-Frame-Options header and CSP frame-ancestors directive.',
      recommendation: 'Add "X-Frame-Options: SAMEORIGIN" or CSP "frame-ancestors \'self\'".',
    });
  }

  // 6. Referrer-Policy
  const referrerPolicy = headers.get('referrer-policy');
  if (referrerPolicy?.trim()) {
    checks.push({
      id: 'referrer-policy',
      category: 'security',
      title: 'Referrer-Policy',
      status: 'pass',
      weight: 8,
      message: `Referrer-Policy is set (${referrerPolicy}).`,
    });
  } else {
    checks.push({
      id: 'referrer-policy',
      category: 'security',
      title: 'Referrer-Policy',
      status: 'warn',
      weight: 8,
      message: 'Missing Referrer-Policy header.',
      recommendation: 'Set "Referrer-Policy: strict-origin-when-cross-origin" to control referrer leakage.',
    });
  }

  // 7. Permissions-Policy
  const permissionsPolicy = headers.get('permissions-policy');
  if (permissionsPolicy?.trim()) {
    checks.push({
      id: 'permissions-policy',
      category: 'security',
      title: 'Permissions-Policy',
      status: 'pass',
      weight: 5,
      message: 'Permissions-Policy header is configured.',
    });
  } else {
    checks.push({
      id: 'permissions-policy',
      category: 'security',
      title: 'Permissions-Policy',
      status: 'info',
      weight: 0,
      message: 'Permissions-Policy header is not set (optional hardening).',
      recommendation: 'Consider adding Permissions-Policy to restrict unused browser APIs.',
    });
  }

  // 8. Server technology leak (X-Powered-By)
  const poweredBy = headers.get('x-powered-by');
  if (poweredBy?.trim()) {
    checks.push({
      id: 'server-tech-leak',
      category: 'security',
      title: 'Technology Stack Exposure',
      status: 'warn',
      weight: 6,
      message: `X-Powered-By header exposes backend stack (${poweredBy}).`,
      recommendation: 'Disable or strip the X-Powered-By header in production.',
    });
  } else {
    checks.push({
      id: 'server-tech-leak',
      category: 'security',
      title: 'Technology Stack Exposure',
      status: 'pass',
      weight: 6,
      message: 'No X-Powered-By header exposed.',
    });
  }

  // 9. Mixed content check
  if (isHttps) {
    const insecureAssets = Array.from(
      new Set(
        parsed.assetUrls.filter((asset) => asset.trim().toLowerCase().startsWith('http://')),
      ),
    );
    if (insecureAssets.length > 0) {
      checks.push({
        id: 'mixed-content',
        category: 'security',
        title: 'Mixed Content',
        status: 'fail',
        weight: 16,
        message: `Found ${insecureAssets.length} insecure http:// asset URL(s) on an HTTPS page.`,
        recommendation: 'Update all script, stylesheet, image, and media URLs to use https://.',
        details: { urls: insecureAssets.slice(0, 10) },
      });
    } else {
      checks.push({
        id: 'mixed-content',
        category: 'security',
        title: 'Mixed Content',
        status: 'pass',
        weight: 16,
        message: 'No http:// mixed-content assets detected.',
      });
    }
  } else {
    checks.push({
      id: 'mixed-content',
      category: 'security',
      title: 'Mixed Content',
      status: 'info',
      weight: 0,
      message: 'Mixed-content check applies only to HTTPS pages.',
    });
  }

  // 10. External target="_blank" links without rel="noopener"
  const externalBlankLinks = parsed.anchors.filter((a) => {
    if (!a.href || a.target?.toLowerCase().trim() !== '_blank') return false;
    try {
      const targetUrl = new URL(a.href, url.toString());
      return (
        (targetUrl.protocol === 'http:' || targetUrl.protocol === 'https:') &&
        targetUrl.origin !== url.origin
      );
    } catch {
      return false;
    }
  });

  if (externalBlankLinks.length === 0) {
    checks.push({
      id: 'unsafe-target-blank',
      category: 'security',
      title: 'External target="_blank" Links',
      status: 'info',
      weight: 0,
      message: 'No external target="_blank" links found.',
    });
  } else {
    const unsafeLinks = externalBlankLinks.filter((a) => {
      const relTokens = (a.rel ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      return !relTokens.includes('noopener') && !relTokens.includes('noreferrer');
    });

    if (unsafeLinks.length > 0) {
      checks.push({
        id: 'unsafe-target-blank',
        category: 'security',
        title: 'External target="_blank" Links',
        status: 'warn',
        weight: 6,
        message: `${unsafeLinks.length} external target="_blank" link(s) omit rel="noopener" or rel="noreferrer".`,
        recommendation: 'Add rel="noopener noreferrer" to external target="_blank" links.',
        details: { urls: unsafeLinks.map((a) => a.href).slice(0, 10) },
      });
    } else {
      checks.push({
        id: 'unsafe-target-blank',
        category: 'security',
        title: 'External target="_blank" Links',
        status: 'pass',
        weight: 6,
        message: `All ${externalBlankLinks.length} external target="_blank" link(s) include rel="noopener" or rel="noreferrer".`,
      });
    }
  }

  // 11. RFC 9116 /.well-known/security.txt
  const securityTxtUrl = new URL('/.well-known/security.txt', url.origin).toString();
  const secTxtRes = await fetchResource(securityTxtUrl, {
    ...ctx.options,
    needBody: true,
    allowedOrigin: url.origin,
  });
  if (
    secTxtRes.status >= 200 &&
    secTxtRes.status < 300 &&
    secTxtRes.body &&
    /^\s*contact\s*:/im.test(secTxtRes.body)
  ) {
    checks.push({
      id: 'security-txt',
      category: 'security',
      title: 'security.txt (RFC 9116)',
      status: 'pass',
      weight: 4,
      message: 'Valid /.well-known/security.txt file found.',
    });
  } else {
    checks.push({
      id: 'security-txt',
      category: 'security',
      title: 'security.txt (RFC 9116)',
      status: 'info',
      weight: 0,
      message: 'No /.well-known/security.txt file found (optional security disclosure standard).',
      recommendation: 'Consider publishing /.well-known/security.txt with a Contact: directive.',
    });
  }

  return checks;
}

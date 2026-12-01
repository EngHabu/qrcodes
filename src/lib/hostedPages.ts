import { encodeVCard, normalizeVCardPhones } from './encoders';
import type {
  HostedPageData,
  HostedRecord,
  HostedRecordKind,
  HostedRedirectData,
  VCardPayload,
  VCardPhoneType,
} from './types';

const PHONE_TYPE_LABELS: Record<VCardPhoneType, string> = {
  CELL: 'Mobile',
  WORK: 'Work Phone',
  HOME: 'Home Phone',
  FAX: 'Fax',
  OTHER: 'Phone',
};

export const REPO_OWNER = 'EngHabu';
export const REPO_NAME = 'qrcodes';
export const REPO_BRANCH = 'main';
export const PAGES_BASE_URL = 'https://enghabu.github.io/qrcodes';

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const RESERVED_SLUGS = new Set(['index', 'assets', 'r', 'p', 'data', 'api', 'new', 'edit']);

export function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 64);
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function validateSlug(slug: string): { valid: boolean; error?: string } {
  if (!slug) {
    return { valid: false, error: 'Enter a slug (e.g. my-link or conference-2026).' };
  }
  if (!SLUG_REGEX.test(slug)) {
    return {
      valid: false,
      error: 'Slug must be 1–64 lowercase letters, numbers, or hyphens (cannot start/end with a hyphen).',
    };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { valid: false, error: `"${slug}" is a reserved path name. Choose another slug.` };
  }
  return { valid: true };
}

/**
 * Strictly validates a redirect URL: only http:// and https:// are permitted.
 * Rejects javascript:, data:, vbscript:, file:, protocol-relative //, and control characters.
 */
export function validateHttpUrl(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a destination URL.' };
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { valid: false, error: 'URL contains invalid control characters.' };
  }
  if (trimmed.startsWith('//')) {
    return { valid: false, error: 'Protocol-relative URLs are not allowed. Use https:// or http://.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a full, valid URL starting with https:// or http://.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Disallowed URL scheme "${parsed.protocol}". Only https:// and http:// are allowed.`,
    };
  }
  return { valid: true, normalized: parsed.href };
}

/**
 * Validates URLs for hosted public page link buttons: allows https:, http:, mailto:, tel: only.
 */
export function validateSafeLinkUrl(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, error: 'Enter a link URL.' };
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { valid: false, error: 'Link URL contains invalid control characters.' };
  }
  if (trimmed.startsWith('//')) {
    return { valid: false, error: 'Protocol-relative URLs are not allowed.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid URL (https://, http://, mailto:, or tel:).' };
  }
  const allowed = new Set(['http:', 'https:', 'mailto:', 'tel:']);
  if (!allowed.has(parsed.protocol)) {
    return {
      valid: false,
      error: `Disallowed link scheme "${parsed.protocol}". Only http, https, mailto, and tel are allowed.`,
    };
  }
  return { valid: true, normalized: parsed.href };
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely serializes JSON for embedding inside a <script type="application/json"> tag.
 * Escapes <, >, &, U+2028, and U+2029 so </script> breakout is impossible.
 */
export function serializeSafeJsonForScriptTag(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function getHostedRepoPath(kind: HostedRecordKind, slug: string): string {
  const slugCheck = validateSlug(slug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error ?? 'Invalid slug');
  }
  return kind === 'redirect' ? `public/r/${slug}/index.html` : `public/p/${slug}/index.html`;
}

export function getHostedPublicUrl(kind: HostedRecordKind, slug: string): string {
  const slugCheck = validateSlug(slug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error ?? 'Invalid slug');
  }
  return kind === 'redirect'
    ? `${PAGES_BASE_URL}/r/${slug}/`
    : `${PAGES_BASE_URL}/p/${slug}/`;
}

/**
 * Generates an XSS-hardened static HTML redirect page for /r/<slug>/index.html.
 * User input is NEVER interpolated into executable JavaScript; the static script
 * parses the escaped JSON metadata block and re-verifies http:/https: before redirecting.
 */
export function generateRedirectHtml(data: HostedRedirectData): string {
  const slugCheck = validateSlug(data.slug);
  if (!slugCheck.valid) throw new Error(slugCheck.error);

  const urlCheck = validateHttpUrl(data.targetUrl);
  if (!urlCheck.valid || !urlCheck.normalized) throw new Error(urlCheck.error);

  const safeUrl = urlCheck.normalized;
  const escapedUrl = escapeHtml(safeUrl);
  const titleText = data.title.trim() || `Redirecting to ${safeUrl}`;
  const escapedTitle = escapeHtml(titleText);

  const metaPayload: HostedRedirectData = {
    kind: 'redirect',
    slug: data.slug,
    targetUrl: safeUrl,
    title: data.title.trim(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  const safeJson = serializeSafeJsonForScriptTag(metaPayload);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none';" />
  <meta name="referrer" content="no-referrer" />
  <meta http-equiv="refresh" content="0; url=${escapedUrl}" />
  <title>${escapedTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
    .card { max-width: 32rem; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 1rem; padding: 1.75rem; text-align: center; }
    h1 { font-size: 1.15rem; margin: 0 0 0.75rem; }
    p { color: #cbd5e1; font-size: 0.92rem; word-break: break-all; margin: 0 0 1.25rem; }
    a { display: inline-block; background: #38bdf8; color: #0f172a; font-weight: 600; text-decoration: none; padding: 0.65rem 1.25rem; border-radius: 0.5rem; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${escapedTitle}</h1>
    <p>Redirecting to ${escapedUrl}</p>
    <a href="${escapedUrl}" rel="noopener noreferrer">Continue to destination</a>
  </main>
  <script id="qr-meta" type="application/json">${safeJson}</script>
  <script>
    (function () {
      try {
        var el = document.getElementById('qr-meta');
        if (!el || !el.textContent) return;
        var meta = JSON.parse(el.textContent);
        var target = new URL(meta.targetUrl);
        if (target.protocol === 'http:' || target.protocol === 'https:') {
          window.location.replace(target.href);
        }
      } catch (_) {}
    })();
  </script>
</body>
</html>
`;
}

/**
 * Generates an XSS-hardened, zero-JS static HTML page for /p/<slug>/index.html.
 * CSP blocks all scripts (`default-src 'none'; style-src 'unsafe-inline'`),
 * all text is strictly HTML-escaped, and all link schemes are strictly validated.
 */
export function generateHostedPageHtml(data: HostedPageData): string {
  const slugCheck = validateSlug(data.slug);
  if (!slugCheck.valid) throw new Error(slugCheck.error);

  const sanitizedLinks: Array<{ label: string; url: string }> = [];
  for (const link of data.links) {
    if (!link.url.trim() && !link.label.trim()) continue;
    const check = validateSafeLinkUrl(link.url);
    if (!check.valid || !check.normalized) {
      throw new Error(`Invalid link "${link.label || link.url}": ${check.error}`);
    }
    sanitizedLinks.push({
      label: link.label.trim() || check.normalized,
      url: check.normalized,
    });
  }

  let vcardDownloadHtml = '';
  let vcardDetailsHtml = '';
  let normalizedVCardMeta: Partial<VCardPayload> | undefined;
  if (data.pageType === 'vcard' && data.vcard) {
    const phones = normalizeVCardPhones(data.vcard)
      .map((entry) => ({
        type: entry.type,
        number: entry.number.trim().replace(/[\r\n]+/g, ''),
      }))
      .filter((entry) => entry.number.length > 0);

    const fullVCard: VCardPayload = {
      firstName: data.vcard.firstName ?? '',
      lastName: data.vcard.lastName ?? '',
      organization: data.vcard.organization ?? '',
      title: data.vcard.title ?? '',
      phones,
      email: data.vcard.email ?? '',
      url: data.vcard.url ?? '',
      street: data.vcard.street ?? '',
      city: data.vcard.city ?? '',
      state: data.vcard.state ?? '',
      zip: data.vcard.zip ?? '',
      country: data.vcard.country ?? '',
      note: data.vcard.note ?? '',
    };

    if (fullVCard.url.trim()) {
      const urlCheck = validateHttpUrl(fullVCard.url);
      if (!urlCheck.valid) {
        throw new Error(`Invalid vCard website URL: ${urlCheck.error}`);
      }
      fullVCard.url = urlCheck.normalized!;
    }

    normalizedVCardMeta = {
      ...data.vcard,
      phones,
      url: fullVCard.url,
    };
    delete normalizedVCardMeta.phone;

    const vcfString = encodeVCard(fullVCard);
    const vcfHref = `data:text/vcard;charset=utf-8,${encodeURIComponent(vcfString)}`;
    const filename = `${data.slug}.vcf`;

    const rows: string[] = [];
    if (fullVCard.organization.trim()) {
      rows.push(`<div><dt>Organization</dt><dd>${escapeHtml(fullVCard.organization.trim())}</dd></div>`);
    }
    if (fullVCard.title.trim()) {
      rows.push(`<div><dt>Role</dt><dd>${escapeHtml(fullVCard.title.trim())}</dd></div>`);
    }
    for (const phoneEntry of fullVCard.phones) {
      const cleanTel = phoneEntry.number.replace(/[\s()-]+/g, '');
      const label = PHONE_TYPE_LABELS[phoneEntry.type] ?? 'Phone';
      rows.push(
        `<div><dt>${escapeHtml(label)}</dt><dd><a href="${escapeHtml(`tel:${cleanTel}`)}">${escapeHtml(
          phoneEntry.number,
        )}</a></dd></div>`,
      );
    }
    if (fullVCard.email.trim()) {
      rows.push(
        `<div><dt>Email</dt><dd><a href="${escapeHtml(`mailto:${fullVCard.email.trim()}`)}">${escapeHtml(
          fullVCard.email.trim(),
        )}</a></dd></div>`,
      );
    }
    if (fullVCard.url.trim()) {
      rows.push(
        `<div><dt>Website</dt><dd><a href="${escapeHtml(
          fullVCard.url,
        )}" rel="noopener noreferrer">${escapeHtml(fullVCard.url)}</a></dd></div>`,
      );
    }

    if (rows.length > 0) {
      vcardDetailsHtml = `<dl class="meta-list">${rows.join('')}</dl>`;
    }
    vcardDownloadHtml = `<a class="btn-primary" href="${escapeHtml(vcfHref)}" download="${escapeHtml(
      filename,
    )}">Save Contact (.vcf)</a>`;
  }

  const title = data.title.trim() || data.slug;
  const escapedTitle = escapeHtml(title);
  const subtitleHtml = data.subtitle.trim()
    ? `<p class="subtitle">${escapeHtml(data.subtitle.trim())}</p>`
    : '';
  const bodyHtml = data.body.trim()
    ? `<div class="body-text">${escapeHtml(data.body.trim())}</div>`
    : '';

  const linksHtml =
    sanitizedLinks.length > 0
      ? `<nav class="links" aria-label="Links">${sanitizedLinks
          .map(
            (l) =>
              `<a class="link-btn" href="${escapeHtml(l.url)}" rel="noopener noreferrer">${escapeHtml(
                l.label,
              )}</a>`,
          )
          .join('')}</nav>`
      : '';

  const metaPayload: HostedPageData = {
    kind: 'page',
    slug: data.slug,
    pageType: data.pageType,
    title,
    subtitle: data.subtitle.trim(),
    body: data.body.trim(),
    links: sanitizedLinks,
    vcard: data.pageType === 'vcard' ? normalizedVCardMeta : undefined,
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  const safeJson = serializeSafeJsonForScriptTag(metaPayload);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';" />
  <meta name="referrer" content="no-referrer" />
  <title>${escapedTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: linear-gradient(160deg, #0f172a 0%, #1e293b 100%); color: #f8fafc; min-height: 100vh; margin: 0; padding: 2rem 1rem; display: flex; align-items: center; justify-content: center; }
    .card { width: 100%; max-width: 30rem; background: rgba(30, 41, 59, 0.92); border: 1px solid #334155; border-radius: 1.25rem; padding: 2rem; box-shadow: 0 24px 48px rgba(0, 0, 0, 0.35); }
    h1 { font-size: 1.5rem; margin: 0 0 0.35rem; letter-spacing: -0.02em; }
    .subtitle { color: #94a3b8; margin: 0 0 1.25rem; font-size: 0.98rem; }
    .body-text { color: #e2e8f0; line-height: 1.6; white-space: pre-wrap; margin-bottom: 1.5rem; font-size: 0.96rem; }
    .links { display: flex; flex-direction: column; gap: 0.7rem; margin-top: 1rem; }
    .link-btn { display: block; text-align: center; padding: 0.8rem 1rem; border-radius: 0.75rem; background: #0f172a; border: 1px solid #334155; color: #f8fafc; text-decoration: none; font-weight: 500; transition: border-color 0.15s, background 0.15s; }
    .link-btn:hover { border-color: #38bdf8; background: #172554; }
    .meta-list { margin: 1rem 0 1.25rem; padding: 0; display: flex; flex-direction: column; gap: 0.65rem; }
    .meta-list div { display: flex; justify-content: space-between; gap: 1rem; border-bottom: 1px solid #334155; padding-bottom: 0.5rem; font-size: 0.92rem; }
    .meta-list dt { color: #94a3b8; }
    .meta-list dd { margin: 0; text-align: right; word-break: break-word; }
    .meta-list a { color: #38bdf8; text-decoration: none; }
    .btn-primary { display: block; text-align: center; background: #38bdf8; color: #0f172a; font-weight: 700; text-decoration: none; padding: 0.85rem 1.25rem; border-radius: 0.75rem; margin-top: 1rem; }
    footer { margin-top: 1.75rem; text-align: center; font-size: 0.78rem; color: #64748b; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${escapedTitle}</h1>
    ${subtitleHtml}
    ${bodyHtml}
    ${vcardDetailsHtml}
    ${vcardDownloadHtml}
    ${linksHtml}
    <footer>Public page hosted on GitHub Pages</footer>
  </main>
  <script id="qr-meta" type="application/json">${safeJson}</script>
</body>
</html>
`;
}

/**
 * Extracts embedded HostedRecord metadata from a generated HTML file (for listing/editing).
 */
export function parseHostedRecordFromHtml(html: string): HostedRecord | null {
  const match = html.match(/<script\s+id="qr-meta"\s+type="application\/json">([\s\S]*?)<\/script>/i);
  if (!match || !match[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as Partial<HostedRecord>;
    if (parsed.kind === 'redirect' && typeof parsed.slug === 'string' && typeof parsed.targetUrl === 'string') {
      return {
        kind: 'redirect',
        slug: parsed.slug,
        targetUrl: parsed.targetUrl,
        title: typeof parsed.title === 'string' ? parsed.title : '',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    if (parsed.kind === 'page' && typeof parsed.slug === 'string') {
      return {
        kind: 'page',
        slug: parsed.slug,
        pageType: parsed.pageType === 'text' || parsed.pageType === 'vcard' ? parsed.pageType : 'bio',
        title: typeof parsed.title === 'string' ? parsed.title : '',
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
        body: typeof parsed.body === 'string' ? parsed.body : '',
        links: Array.isArray(parsed.links) ? parsed.links : [],
        vcard: parsed.vcard,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds a zero-token GitHub "Create new file" URL prefilled with path and file content.
 */
export function buildGitHubNewFileUrl(repoPath: string, content: string, commitMessage: string): string {
  const params = new URLSearchParams();
  params.set('filename', repoPath);
  params.set('value', content);
  params.set('message', commitMessage);
  return `https://github.com/${REPO_OWNER}/${REPO_NAME}/new/${REPO_BRANCH}?${params.toString()}`;
}

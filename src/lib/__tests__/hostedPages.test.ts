import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHostedSlug, listHostedSlugs, publishHostedFile } from '../githubApi';
import {
  buildEncryptedPublicUrl,
  decryptHostedRecord,
  encryptHostedRecord,
  extractEncryptionKey,
  generateEncryptionKey,
  isValidEncryptionKey,
} from '../hostedCrypto';
import {
  buildGitHubEditFileUrl,
  buildGitHubNewFileUrl,
  generateEncryptedHostedHtml,
  generateHostedPageHtml,
  generateRedirectHtml,
  getHostedPublicUrl,
  getHostedRepoPath,
  normalizeSlug,
  parseEditQueryFromLocation,
  parseEncryptedEnvelopeFromHtml,
  parseHostedQrUrl,
  parseHostedRecordFromHtml,
  sanitizeSlugInput,
  validateHttpUrl,
  validateSafeLinkUrl,
  validateSlug,
} from '../hostedPages';

describe('Hosted Pages Security & XSS Prevention', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates and normalizes slugs safely while allowing hyphens during typing', () => {
    expect(sanitizeSlugInput('my-')).toBe('my-');
    expect(sanitizeSlugInput('My Campaign ')).toBe('my-campaign-');
    expect(sanitizeSlugInput('---my--link')).toBe('my-link');
    expect(normalizeSlug('  My Campaign_2026! ')).toBe('my-campaign-2026');
    expect(validateSlug('demo-link').valid).toBe(true);
    expect(validateSlug('../etc/passwd').valid).toBe(false);
    expect(validateSlug('a/b').valid).toBe(false);
    expect(validateSlug('-bad').valid).toBe(false);
    expect(validateSlug('index').valid).toBe(false);
    expect(validateSlug('').valid).toBe(false);
  });

  it('skips invalid or reserved directories when listing hosted slugs', async () => {
    const validHtml = generateRedirectHtml({
      kind: 'redirect',
      slug: 'demo-link',
      targetUrl: 'https://example.com',
      title: 'Demo',
      updatedAt: '2026-11-30T00:00:00Z',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/contents/public/r?')) {
        return new Response(
          JSON.stringify([
            { name: 'Invalid_Folder', path: 'public/r/Invalid_Folder', type: 'dir', sha: '1' },
            { name: 'api', path: 'public/r/api', type: 'dir', sha: '2' },
            { name: 'demo-link', path: 'public/r/demo-link', type: 'dir', sha: '3' },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/contents/public/r/demo-link/index.html')) {
        return new Response(
          JSON.stringify({
            sha: 'abc',
            encoding: 'base64',
            path: 'public/r/demo-link/index.html',
            content: Buffer.from(validHtml, 'utf8').toString('base64'),
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const items = await listHostedSlugs();
    expect(items).toHaveLength(1);
    expect(items[0]?.slug).toBe('demo-link');
    expect(items[0]?.record?.kind).toBe('redirect');
  });

  it('rejects dangerous URL schemes in redirects and hosted links', () => {
    const dangerous = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      '   javascript:void(0)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      '//evil.example.com/phish',
      'https://example.com/\nX-Header: bad',
    ];

    for (const bad of dangerous) {
      expect(validateHttpUrl(bad).valid, `redirect should reject ${bad}`).toBe(false);
      expect(validateSafeLinkUrl(bad).valid, `link should reject ${bad}`).toBe(false);
    }

    expect(validateHttpUrl('https://example.com/a?b=1').valid).toBe(true);
    expect(validateHttpUrl('http://example.com').valid).toBe(true);
    expect(validateHttpUrl('mailto:hi@example.com').valid).toBe(false);

    expect(validateSafeLinkUrl('mailto:hi@example.com').valid).toBe(true);
    expect(validateSafeLinkUrl('tel:+15550100').valid).toBe(true);
  });

  it('escapes XSS vectors and prevents </script> breakout in redirect HTML', () => {
    const html = generateRedirectHtml({
      kind: 'redirect',
      slug: 'safe-redir',
      targetUrl: 'https://example.com/search?q="><script>alert(1)</script>',
      title: '</title><script>alert("xss")</script><img src=x onerror=alert(1)>',
      updatedAt: '2026-11-30T00:00:00Z',
    });

    // Must not contain raw injected tags or unescaped breakout
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('</title><script>');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain('&lt;/title&gt;&lt;script&gt;');

    // Embedded JSON metadata must escape </script> so parsing round-trips safely
    const parsed = parseHostedRecordFromHtml(html);
    expect(parsed?.kind).toBe('redirect');
    if (parsed?.kind === 'redirect') {
      expect(parsed.slug).toBe('safe-redir');
      expect(parsed.title).toContain('</title><script>alert("xss")</script>');
      expect(parsed.targetUrl.startsWith('https://example.com/search')).toBe(true);
    }
  });

  it('throws when attempting to generate redirect HTML with javascript: URL', () => {
    expect(() =>
      generateRedirectHtml({
        kind: 'redirect',
        slug: 'bad-redir',
        targetUrl: 'javascript:alert(1)',
        title: 'Bad',
        updatedAt: '2026-11-30T00:00:00Z',
      }),
    ).toThrow(/Disallowed URL scheme/i);
  });

  it('generates zero-JS CSP-protected static HTML for hosted pages and escapes all fields', () => {
    const html = generateHostedPageHtml({
      kind: 'page',
      slug: 'public-bio',
      pageType: 'vcard',
      title: '<script>evil()</script> & Co.',
      subtitle: '" onclick="alert(1)',
      body: 'Hello <b>world</b> </script><script>alert(2)</script>',
      links: [
        { label: '<img src=x onerror=alert(3)>Site', url: 'https://example.com/?a=1&b=2' },
        { label: 'Email', url: 'mailto:public@example.com' },
      ],
      vcard: {
        firstName: 'Ada',
        lastName: '<script>x</script>',
        organization: 'Open Lab',
        phones: [
          { type: 'CELL', number: '+1-555-0100' },
          { type: 'WORK', number: '+1-555-0199' },
        ],
        emails: [
          { type: 'HOME', address: 'personal@example.com' },
          { type: 'WORK', address: 'work@example.com' },
        ],
        url: 'https://example.com',
        street: '123 Maker Way',
        city: 'San Francisco',
        state: 'CA',
        zip: '94107',
        country: 'USA',
        note: 'Reward if found',
      },
      updatedAt: '2026-11-30T00:00:00Z',
    });

    // Zero executable script blocks allowed by CSP
    expect(html).toContain("content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';\"");
    expect(html).not.toContain('<script>evil()</script>');
    expect(html).not.toContain('<img src=x onerror=alert(3)>');
    expect(html).not.toContain('" onclick="alert(1)"');
    expect(html).toContain('Save Contact (.vcf)');
    expect(html).toContain('data:text/vcard;charset=utf-8,');
    expect(html).toContain('<dt>Mobile</dt><dd><a href="tel:+15550100">+1-555-0100</a></dd>');
    expect(html).toContain('<dt>Work Phone</dt><dd><a href="tel:+15550199">+1-555-0199</a></dd>');
    expect(html).toContain('<dt>Personal Email</dt><dd><a href="mailto:personal@example.com">personal@example.com</a></dd>');
    expect(html).toContain('<dt>Work Email</dt><dd><a href="mailto:work@example.com">work@example.com</a></dd>');
    expect(html).toContain('123 Maker Way · San Francisco, CA · 94107 · USA');
    expect(html).toContain('Reward if found');
    expect(html).toContain(encodeURIComponent('TEL;TYPE=CELL:+1-555-0100'));
    expect(html).toContain(encodeURIComponent('TEL;TYPE=WORK:+1-555-0199'));
    expect(html).toContain(encodeURIComponent('EMAIL;TYPE=HOME:personal@example.com'));
    expect(html).toContain(encodeURIComponent('EMAIL;TYPE=WORK:work@example.com'));

    // Only the non-executable application/json script block exists
    const scriptTags = html.match(/<script\b[^>]*>/gi) ?? [];
    expect(scriptTags).toHaveLength(1);
    expect(scriptTags[0]).toContain('type="application/json"');

    // Round-trip metadata parsing
    const parsed = parseHostedRecordFromHtml(html);
    expect(parsed?.kind).toBe('page');
    if (parsed?.kind === 'page') {
      expect(parsed.title).toBe('<script>evil()</script> & Co.');
      expect(parsed.links).toHaveLength(2);
      expect(parsed.vcard?.phones).toEqual([
        { type: 'CELL', number: '+1-555-0100' },
        { type: 'WORK', number: '+1-555-0199' },
      ]);
      expect(parsed.vcard?.emails).toEqual([
        { type: 'HOME', address: 'personal@example.com' },
        { type: 'WORK', address: 'work@example.com' },
      ]);
      expect(parsed.vcard?.street).toBe('123 Maker Way');
    }
  });

  it('encrypts hosted vCard records with AES-128-GCM (#key fragment) leaving zero plaintext in HTML', async () => {
    const key = generateEncryptionKey();
    expect(isValidEncryptionKey(key)).toBe(true);
    const fullUrl = buildEncryptedPublicUrl('https://enghabu.github.io/qrcodes/p/bag/', key);
    expect(extractEncryptionKey(fullUrl)).toBe(key);

    const secretRecord = {
      kind: 'page' as const,
      slug: 'bag',
      pageType: 'vcard' as const,
      title: 'Secret Traveler',
      subtitle: 'Call if lost',
      body: 'Private note',
      links: [],
      vcard: {
        firstName: 'Secret',
        lastName: 'Traveler',
        phones: [
          { type: 'CELL' as const, number: '+1-415-555-9876' },
          { type: 'HOME' as const, number: '+1-415-555-4321' },
        ],
        emails: [
          { type: 'HOME' as const, address: 'secret-home@example.net' },
          { type: 'WORK' as const, address: 'secret-work@example.net' },
        ],
        street: '742 Evergreen Terrace',
        city: 'Springfield',
        state: 'OR',
        zip: '97477',
        country: 'USA',
      },
      updatedAt: '2026-12-01T00:00:00Z',
    };

    const envelope = await encryptHostedRecord(secretRecord, key);
    const html = generateEncryptedHostedHtml(envelope);

    // Zero sensitive plaintext in committed HTML
    expect(html).not.toContain('Secret Traveler');
    expect(html).not.toContain('+1-415-555-9876');
    expect(html).not.toContain('secret-home@example.net');
    expect(html).not.toContain('742 Evergreen Terrace');
    expect(html).not.toContain(key);
    expect(html).toContain("script-src 'self'; connect-src 'none';");
    expect(html).toContain('<script src="../../decrypt.js" defer></script>');

    // Envelope round-trip & decryption
    const parsedEnvelope = parseEncryptedEnvelopeFromHtml(html);
    expect(parsedEnvelope).not.toBeNull();
    const decrypted = await decryptHostedRecord(parsedEnvelope!, key);
    expect(decrypted).toEqual(secretRecord);

    // Wrong key must fail authentication
    const wrongKey = generateEncryptionKey();
    await expect(decryptHostedRecord(parsedEnvelope!, wrongKey)).rejects.toThrow();
  });

  it('rejects javascript: links in hosted public pages', () => {
    expect(() =>
      generateHostedPageHtml({
        kind: 'page',
        slug: 'bad-page',
        pageType: 'bio',
        title: 'Test',
        subtitle: '',
        body: '',
        links: [{ label: 'Click me', url: 'javascript:alert(1)' }],
        updatedAt: '2026-11-30T00:00:00Z',
      }),
    ).toThrow(/Disallowed link scheme/i);
  });

  it('builds repo paths, public URLs, and zero-token GitHub new-file URLs', () => {
    expect(getHostedRepoPath('redirect', 'promo')).toBe('public/r/promo/index.html');
    expect(getHostedPublicUrl('redirect', 'promo')).toBe(
      'https://enghabu.github.io/qrcodes/r/promo/',
    );
    expect(getHostedRepoPath('page', 'bio')).toBe('public/p/bio/index.html');
    expect(getHostedPublicUrl('page', 'bio')).toBe('https://enghabu.github.io/qrcodes/p/bio/');

    const ghUrl = buildGitHubNewFileUrl('public/r/promo/index.html', '<html></html>', 'Add promo');
    expect(ghUrl).toContain('https://github.com/EngHabu/qrcodes/new/main?');
    expect(ghUrl).toContain('filename=public%2Fr%2Fpromo%2Findex.html');
    expect(buildGitHubEditFileUrl('public/p/bio/index.html')).toBe(
      'https://github.com/EngHabu/qrcodes/edit/main/public/p/bio/index.html',
    );
  });

  it('parses hosted QR URLs and ?edit= deep links with #key fragments', () => {
    const key = generateEncryptionKey();

    expect(parseHostedQrUrl(`https://enghabu.github.io/qrcodes/p/luggage-tag/#${key}`)).toEqual({
      kind: 'page',
      slug: 'luggage-tag',
      key,
    });
    expect(parseHostedQrUrl('https://enghabu.github.io/qrcodes/r/promo')).toEqual({
      kind: 'redirect',
      slug: 'promo',
      key: undefined,
    });
    expect(parseHostedQrUrl(`p/alaa#${key}`)).toEqual({
      kind: 'page',
      slug: 'alaa',
      key,
    });
    expect(parseHostedQrUrl('https://enghabu.github.io/qrcodes/')).toBeNull();
    expect(parseHostedQrUrl('p/../etc')).toBeNull();

    expect(parseEditQueryFromLocation('?edit=p/luggage-tag', `#${key}`)).toEqual({
      kind: 'page',
      slug: 'luggage-tag',
      key,
    });
    expect(parseEditQueryFromLocation('?edit=r/promo', '')).toEqual({
      kind: 'redirect',
      slug: 'promo',
      key: undefined,
    });
    expect(parseEditQueryFromLocation('', `#${key}`)).toBeNull();
  });

  it('fetches individual slugs via raw CDN (with API fallback) and publishes updates with latest SHA', async () => {
    const key = generateEncryptionKey();
    const record = {
      kind: 'page' as const,
      slug: 'luggage-tag',
      pageType: 'vcard' as const,
      title: 'Test Bag',
      subtitle: '',
      body: '',
      links: [],
      updatedAt: '2026-12-01T00:00:00Z',
    };
    const encHtml = generateEncryptedHostedHtml(await encryptHostedRecord(record, key));

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://raw.githubusercontent.com/EngHabu/qrcodes/main/public/p/luggage-tag/index.html')) {
        return new Response(encHtml, { status: 200 });
      }
      if (url.includes('/contents/public/p/luggage-tag/index.html') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            sha: 'existing-sha-123',
            encoding: 'base64',
            path: 'public/p/luggage-tag/index.html',
            content: Buffer.from(encHtml, 'utf8').toString('base64'),
          }),
          { status: 200 },
        );
      }
      if (url.includes('/contents/public/p/luggage-tag/index.html') && init?.method === 'PUT') {
        const payload = JSON.parse(String(init.body)) as { sha?: string; message?: string };
        expect(payload.sha).toBe('existing-sha-123');
        expect(payload.message).toContain('Update hosted QR page: luggage-tag');
        return new Response(
          JSON.stringify({ commit: { html_url: 'https://github.com/EngHabu/qrcodes/commit/abc' } }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const fetched = await fetchHostedSlug('page', 'luggage-tag');
    expect(fetched?.encrypted).toBe(true);
    expect(fetched?.envelope).toBeDefined();

    const published = await publishHostedFile({
      token: 'github_pat_test_token',
      kind: 'page',
      slug: 'luggage-tag',
      htmlContent: encHtml,
    });
    expect(published.updated).toBe(true);
    expect(published.commitUrl).toBe('https://github.com/EngHabu/qrcodes/commit/abc');
    expect(fetchMock).toHaveBeenCalled();
  });
});

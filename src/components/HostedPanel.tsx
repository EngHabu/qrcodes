import {
  AlertTriangle,
  Download,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getNextDefaultPhoneType,
  normalizeVCardPhones,
  VCARD_PHONE_TYPES,
} from '../lib/encoders';
import {
  clearStoredPat,
  listHostedSlugs,
  loadStoredPat,
  publishHostedFile,
  saveStoredPat,
} from '../lib/githubApi';
import {
  buildGitHubNewFileUrl,
  generateHostedPageHtml,
  generateRedirectHtml,
  getHostedPublicUrl,
  getHostedRepoPath,
  normalizeSlug,
  REPO_NAME,
  REPO_OWNER,
  sanitizeSlugInput,
  validateHttpUrl,
  validateSlug,
} from '../lib/hostedPages';
import type {
  HostedLinkItem,
  HostedPageData,
  HostedRecordKind,
  HostedRedirectData,
  HostedRepoFile,
  VCardPhone,
  VCardPhoneType,
} from '../lib/types';

export interface HostedDraftState {
  kind: HostedRecordKind;
  slug: string;
  redirectTarget: string;
  redirectTitle: string;
  pageType: 'bio' | 'text' | 'vcard';
  pageTitle: string;
  pageSubtitle: string;
  pageBody: string;
  links: HostedLinkItem[];
  vcardFirst: string;
  vcardLast: string;
  vcardOrg: string;
  vcardTitle: string;
  vcardPhones: VCardPhone[];
  vcardEmail: string;
  vcardUrl: string;
}

export function createDefaultHostedDraft(): HostedDraftState {
  return {
    kind: 'redirect',
    slug: 'demo-link',
    redirectTarget: 'https://github.com/EngHabu/qrcodes',
    redirectTitle: 'QR Studio Project',
    pageType: 'bio',
    pageTitle: 'Alex Rivera',
    pageSubtitle: 'Builder & Engineer',
    pageBody: 'Public links and contact details.',
    links: [{ label: 'GitHub', url: 'https://github.com/EngHabu' }],
    vcardFirst: 'Alex',
    vcardLast: 'Rivera',
    vcardOrg: 'Public Org',
    vcardTitle: 'Engineer',
    vcardPhones: [{ type: 'CELL', number: '' }],
    vcardEmail: 'hello@example.com',
    vcardUrl: 'https://example.com',
  };
}

interface HostedPanelProps {
  draft: HostedDraftState;
  onChange: (next: HostedDraftState) => void;
}

export function HostedPanel({ draft, onChange }: HostedPanelProps) {
  const [token, setToken] = useState('');
  const [persistLocal, setPersistLocal] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<{
    type: 'success' | 'error';
    message: string;
    commitUrl?: string;
    publicUrl?: string;
  } | null>(null);

  const [existingSlugs, setExistingSlugs] = useState<HostedRepoFile[]>([]);
  const [loadingSlugs, setLoadingSlugs] = useState(false);
  const [slugListError, setSlugListError] = useState<string | null>(null);

  useEffect(() => {
    const stored = loadStoredPat();
    if (stored.token) {
      setToken(stored.token);
      setPersistLocal(stored.persistLocal);
    }
  }, []);

  const handleTokenChange = (nextToken: string) => {
    setToken(nextToken);
    saveStoredPat(nextToken, persistLocal);
  };

  const handlePersistChange = (checked: boolean) => {
    setPersistLocal(checked);
    saveStoredPat(token, checked);
  };

  const handleLogout = () => {
    setToken('');
    setPersistLocal(false);
    clearStoredPat();
    setPublishStatus(null);
  };

  const slugValidation = validateSlug(draft.slug);
  const redirectValidation =
    draft.kind === 'redirect' ? validateHttpUrl(draft.redirectTarget) : { valid: true };

  let generatedHtml = '';
  let generationError: string | null = null;
  let repoPath = '';
  let publicUrl = '';

  if (slugValidation.valid) {
    repoPath = getHostedRepoPath(draft.kind, draft.slug);
    publicUrl = getHostedPublicUrl(draft.kind, draft.slug);
    try {
      if (draft.kind === 'redirect') {
        const rec: HostedRedirectData = {
          kind: 'redirect',
          slug: draft.slug,
          targetUrl: draft.redirectTarget,
          title: draft.redirectTitle,
          updatedAt: new Date().toISOString(),
        };
        generatedHtml = generateRedirectHtml(rec);
      } else {
        const rec: HostedPageData = {
          kind: 'page',
          slug: draft.slug,
          pageType: draft.pageType,
          title: draft.pageTitle,
          subtitle: draft.pageSubtitle,
          body: draft.pageBody,
          links: draft.links,
          vcard:
            draft.pageType === 'vcard'
              ? {
                  firstName: draft.vcardFirst,
                  lastName: draft.vcardLast,
                  organization: draft.vcardOrg,
                  title: draft.vcardTitle,
                  phones: draft.vcardPhones,
                  email: draft.vcardEmail,
                  url: draft.vcardUrl,
                }
              : undefined,
          updatedAt: new Date().toISOString(),
        };
        generatedHtml = generateHostedPageHtml(rec);
      }
    } catch (err) {
      generationError = err instanceof Error ? err.message : 'Invalid hosted page configuration.';
    }
  } else {
    generationError = slugValidation.error ?? 'Invalid slug.';
  }

  const handlePublish = async () => {
    if (!generatedHtml || generationError) return;
    setPublishing(true);
    setPublishStatus(null);
    try {
      const result = await publishHostedFile({
        token,
        kind: draft.kind,
        slug: draft.slug,
        htmlContent: generatedHtml,
      });
      setPublishStatus({
        type: 'success',
        message: `${result.updated ? 'Updated' : 'Published'} ${result.repoPath}. GitHub Pages will deploy automatically in ~30–60s.`,
        commitUrl: result.commitUrl,
        publicUrl: result.publicUrl,
      });
    } catch (err) {
      setPublishStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Publish failed.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleLoadSlugs = async () => {
    setLoadingSlugs(true);
    setSlugListError(null);
    try {
      const items = await listHostedSlugs(token || undefined);
      setExistingSlugs(items);
    } catch (err) {
      setSlugListError(err instanceof Error ? err.message : 'Failed to list hosted slugs.');
    } finally {
      setLoadingSlugs(false);
    }
  };

  const handleSelectExisting = (item: HostedRepoFile) => {
    if (item.record?.kind === 'redirect') {
      onChange({
        ...draft,
        kind: 'redirect',
        slug: item.record.slug,
        redirectTarget: item.record.targetUrl,
        redirectTitle: item.record.title,
      });
    } else if (item.record?.kind === 'page') {
      onChange({
        ...draft,
        kind: 'page',
        slug: item.record.slug,
        pageType: item.record.pageType,
        pageTitle: item.record.title,
        pageSubtitle: item.record.subtitle,
        pageBody: item.record.body,
        links: item.record.links.length > 0 ? item.record.links : [{ label: '', url: '' }],
        vcardFirst: item.record.vcard?.firstName ?? '',
        vcardLast: item.record.vcard?.lastName ?? '',
        vcardOrg: item.record.vcard?.organization ?? '',
        vcardTitle: item.record.vcard?.title ?? '',
        vcardPhones: (() => {
          const loaded = normalizeVCardPhones(item.record.vcard);
          return loaded.length > 0 ? loaded : [{ type: 'CELL', number: '' }];
        })(),
        vcardEmail: item.record.vcard?.email ?? '',
        vcardUrl: item.record.vcard?.url ?? '',
      });
    } else {
      onChange({ ...draft, kind: item.kind, slug: item.slug });
    }
  };

  const handleDownloadHtml = () => {
    if (!generatedHtml) return;
    const blob = new Blob([generatedHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.slug}-index.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const githubNewFileUrl =
    generatedHtml && repoPath
      ? buildGitHubNewFileUrl(repoPath, generatedHtml, `Add hosted QR ${draft.kind}: ${draft.slug}`)
      : '';

  return (
    <div className="panel-section">
      {/* Prominent Security Warning */}
      <div className="danger-banner" role="alert">
        <AlertTriangle size={20} className="danger-icon" />
        <div>
          <strong>Public Repository Warning</strong>
          <p>
            Anything committed to{' '}
            <code>
              {REPO_OWNER}/{REPO_NAME}
            </code>{' '}
            is <strong>public, enumerable, and permanently recorded in git history</strong>. Never
            host private vCards, Wi-Fi passwords, personal phone numbers, or secrets here—use{' '}
            <em>Direct / Offline Mode</em> for private QR codes.
          </p>
        </div>
      </div>

      {/* Redirect vs Public Page */}
      <div className="segmented-2">
        <button
          type="button"
          className={draft.kind === 'redirect' ? 'active' : ''}
          onClick={() => onChange({ ...draft, kind: 'redirect' })}
        >
          Dynamic URL Redirect (/r/)
        </button>
        <button
          type="button"
          className={draft.kind === 'page' ? 'active' : ''}
          onClick={() => onChange({ ...draft, kind: 'page' })}
        >
          Hosted Public Page (/p/)
        </button>
      </div>

      {/* Slug */}
      <div className="control-group">
        <div className="field">
          <label htmlFor="host-slug">Short Slug</label>
          <input
            id="host-slug"
            placeholder="my-campaign"
            value={draft.slug}
            onChange={(e) => onChange({ ...draft, slug: sanitizeSlugInput(e.target.value) })}
            onBlur={() => onChange({ ...draft, slug: normalizeSlug(draft.slug) })}
          />
          {publicUrl ? (
            <span className="hint-text">
              QR encodes: <code>{publicUrl}</code> (file: <code>{repoPath}</code>)
            </span>
          ) : (
            <span className="error-text">{slugValidation.error}</span>
          )}
        </div>

        {draft.kind === 'redirect' ? (
          <>
            <div className="field">
              <label htmlFor="redir-target">Destination URL (https:// or http:// only)</label>
              <input
                id="redir-target"
                type="url"
                placeholder="https://example.com/landing"
                value={draft.redirectTarget}
                onChange={(e) => onChange({ ...draft, redirectTarget: e.target.value })}
              />
              {!redirectValidation.valid && (
                <span className="error-text">{redirectValidation.error}</span>
              )}
            </div>
            <div className="field">
              <label htmlFor="redir-title">Page Title (Optional)</label>
              <input
                id="redir-title"
                placeholder="Redirecting..."
                value={draft.redirectTitle}
                onChange={(e) => onChange({ ...draft, redirectTitle: e.target.value })}
              />
            </div>
          </>
        ) : (
          <>
            <div className="segmented-3">
              {(['bio', 'text', 'vcard'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  className={draft.pageType === pt ? 'active' : ''}
                  onClick={() => onChange({ ...draft, pageType: pt })}
                >
                  {pt === 'bio' ? 'Bio & Links' : pt === 'text' ? 'Public Note' : 'Public vCard'}
                </button>
              ))}
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="pg-title">Heading / Name</label>
                <input
                  id="pg-title"
                  value={draft.pageTitle}
                  onChange={(e) => onChange({ ...draft, pageTitle: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="pg-sub">Subtitle</label>
                <input
                  id="pg-sub"
                  value={draft.pageSubtitle}
                  onChange={(e) => onChange({ ...draft, pageSubtitle: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="pg-body">Public Text / Bio (plain text, strictly escaped)</label>
              <textarea
                id="pg-body"
                rows={3}
                value={draft.pageBody}
                onChange={(e) => onChange({ ...draft, pageBody: e.target.value })}
              />
            </div>

            {draft.pageType === 'vcard' && (
              <div className="sub-card">
                <div className="sub-label">Public Contact Card Details</div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="hvc-fn">First Name</label>
                    <input
                      id="hvc-fn"
                      value={draft.vcardFirst}
                      onChange={(e) => onChange({ ...draft, vcardFirst: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-ln">Last Name</label>
                    <input
                      id="hvc-ln"
                      value={draft.vcardLast}
                      onChange={(e) => onChange({ ...draft, vcardLast: e.target.value })}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="hvc-org">Organization</label>
                    <input
                      id="hvc-org"
                      value={draft.vcardOrg}
                      onChange={(e) => onChange({ ...draft, vcardOrg: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-title">Title</label>
                    <input
                      id="hvc-title"
                      value={draft.vcardTitle}
                      onChange={(e) => onChange({ ...draft, vcardTitle: e.target.value })}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="hvc-email">Public Email</label>
                    <input
                      id="hvc-email"
                      value={draft.vcardEmail}
                      onChange={(e) => onChange({ ...draft, vcardEmail: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-url">Website</label>
                    <input
                      id="hvc-url"
                      value={draft.vcardUrl}
                      onChange={(e) => onChange({ ...draft, vcardUrl: e.target.value })}
                    />
                  </div>
                </div>
                <div className="group-header">
                  <span className="sub-label">Public Phone Numbers</span>
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    onClick={() =>
                      onChange({
                        ...draft,
                        vcardPhones: [
                          ...draft.vcardPhones,
                          { type: getNextDefaultPhoneType(draft.vcardPhones), number: '' },
                        ],
                      })
                    }
                  >
                    <Plus size={13} /> Add Phone
                  </button>
                </div>
                {draft.vcardPhones.map((phoneEntry, idx) => (
                  <div key={idx} className="phone-edit-row">
                    <select
                      aria-label={`Public phone ${idx + 1} type`}
                      value={phoneEntry.type}
                      onChange={(e) => {
                        const next = draft.vcardPhones.map((p, i) =>
                          i === idx ? { ...p, type: e.target.value as VCardPhoneType } : p,
                        );
                        onChange({ ...draft, vcardPhones: next });
                      }}
                    >
                      {VCARD_PHONE_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      id={idx === 0 ? 'hvc-phone' : `hvc-phone-${idx}`}
                      type="tel"
                      aria-label={`Public phone ${idx + 1} number`}
                      placeholder="+1-555-0100"
                      value={phoneEntry.number}
                      onChange={(e) => {
                        const next = draft.vcardPhones.map((p, i) =>
                          i === idx ? { ...p, number: e.target.value } : p,
                        );
                        onChange({ ...draft, vcardPhones: next });
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove public phone ${idx + 1}`}
                      onClick={() =>
                        onChange({
                          ...draft,
                          vcardPhones: draft.vcardPhones.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="sub-card">
              <div className="group-header">
                <span className="sub-label">Links (https, http, mailto, tel)</span>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() =>
                    onChange({
                      ...draft,
                      links: [...draft.links, { label: '', url: '' }],
                    })
                  }
                >
                  <Plus size={13} /> Add Link
                </button>
              </div>
              {draft.links.map((link, idx) => (
                <div key={idx} className="link-edit-row">
                  <input
                    placeholder="Label"
                    value={link.label}
                    onChange={(e) => {
                      const next = draft.links.map((l, i) =>
                        i === idx ? { ...l, label: e.target.value } : l,
                      );
                      onChange({ ...draft, links: next });
                    }}
                  />
                  <input
                    placeholder="https://..."
                    value={link.url}
                    onChange={(e) => {
                      const next = draft.links.map((l, i) =>
                        i === idx ? { ...l, url: e.target.value } : l,
                      );
                      onChange({ ...draft, links: next });
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Remove link"
                    onClick={() =>
                      onChange({
                        ...draft,
                        links: draft.links.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {generationError && <p className="error-text">{generationError}</p>}
      </div>

      {/* Flow 1: GitHub Contents API with fine-grained PAT */}
      <div className="control-group">
        <div className="group-header">
          <h3>
            <KeyRound size={15} /> Option 1: Publish via GitHub API (PAT)
          </h3>
          {token && (
            <button type="button" className="btn-ghost-xs" onClick={handleLogout}>
              <LogOut size={13} /> Clear / Logout
            </button>
          )}
        </div>
        <p className="hint-text">
          Use a{' '}
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noopener noreferrer"
          >
            fine-grained PAT
          </a>{' '}
          scoped <strong>only</strong> to <code>Contents: Read &amp; Write</code> on{' '}
          <code>
            {REPO_OWNER}/{REPO_NAME}
          </code>
          . Kept in <code>sessionStorage</code> by default.
        </p>
        <div className="field">
          <label htmlFor="gh-pat">Fine-Grained Personal Access Token</label>
          <input
            id="gh-pat"
            type="password"
            autoComplete="off"
            placeholder="github_pat_..."
            value={token}
            onChange={(e) => handleTokenChange(e.target.value)}
          />
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={persistLocal}
            onChange={(e) => handlePersistChange(e.target.checked)}
          />
          <span>Opt-in: persist token in localStorage across browser sessions</span>
        </label>

        <div className="action-row">
          <button
            type="button"
            className="btn-primary"
            disabled={publishing || !token.trim() || Boolean(generationError)}
            onClick={handlePublish}
          >
            <Send size={15} />
            <span>{publishing ? 'Publishing...' : 'Publish / Update Slug'}</span>
          </button>
        </div>

        {publishStatus && (
          <div className={`status-box ${publishStatus.type}`}>
            <p>{publishStatus.message}</p>
            {publishStatus.commitUrl && (
              <div className="status-links">
                <a href={publishStatus.commitUrl} target="_blank" rel="noopener noreferrer">
                  View Commit <ExternalLink size={12} />
                </a>
                {publishStatus.publicUrl && (
                  <a href={publishStatus.publicUrl} target="_blank" rel="noopener noreferrer">
                    Open Hosted URL <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Flow 2: Zero-Token Fallback */}
      <div className="control-group">
        <h3>Option 2: Zero-Token Fallback</h3>
        <p className="hint-text">
          No token needed—commit directly via GitHub’s web editor using your logged-in GitHub
          session, or download the static HTML file.
        </p>
        <div className="action-row">
          <a
            className={`btn-secondary ${!githubNewFileUrl ? 'disabled' : ''}`}
            href={githubNewFileUrl || undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!githubNewFileUrl}
          >
            <ExternalLink size={15} />
            <span>Create on GitHub</span>
          </a>
          <button
            type="button"
            className="btn-secondary"
            disabled={!generatedHtml}
            onClick={handleDownloadHtml}
          >
            <Download size={15} />
            <span>Download HTML</span>
          </button>
        </div>
      </div>

      {/* List & Edit Existing Slugs */}
      <div className="control-group">
        <div className="group-header">
          <h3>Existing Hosted Slugs</h3>
          <button
            type="button"
            className="btn-ghost-xs"
            disabled={loadingSlugs}
            onClick={handleLoadSlugs}
          >
            <RefreshCw size={13} className={loadingSlugs ? 'spin' : ''} />
            <span>{loadingSlugs ? 'Loading...' : 'Load from Repo'}</span>
          </button>
        </div>
        {slugListError && <p className="error-text">{slugListError}</p>}
        {existingSlugs.length === 0 ? (
          <p className="hint-text">
            Click “Load from Repo” to inspect and edit existing <code>/r/</code> redirects and{' '}
            <code>/p/</code> pages in {REPO_OWNER}/{REPO_NAME}.
          </p>
        ) : (
          <ul className="slug-list">
            {existingSlugs.map((item) => (
              <li key={item.path} className="slug-item">
                <div>
                  <span className={`slug-kind ${item.kind}`}>
                    {item.kind === 'redirect' ? '/r/' : '/p/'}
                  </span>
                  <strong>{item.slug}</strong>
                  {item.record?.kind === 'redirect' && (
                    <span className="slug-meta"> → {item.record.targetUrl}</span>
                  )}
                  {item.record?.kind === 'page' && (
                    <span className="slug-meta"> · {item.record.title}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() => handleSelectExisting(item)}
                >
                  Load
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

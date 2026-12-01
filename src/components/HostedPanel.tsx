import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getNextDefaultEmailType,
  getNextDefaultPhoneType,
  normalizeVCardEmails,
  normalizeVCardPhones,
  VCARD_EMAIL_TYPES,
  VCARD_PHONE_TYPES,
} from '../lib/encoders';
import { listHostedSlugs } from '../lib/githubApi';
import {
  buildEncryptedPublicUrl,
  decryptHostedRecord,
  encryptHostedRecord,
  extractEncryptionKey,
  generateEncryptionKey,
  isValidEncryptionKey,
} from '../lib/hostedCrypto';
import {
  buildGitHubEditFileUrl,
  buildGitHubNewFileUrl,
  generateEncryptedHostedHtml,
  generateHostedPageHtml,
  generateRedirectHtml,
  getHostedPublicUrl,
  getHostedRepoPath,
  normalizeSlug,
  REPO_NAME,
  REPO_OWNER,
  sanitizeHostedRecord,
  sanitizeSlugInput,
  validateHttpUrl,
  validateSlug,
} from '../lib/hostedPages';
import type {
  HostedLinkItem,
  HostedPageData,
  HostedRecord,
  HostedRecordKind,
  HostedRedirectData,
  HostedRepoFile,
  VCardEmail,
  VCardEmailType,
  VCardPhone,
  VCardPhoneType,
} from '../lib/types';

export interface HostedDraftState {
  kind: HostedRecordKind;
  slug: string;
  encrypted: boolean;
  encryptionKey: string;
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
  vcardEmails: VCardEmail[];
  vcardUrl: string;
  vcardStreet: string;
  vcardCity: string;
  vcardState: string;
  vcardZip: string;
  vcardCountry: string;
  vcardNote: string;
}

export function createDefaultHostedDraft(): HostedDraftState {
  return {
    kind: 'page',
    slug: 'luggage-tag',
    encrypted: true,
    encryptionKey: generateEncryptionKey(),
    redirectTarget: 'https://github.com/EngHabu/qrcodes',
    redirectTitle: 'QR Studio Project',
    pageType: 'vcard',
    pageTitle: 'Alex Rivera',
    pageSubtitle: 'If found, please call or text',
    pageBody: 'Thank you for scanning this tag!',
    links: [],
    vcardFirst: 'Alex',
    vcardLast: 'Rivera',
    vcardOrg: '',
    vcardTitle: '',
    vcardPhones: [{ type: 'CELL', number: '+1-555-0100' }],
    vcardEmails: [{ type: 'HOME', address: 'alex@example.com' }],
    vcardUrl: '',
    vcardStreet: '123 Maker Way',
    vcardCity: 'San Francisco',
    vcardState: 'CA',
    vcardZip: '94107',
    vcardCountry: 'USA',
    vcardNote: '',
  };
}

export function buildHostedRecordFromDraft(draft: HostedDraftState): HostedRecord {
  if (draft.kind === 'redirect') {
    const rec: HostedRedirectData = {
      kind: 'redirect',
      slug: draft.slug,
      targetUrl: draft.redirectTarget,
      title: draft.redirectTitle,
      updatedAt: new Date().toISOString(),
    };
    return rec;
  }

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
            emails: draft.vcardEmails,
            url: draft.vcardUrl,
            street: draft.vcardStreet,
            city: draft.vcardCity,
            state: draft.vcardState,
            zip: draft.vcardZip,
            country: draft.vcardCountry,
            note: draft.vcardNote,
          }
        : undefined,
    updatedAt: new Date().toISOString(),
  };
  return rec;
}

interface HostedPanelProps {
  draft: HostedDraftState;
  onChange: (next: HostedDraftState) => void;
}

export function HostedPanel({ draft, onChange }: HostedPanelProps) {
  const [generatedHtml, setGeneratedHtml] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const [existingSlugs, setExistingSlugs] = useState<HostedRepoFile[]>([]);
  const [loadingSlugs, setLoadingSlugs] = useState(false);
  const [slugListError, setSlugListError] = useState<string | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<HostedRepoFile | null>(null);
  const [unlockKeyInput, setUnlockKeyInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const slugValidation = validateSlug(draft.slug);
  const redirectValidation =
    draft.kind === 'redirect' ? validateHttpUrl(draft.redirectTarget) : { valid: true };
  const keyValid = !draft.encrypted || isValidEncryptionKey(draft.encryptionKey);

  const repoPath = slugValidation.valid ? getHostedRepoPath(draft.kind, draft.slug) : '';
  const basePublicUrl = slugValidation.valid ? getHostedPublicUrl(draft.kind, draft.slug) : '';
  const effectivePublicUrl =
    basePublicUrl && draft.encrypted && isValidEncryptionKey(draft.encryptionKey)
      ? buildEncryptedPublicUrl(basePublicUrl, draft.encryptionKey)
      : basePublicUrl;

  useEffect(() => {
    let cancelled = false;

    async function buildHtml() {
      if (!slugValidation.valid) {
        setGeneratedHtml('');
        setGenerationError(slugValidation.error ?? 'Invalid slug.');
        return;
      }
      if (draft.encrypted && !isValidEncryptionKey(draft.encryptionKey)) {
        setGeneratedHtml('');
        setGenerationError('Enter or generate a valid 22-character encryption key.');
        return;
      }
      try {
        const rawRecord = buildHostedRecordFromDraft(draft);
        const sanitized = sanitizeHostedRecord(rawRecord);

        let html: string;
        if (draft.encrypted) {
          const envelope = await encryptHostedRecord(sanitized, draft.encryptionKey);
          html = generateEncryptedHostedHtml(envelope);
        } else if (sanitized.kind === 'redirect') {
          html = generateRedirectHtml(sanitized);
        } else {
          html = generateHostedPageHtml(sanitized);
        }

        if (!cancelled) {
          setGeneratedHtml(html);
          setGenerationError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setGeneratedHtml('');
          setGenerationError(
            err instanceof Error ? err.message : 'Invalid hosted page configuration.',
          );
        }
      }
    }

    void buildHtml();
    return () => {
      cancelled = true;
    };
  }, [draft, slugValidation.valid, slugValidation.error]);

  const applyRecordToDraft = (record: HostedRecord, encrypted: boolean, key?: string) => {
    if (record.kind === 'redirect') {
      onChange({
        ...draft,
        kind: 'redirect',
        slug: record.slug,
        encrypted,
        encryptionKey: key ?? draft.encryptionKey,
        redirectTarget: record.targetUrl,
        redirectTitle: record.title,
      });
    } else {
      const loadedPhones = normalizeVCardPhones(record.vcard);
      const loadedEmails = normalizeVCardEmails(record.vcard);
      onChange({
        ...draft,
        kind: 'page',
        slug: record.slug,
        encrypted,
        encryptionKey: key ?? draft.encryptionKey,
        pageType: record.pageType,
        pageTitle: record.title,
        pageSubtitle: record.subtitle,
        pageBody: record.body,
        links: record.links,
        vcardFirst: record.vcard?.firstName ?? '',
        vcardLast: record.vcard?.lastName ?? '',
        vcardOrg: record.vcard?.organization ?? '',
        vcardTitle: record.vcard?.title ?? '',
        vcardPhones: loadedPhones.length > 0 ? loadedPhones : [{ type: 'CELL', number: '' }],
        vcardEmails: loadedEmails.length > 0 ? loadedEmails : [{ type: 'HOME', address: '' }],
        vcardUrl: record.vcard?.url ?? '',
        vcardStreet: record.vcard?.street ?? '',
        vcardCity: record.vcard?.city ?? '',
        vcardState: record.vcard?.state ?? '',
        vcardZip: record.vcard?.zip ?? '',
        vcardCountry: record.vcard?.country ?? '',
        vcardNote: record.vcard?.note ?? '',
      });
    }
  };

  const handleLoadSlugs = async () => {
    setLoadingSlugs(true);
    setSlugListError(null);
    try {
      const items = await listHostedSlugs();
      setExistingSlugs(items);
    } catch (err) {
      setSlugListError(err instanceof Error ? err.message : 'Failed to list hosted slugs.');
    } finally {
      setLoadingSlugs(false);
    }
  };

  const handleSelectExisting = (item: HostedRepoFile) => {
    setUnlockError(null);
    if (item.encrypted && item.envelope) {
      setUnlockTarget(item);
      setUnlockKeyInput('');
      return;
    }
    setUnlockTarget(null);
    if (item.record) {
      applyRecordToDraft(item.record, false);
    } else {
      onChange({ ...draft, kind: item.kind, slug: item.slug });
    }
  };

  const handleDecryptExisting = async () => {
    if (!unlockTarget?.envelope) return;
    setUnlockError(null);
    const key = extractEncryptionKey(unlockKeyInput);
    if (!isValidEncryptionKey(key)) {
      setUnlockError('Paste the 22-character key or the full QR URL containing #<key>.');
      return;
    }
    try {
      const decrypted = await decryptHostedRecord(unlockTarget.envelope, key);
      applyRecordToDraft(decrypted, true, key);
      setUnlockTarget(null);
      setUnlockKeyInput('');
    } catch {
      setUnlockError('Decryption failed — double-check that the key matches this slug.');
    }
  };

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(draft.encryptionKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyHtml = async () => {
    if (!generatedHtml) return;
    try {
      await navigator.clipboard.writeText(generatedHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      // Ignore clipboard failure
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

  const isExistingSlug = existingSlugs.some(
    (s) => s.kind === draft.kind && s.slug === draft.slug,
  );
  const githubNewFileUrl =
    generatedHtml && repoPath
      ? buildGitHubNewFileUrl(
          repoPath,
          generatedHtml,
          `Add ${draft.encrypted ? 'encrypted ' : ''}hosted QR ${draft.kind}: ${draft.slug}`,
        )
      : '';
  const githubEditFileUrl = repoPath ? buildGitHubEditFileUrl(repoPath) : '';

  return (
    <div className="panel-section">
      {/* Security Status Banner */}
      {draft.encrypted ? (
        <div className="encrypted-banner" role="status">
          <ShieldCheck size={20} className="encrypted-icon" />
          <div>
            <strong>End-to-End Encrypted in Repo (AES-128-GCM)</strong>
            <p>
              Only encrypted ciphertext is committed to{' '}
              <code>
                {REPO_OWNER}/{REPO_NAME}
              </code>
              . The decryption key lives <strong>only in the QR code’s #fragment</strong>—never sent
              to GitHub and unreadable from git history. Save your key below to update this page
              later without reprinting your tag.
            </p>
          </div>
        </div>
      ) : (
        <div className="danger-banner" role="alert">
          <AlertTriangle size={20} className="danger-icon" />
          <div>
            <strong>Unencrypted Public Commit Warning</strong>
            <p>
              Encryption is turned off. Anything committed to{' '}
              <code>
                {REPO_OWNER}/{REPO_NAME}
              </code>{' '}
              will be <strong>public, readable, and permanent in git history</strong>. Turn
              encryption back on for contact info, phone numbers, or addresses.
            </p>
          </div>
        </div>
      )}

      {/* Redirect vs Hosted Page */}
      <div className="segmented-2">
        <button
          type="button"
          className={draft.kind === 'page' ? 'active' : ''}
          onClick={() => onChange({ ...draft, kind: 'page' })}
        >
          Hosted Page (/p/)
        </button>
        <button
          type="button"
          className={draft.kind === 'redirect' ? 'active' : ''}
          onClick={() => onChange({ ...draft, kind: 'redirect' })}
        >
          Dynamic Redirect (/r/)
        </button>
      </div>

      {/* Slug & Encryption Key */}
      <div className="control-group">
        <div className="field">
          <label htmlFor="host-slug">Short Slug</label>
          <input
            id="host-slug"
            placeholder="luggage-tag"
            value={draft.slug}
            onChange={(e) => onChange({ ...draft, slug: sanitizeSlugInput(e.target.value) })}
            onBlur={() => onChange({ ...draft, slug: normalizeSlug(draft.slug) })}
          />
          {effectivePublicUrl ? (
            <span className="hint-text">
              QR encodes: <code>{effectivePublicUrl}</code>
            </span>
          ) : (
            <span className="error-text">{slugValidation.error}</span>
          )}
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={draft.encrypted}
            onChange={(e) =>
              onChange({
                ...draft,
                encrypted: e.target.checked,
                encryptionKey:
                  e.target.checked && !isValidEncryptionKey(draft.encryptionKey)
                    ? generateEncryptionKey()
                    : draft.encryptionKey,
              })
            }
          />
          <span>Encrypt committed data with QR key (#fragment)</span>
        </label>

        {draft.encrypted && (
          <div className="sub-card">
            <div className="group-header">
              <span className="sub-label">
                <KeyRound size={12} /> QR Decryption Key (#fragment)
              </span>
              <div className="inline-actions">
                <button type="button" className="btn-ghost-xs" onClick={handleCopyKey}>
                  {copiedKey ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() => onChange({ ...draft, encryptionKey: generateEncryptionKey() })}
                >
                  <RefreshCw size={12} />
                  <span>New Key</span>
                </button>
              </div>
            </div>
            <input
              id="host-enc-key"
              aria-label="Encryption key"
              value={draft.encryptionKey}
              placeholder="Paste key or full URL#key"
              onChange={(e) =>
                onChange({ ...draft, encryptionKey: extractEncryptionKey(e.target.value) })
              }
            />
            {!keyValid ? (
              <span className="error-text">
                Key must be a 22-character base64url key (click “New Key” to generate one).
              </span>
            ) : (
              <span className="hint-text">
                Reusing the same key lets you update this slug on GitHub without reprinting the QR.
              </span>
            )}
          </div>
        )}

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
              {(['vcard', 'bio', 'text'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  className={draft.pageType === pt ? 'active' : ''}
                  onClick={() => onChange({ ...draft, pageType: pt })}
                >
                  {pt === 'vcard' ? 'Contact / vCard' : pt === 'bio' ? 'Bio & Links' : 'Note'}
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
              <label htmlFor="pg-body">Message / Bio</label>
              <textarea
                id="pg-body"
                rows={2}
                value={draft.pageBody}
                onChange={(e) => onChange({ ...draft, pageBody: e.target.value })}
              />
            </div>

            {draft.pageType === 'vcard' && (
              <div className="sub-card">
                <div className="sub-label">Contact Card Details (also included in .vcf)</div>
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

                {/* Multiple Phone Numbers */}
                <div className="group-header">
                  <span className="sub-label">Phone Numbers</span>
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
                      aria-label={`Hosted phone ${idx + 1} type`}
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
                      aria-label={`Hosted phone ${idx + 1} number`}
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
                      aria-label={`Remove hosted phone ${idx + 1}`}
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

                {/* Multiple Email Addresses */}
                <div className="group-header">
                  <span className="sub-label">Email Addresses</span>
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    onClick={() =>
                      onChange({
                        ...draft,
                        vcardEmails: [
                          ...draft.vcardEmails,
                          { type: getNextDefaultEmailType(draft.vcardEmails), address: '' },
                        ],
                      })
                    }
                  >
                    <Plus size={13} /> Add Email
                  </button>
                </div>
                {draft.vcardEmails.map((emailEntry, idx) => (
                  <div key={idx} className="phone-edit-row">
                    <select
                      aria-label={`Hosted email ${idx + 1} type`}
                      value={emailEntry.type}
                      onChange={(e) => {
                        const next = draft.vcardEmails.map((em, i) =>
                          i === idx ? { ...em, type: e.target.value as VCardEmailType } : em,
                        );
                        onChange({ ...draft, vcardEmails: next });
                      }}
                    >
                      {VCARD_EMAIL_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      id={idx === 0 ? 'hvc-email' : `hvc-email-${idx}`}
                      type="email"
                      aria-label={`Hosted email ${idx + 1} address`}
                      placeholder="name@example.com"
                      value={emailEntry.address}
                      onChange={(e) => {
                        const next = draft.vcardEmails.map((em, i) =>
                          i === idx ? { ...em, address: e.target.value } : em,
                        );
                        onChange({ ...draft, vcardEmails: next });
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove hosted email ${idx + 1}`}
                      onClick={() =>
                        onChange({
                          ...draft,
                          vcardEmails: draft.vcardEmails.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}

                <div className="field">
                  <label htmlFor="hvc-url">Website</label>
                  <input
                    id="hvc-url"
                    type="url"
                    placeholder="https://example.com"
                    value={draft.vcardUrl}
                    onChange={(e) => onChange({ ...draft, vcardUrl: e.target.value })}
                  />
                </div>

                {/* Address */}
                <div className="field">
                  <label htmlFor="hvc-street">Street Address</label>
                  <input
                    id="hvc-street"
                    value={draft.vcardStreet}
                    onChange={(e) => onChange({ ...draft, vcardStreet: e.target.value })}
                  />
                </div>
                <div className="field-row-3">
                  <div className="field">
                    <label htmlFor="hvc-city">City</label>
                    <input
                      id="hvc-city"
                      value={draft.vcardCity}
                      onChange={(e) => onChange({ ...draft, vcardCity: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-state">State / Region</label>
                    <input
                      id="hvc-state"
                      value={draft.vcardState}
                      onChange={(e) => onChange({ ...draft, vcardState: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-zip">ZIP / Postal</label>
                    <input
                      id="hvc-zip"
                      value={draft.vcardZip}
                      onChange={(e) => onChange({ ...draft, vcardZip: e.target.value })}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="hvc-country">Country</label>
                    <input
                      id="hvc-country"
                      value={draft.vcardCountry}
                      onChange={(e) => onChange({ ...draft, vcardCountry: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hvc-note">Contact Note</label>
                    <input
                      id="hvc-note"
                      value={draft.vcardNote}
                      onChange={(e) => onChange({ ...draft, vcardNote: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="sub-card">
              <div className="group-header">
                <span className="sub-label">Extra Links (https, http, mailto, tel)</span>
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
              {draft.links.length === 0 ? (
                <p className="hint-text">Optional links shown below the card.</p>
              ) : (
                draft.links.map((link, idx) => (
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
                ))
              )}
            </div>
          </>
        )}

        {generationError && <p className="error-text">{generationError}</p>}
      </div>

      {/* Zero-Token GitHub Publish Flow */}
      <div className="control-group">
        <h3>Publish to GitHub (No Token Needed)</h3>
        <p className="hint-text">
          Commit <code>{repoPath || 'public/p/<slug>/index.html'}</code> directly via GitHub’s web
          editor using your logged-in GitHub session—GitHub Pages deploys automatically in ~30s.
        </p>
        <div className="action-row">
          <a
            className={`btn-primary ${!githubNewFileUrl ? 'disabled' : ''}`}
            href={githubNewFileUrl || undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!githubNewFileUrl}
          >
            <ExternalLink size={15} />
            <span>Create on GitHub</span>
          </a>
          {isExistingSlug && githubEditFileUrl && (
            <a
              className="btn-secondary"
              href={githubEditFileUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} />
              <span>Edit Existing on GitHub</span>
            </a>
          )}
          <button
            type="button"
            className="btn-secondary"
            disabled={!generatedHtml}
            onClick={handleCopyHtml}
          >
            {copiedHtml ? <Check size={15} /> : <Copy size={15} />}
            <span>{copiedHtml ? 'Copied HTML' : 'Copy HTML'}</span>
          </button>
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

        {unlockTarget && (
          <div className="sub-card">
            <div className="group-header">
              <span className="sub-label">
                <Unlock size={12} /> Decrypt “{unlockTarget.slug}” to edit
              </span>
              <button
                type="button"
                className="btn-ghost-xs"
                onClick={() => {
                  setUnlockTarget(null);
                  setUnlockError(null);
                }}
              >
                Cancel
              </button>
            </div>
            <div className="phone-edit-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <input
                type="password"
                placeholder="Paste saved key or QR URL#key"
                value={unlockKeyInput}
                onChange={(e) => setUnlockKeyInput(e.target.value)}
              />
              <button type="button" className="btn-primary" onClick={handleDecryptExisting}>
                Unlock
              </button>
            </div>
            {unlockError && <span className="error-text">{unlockError}</span>}
          </div>
        )}

        {existingSlugs.length === 0 ? (
          <p className="hint-text">
            Click “Load from Repo” to inspect or update existing <code>/p/</code> pages and{' '}
            <code>/r/</code> redirects in {REPO_OWNER}/{REPO_NAME}.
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
                  {item.encrypted && (
                    <span className="slug-meta">
                      {' '}
                      · <Lock size={11} style={{ verticalAlign: '-1px' }} /> Encrypted
                    </span>
                  )}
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
                  {item.encrypted ? 'Unlock & Edit' : 'Load'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getNextDefaultEmailType,
  getNextDefaultPhoneType,
  normalizeVCardEmails,
  normalizeVCardPhones,
  VCARD_EMAIL_TYPES,
  VCARD_PHONE_TYPES,
} from '../lib/encoders';
import {
  clearStoredPat,
  fetchHostedSlug,
  listHostedSlugs,
  loadStoredPat,
  publishHostedFile,
  saveStoredPat,
} from '../lib/githubApi';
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
  parseHostedQrUrl,
  REPO_NAME,
  REPO_OWNER,
  sanitizeHostedRecord,
  sanitizeSlugInput,
  validateHttpUrl,
  validateSafeLinkUrl,
  validateSlug,
  type ParsedHostedTarget,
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
    slug: 'my-tag',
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

  // Normalize bare domains in vCard website only if user omitted scheme (still validated strictly!)
  const rawWebsite = draft.vcardUrl.trim();
  const normalizedWebsite =
    rawWebsite && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawWebsite) && !rawWebsite.startsWith('//')
      ? `https://${rawWebsite}`
      : rawWebsite;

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
            url: normalizedWebsite,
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

function recordToDraft(
  baseDraft: HostedDraftState,
  record: HostedRecord,
  encrypted: boolean,
  key?: string,
): HostedDraftState {
  if (record.kind === 'redirect') {
    return {
      ...baseDraft,
      kind: 'redirect',
      slug: record.slug,
      encrypted,
      encryptionKey: key ?? baseDraft.encryptionKey,
      redirectTarget: record.targetUrl,
      redirectTitle: record.title,
    };
  }
  const loadedPhones = normalizeVCardPhones(record.vcard);
  const loadedEmails = normalizeVCardEmails(record.vcard);
  return {
    ...baseDraft,
    kind: 'page',
    slug: record.slug,
    encrypted,
    encryptionKey: key ?? baseDraft.encryptionKey,
    pageType: record.pageType,
    pageTitle: record.title,
    pageSubtitle: record.subtitle,
    pageBody: record.body,
    links: record.links,
    vcardFirst: record.vcard?.firstName ?? '',
    vcardLast: record.vcard?.lastName ?? '',
    vcardOrg: record.vcard?.organization ?? '',
    vcardTitle: record.vcard?.title ?? '',
    vcardPhones: loadedPhones,
    vcardEmails: loadedEmails,
    vcardUrl: record.vcard?.url ?? '',
    vcardStreet: record.vcard?.street ?? '',
    vcardCity: record.vcard?.city ?? '',
    vcardState: record.vcard?.state ?? '',
    vcardZip: record.vcard?.zip ?? '',
    vcardCountry: record.vcard?.country ?? '',
    vcardNote: record.vcard?.note ?? '',
  };
}

interface EditingContext {
  kind: HostedRecordKind;
  slug: string;
  encrypted: boolean;
  originalKey: string;
  originalSnapshot: HostedDraftState;
}

interface HostedPanelProps {
  draft: HostedDraftState;
  onChange: (next: HostedDraftState) => void;
  initialEditTarget?: ParsedHostedTarget | null;
  onClearInitialEditTarget?: () => void;
  onEditingPathChange?: (path: string | null) => void;
}

export function HostedPanel({
  draft,
  onChange,
  initialEditTarget,
  onClearInitialEditTarget,
  onEditingPathChange,
}: HostedPanelProps) {
  const [workflowTab, setWorkflowTab] = useState<'create' | 'edit'>(
    initialEditTarget ? 'edit' : 'create',
  );
  const [editingCtx, setEditingCtx] = useState<EditingContext | null>(null);
  const [confirmRotateKey, setConfirmRotateKey] = useState(false);

  // Quick-open by pasting a QR URL
  const [quickUrlInput, setQuickUrlInput] = useState('');
  const [quickOpenBusy, setQuickOpenBusy] = useState(false);
  const [quickOpenStatus, setQuickOpenStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Existing slugs list (auto-loaded on mount)
  const [existingSlugs, setExistingSlugs] = useState<HostedRepoFile[]>([]);
  const [loadingSlugs, setLoadingSlugs] = useState(false);
  const [slugListError, setSlugListError] = useState<string | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<HostedRepoFile | null>(null);
  const [unlockKeyInput, setUnlockKeyInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  // Debounced HTML generation
  const [generatedHtml, setGeneratedHtml] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);
  const [guidedEditCopied, setGuidedEditCopied] = useState(false);

  // Optional 1-click GitHub PAT direct save
  const [token, setToken] = useState('');
  const [persistLocal, setPersistLocal] = useState(false);
  const [showPatBox, setShowPatBox] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<{
    type: 'success' | 'error';
    message: string;
    commitUrl?: string;
    publicUrl?: string;
  } | null>(null);

  const draftRef = useRef(draft);
  draftRef.current = draft;

  const editorFormRef = useRef<HTMLDivElement | null>(null);

  // Load stored PAT once on mount
  useEffect(() => {
    const stored = loadStoredPat();
    if (stored.token) {
      setToken(stored.token);
      setPersistLocal(stored.persistLocal);
      setShowPatBox(true);
    }
  }, []);

  // Notify parent when editing an existing slug so the live preview header shows it
  useEffect(() => {
    if (!onEditingPathChange) return;
    if (editingCtx && editingCtx.kind === draft.kind && editingCtx.slug === draft.slug) {
      onEditingPathChange(`${editingCtx.kind === 'redirect' ? 'r' : 'p'}/${editingCtx.slug}`);
    } else {
      onEditingPathChange(null);
    }
  }, [editingCtx, draft.kind, draft.slug, onEditingPathChange]);

  const refreshSlugList = useCallback(async (patOverride?: string) => {
    setLoadingSlugs(true);
    setSlugListError(null);
    try {
      const items = await listHostedSlugs(patOverride ?? (token || undefined));
      setExistingSlugs(items);
    } catch (err) {
      setSlugListError(err instanceof Error ? err.message : 'Failed to list hosted slugs.');
    } finally {
      setLoadingSlugs(false);
    }
  }, [token]);

  // Auto-load existing slugs on mount so collision detection & Edit tab work immediately
  const didAutoLoadRef = useRef(false);
  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    void refreshSlugList();
  }, [refreshSlugList]);

  const enterEditModeWithRecord = useCallback(
    (record: HostedRecord, encrypted: boolean, key?: string) => {
      const nextDraft = recordToDraft(draftRef.current, record, encrypted, key);
      onChange(nextDraft);
      setEditingCtx({
        kind: nextDraft.kind,
        slug: nextDraft.slug,
        encrypted,
        originalKey: key ?? '',
        originalSnapshot: nextDraft,
      });
      setConfirmRotateKey(false);
      setPublishStatus(null);
      setGuidedEditCopied(false);
      setUnlockTarget(null);
      setUnlockKeyInput('');
      setUnlockError(null);
      setQuickOpenStatus({
        type: 'success',
        message: `Loaded ${nextDraft.kind === 'redirect' ? '/r/' : '/p/'}${nextDraft.slug} — edit any field below and save.`,
      });
      setTimeout(() => {
        editorFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    },
    [onChange],
  );

  const openAndUnlockTarget = useCallback(
    async (target: ParsedHostedTarget) => {
      setQuickOpenBusy(true);
      setQuickOpenStatus(null);
      setUnlockError(null);
      try {
        const fetched = await fetchHostedSlug(target.kind, target.slug, token || undefined);
        if (!fetched) {
          setQuickOpenStatus({
            type: 'error',
            message: `No hosted page found at public/${target.kind === 'redirect' ? 'r' : 'p'}/${target.slug}/index.html.`,
          });
          return;
        }

        // Ensure it appears in existingSlugs so Save knows it already exists
        setExistingSlugs((prev) =>
          prev.some((s) => s.kind === fetched.kind && s.slug === fetched.slug)
            ? prev.map((s) => (s.kind === fetched.kind && s.slug === fetched.slug ? fetched : s))
            : [...prev, fetched].sort((a, b) => a.slug.localeCompare(b.slug)),
        );

        if (fetched.encrypted && fetched.envelope) {
          if (target.key && isValidEncryptionKey(target.key)) {
            try {
              const decrypted = await decryptHostedRecord(fetched.envelope, target.key);
              enterEditModeWithRecord(decrypted, true, target.key);
              return;
            } catch {
              setUnlockTarget(fetched);
              setUnlockKeyInput(target.key);
              setUnlockError('Key from URL failed to decrypt — check that the full #key was copied.');
              return;
            }
          }
          // Found encrypted file, prompt for key
          setUnlockTarget(fetched);
          setUnlockKeyInput(target.key ?? '');
          setQuickOpenStatus({
            type: 'error',
            message: `Found encrypted slug "${fetched.slug}". Paste its 22-character #key below to unlock.`,
          });
          return;
        }

        if (fetched.record) {
          enterEditModeWithRecord(fetched.record, false);
          return;
        }

        setQuickOpenStatus({
          type: 'error',
          message: `Found "${fetched.slug}", but could not read its metadata block.`,
        });
      } catch (err) {
        setQuickOpenStatus({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to fetch hosted slug from GitHub.',
        });
      } finally {
        setQuickOpenBusy(false);
      }
    },
    [token, enterEditModeWithRecord],
  );

  // Handle `?edit=p/<slug>#<key>` deep link from hosted page footer
  const handledInitialRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialEditTarget) return;
    const sig = `${initialEditTarget.kind}/${initialEditTarget.slug}#${initialEditTarget.key ?? ''}`;
    if (handledInitialRef.current === sig) return;
    handledInitialRef.current = sig;
    setWorkflowTab('edit');
    setQuickUrlInput(
      initialEditTarget.key
        ? `${getHostedPublicUrl(initialEditTarget.kind, initialEditTarget.slug)}#${initialEditTarget.key}`
        : getHostedPublicUrl(initialEditTarget.kind, initialEditTarget.slug),
    );
    void openAndUnlockTarget(initialEditTarget);
    onClearInitialEditTarget?.();
  }, [initialEditTarget, openAndUnlockTarget, onClearInitialEditTarget]);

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

  const matchingExistingSlug = useMemo(
    () => existingSlugs.find((s) => s.kind === draft.kind && s.slug === draft.slug) ?? null,
    [existingSlugs, draft.kind, draft.slug],
  );

  const isEditingLoadedSlug = Boolean(
    editingCtx && editingCtx.kind === draft.kind && editingCtx.slug === draft.slug,
  );
  const isUpdatingExisting = Boolean(matchingExistingSlug || isEditingLoadedSlug);
  const hasUnsavedEdits = useMemo(() => {
    if (!isEditingLoadedSlug || !editingCtx) return false;
    return JSON.stringify(draft) !== JSON.stringify(editingCtx.originalSnapshot);
  }, [isEditingLoadedSlug, editingCtx, draft]);

  const buildFreshHtml = useCallback(async (sourceDraft: HostedDraftState): Promise<string> => {
    const slugCheck = validateSlug(sourceDraft.slug);
    if (!slugCheck.valid) {
      throw new Error(slugCheck.error ?? 'Invalid slug.');
    }
    if (sourceDraft.encrypted && !isValidEncryptionKey(sourceDraft.encryptionKey)) {
      throw new Error('Enter or generate a valid 22-character encryption key.');
    }
    const rawRecord = buildHostedRecordFromDraft(sourceDraft);
    const sanitized = sanitizeHostedRecord(rawRecord);

    if (sourceDraft.encrypted) {
      const envelope = await encryptHostedRecord(sanitized, sourceDraft.encryptionKey);
      return generateEncryptedHostedHtml(envelope);
    }
    if (sanitized.kind === 'redirect') {
      return generateRedirectHtml(sanitized);
    }
    return generateHostedPageHtml(sanitized);
  }, []);

  // Debounced background HTML build so typing stays instant (0ms jank)
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const html = await buildFreshHtml(draft);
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
      })();
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft, buildFreshHtml]);

  const handleQuickOpenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseHostedQrUrl(quickUrlInput);
    if (!parsed) {
      setQuickOpenStatus({
        type: 'error',
        message:
          'Paste a full hosted QR URL (e.g. https://enghabu.github.io/qrcodes/p/luggage-tag/#<key>) or shorthand like p/luggage-tag.',
      });
      return;
    }
    void openAndUnlockTarget(parsed);
  };

  const handleSelectExisting = async (item: HostedRepoFile) => {
    setUnlockError(null);
    setQuickOpenStatus(null);
    // Ensure we have fresh file content (in case initial list fell back to dir entry)
    let hydrated = item;
    if (!item.encrypted && !item.record) {
      setUnlockBusy(true);
      try {
        const fetched = await fetchHostedSlug(item.kind, item.slug, token || undefined);
        if (fetched) hydrated = fetched;
      } catch (err) {
        setUnlockError(err instanceof Error ? err.message : 'Failed to load slug from GitHub.');
        setUnlockBusy(false);
        return;
      }
      setUnlockBusy(false);
    }

    if (hydrated.encrypted && hydrated.envelope) {
      setUnlockTarget(hydrated);
      setUnlockKeyInput('');
      return;
    }
    if (hydrated.record) {
      enterEditModeWithRecord(hydrated.record, false);
    } else {
      setUnlockError(`Could not parse metadata for "${hydrated.slug}".`);
    }
  };

  const handleDecryptExisting = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!unlockTarget?.envelope) return;
    setUnlockError(null);
    const key = extractEncryptionKey(unlockKeyInput);
    if (!isValidEncryptionKey(key)) {
      setUnlockError('Paste the 22-character key or the full QR URL containing #<key>.');
      return;
    }
    setUnlockBusy(true);
    try {
      const decrypted = await decryptHostedRecord(unlockTarget.envelope, key);
      enterEditModeWithRecord(decrypted, true, key);
    } catch {
      setUnlockError('Decryption failed — double-check that the key matches this slug.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleStartNewPage = () => {
    setEditingCtx(null);
    setConfirmRotateKey(false);
    setPublishStatus(null);
    setGuidedEditCopied(false);
    setQuickOpenStatus(null);
    setWorkflowTab('create');
    onChange(createDefaultHostedDraft());
  };

  const handleRevertEdits = () => {
    if (!editingCtx) return;
    onChange(editingCtx.originalSnapshot);
    setConfirmRotateKey(false);
    setPublishStatus(null);
    setGuidedEditCopied(false);
  };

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

  const handleDirectPublish = async () => {
    setPublishing(true);
    setPublishStatus(null);
    try {
      const freshHtml = await buildFreshHtml(draft);
      setGeneratedHtml(freshHtml);
      setGenerationError(null);
      const result = await publishHostedFile({
        token,
        kind: draft.kind,
        slug: draft.slug,
        htmlContent: freshHtml,
      });
      setPublishStatus({
        type: 'success',
        message: `${result.updated ? 'Updated' : 'Published'} ${result.repoPath} directly to GitHub. GitHub Pages will deploy automatically in ~30–60s.`,
        commitUrl: result.commitUrl,
        publicUrl: draft.encrypted ? effectivePublicUrl : result.publicUrl,
      });
      // Update editing snapshot so unsaved indicator clears & slug is known as existing
      setEditingCtx({
        kind: draft.kind,
        slug: draft.slug,
        encrypted: draft.encrypted,
        originalKey: draft.encrypted ? draft.encryptionKey : '',
        originalSnapshot: draft,
      });
      void refreshSlugList(token);
    } catch (err) {
      setPublishStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'GitHub publish failed.',
      });
    } finally {
      setPublishing(false);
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

  const handleCopyQrUrl = async () => {
    if (!effectivePublicUrl) return;
    try {
      await navigator.clipboard.writeText(effectivePublicUrl);
      setCopiedQrUrl(true);
      setTimeout(() => setCopiedQrUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyHtml = async () => {
    try {
      const freshHtml = await buildFreshHtml(draft);
      setGeneratedHtml(freshHtml);
      await navigator.clipboard.writeText(freshHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleGuidedUpdateOnGitHub = async () => {
    if (!repoPath) return;
    try {
      const freshHtml = await buildFreshHtml(draft);
      setGeneratedHtml(freshHtml);
      await navigator.clipboard.writeText(freshHtml);
      setGuidedEditCopied(true);
    } catch {
      setGuidedEditCopied(false);
    }
    window.open(buildGitHubEditFileUrl(repoPath), '_blank', 'noopener,noreferrer');
  };

  const handleDownloadHtml = async () => {
    try {
      const freshHtml = await buildFreshHtml(draft);
      setGeneratedHtml(freshHtml);
      const blob = new Blob([freshHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${draft.slug}-index.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Validation error already shown
    }
  };

  const githubNewFileUrl =
    generatedHtml && repoPath && !isUpdatingExisting
      ? buildGitHubNewFileUrl(
          repoPath,
          generatedHtml,
          `Add ${draft.encrypted ? 'encrypted ' : ''}hosted QR ${draft.kind}: ${draft.slug}`,
        )
      : '';

  // Inline link validation helper (only flags links where user started typing a non-empty invalid URL)
  const getLinkError = (link: HostedLinkItem): string | null => {
    if (!link.url.trim() && !link.label.trim()) return null;
    if (!link.url.trim()) return 'Add a URL (https://, http://, mailto:, or tel:)';
    const check = validateSafeLinkUrl(link.url);
    return check.valid ? null : (check.error ?? 'Invalid link URL');
  };

  return (
    <div className="panel-section">
      {/* Top Workflow Switcher: Create New vs Edit Existing */}
      <div className="segmented-2" role="tablist" aria-label="Hosted page workflow">
        <button
          type="button"
          role="tab"
          aria-selected={workflowTab === 'create'}
          className={workflowTab === 'create' ? 'active' : ''}
          onClick={() => setWorkflowTab('create')}
        >
          <Plus size={14} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
          Create New
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workflowTab === 'edit'}
          className={workflowTab === 'edit' ? 'active' : ''}
          onClick={() => setWorkflowTab('edit')}
        >
          <FolderOpen size={14} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
          Edit Existing{existingSlugs.length > 0 ? ` (${existingSlugs.length})` : ''}
        </button>
      </div>

      {/* Edit Existing Panel (Front & Center!) */}
      {workflowTab === 'edit' && (
        <div className="control-group">
          <div className="sub-card">
            <span className="sub-label">
              <Unlock size={12} /> Quick Open by QR URL
            </span>
            <p className="hint-text">
              Paste your saved QR URL (including <code>#key</code>) to load &amp; unlock in one
              step.
            </p>
            <form className="quick-open-row" onSubmit={handleQuickOpenSubmit}>
              <input
                id="quick-open-url"
                aria-label="Hosted QR URL to edit"
                placeholder="https://enghabu.github.io/qrcodes/p/luggage-tag/#<key>"
                value={quickUrlInput}
                onChange={(e) => setQuickUrlInput(e.target.value)}
              />
              <button
                type="submit"
                className="btn-primary"
                disabled={quickOpenBusy || !quickUrlInput.trim()}
              >
                {quickOpenBusy ? 'Opening…' : 'Open & Unlock'}
              </button>
            </form>
            {quickOpenStatus && (
              <p className={quickOpenStatus.type === 'error' ? 'error-text' : 'success-text'}>
                {quickOpenStatus.message}
              </p>
            )}
          </div>

          <div className="group-header">
            <h3>Hosted Slugs in {REPO_OWNER}/{REPO_NAME}</h3>
            <button
              type="button"
              className="btn-ghost-xs"
              disabled={loadingSlugs}
              onClick={() => void refreshSlugList()}
            >
              <RefreshCw size={13} className={loadingSlugs ? 'spin' : ''} />
              <span>{loadingSlugs ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
          {slugListError && <p className="error-text">{slugListError}</p>}

          {existingSlugs.length === 0 ? (
            <p className="hint-text">
              {loadingSlugs
                ? 'Loading existing hosted slugs from GitHub…'
                : 'No hosted slugs found yet.'}
            </p>
          ) : (
            <ul className="slug-list">
              {existingSlugs.map((item) => {
                const isSelectedForUnlock =
                  unlockTarget?.kind === item.kind && unlockTarget?.slug === item.slug;
                const isCurrentlyEditing =
                  isEditingLoadedSlug &&
                  editingCtx?.kind === item.kind &&
                  editingCtx?.slug === item.slug;

                return (
                  <li
                    key={item.path}
                    className={`slug-item-wrap ${isCurrentlyEditing ? 'editing-active' : ''}`}
                  >
                    <div className="slug-item">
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
                        disabled={unlockBusy}
                        onClick={() => void handleSelectExisting(item)}
                      >
                        {isCurrentlyEditing
                          ? 'Editing ✓'
                          : item.encrypted
                            ? 'Unlock & Edit'
                            : 'Edit'}
                      </button>
                    </div>

                    {isSelectedForUnlock && (
                      <form className="inline-unlock-box" onSubmit={handleDecryptExisting}>
                        <div className="quick-open-row">
                          <input
                            type="password"
                            autoFocus
                            placeholder={`Paste 22-char key or full URL#key for ${item.slug}`}
                            value={unlockKeyInput}
                            onChange={(e) => setUnlockKeyInput(e.target.value)}
                          />
                          <button type="submit" className="btn-primary" disabled={unlockBusy}>
                            {unlockBusy ? 'Unlocking…' : 'Unlock'}
                          </button>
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
                        {unlockError && <span className="error-text">{unlockError}</span>}
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Active Editing Banner */}
      {isEditingLoadedSlug && editingCtx && (
        <div className="editing-banner" role="status">
          <div className="editing-banner-left">
            <Pencil size={16} />
            <div>
              <strong>
                Editing {editingCtx.kind === 'redirect' ? '/r/' : '/p/'}
                {editingCtx.slug}
              </strong>
              <span className="editing-banner-sub">
                {hasUnsavedEdits ? 'Unsaved changes ready to publish' : 'Loaded from repository'}
              </span>
            </div>
          </div>
          <div className="inline-actions">
            {hasUnsavedEdits && (
              <button type="button" className="btn-ghost-xs" onClick={handleRevertEdits}>
                <RotateCcw size={12} /> Revert
              </button>
            )}
            <button type="button" className="btn-ghost-xs" onClick={handleStartNewPage}>
              New Page
            </button>
          </div>
        </div>
      )}

      {/* Security Status Banner */}
      {draft.encrypted ? (
        <div className="encrypted-banner" role="status">
          <ShieldCheck size={20} className="encrypted-icon" />
          <div>
            <strong>End-to-End Encrypted in Repo (AES-128-GCM)</strong>
            <p>
              Only ciphertext is committed to{' '}
              <code>
                {REPO_OWNER}/{REPO_NAME}
              </code>
              . The decryption key stays <strong>only in the QR URL’s #fragment</strong>. Save the
              full QR URL (or key) to update this page later without reprinting.
            </p>
          </div>
        </div>
      ) : (
        <div className="danger-banner" role="alert">
          <AlertTriangle size={20} className="danger-icon" />
          <div>
            <strong>Unencrypted Public Commit Warning</strong>
            <p>
              Encryption is off. Anything committed to{' '}
              <code>
                {REPO_OWNER}/{REPO_NAME}
              </code>{' '}
              is <strong>public, enumerable, and permanent in git history</strong>. Turn encryption
              on for personal contact info, phone numbers, or addresses.
            </p>
          </div>
        </div>
      )}

      {/* Main Editor Form */}
      <div ref={editorFormRef} className="control-group">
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

        {/* Slug */}
        <div className="field">
          <div className="group-header">
            <label htmlFor="host-slug">Short Slug</label>
            {effectivePublicUrl && (
              <button type="button" className="btn-ghost-xs" onClick={handleCopyQrUrl}>
                {copiedQrUrl ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedQrUrl ? 'Copied QR URL' : 'Copy Full QR URL'}</span>
              </button>
            )}
          </div>
          <input
            id="host-slug"
            placeholder="my-tag"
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

          {/* Collision Warning when in Create New mode and slug already exists */}
          {matchingExistingSlug && !isEditingLoadedSlug && (
            <div className="collision-box" role="alert">
              <span>
                <code>
                  {draft.kind === 'redirect' ? '/r/' : '/p/'}
                  {draft.slug}
                </code>{' '}
                already exists in the repo. Pick a new slug or unlock it to edit.
              </span>
              <button
                type="button"
                className="btn-ghost-xs"
                onClick={() => {
                  setWorkflowTab('edit');
                  void handleSelectExisting(matchingExistingSlug);
                }}
              >
                {matchingExistingSlug.encrypted ? 'Unlock & Edit' : 'Load to Edit'}
              </button>
            </div>
          )}
        </div>

        {/* Encryption Toggle & Key */}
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
                {isEditingLoadedSlug && !confirmRotateKey ? (
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    onClick={() => setConfirmRotateKey(true)}
                  >
                    <RefreshCw size={12} />
                    <span>Rotate Key</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    onClick={() => {
                      onChange({ ...draft, encryptionKey: generateEncryptionKey() });
                      setConfirmRotateKey(false);
                    }}
                  >
                    <RefreshCw size={12} />
                    <span>{confirmRotateKey ? 'Confirm New Key' : 'New Key'}</span>
                  </button>
                )}
              </div>
            </div>

            {confirmRotateKey && (
              <div className="collision-box">
                <span>
                  Rotating the key will <strong>break already-printed QR codes</strong> for this
                  slug! Keep the existing key to update in place.
                </span>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() => setConfirmRotateKey(false)}
                >
                  Keep Original
                </button>
              </div>
            )}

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
            ) : isEditingLoadedSlug && draft.encryptionKey === editingCtx?.originalKey ? (
              <span className="success-text">
                Keeping original QR key — your printed QR tag will automatically show these
                updates without reprinting.
              </span>
            ) : (
              <span className="hint-text">
                Save this key (or full QR URL) so you can unlock and update this page later.
              </span>
            )}
          </div>
        )}

        {/* Redirect vs Page Fields */}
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
                {draft.vcardPhones.length === 0 ? (
                  <p className="hint-text">No phone numbers added.</p>
                ) : (
                  draft.vcardPhones.map((phoneEntry, idx) => (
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
                  ))
                )}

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
                {draft.vcardEmails.length === 0 ? (
                  <p className="hint-text">No email addresses added.</p>
                ) : (
                  draft.vcardEmails.map((emailEntry, idx) => (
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
                  ))
                )}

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
                draft.links.map((link, idx) => {
                  const linkErr = getLinkError(link);
                  return (
                    <div key={idx} className="link-edit-stack">
                      <div className="link-edit-row">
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
                      {linkErr && <span className="error-text">{linkErr}</span>}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {generationError && <p className="error-text">{generationError}</p>}
      </div>

      {/* Smart Save / Publish Section */}
      <div className="control-group">
        <h3>
          {isUpdatingExisting
            ? `Save Updates to ${draft.kind === 'redirect' ? '/r/' : '/p/'}${draft.slug}`
            : 'Publish New Page to GitHub'}
        </h3>

        {isUpdatingExisting ? (
          <>
            <p className="hint-text">
              File <code>{repoPath}</code> already exists on <code>main</code>. Save directly with a
              GitHub token, or use the zero-token guided editor below.
            </p>

            {/* Primary Save Buttons for Updating Existing */}
            <div className="action-row">
              {token.trim() && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={publishing || Boolean(generationError)}
                  onClick={() => void handleDirectPublish()}
                >
                  <Send size={15} />
                  <span>{publishing ? 'Saving to GitHub…' : 'Save Changes to GitHub'}</span>
                </button>
              )}
              <button
                type="button"
                className={token.trim() ? 'btn-secondary' : 'btn-primary'}
                disabled={!repoPath || Boolean(generationError)}
                onClick={() => void handleGuidedUpdateOnGitHub()}
              >
                <ExternalLink size={15} />
                <span>Copy HTML &amp; Open GitHub Editor</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={Boolean(generationError)}
                onClick={() => void handleCopyHtml()}
              >
                {copiedHtml ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedHtml ? 'Copied HTML' : 'Copy HTML'}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={Boolean(generationError)}
                onClick={() => void handleDownloadHtml()}
              >
                <Download size={15} />
                <span>Download</span>
              </button>
            </div>

            {guidedEditCopied && (
              <div className="status-box success">
                <p>
                  <strong>Updated HTML copied!</strong> In the GitHub editor tab: press{' '}
                  <code>Cmd/Ctrl+A</code> → <code>Cmd/Ctrl+V</code> → click{' '}
                  <strong>Commit changes</strong>. GitHub Pages updates in ~30s.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="hint-text">
              Commit <code>{repoPath || 'public/p/<slug>/index.html'}</code> via GitHub’s web editor
              (no token needed), or save in 1 click with an optional fine-grained token.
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
                <span>Create on GitHub (No Token)</span>
              </a>
              {token.trim() && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={publishing || Boolean(generationError)}
                  onClick={() => void handleDirectPublish()}
                >
                  <Send size={15} />
                  <span>{publishing ? 'Publishing…' : '1-Click Publish (PAT)'}</span>
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                disabled={Boolean(generationError)}
                onClick={() => void handleCopyHtml()}
              >
                {copiedHtml ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedHtml ? 'Copied HTML' : 'Copy HTML'}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={Boolean(generationError)}
                onClick={() => void handleDownloadHtml()}
              >
                <Download size={15} />
                <span>Download</span>
              </button>
            </div>
          </>
        )}

        {/* Collapsible Optional 1-Click Direct Save via GitHub PAT */}
        <details
          className="pat-details"
          open={showPatBox}
          onToggle={(e) => setShowPatBox((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary>
            <KeyRound size={13} />{' '}
            {token.trim()
              ? '1-Click Direct Save enabled (GitHub PAT configured)'
              : 'Optional: Enable 1-Click Save & Update (GitHub PAT — skip copy/paste)'}
          </summary>
          <div className="pat-body">
            <p className="hint-text">
              Create a{' '}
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
              . Stored in <code>sessionStorage</code> by default.
            </p>
            <div className="quick-open-row">
              <input
                id="gh-pat"
                type="password"
                autoComplete="off"
                placeholder="github_pat_..."
                value={token}
                onChange={(e) => handleTokenChange(e.target.value)}
              />
              {token && (
                <button type="button" className="btn-ghost-xs" onClick={handleLogout}>
                  <LogOut size={13} /> Clear
                </button>
              )}
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={persistLocal}
                onChange={(e) => handlePersistChange(e.target.checked)}
              />
              <span>Remember token in localStorage across browser sessions</span>
            </label>
          </div>
        </details>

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
                    Open Live Page <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

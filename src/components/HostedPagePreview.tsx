import { ExternalLink, Lock, Pencil } from 'lucide-react';
import { validateHttpUrl, validateSafeLinkUrl } from '../lib/hostedPages';
import type { VCardEmailType, VCardPhoneType } from '../lib/types';
import type { HostedDraftState } from './HostedPanel';

const PHONE_LABELS: Record<VCardPhoneType, string> = {
  CELL: 'Mobile',
  WORK: 'Work Phone',
  HOME: 'Home Phone',
  FAX: 'Fax',
  OTHER: 'Phone',
};

const EMAIL_LABELS: Record<VCardEmailType, string> = {
  HOME: 'Personal Email',
  WORK: 'Work Email',
  OTHER: 'Email',
};

interface HostedPagePreviewProps {
  draft: HostedDraftState;
  editingExistingPath?: string | null;
}

/**
 * Native React live preview of the hosted page card.
 * Matches the deployed GitHub Pages styling without reloading an <iframe> on every keystroke,
 * preventing flicker, scroll-reset, and mid-typing error crashes.
 */
export function HostedPagePreview({ draft, editingExistingPath }: HostedPagePreviewProps) {
  const isRedirect = draft.kind === 'redirect';

  const redirectCheck = isRedirect ? validateHttpUrl(draft.redirectTarget) : null;
  const vcardUrlCheck =
    !isRedirect && draft.pageType === 'vcard' && draft.vcardUrl.trim()
      ? validateHttpUrl(draft.vcardUrl)
      : null;

  const validPhones = draft.vcardPhones.filter((p) => p.number.trim().length > 0);
  const validEmails = draft.vcardEmails.filter((e) => e.address.trim().length > 0);
  const addrParts = [
    draft.vcardStreet.trim(),
    [draft.vcardCity.trim(), draft.vcardState.trim()].filter(Boolean).join(', '),
    draft.vcardZip.trim(),
    draft.vcardCountry.trim(),
  ].filter(Boolean);

  const validLinks = draft.links
    .map((l) => {
      if (!l.url.trim() && !l.label.trim()) return null;
      const check = validateSafeLinkUrl(l.url);
      return {
        label: l.label.trim() || l.url.trim() || 'Untitled link',
        url: check.valid ? check.normalized! : '',
        invalid: !check.valid,
      };
    })
    .filter((item): item is { label: string; url: string; invalid: boolean } => item !== null);

  return (
    <div className="hosted-preview-shell">
      <div className="hosted-preview-bar">
        <span className="hosted-preview-title">
          {editingExistingPath ? (
            <>
              <Pencil size={11} /> Editing <code>{editingExistingPath}</code>
            </>
          ) : (
            'Live Page Preview'
          )}
        </span>
        {draft.encrypted && (
          <span className="hosted-preview-badge">
            <Lock size={11} /> Encrypted in git
          </span>
        )}
      </div>

      <div className="hosted-preview-canvas">
        <div className="hosted-card-mock">
          {isRedirect ? (
            <div className="hosted-card-redirect">
              <h4>{draft.redirectTitle.trim() || 'Redirecting…'}</h4>
              <p className="hosted-card-sub">
                {redirectCheck?.valid
                  ? `Redirecting to ${redirectCheck.normalized}`
                  : 'Enter a valid https:// or http:// destination URL'}
              </p>
              <span className="hosted-card-cta">
                Continue to destination <ExternalLink size={13} />
              </span>
            </div>
          ) : (
            <>
              <h4>{draft.pageTitle.trim() || draft.slug || 'Untitled Page'}</h4>
              {draft.pageSubtitle.trim() && (
                <p className="hosted-card-sub">{draft.pageSubtitle.trim()}</p>
              )}
              {draft.pageBody.trim() && (
                <div className="hosted-card-body">{draft.pageBody.trim()}</div>
              )}

              {draft.pageType === 'vcard' && (
                <>
                  <dl className="hosted-card-meta">
                    {draft.vcardOrg.trim() && (
                      <div>
                        <dt>Organization</dt>
                        <dd>{draft.vcardOrg.trim()}</dd>
                      </div>
                    )}
                    {draft.vcardTitle.trim() && (
                      <div>
                        <dt>Role</dt>
                        <dd>{draft.vcardTitle.trim()}</dd>
                      </div>
                    )}
                    {validPhones.map((p, i) => (
                      <div key={`p-${i}`}>
                        <dt>{PHONE_LABELS[p.type] ?? 'Phone'}</dt>
                        <dd className="hosted-card-link">{p.number.trim()}</dd>
                      </div>
                    ))}
                    {validEmails.map((em, i) => (
                      <div key={`e-${i}`}>
                        <dt>{EMAIL_LABELS[em.type] ?? 'Email'}</dt>
                        <dd className="hosted-card-link">{em.address.trim()}</dd>
                      </div>
                    ))}
                    {draft.vcardUrl.trim() && (
                      <div>
                        <dt>Website</dt>
                        <dd className={vcardUrlCheck?.valid ? 'hosted-card-link' : 'hosted-card-warn'}>
                          {vcardUrlCheck?.valid
                            ? vcardUrlCheck.normalized
                            : `${draft.vcardUrl.trim()} (needs https://)`}
                        </dd>
                      </div>
                    )}
                    {addrParts.length > 0 && (
                      <div>
                        <dt>Address</dt>
                        <dd>{addrParts.join(' · ')}</dd>
                      </div>
                    )}
                    {draft.vcardNote.trim() && (
                      <div>
                        <dt>Note</dt>
                        <dd>{draft.vcardNote.trim()}</dd>
                      </div>
                    )}
                  </dl>
                  <div className="hosted-card-cta">Save Contact (.vcf)</div>
                </>
              )}

              {validLinks.length > 0 && (
                <div className="hosted-card-links">
                  {validLinks.map((l, i) => (
                    <div
                      key={`l-${i}`}
                      className={`hosted-card-link-btn ${l.invalid ? 'incomplete' : ''}`}
                    >
                      <span>{l.label}</span>
                      {l.invalid && <small> (finish URL)</small>}
                    </div>
                  ))}
                </div>
              )}

              <div className="hosted-card-footer">
                {draft.encrypted
                  ? 'End-to-end encrypted · Decrypted locally · Edit page'
                  : 'Public page hosted on GitHub Pages · Edit page'}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

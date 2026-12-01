import {
  Calendar,
  Contact,
  FileText,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  getNextDefaultEmailType,
  getNextDefaultPhoneType,
  VCARD_EMAIL_TYPES,
  VCARD_PHONE_TYPES,
} from '../lib/encoders';
import type {
  QrContentType,
  QrPayloadState,
  VCardEmailType,
  VCardPhoneType,
  WifiEncryption,
} from '../lib/types';

interface PayloadFormProps {
  value: QrPayloadState;
  onChange: (next: QrPayloadState) => void;
  encodedPreview: string;
}

const CONTENT_TYPES: Array<{ id: QrContentType; label: string; icon: typeof Link2 }> = [
  { id: 'url', label: 'URL', icon: Link2 },
  { id: 'text', label: 'Text', icon: FileText },
  { id: 'vcard', label: 'vCard', icon: Contact },
  { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'sms', label: 'SMS', icon: MessageSquare },
  { id: 'phone', label: 'Phone', icon: Phone },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'geo', label: 'Location', icon: MapPin },
];

export function PayloadForm({ value, onChange, encodedPreview }: PayloadFormProps) {
  const update = <K extends keyof QrPayloadState>(key: K, patch: Partial<QrPayloadState[K]>) => {
    const current = value[key];
    if (typeof current === 'object' && current !== null) {
      onChange({ ...value, [key]: { ...current, ...patch } });
    }
  };

  return (
    <div className="panel-section">
      <div className="type-grid" role="tablist" aria-label="QR code content type">
        {CONTENT_TYPES.map((item) => {
          const Icon = item.icon;
          const active = value.type === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`type-chip ${active ? 'active' : ''}`}
              onClick={() => onChange({ ...value, type: item.id })}
            >
              <Icon size={15} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="form-fields">
        {value.type === 'url' && (
          <div className="field">
            <label htmlFor="qr-url">Website URL</label>
            <input
              id="qr-url"
              type="url"
              placeholder="https://example.com"
              value={value.url.url}
              onChange={(e) => update('url', { url: e.target.value })}
            />
          </div>
        )}

        {value.type === 'text' && (
          <div className="field">
            <label htmlFor="qr-text">Plain Text</label>
            <textarea
              id="qr-text"
              rows={4}
              placeholder="Type any text, note, or snippet..."
              value={value.text.text}
              onChange={(e) => update('text', { text: e.target.value })}
            />
          </div>
        )}

        {value.type === 'vcard' && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="vc-first">First Name</label>
                <input
                  id="vc-first"
                  value={value.vcard.firstName}
                  onChange={(e) => update('vcard', { firstName: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="vc-last">Last Name</label>
                <input
                  id="vc-last"
                  value={value.vcard.lastName}
                  onChange={(e) => update('vcard', { lastName: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="vc-org">Organization</label>
                <input
                  id="vc-org"
                  value={value.vcard.organization}
                  onChange={(e) => update('vcard', { organization: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="vc-title">Job Title</label>
                <input
                  id="vc-title"
                  value={value.vcard.title}
                  onChange={(e) => update('vcard', { title: e.target.value })}
                />
              </div>
            </div>
            <div className="sub-card">
              <div className="group-header">
                <span className="sub-label">Phone Numbers</span>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() =>
                    update('vcard', {
                      phones: [
                        ...value.vcard.phones,
                        { type: getNextDefaultPhoneType(value.vcard.phones), number: '' },
                      ],
                    })
                  }
                >
                  <Plus size={13} /> Add Phone
                </button>
              </div>
              {value.vcard.phones.length === 0 ? (
                <p className="hint-text">No phone numbers added yet.</p>
              ) : (
                value.vcard.phones.map((phoneEntry, idx) => (
                  <div key={idx} className="phone-edit-row">
                    <select
                      aria-label={`Phone ${idx + 1} type`}
                      value={phoneEntry.type}
                      onChange={(e) => {
                        const next = value.vcard.phones.map((p, i) =>
                          i === idx ? { ...p, type: e.target.value as VCardPhoneType } : p,
                        );
                        update('vcard', { phones: next });
                      }}
                    >
                      {VCARD_PHONE_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      id={idx === 0 ? 'vc-phone' : `vc-phone-${idx}`}
                      type="tel"
                      aria-label={`Phone ${idx + 1} number`}
                      placeholder="+1-555-0100"
                      value={phoneEntry.number}
                      onChange={(e) => {
                        const next = value.vcard.phones.map((p, i) =>
                          i === idx ? { ...p, number: e.target.value } : p,
                        );
                        update('vcard', { phones: next });
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove phone ${idx + 1}`}
                      onClick={() =>
                        update('vcard', {
                          phones: value.vcard.phones.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="sub-card">
              <div className="group-header">
                <span className="sub-label">Email Addresses</span>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() =>
                    update('vcard', {
                      emails: [
                        ...value.vcard.emails,
                        { type: getNextDefaultEmailType(value.vcard.emails), address: '' },
                      ],
                    })
                  }
                >
                  <Plus size={13} /> Add Email
                </button>
              </div>
              {value.vcard.emails.length === 0 ? (
                <p className="hint-text">No email addresses added yet.</p>
              ) : (
                value.vcard.emails.map((emailEntry, idx) => (
                  <div key={idx} className="phone-edit-row">
                    <select
                      aria-label={`Email ${idx + 1} type`}
                      value={emailEntry.type}
                      onChange={(e) => {
                        const next = value.vcard.emails.map((em, i) =>
                          i === idx ? { ...em, type: e.target.value as VCardEmailType } : em,
                        );
                        update('vcard', { emails: next });
                      }}
                    >
                      {VCARD_EMAIL_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      id={idx === 0 ? 'vc-email' : `vc-email-${idx}`}
                      type="email"
                      aria-label={`Email ${idx + 1} address`}
                      placeholder="name@example.com"
                      value={emailEntry.address}
                      onChange={(e) => {
                        const next = value.vcard.emails.map((em, i) =>
                          i === idx ? { ...em, address: e.target.value } : em,
                        );
                        update('vcard', { emails: next });
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove email ${idx + 1}`}
                      onClick={() =>
                        update('vcard', {
                          emails: value.vcard.emails.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="field">
              <label htmlFor="vc-url">Website</label>
              <input
                id="vc-url"
                type="url"
                value={value.vcard.url}
                onChange={(e) => update('vcard', { url: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="vc-street">Street Address</label>
              <input
                id="vc-street"
                value={value.vcard.street}
                onChange={(e) => update('vcard', { street: e.target.value })}
              />
            </div>
            <div className="field-row-3">
              <div className="field">
                <label htmlFor="vc-city">City</label>
                <input
                  id="vc-city"
                  value={value.vcard.city}
                  onChange={(e) => update('vcard', { city: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="vc-state">State / Region</label>
                <input
                  id="vc-state"
                  value={value.vcard.state}
                  onChange={(e) => update('vcard', { state: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="vc-zip">ZIP / Postal</label>
                <input
                  id="vc-zip"
                  value={value.vcard.zip}
                  onChange={(e) => update('vcard', { zip: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="vc-country">Country</label>
                <input
                  id="vc-country"
                  value={value.vcard.country}
                  onChange={(e) => update('vcard', { country: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="vc-note">Note</label>
                <input
                  id="vc-note"
                  value={value.vcard.note}
                  onChange={(e) => update('vcard', { note: e.target.value })}
                />
              </div>
            </div>
          </>
        )}

        {value.type === 'wifi' && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="wifi-ssid">Network Name (SSID)</label>
                <input
                  id="wifi-ssid"
                  value={value.wifi.ssid}
                  onChange={(e) => update('wifi', { ssid: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="wifi-enc">Security</label>
                <select
                  id="wifi-enc"
                  value={value.wifi.encryption}
                  onChange={(e) =>
                    update('wifi', { encryption: e.target.value as WifiEncryption })
                  }
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>
            </div>
            {value.wifi.encryption !== 'nopass' && (
              <div className="field">
                <label htmlFor="wifi-pass">Password</label>
                <input
                  id="wifi-pass"
                  type="text"
                  autoComplete="off"
                  placeholder="Wi-Fi password (encoded locally only)"
                  value={value.wifi.password}
                  onChange={(e) => update('wifi', { password: e.target.value })}
                />
              </div>
            )}
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={value.wifi.hidden}
                onChange={(e) => update('wifi', { hidden: e.target.checked })}
              />
              <span>Hidden SSID network</span>
            </label>
          </>
        )}

        {value.type === 'email' && (
          <>
            <div className="field">
              <label htmlFor="em-to">Recipient Email</label>
              <input
                id="em-to"
                type="email"
                value={value.email.to}
                onChange={(e) => update('email', { to: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="em-sub">Subject</label>
              <input
                id="em-sub"
                value={value.email.subject}
                onChange={(e) => update('email', { subject: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="em-body">Body</label>
              <textarea
                id="em-body"
                rows={3}
                value={value.email.body}
                onChange={(e) => update('email', { body: e.target.value })}
              />
            </div>
          </>
        )}

        {value.type === 'sms' && (
          <>
            <div className="field">
              <label htmlFor="sms-phone">Phone Number</label>
              <input
                id="sms-phone"
                type="tel"
                value={value.sms.phone}
                onChange={(e) => update('sms', { phone: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="sms-msg">Message</label>
              <textarea
                id="sms-msg"
                rows={3}
                value={value.sms.message}
                onChange={(e) => update('sms', { message: e.target.value })}
              />
            </div>
          </>
        )}

        {value.type === 'phone' && (
          <div className="field">
            <label htmlFor="ph-num">Phone Number</label>
            <input
              id="ph-num"
              type="tel"
              placeholder="+1-555-0100"
              value={value.phone.phone}
              onChange={(e) => update('phone', { phone: e.target.value })}
            />
          </div>
        )}

        {value.type === 'calendar' && (
          <>
            <div className="field">
              <label htmlFor="cal-summary">Event Title</label>
              <input
                id="cal-summary"
                value={value.calendar.summary}
                onChange={(e) => update('calendar', { summary: e.target.value })}
              />
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={value.calendar.allDay}
                onChange={(e) => update('calendar', { allDay: e.target.checked })}
              />
              <span>All-day event</span>
            </label>
            <div className="field-row">
              <div className="field">
                <label htmlFor="cal-start">Start</label>
                <input
                  id="cal-start"
                  type={value.calendar.allDay ? 'date' : 'datetime-local'}
                  value={
                    value.calendar.allDay
                      ? value.calendar.start.slice(0, 10)
                      : value.calendar.start
                  }
                  onChange={(e) => update('calendar', { start: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cal-end">End</label>
                <input
                  id="cal-end"
                  type={value.calendar.allDay ? 'date' : 'datetime-local'}
                  value={
                    value.calendar.allDay ? value.calendar.end.slice(0, 10) : value.calendar.end
                  }
                  onChange={(e) => update('calendar', { end: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="cal-loc">Location</label>
              <input
                id="cal-loc"
                value={value.calendar.location}
                onChange={(e) => update('calendar', { location: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="cal-desc">Description</label>
              <textarea
                id="cal-desc"
                rows={2}
                value={value.calendar.description}
                onChange={(e) => update('calendar', { description: e.target.value })}
              />
            </div>
          </>
        )}

        {value.type === 'geo' && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="geo-lat">Latitude</label>
                <input
                  id="geo-lat"
                  type="text"
                  placeholder="37.7749"
                  value={value.geo.latitude}
                  onChange={(e) => update('geo', { latitude: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="geo-lng">Longitude</label>
                <input
                  id="geo-lng"
                  type="text"
                  placeholder="-122.4194"
                  value={value.geo.longitude}
                  onChange={(e) => update('geo', { longitude: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="geo-label">Place Label (Optional)</label>
              <input
                id="geo-label"
                placeholder="San Francisco"
                value={value.geo.label}
                onChange={(e) => update('geo', { label: e.target.value })}
              />
            </div>
          </>
        )}
      </div>

      <details className="payload-inspector">
        <summary>Inspect raw encoded QR payload ({new TextEncoder().encode(encodedPreview).length} bytes)</summary>
        <pre>{encodedPreview || '(empty)'}</pre>
      </details>
    </div>
  );
}

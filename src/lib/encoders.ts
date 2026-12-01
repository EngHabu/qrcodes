import type {
  CalendarPayload,
  EmailPayload,
  GeoPayload,
  PhonePayload,
  QrPayloadState,
  SmsPayload,
  TextPayload,
  UrlPayload,
  VCardEmail,
  VCardEmailType,
  VCardPayload,
  VCardPhone,
  VCardPhoneType,
  WifiPayload,
} from './types';

export const VCARD_PHONE_TYPES: ReadonlyArray<{ value: VCardPhoneType; label: string }> = [
  { value: 'CELL', label: 'Mobile' },
  { value: 'WORK', label: 'Work' },
  { value: 'HOME', label: 'Home' },
  { value: 'FAX', label: 'Fax' },
  { value: 'OTHER', label: 'Other' },
];

export const VCARD_EMAIL_TYPES: ReadonlyArray<{ value: VCardEmailType; label: string }> = [
  { value: 'HOME', label: 'Personal' },
  { value: 'WORK', label: 'Work' },
  { value: 'OTHER', label: 'Other' },
];

const VALID_VCARD_PHONE_TYPES = new Set<string>(VCARD_PHONE_TYPES.map((t) => t.value));
const VALID_VCARD_EMAIL_TYPES = new Set<string>(VCARD_EMAIL_TYPES.map((t) => t.value));

export function normalizeVCardPhones(vcard?: Partial<VCardPayload>): VCardPhone[] {
  if (!vcard) return [];
  if (Array.isArray(vcard.phones)) {
    return vcard.phones
      .filter((item): item is VCardPhone => Boolean(item) && typeof item.number === 'string')
      .map((item) => ({
        type: VALID_VCARD_PHONE_TYPES.has(item.type) ? item.type : 'CELL',
        number: item.number,
      }));
  }
  if (typeof vcard.phone === 'string' && vcard.phone.trim()) {
    return [{ type: 'CELL', number: vcard.phone }];
  }
  return [];
}

export function getNextDefaultPhoneType(existing: ReadonlyArray<VCardPhone>): VCardPhoneType {
  const used = new Set(existing.map((p) => p.type));
  const preferredOrder: VCardPhoneType[] = ['CELL', 'WORK', 'HOME', 'OTHER', 'FAX'];
  return preferredOrder.find((t) => !used.has(t)) ?? 'CELL';
}

export function normalizeVCardEmails(vcard?: Partial<VCardPayload>): VCardEmail[] {
  if (!vcard) return [];
  if (Array.isArray(vcard.emails)) {
    return vcard.emails
      .filter((item): item is VCardEmail => Boolean(item) && typeof item.address === 'string')
      .map((item) => ({
        type: VALID_VCARD_EMAIL_TYPES.has(item.type) ? item.type : 'HOME',
        address: item.address,
      }));
  }
  if (typeof vcard.email === 'string' && vcard.email.trim()) {
    return [{ type: 'HOME', address: vcard.email }];
  }
  return [];
}

export function getNextDefaultEmailType(existing: ReadonlyArray<VCardEmail>): VCardEmailType {
  const used = new Set(existing.map((e) => e.type));
  const preferredOrder: VCardEmailType[] = ['HOME', 'WORK', 'OTHER'];
  return preferredOrder.find((t) => !used.has(t)) ?? 'HOME';
}

function escapeVCardValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function escapeWifiValue(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

function escapeICalValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatICalDate(input: string, allDay: boolean): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (allDay) {
    // Expect YYYY-MM-DD or YYYY-MM-DDTHH:mm
    const datePart = trimmed.slice(0, 10).replace(/-/g, '');
    return datePart;
  }
  // Handle YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss or ISO with Z
  if (/Z$/i.test(trimmed)) {
    const clean = trimmed.replace(/[-:]/g, '').replace(/\.\d+/, '');
    return clean.length === 13 ? `${clean.slice(0, 12)}00Z` : clean;
  }
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (match) {
    const [, y, m, d, hh, mm, ss = '00'] = match;
    return `${y}${m}${d}T${hh}${mm}${ss}`;
  }
  return trimmed.replace(/[-:]/g, '');
}

export function encodeUrl(payload: UrlPayload): string {
  const raw = payload.url.trim();
  if (!raw) return '';
  // Leave explicit schemes untouched; prepend https:// for bare domains
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return raw;
  }
  return `https://${raw}`;
}

export function encodeText(payload: TextPayload): string {
  return payload.text;
}

export function encodeVCard(payload: VCardPayload): string {
  const first = payload.firstName.trim();
  const last = payload.lastName.trim();
  const fullName = [first, last].filter(Boolean).join(' ') || payload.organization.trim();

  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`N:${escapeVCardValue(last)};${escapeVCardValue(first)};;;`);
  if (fullName) {
    lines.push(`FN:${escapeVCardValue(fullName)}`);
  }
  if (payload.organization.trim()) {
    lines.push(`ORG:${escapeVCardValue(payload.organization.trim())}`);
  }
  if (payload.title.trim()) {
    lines.push(`TITLE:${escapeVCardValue(payload.title.trim())}`);
  }
  for (const entry of normalizeVCardPhones(payload)) {
    const cleanedNumber = entry.number.trim().replace(/[\r\n]+/g, '');
    if (!cleanedNumber) continue;
    if (entry.type === 'OTHER') {
      lines.push(`TEL:${cleanedNumber}`);
    } else {
      lines.push(`TEL;TYPE=${entry.type}:${cleanedNumber}`);
    }
  }
  for (const entry of normalizeVCardEmails(payload)) {
    const cleanedAddress = entry.address.trim().replace(/[\r\n]+/g, '');
    if (!cleanedAddress) continue;
    if (entry.type === 'OTHER') {
      lines.push(`EMAIL:${cleanedAddress}`);
    } else {
      lines.push(`EMAIL;TYPE=${entry.type}:${cleanedAddress}`);
    }
  }
  if (payload.url.trim()) {
    lines.push(`URL:${encodeUrl({ url: payload.url })}`);
  }

  const hasAddress = [
    payload.street,
    payload.city,
    payload.state,
    payload.zip,
    payload.country,
  ].some((part) => part.trim().length > 0);

  if (hasAddress) {
    lines.push(
      `ADR;TYPE=WORK:;;${escapeVCardValue(payload.street.trim())};${escapeVCardValue(
        payload.city.trim(),
      )};${escapeVCardValue(payload.state.trim())};${escapeVCardValue(
        payload.zip.trim(),
      )};${escapeVCardValue(payload.country.trim())}`,
    );
  }

  if (payload.note.trim()) {
    lines.push(`NOTE:${escapeVCardValue(payload.note.trim())}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function encodeWifi(payload: WifiPayload): string {
  const ssid = escapeWifiValue(payload.ssid);
  const encryption = payload.encryption;
  const password = encryption === 'nopass' ? '' : escapeWifiValue(payload.password);
  const hidden = payload.hidden ? 'true' : 'false';
  return `WIFI:T:${encryption};S:${ssid};P:${password};H:${hidden};;`;
}

export function encodeEmail(payload: EmailPayload): string {
  const to = payload.to.trim();
  const params: string[] = [];
  if (payload.subject.trim()) {
    params.push(`subject=${encodeURIComponent(payload.subject.trim())}`);
  }
  if (payload.body.trim()) {
    params.push(`body=${encodeURIComponent(payload.body.trim())}`);
  }
  return params.length > 0 ? `mailto:${to}?${params.join('&')}` : `mailto:${to}`;
}

export function encodeSms(payload: SmsPayload): string {
  const phone = payload.phone.trim().replace(/\s+/g, '');
  return `SMSTO:${phone}:${payload.message}`;
}

export function encodePhone(payload: PhonePayload): string {
  const cleaned = payload.phone.trim().replace(/[\s()-]+/g, '');
  return `tel:${cleaned}`;
}

export function encodeCalendar(payload: CalendarPayload): string {
  const lines: string[] = ['BEGIN:VEVENT'];
  if (payload.summary.trim()) {
    lines.push(`SUMMARY:${escapeICalValue(payload.summary.trim())}`);
  }
  if (payload.start.trim()) {
    const dtStart = formatICalDate(payload.start, payload.allDay);
    lines.push(payload.allDay ? `DTSTART;VALUE=DATE:${dtStart}` : `DTSTART:${dtStart}`);
  }
  if (payload.end.trim()) {
    const dtEnd = formatICalDate(payload.end, payload.allDay);
    lines.push(payload.allDay ? `DTEND;VALUE=DATE:${dtEnd}` : `DTEND:${dtEnd}`);
  }
  if (payload.location.trim()) {
    lines.push(`LOCATION:${escapeICalValue(payload.location.trim())}`);
  }
  if (payload.description.trim()) {
    lines.push(`DESCRIPTION:${escapeICalValue(payload.description.trim())}`);
  }
  lines.push('END:VEVENT');
  return lines.join('\r\n');
}

export function encodeGeo(payload: GeoPayload): string {
  const lat = payload.latitude.trim();
  const lng = payload.longitude.trim();
  const base = `geo:${lat},${lng}`;
  if (payload.label.trim()) {
    return `${base}?q=${lat},${lng}(${encodeURIComponent(payload.label.trim())})`;
  }
  return base;
}

export function encodeQrPayload(state: QrPayloadState): string {
  switch (state.type) {
    case 'url':
      return encodeUrl(state.url);
    case 'text':
      return encodeText(state.text);
    case 'vcard':
      return encodeVCard(state.vcard);
    case 'wifi':
      return encodeWifi(state.wifi);
    case 'email':
      return encodeEmail(state.email);
    case 'sms':
      return encodeSms(state.sms);
    case 'phone':
      return encodePhone(state.phone);
    case 'calendar':
      return encodeCalendar(state.calendar);
    case 'geo':
      return encodeGeo(state.geo);
  }
}

export interface PayloadValidation {
  valid: boolean;
  error?: string;
}

export function validateQrPayload(state: QrPayloadState): PayloadValidation {
  switch (state.type) {
    case 'url':
      if (!state.url.url.trim()) return { valid: false, error: 'Enter a URL to encode.' };
      return { valid: true };
    case 'text':
      if (!state.text.text.trim()) return { valid: false, error: 'Enter text to encode.' };
      return { valid: true };
    case 'vcard': {
      const v = state.vcard;
      if (!v.firstName.trim() && !v.lastName.trim() && !v.organization.trim()) {
        return { valid: false, error: 'Enter at least a name or organization for the vCard.' };
      }
      return { valid: true };
    }
    case 'wifi':
      if (!state.wifi.ssid.trim()) return { valid: false, error: 'Enter a Wi-Fi network name (SSID).' };
      return { valid: true };
    case 'email':
      if (!state.email.to.trim()) return { valid: false, error: 'Enter a recipient email address.' };
      return { valid: true };
    case 'sms':
      if (!state.sms.phone.trim()) return { valid: false, error: 'Enter a phone number for SMS.' };
      return { valid: true };
    case 'phone':
      if (!state.phone.phone.trim()) return { valid: false, error: 'Enter a phone number.' };
      return { valid: true };
    case 'calendar':
      if (!state.calendar.summary.trim()) return { valid: false, error: 'Enter an event title.' };
      if (!state.calendar.start.trim()) return { valid: false, error: 'Enter a start date/time.' };
      return { valid: true };
    case 'geo': {
      const lat = Number(state.geo.latitude);
      const lng = Number(state.geo.longitude);
      if (
        !state.geo.latitude.trim() ||
        !state.geo.longitude.trim() ||
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return { valid: false, error: 'Enter valid latitude (-90 to 90) and longitude (-180 to 180).' };
      }
      return { valid: true };
    }
  }
}

export function createDefaultPayloadState(): QrPayloadState {
  return {
    type: 'url',
    url: { url: 'https://enghabu.github.io/qrcodes/' },
    text: { text: 'Hello from QR Studio!' },
    vcard: {
      firstName: 'Alex',
      lastName: 'Rivera',
      organization: 'Acme Studio',
      title: 'Product Engineer',
      phones: [{ type: 'CELL', number: '+1-555-0100' }],
      emails: [{ type: 'HOME', address: 'alex@example.com' }],
      url: 'https://example.com',
      street: '123 Maker Way',
      city: 'San Francisco',
      state: 'CA',
      zip: '94107',
      country: 'USA',
      note: '',
    },
    wifi: {
      ssid: 'GuestWiFi',
      password: '',
      encryption: 'WPA',
      hidden: false,
    },
    email: {
      to: 'hello@example.com',
      subject: 'Quick hello',
      body: 'Sent via QR code.',
    },
    sms: {
      phone: '+15550100',
      message: 'Hey there!',
    },
    phone: {
      phone: '+1-555-0100',
    },
    calendar: {
      summary: 'Design Sync',
      location: 'Conference Room A',
      description: 'Weekly review session',
      start: '2026-12-01T10:00',
      end: '2026-12-01T11:00',
      allDay: false,
    },
    geo: {
      latitude: '37.7749',
      longitude: '-122.4194',
      label: 'San Francisco',
    },
  };
}

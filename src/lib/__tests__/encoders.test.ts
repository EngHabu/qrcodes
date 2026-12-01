import { describe, expect, it } from 'vitest';
import {
  createDefaultPayloadState,
  encodeCalendar,
  encodeEmail,
  encodeGeo,
  encodePhone,
  encodeQrPayload,
  encodeSms,
  encodeText,
  encodeUrl,
  encodeVCard,
  encodeWifi,
  validateQrPayload,
} from '../encoders';

describe('QR Payload Encoders', () => {
  it('encodes URLs and prepends https:// for bare domains', () => {
    expect(encodeUrl({ url: 'https://enghabu.github.io/qrcodes/' })).toBe(
      'https://enghabu.github.io/qrcodes/',
    );
    expect(encodeUrl({ url: 'example.com/path?a=1' })).toBe('https://example.com/path?a=1');
    expect(encodeUrl({ url: 'http://localhost:5173' })).toBe('http://localhost:5173');
    expect(encodeUrl({ url: '   ' })).toBe('');
  });

  it('encodes plain text verbatim', () => {
    expect(encodeText({ text: 'Hello\nWorld 123!' })).toBe('Hello\nWorld 123!');
  });

  it('encodes vCard 3.0 with escaping for special characters, multiple phones, and multiple emails', () => {
    const vcf = encodeVCard({
      firstName: 'Ada',
      lastName: 'Lovelace;Jr',
      organization: 'Analytical, Inc.',
      title: 'Chief Architect',
      phones: [
        { type: 'CELL', number: '+44-20-7946-0958' },
        { type: 'WORK', number: '+44-20-7946-0100' },
        { type: 'HOME', number: '+44-20-7946-0200' },
        { type: 'FAX', number: '+44-20-7946-0300' },
        { type: 'OTHER', number: '+44-20-7946-0400' },
        { type: 'CELL', number: '   ' },
      ],
      emails: [
        { type: 'HOME', address: 'ada@home.example' },
        { type: 'WORK', address: 'ada@work.example' },
        { type: 'OTHER', address: 'ada@other.example' },
        { type: 'HOME', address: '   ' },
      ],
      url: 'example.org',
      street: '10 Downing St',
      city: 'London',
      state: '',
      zip: 'SW1A',
      country: 'UK',
      note: 'Line 1\nLine 2',
    });

    expect(vcf).toContain('BEGIN:VCARD\r\nVERSION:3.0');
    expect(vcf).toContain('N:Lovelace\\;Jr;Ada;;;');
    expect(vcf).toContain('FN:Ada Lovelace\\;Jr');
    expect(vcf).toContain('ORG:Analytical\\, Inc.');
    expect(vcf).toContain('TITLE:Chief Architect');
    expect(vcf).toContain('TEL;TYPE=CELL:+44-20-7946-0958');
    expect(vcf).toContain('TEL;TYPE=WORK:+44-20-7946-0100');
    expect(vcf).toContain('TEL;TYPE=HOME:+44-20-7946-0200');
    expect(vcf).toContain('TEL;TYPE=FAX:+44-20-7946-0300');
    expect(vcf).toContain('TEL:+44-20-7946-0400');
    expect(vcf.match(/^TEL/gm)).toHaveLength(5);
    expect(vcf).toContain('EMAIL;TYPE=HOME:ada@home.example');
    expect(vcf).toContain('EMAIL;TYPE=WORK:ada@work.example');
    expect(vcf).toContain('EMAIL:ada@other.example');
    expect(vcf.match(/^EMAIL/gm)).toHaveLength(3);
    expect(vcf).toContain('URL:https://example.org');
    expect(vcf).toContain('ADR;TYPE=WORK:;;10 Downing St;London;;SW1A;UK');
    expect(vcf).toContain('NOTE:Line 1\\nLine 2');
    expect(vcf).toContain('END:VCARD');
  });

  it('supports legacy single-phone and single-email vCard fallback and strips line breaks', () => {
    const legacyVcf = encodeVCard({
      firstName: 'Grace',
      lastName: 'Hopper',
      organization: '',
      title: '',
      phones: undefined as unknown as [],
      phone: '+1-555-0199\r\nEMAIL:injected@example.com',
      emails: undefined as unknown as [],
      email: 'grace@example.com\nNOTE:injected',
      url: '',
      street: '',
      city: '',
      state: '',
      zip: '',
      country: '',
      note: '',
    });

    expect(legacyVcf).toContain('TEL;TYPE=CELL:+1-555-0199EMAIL:injected@example.com');
    expect(legacyVcf).not.toContain('\r\nEMAIL:injected@example.com');
    expect(legacyVcf).toContain('EMAIL;TYPE=HOME:grace@example.comNOTE:injected');
    expect(legacyVcf).not.toContain('\r\nNOTE:injected');
  });

  it('encodes Wi-Fi credentials with proper special character escaping and open networks', () => {
    expect(
      encodeWifi({
        ssid: 'Cafe;Guest:1',
        password: 'p"ss\\w,rd',
        encryption: 'WPA',
        hidden: true,
      }),
    ).toBe('WIFI:T:WPA;S:Cafe\\;Guest\\:1;P:p\\"ss\\\\w\\,rd;H:true;;');

    expect(
      encodeWifi({
        ssid: 'OpenNet',
        password: 'ignored-password',
        encryption: 'nopass',
        hidden: false,
      }),
    ).toBe('WIFI:T:nopass;S:OpenNet;P:;H:false;;');
  });

  it('encodes Email mailto: links with URL-encoded subject and body', () => {
    expect(
      encodeEmail({
        to: 'team@example.com',
        subject: 'Hello & Welcome',
        body: 'Line 1\nLine 2',
      }),
    ).toBe('mailto:team@example.com?subject=Hello%20%26%20Welcome&body=Line%201%0ALine%202');

    expect(encodeEmail({ to: 'a@b.co', subject: '', body: '' })).toBe('mailto:a@b.co');
  });

  it('encodes SMS and Phone links', () => {
    expect(encodeSms({ phone: '+1 555 0199', message: 'Meet at 5!' })).toBe(
      'SMSTO:+15550199:Meet at 5!',
    );
    expect(encodePhone({ phone: '+1 (555) 010-0199' })).toBe('tel:+15550100199');
  });

  it('encodes Calendar VEVENT for both timed and all-day events', () => {
    const timed = encodeCalendar({
      summary: 'Launch;Party',
      location: 'HQ, Floor 4',
      description: 'Bring snacks\nSee you there',
      start: '2026-12-01T14:30',
      end: '2026-12-01T16:00',
      allDay: false,
    });
    expect(timed).toContain('BEGIN:VEVENT');
    expect(timed).toContain('SUMMARY:Launch\\;Party');
    expect(timed).toContain('DTSTART:20261201T143000');
    expect(timed).toContain('DTEND:20261201T160000');
    expect(timed).toContain('LOCATION:HQ\\, Floor 4');
    expect(timed).toContain('DESCRIPTION:Bring snacks\\nSee you there');
    expect(timed).toContain('END:VEVENT');

    const allDay = encodeCalendar({
      summary: 'Holiday',
      location: '',
      description: '',
      start: '2026-12-25',
      end: '2026-12-26',
      allDay: true,
    });
    expect(allDay).toContain('DTSTART;VALUE=DATE:20261225');
    expect(allDay).toContain('DTEND;VALUE=DATE:20261226');
  });

  it('encodes Geo coordinates with and without label', () => {
    expect(encodeGeo({ latitude: '37.7749', longitude: '-122.4194', label: '' })).toBe(
      'geo:37.7749,-122.4194',
    );
    expect(encodeGeo({ latitude: '37.7749', longitude: '-122.4194', label: 'SF Bay' })).toBe(
      'geo:37.7749,-122.4194?q=37.7749,-122.4194(SF%20Bay)',
    );
  });

  it('dispatches encodeQrPayload and validates payloads accurately', () => {
    const state = createDefaultPayloadState();
    expect(validateQrPayload(state).valid).toBe(true);
    expect(encodeQrPayload(state)).toBe('https://enghabu.github.io/qrcodes/');

    state.type = 'geo';
    state.geo = { latitude: '95', longitude: '0', label: '' };
    expect(validateQrPayload(state).valid).toBe(false);

    state.type = 'wifi';
    state.wifi.ssid = '';
    expect(validateQrPayload(state).valid).toBe(false);
  });
});

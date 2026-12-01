import { Resvg } from '@resvg/resvg-js';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { encodeCalendar, encodeVCard, encodeWifi } from '../encoders';
import { createDefaultStyleConfig, renderQrSvg } from '../qrRenderer';
import type { DotStyle, EyeDotStyle, EyeFrameStyle, QrStyleConfig } from '../types';

function decodeRenderedSvg(svg: string, size = 512): string | null {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    background: '#ffffff',
  });
  const pngBuffer = resvg.render().asPng();
  const png = PNG.sync.read(pngBuffer);
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return decoded?.data ?? null;
}

describe('Automated QR Scannability Verification (jsQR)', () => {
  const sampleUrl = 'https://enghabu.github.io/qrcodes/r/demo-link/';

  const dotStyles: DotStyle[] = [
    'square',
    'rounded',
    'dots',
    'classy',
    'classy-rounded',
    'extra-rounded',
    'diamond',
  ];

  for (const dotStyle of dotStyles) {
    it(`decodes reliably with dot style "${dotStyle}"`, () => {
      const style = createDefaultStyleConfig();
      style.dotStyle = dotStyle;
      const { svg } = renderQrSvg(sampleUrl, style, 512);
      expect(decodeRenderedSvg(svg, 512)).toBe(sampleUrl);
    });
  }

  const eyeStyles: Array<EyeFrameStyle & EyeDotStyle> = ['square', 'rounded', 'circle', 'leaf'];
  for (const eyeStyle of eyeStyles) {
    it(`decodes reliably with eye frame & dot style "${eyeStyle}"`, () => {
      const style = createDefaultStyleConfig();
      style.eyeFrameStyle = eyeStyle;
      style.eyeDotStyle = eyeStyle;
      style.useCustomEyeColors = true;
      style.eyeFrameColor = '#0f172a';
      style.eyeDotColor = '#1d4ed8';
      const { svg } = renderQrSvg(sampleUrl, style, 512);
      expect(decodeRenderedSvg(svg, 512)).toBe(sampleUrl);
    });
  }

  it('decodes reliably with linear and radial gradients', () => {
    const linearStyle: QrStyleConfig = {
      ...createDefaultStyleConfig(),
      foreground: { type: 'linear', color1: '#0f172a', color2: '#0369a1', rotation: 45 },
    };
    expect(decodeRenderedSvg(renderQrSvg(sampleUrl, linearStyle, 512).svg, 512)).toBe(sampleUrl);

    const radialStyle: QrStyleConfig = {
      ...createDefaultStyleConfig(),
      foreground: { type: 'radial', color1: '#064e3b', color2: '#0f172a', rotation: 0 },
    };
    expect(decodeRenderedSvg(renderQrSvg(sampleUrl, radialStyle, 512).svg, 512)).toBe(sampleUrl);
  });

  it('decodes reliably with excavated center logo image (auto-H ECC)', () => {
    const logoSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#0284c7"/><rect x="20" y="20" width="24" height="24" rx="4" fill="#ffffff"/></svg>';
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`;

    const style = createDefaultStyleConfig();
    style.errorCorrectionLevel = 'L'; // should automatically upgrade to H
    style.overlay = {
      type: 'image',
      imageDataUrl: dataUrl,
      emoji: '',
      sizeRatio: 0.22,
      padding: 0.65,
      shape: 'circle',
      bgColor: '#ffffff',
      excavate: true,
    };

    const rendered = renderQrSvg(sampleUrl, style, 512);
    expect(rendered.effectiveEcc).toBe('H');
    expect(decodeRenderedSvg(rendered.svg, 512)).toBe(sampleUrl);
  });

  it('decodes reliably with excavated center emoji overlay (auto-H ECC)', () => {
    const style = createDefaultStyleConfig();
    style.errorCorrectionLevel = 'M';
    style.overlay = {
      type: 'emoji',
      imageDataUrl: '',
      emoji: '★',
      sizeRatio: 0.22,
      padding: 0.6,
      shape: 'rounded-square',
      bgColor: '#ffffff',
      excavate: true,
    };

    const rendered = renderQrSvg(sampleUrl, style, 512);
    expect(rendered.effectiveEcc).toBe('H');
    expect(decodeRenderedSvg(rendered.svg, 512)).toBe(sampleUrl);
  });

  it('decodes reliably in circular QR code mode with decorative outer dots & ring', () => {
    const style = createDefaultStyleConfig();
    style.dotStyle = 'dots';
    style.eyeFrameStyle = 'circle';
    style.eyeDotStyle = 'circle';
    style.circular = {
      enabled: true,
      showOuterRing: true,
      ringWidth: 0.8,
      decorativeDensity: 0.55,
    };

    const rendered = renderQrSvg(sampleUrl, style, 640);
    expect(rendered.circularLayout).not.toBeNull();
    expect(rendered.circularLayout!.decorativeDots.length).toBeGreaterThan(20);
    expect(decodeRenderedSvg(rendered.svg, 640)).toBe(sampleUrl);
  });

  it('decodes reliably with circular mode + center logo combined', () => {
    const logoSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="8" fill="#111827"/></svg>';
    const style = createDefaultStyleConfig();
    style.dotStyle = 'classy-rounded';
    style.circular = {
      enabled: true,
      showOuterRing: true,
      ringWidth: 0.7,
      decorativeDensity: 0.5,
    };
    style.overlay = {
      type: 'image',
      imageDataUrl: `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`,
      emoji: '',
      sizeRatio: 0.2,
      padding: 0.55,
      shape: 'circle',
      bgColor: '#ffffff',
      excavate: true,
    };

    const rendered = renderQrSvg(sampleUrl, style, 640);
    expect(decodeRenderedSvg(rendered.svg, 640)).toBe(sampleUrl);
  });

  it('decodes complex structured payloads (Wi-Fi, vCard, Calendar VEVENT)', () => {
    const style = createDefaultStyleConfig();
    const wifi = encodeWifi({
      ssid: 'StudioNet',
      password: 'SuperSecretPassword!23',
      encryption: 'WPA',
      hidden: false,
    });
    expect(decodeRenderedSvg(renderQrSvg(wifi, style, 512).svg, 512)).toBe(wifi);

    const vcard = encodeVCard({
      firstName: 'Alex',
      lastName: 'Rivera',
      organization: 'QR Studio',
      title: 'Engineer',
      phones: [
        { type: 'CELL', number: '+1-555-0100' },
        { type: 'WORK', number: '+1-555-0199' },
      ],
      emails: [
        { type: 'HOME', address: 'alex@home.example' },
        { type: 'WORK', address: 'alex@work.example' },
      ],
      url: 'https://example.com',
      street: '',
      city: 'San Francisco',
      state: 'CA',
      zip: '94107',
      country: 'USA',
      note: '',
    });
    expect(decodeRenderedSvg(renderQrSvg(vcard, style, 640).svg, 640)).toBe(vcard);

    const cal = encodeCalendar({
      summary: 'Product Launch',
      location: 'Main Hall',
      description: 'Live demo',
      start: '2026-12-10T09:00',
      end: '2026-12-10T10:30',
      allDay: false,
    });
    expect(decodeRenderedSvg(renderQrSvg(cal, style, 640).svg, 640)).toBe(cal);
  });
});

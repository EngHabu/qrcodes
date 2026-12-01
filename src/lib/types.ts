export type QrContentType =
  | 'url'
  | 'text'
  | 'vcard'
  | 'wifi'
  | 'email'
  | 'sms'
  | 'phone'
  | 'calendar'
  | 'geo';

export type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface UrlPayload {
  url: string;
}

export interface TextPayload {
  text: string;
}

export type VCardPhoneType = 'CELL' | 'WORK' | 'HOME' | 'FAX' | 'OTHER';

export interface VCardPhone {
  type: VCardPhoneType;
  number: string;
}

export type VCardEmailType = 'HOME' | 'WORK' | 'OTHER';

export interface VCardEmail {
  type: VCardEmailType;
  address: string;
}

export interface VCardPayload {
  firstName: string;
  lastName: string;
  organization: string;
  title: string;
  phones: VCardPhone[];
  /** @deprecated Legacy single-phone field kept for backward compatibility with older hosted pages. */
  phone?: string;
  emails: VCardEmail[];
  /** @deprecated Legacy single-email field kept for backward compatibility with older hosted pages. */
  email?: string;
  url: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  note: string;
}

export type WifiEncryption = 'WPA' | 'WEP' | 'nopass';

export interface WifiPayload {
  ssid: string;
  password: string;
  encryption: WifiEncryption;
  hidden: boolean;
}

export interface EmailPayload {
  to: string;
  subject: string;
  body: string;
}

export interface SmsPayload {
  phone: string;
  message: string;
}

export interface PhonePayload {
  phone: string;
}

export interface CalendarPayload {
  summary: string;
  location: string;
  description: string;
  start: string; // ISO local datetime e.g. 2026-12-01T14:00
  end: string;   // ISO local datetime
  allDay: boolean;
}

export interface GeoPayload {
  latitude: string;
  longitude: string;
  label: string;
}

export interface QrPayloadState {
  type: QrContentType;
  url: UrlPayload;
  text: TextPayload;
  vcard: VCardPayload;
  wifi: WifiPayload;
  email: EmailPayload;
  sms: SmsPayload;
  phone: PhonePayload;
  calendar: CalendarPayload;
  geo: GeoPayload;
}

export type DotStyle =
  | 'square'
  | 'rounded'
  | 'dots'
  | 'classy'
  | 'classy-rounded'
  | 'extra-rounded'
  | 'diamond';

export type EyeFrameStyle = 'square' | 'rounded' | 'circle' | 'leaf';
export type EyeDotStyle = 'square' | 'rounded' | 'circle' | 'leaf';

export type GradientType = 'solid' | 'linear' | 'radial';

export interface FillStyle {
  type: GradientType;
  color1: string;
  color2: string;
  rotation: number; // degrees 0-360 for linear gradient
}

export type OverlayType = 'none' | 'image' | 'emoji';
export type OverlayShape = 'circle' | 'rounded-square';

export interface CenterOverlay {
  type: OverlayType;
  imageDataUrl: string;
  emoji: string;
  sizeRatio: number; // 0.14 to 0.30 of QR matrix width
  padding: number;   // in modules (0.3 to 1.5)
  shape: OverlayShape;
  bgColor: string;
  excavate: boolean;
}

export interface CircularOptions {
  enabled: boolean;
  showOuterRing: boolean;
  ringWidth: number; // in modules (0.4 to 1.5)
  decorativeDensity: number; // 0 to 1 (default 0.5)
}

export interface QrStyleConfig {
  dotStyle: DotStyle;
  eyeFrameStyle: EyeFrameStyle;
  eyeDotStyle: EyeDotStyle;
  foreground: FillStyle;
  eyeFrameColor: string;
  eyeDotColor: string;
  useCustomEyeColors: boolean;
  backgroundColor: string;
  transparentBackground: boolean;
  errorCorrectionLevel: ErrorCorrectionLevel;
  quietZone: number; // modules (1 to 8)
  overlay: CenterOverlay;
  circular: CircularOptions;
}

export type StlBaseShape = 'square' | 'rounded' | 'circle';
export type StlAttachmentType = 'none' | 'keychain' | 'luggage-tag';

export interface StlConfig {
  sizeMm: number;            // physical width or diameter in mm (20 - 200)
  baseThicknessMm: number;   // base plate thickness in mm (0.8 - 10)
  reliefHeightMm: number;    // QR module extrusion height in mm (0.4 - 5)
  baseShape: StlBaseShape;
  cornerRadiusMm: number;    // used when baseShape === 'rounded'
  raisedBorder: boolean;
  borderWidthMm: number;
  borderHeightMm: number;
  attachment: StlAttachmentType;
  /** @deprecated Use attachment === 'keychain'. Kept for backward compatibility. */
  keychainHole?: boolean;
  keychainHoleDiameterMm: number;
  keychainTabWidthMm: number;
  luggageSlotWidthMm: number;
  luggageSlotHeightMm: number;
  luggageHeaderHeightMm: number;
  extrudeOverlay: boolean;
  inverted: boolean;         // true = recessed QR (light areas raised, dark modules recessed)
}

export type HostedMode = 'direct' | 'hosted';
export type HostedRecordKind = 'redirect' | 'page';

export interface HostedEncryptedEnvelope {
  v: 1;
  alg: 'A128GCM';
  iv: string;
  ct: string;
}

export interface HostedRedirectData {
  kind: 'redirect';
  slug: string;
  targetUrl: string;
  title: string;
  updatedAt: string;
}

export interface HostedLinkItem {
  label: string;
  url: string;
}

export interface HostedPageData {
  kind: 'page';
  slug: string;
  pageType: 'bio' | 'text' | 'vcard';
  title: string;
  subtitle: string;
  body: string;
  links: HostedLinkItem[];
  vcard?: Partial<VCardPayload>;
  updatedAt: string;
}

export type HostedRecord = HostedRedirectData | HostedPageData;

export interface HostedRepoFile {
  slug: string;
  kind: HostedRecordKind;
  path: string;
  sha: string;
  publicUrl: string;
  record?: HostedRecord;
  encrypted?: boolean;
  envelope?: HostedEncryptedEnvelope;
}

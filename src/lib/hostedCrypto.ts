import type { HostedEncryptedEnvelope, HostedRecord } from './types';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const cleaned = b64url.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) {
    throw new Error('Invalid base64url encoding.');
  }
  const pad = cleaned.length % 4 === 0 ? '' : '='.repeat(4 - (cleaned.length % 4));
  const binary = atob(cleaned + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a fresh 128-bit random AES-GCM key encoded as 22 base64url characters.
 * Designed to live solely in the QR code's URL #fragment so it never leaves the user's device
 * or enters GitHub git history.
 */
export function generateEncryptionKey(): string {
  const raw = new Uint8Array(16);
  globalThis.crypto.getRandomValues(raw);
  return bytesToBase64Url(raw);
}

export function isValidEncryptionKey(key: string): boolean {
  const trimmed = key.trim();
  if (!/^[A-Za-z0-9_-]{22}$/.test(trimmed)) return false;
  try {
    return base64UrlToBytes(trimmed).byteLength === 16;
  } catch {
    return false;
  }
}

/**
 * Extracts a 128-bit base64url key from either a bare key string or a full URL containing `#<key>`.
 */
export function extractEncryptionKey(input: string): string {
  const trimmed = input.trim();
  const hashIdx = trimmed.lastIndexOf('#');
  if (hashIdx !== -1) {
    return trimmed.slice(hashIdx + 1).trim();
  }
  return trimmed;
}

export function buildEncryptedPublicUrl(baseUrl: string, keyB64Url: string): string {
  const cleanBase = baseUrl.split('#')[0] ?? baseUrl;
  return `${cleanBase}#${keyB64Url.trim()}`;
}

export async function encryptHostedRecord(
  record: HostedRecord,
  keyB64Url: string,
): Promise<HostedEncryptedEnvelope> {
  const keyBytes = base64UrlToBytes(keyB64Url);
  if (keyBytes.byteLength !== 16) {
    throw new Error('Encryption key must be a 128-bit (22-character) base64url key.');
  }

  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  const plaintext = new TextEncoder().encode(JSON.stringify(record));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    plaintext,
  );

  return {
    v: 1,
    alg: 'A128GCM',
    iv: bytesToBase64Url(iv),
    ct: bytesToBase64Url(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptHostedRecord(
  envelope: HostedEncryptedEnvelope,
  keyB64Url: string,
): Promise<HostedRecord> {
  if (!envelope || envelope.v !== 1 || envelope.alg !== 'A128GCM') {
    throw new Error('Unsupported encrypted payload format.');
  }
  const keyBytes = base64UrlToBytes(keyB64Url);
  if (keyBytes.byteLength !== 16) {
    throw new Error('Invalid decryption key length.');
  }
  const iv = base64UrlToBytes(envelope.iv);
  const ct = base64UrlToBytes(envelope.ct);

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );

  const plainBuffer = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    cryptoKey,
    ct.buffer as ArrayBuffer,
  );

  const json = new TextDecoder().decode(plainBuffer);
  const parsed = JSON.parse(json) as Partial<HostedRecord>;
  if (parsed.kind === 'redirect' && typeof parsed.targetUrl === 'string') {
    return {
      kind: 'redirect',
      slug: typeof parsed.slug === 'string' ? parsed.slug : '',
      targetUrl: parsed.targetUrl,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  }
  if (parsed.kind === 'page') {
    return {
      kind: 'page',
      slug: typeof parsed.slug === 'string' ? parsed.slug : '',
      pageType: parsed.pageType === 'text' || parsed.pageType === 'vcard' ? parsed.pageType : 'bio',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      links: Array.isArray(parsed.links) ? parsed.links : [],
      vcard: parsed.vcard,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  }
  throw new Error('Decrypted payload is not a valid hosted record.');
}

import {
  getHostedPublicUrl,
  getHostedRepoPath,
  parseEncryptedEnvelopeFromHtml,
  parseHostedRecordFromHtml,
  REPO_BRANCH,
  REPO_NAME,
  REPO_OWNER,
  validateSlug,
} from './hostedPages';
import type { HostedRecordKind, HostedRepoFile } from './types';

const SESSION_PAT_KEY = 'qr_studio_gh_pat_session';
const LOCAL_PAT_KEY = 'qr_studio_gh_pat_local';

export interface StoredPatState {
  token: string;
  persistLocal: boolean;
}

export function loadStoredPat(): StoredPatState {
  try {
    const localToken = window.localStorage.getItem(LOCAL_PAT_KEY);
    if (localToken) return { token: localToken, persistLocal: true };
    const sessionToken = window.sessionStorage.getItem(SESSION_PAT_KEY);
    if (sessionToken) return { token: sessionToken, persistLocal: false };
  } catch {
    // Storage unavailable (e.g. private mode)
  }
  return { token: '', persistLocal: false };
}

export function saveStoredPat(token: string, persistLocal: boolean): void {
  try {
    const cleaned = token.trim();
    window.sessionStorage.removeItem(SESSION_PAT_KEY);
    window.localStorage.removeItem(LOCAL_PAT_KEY);
    if (!cleaned) return;
    if (persistLocal) {
      window.localStorage.setItem(LOCAL_PAT_KEY, cleaned);
    } else {
      window.sessionStorage.setItem(SESSION_PAT_KEY, cleaned);
    }
  } catch {
    // Storage unavailable; caller still keeps token in memory
  }
}

export function clearStoredPat(): void {
  try {
    window.sessionStorage.removeItem(SESSION_PAT_KEY);
    window.localStorage.removeItem(LOCAL_PAT_KEY);
  } catch {
    // Ignore
  }
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function decodeUtf8Base64(b64: string): string {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function apiHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

interface GitHubDirEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  sha: string;
}

interface GitHubFileResponse {
  sha: string;
  content?: string;
  encoding?: string;
  path: string;
}

export async function fetchHostedFileContent(
  path: string,
  token?: string,
): Promise<{ sha: string; content: string } | null> {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}?ref=${encodeURIComponent(
    REPO_BRANCH,
  )}`;
  const res = await fetch(url, { headers: apiHeaders(token), cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`GitHub API error (${res.status}): ${errText}`);
  }
  const json = (await res.json()) as GitHubFileResponse;
  const decoded = json.content && json.encoding === 'base64' ? decodeUtf8Base64(json.content) : '';
  return { sha: json.sha, content: decoded };
}

/**
 * Fetches a single hosted slug's HTML file, preferring raw.githubusercontent.com when
 * unauthenticated (avoids GitHub's 60 req/hr API rate limit) with fallback to Contents API.
 */
export async function fetchHostedSlug(
  kind: HostedRecordKind,
  slug: string,
  token?: string,
): Promise<HostedRepoFile | null> {
  const repoPath = getHostedRepoPath(kind, slug);
  let content: string | null = null;
  let sha = '';

  if (token && token.trim()) {
    const file = await fetchHostedFileContent(repoPath, token);
    if (!file) return null;
    content = file.content;
    sha = file.sha;
  } else {
    // Try raw.githubusercontent.com first (no API rate limit); fall back to Contents API
    // on any non-200 response (including 404 for newly committed files before CDN propagation).
    const rawUrl = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${repoPath}?t=${Date.now()}`;
    try {
      const rawRes = await fetch(rawUrl, { cache: 'no-store' });
      if (rawRes.ok) {
        content = await rawRes.text();
      }
    } catch {
      // Fall back to Contents API below
    }

    if (content === null) {
      const file = await fetchHostedFileContent(repoPath);
      if (!file) return null;
      content = file.content;
      sha = file.sha;
    }
  }

  const envelope = parseEncryptedEnvelopeFromHtml(content);
  const record = envelope ? undefined : (parseHostedRecordFromHtml(content) ?? undefined);

  return {
    slug,
    kind,
    path: repoPath,
    sha,
    publicUrl: getHostedPublicUrl(kind, slug),
    record,
    encrypted: Boolean(envelope),
    envelope: envelope ?? undefined,
  };
}

/**
 * Lists existing hosted slugs from the GitHub repository.
 * Uses 2 directory API requests and hydrates file metadata in parallel via raw.githubusercontent.com
 * (falling back to Contents API) so unauthenticated users don't exhaust GitHub API rate limits.
 */
export async function listHostedSlugs(token?: string): Promise<HostedRepoFile[]> {
  const results: HostedRepoFile[] = [];

  const scanDir = async (dirPath: string, kind: HostedRecordKind) => {
    const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${dirPath}?ref=${encodeURIComponent(
      REPO_BRANCH,
    )}`;
    const res = await fetch(url, { headers: apiHeaders(token), cache: 'no-store' });
    if (res.status === 404) return;
    if (!res.ok) {
      if (res.status === 403) {
        throw new Error(
          'GitHub API rate limit reached for listing slugs. You can still paste your QR URL directly above to edit!',
        );
      }
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Failed to list ${dirPath} (${res.status}): ${errText}`);
    }
    const entries = (await res.json()) as GitHubDirEntry[];
    if (!Array.isArray(entries)) return;

    const dirs = entries.filter((e) => e.type === 'dir' && validateSlug(e.name).valid);
    const hydrated = await Promise.all(
      dirs.map(async (dir): Promise<HostedRepoFile> => {
        try {
          const item = await fetchHostedSlug(kind, dir.name, token);
          if (item) return item;
        } catch {
          // Fall back to directory entry metadata
        }
        return {
          slug: dir.name,
          kind,
          path: `${dir.path}/index.html`,
          sha: dir.sha,
          publicUrl: getHostedPublicUrl(kind, dir.name),
        };
      }),
    );
    results.push(...hydrated);
  };

  await Promise.all([scanDir('public/r', 'redirect'), scanDir('public/p', 'page')]);
  return results.sort((a, b) => a.slug.localeCompare(b.slug));
}

export interface PublishHostedResult {
  commitUrl: string;
  publicUrl: string;
  repoPath: string;
  updated: boolean;
}

/**
 * Commits or updates a hosted HTML file directly via the GitHub Contents API using a
 * user-supplied fine-grained PAT (`Contents: Read & Write` on EngHabu/qrcodes).
 */
export async function publishHostedFile(options: {
  token: string;
  kind: HostedRecordKind;
  slug: string;
  htmlContent: string;
  commitMessage?: string;
}): Promise<PublishHostedResult> {
  const token = options.token.trim();
  if (!token) {
    throw new Error('Enter a GitHub fine-grained Personal Access Token (Contents: Read & Write).');
  }

  const repoPath = getHostedRepoPath(options.kind, options.slug);
  const existing = await fetchHostedFileContent(repoPath, token);
  const message =
    options.commitMessage ||
    `${existing ? 'Update' : 'Add'} hosted QR ${options.kind}: ${options.slug}`;

  const body: Record<string, string> = {
    message,
    content: encodeUtf8Base64(options.htmlContent),
    branch: REPO_BRANCH,
  };
  if (existing?.sha) {
    body.sha = existing.sha;
  }

  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${repoPath}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      ...apiHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => res.statusText);
    throw new Error(`GitHub publish failed (${res.status}): ${errBody}`);
  }

  const json = (await res.json()) as { commit?: { html_url?: string } };
  return {
    commitUrl:
      json.commit?.html_url ??
      `https://github.com/${REPO_OWNER}/${REPO_NAME}/blob/${REPO_BRANCH}/${repoPath}`,
    publicUrl: getHostedPublicUrl(options.kind, options.slug),
    repoPath,
    updated: Boolean(existing),
  };
}

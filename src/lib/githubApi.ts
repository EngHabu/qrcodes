import {
  getHostedPublicUrl,
  parseEncryptedEnvelopeFromHtml,
  parseHostedRecordFromHtml,
  REPO_BRANCH,
  REPO_NAME,
  REPO_OWNER,
  validateSlug,
} from './hostedPages';
import type { HostedRecordKind, HostedRepoFile } from './types';

function decodeUtf8Base64(b64: string): string {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const PUBLIC_API_HEADERS: Record<string, string> = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
};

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
): Promise<{ sha: string; content: string } | null> {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}?ref=${encodeURIComponent(
    REPO_BRANCH,
  )}`;
  const res = await fetch(url, { headers: PUBLIC_API_HEADERS });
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
 * Lists existing hosted slugs from the public GitHub repository (read-only, zero-token).
 * Detects both legacy plaintext hosted pages and AES-GCM encrypted pages.
 */
export async function listHostedSlugs(): Promise<HostedRepoFile[]> {
  const results: HostedRepoFile[] = [];

  const scanDir = async (dirPath: string, kind: HostedRecordKind) => {
    const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${dirPath}?ref=${encodeURIComponent(
      REPO_BRANCH,
    )}`;
    const res = await fetch(url, { headers: PUBLIC_API_HEADERS });
    if (res.status === 404) return;
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Failed to list ${dirPath} (${res.status}): ${errText}`);
    }
    const entries = (await res.json()) as GitHubDirEntry[];
    if (!Array.isArray(entries)) return;

    const dirs = entries.filter((e) => e.type === 'dir' && validateSlug(e.name).valid);
    for (const dir of dirs) {
      const filePath = `${dir.path}/index.html`;
      try {
        const file = await fetchHostedFileContent(filePath);
        if (!file) continue;
        const envelope = parseEncryptedEnvelopeFromHtml(file.content);
        const record = envelope ? undefined : (parseHostedRecordFromHtml(file.content) ?? undefined);
        results.push({
          slug: dir.name,
          kind,
          path: filePath,
          sha: file.sha,
          publicUrl: getHostedPublicUrl(kind, dir.name),
          record,
          encrypted: Boolean(envelope),
          envelope: envelope ?? undefined,
        });
      } catch {
        results.push({
          slug: dir.name,
          kind,
          path: filePath,
          sha: dir.sha,
          publicUrl: getHostedPublicUrl(kind, dir.name),
        });
      }
    }
  };

  await Promise.all([scanDir('public/r', 'redirect'), scanDir('public/p', 'page')]);
  return results.sort((a, b) => a.slug.localeCompare(b.slug));
}

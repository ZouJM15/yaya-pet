import packageInfo from '../package.json';

export const APP_VERSION = packageInfo.version;
export const RELEASES_URL = 'https://github.com/ZouJM15/yaya-pet/releases';
const RELEASE_API = 'https://api.github.com/repos/ZouJM15/yaya-pet/releases?per_page=100';

export interface LatestRelease {
  version: string;
  url: string;
  downloadUrl: string | null;
  downloads: number;
}

export function isNewerVersion(latest: string, current = APP_VERSION): boolean {
  const numbers = (value: string) => value.replace(/^v/i, '').split(/[.-]/).slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
  const a = numbers(latest);
  const b = numbers(current);
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] > b[index];
  }
  return false;
}

export async function getLatestRelease(): Promise<LatestRelease | null> {
  const response = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub Releases: ${response.status}`);
  const releases = await response.json() as Array<{
    tag_name?: string;
    html_url?: string;
    prerelease?: boolean;
    assets?: Array<{ name?: string; browser_download_url?: string; download_count?: number }>;
  }>;
  const release = releases.find((item) => !item.prerelease);
  if (!release) return null;
  if (!release.tag_name || !release.html_url?.startsWith(RELEASES_URL + '/')) return null;
  const assets = release.assets ?? [];
  const installer = assets.find((asset) => /\.(exe|msi)$/i.test(asset.name ?? ''));
  return {
    version: release.tag_name.replace(/^v/i, ''),
    url: release.html_url,
    downloadUrl: installer?.browser_download_url ?? null,
    downloads: releases.reduce((sum, item) => sum + (item.assets ?? []).reduce(
      (assetSum, asset) => assetSum + (asset.download_count ?? 0), 0), 0),
  };
}

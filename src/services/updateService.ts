import packageJson from '../../package.json';

export interface RemoteVersion {
  latestVersion: string;
  apkUrl: string;
  forceUpdate?: boolean;
  releaseNotes?: string;
}

export const DEFAULT_UPDATE_URL = 'https://kandook.ir/app/version.json';
export const INSTALLED_VERSION = packageJson.version;

export function compareVersions(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function checkForUpdate(url: string = DEFAULT_UPDATE_URL): Promise<{ available: boolean; info: RemoteVersion | null }> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { available: false, info: null };
    const info = (await res.json()) as RemoteVersion;
    if (!info?.latestVersion) return { available: false, info: null };
    const available = compareVersions(info.latestVersion, INSTALLED_VERSION) > 0;
    return { available, info: available ? info : null };
  } catch {
    return { available: false, info: null };
  }
}
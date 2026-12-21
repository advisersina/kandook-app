import packageJson from '../../package.json';

export interface RemoteVersion {
  latestVersion: string;
  apkUrl: string;
  forceUpdate?: boolean;
  releaseNotes?: string;
}

export interface UpdateCheckResult {
  available: boolean;
  info: RemoteVersion | null;
  error?: string;
}

export const DEFAULT_UPDATE_URL = 'https://kandook.ir/app/version.json';
export const INSTALLED_VERSION = packageJson.version;

function parseVersion(raw: string): { core: number[]; pre: string[] } {
  const [withoutBuild] = String(raw ?? '').trim().split('+');
  const dash = withoutBuild.indexOf('-');
  const corePart = dash >= 0 ? withoutBuild.slice(0, dash) : withoutBuild;
  const prePart = dash >= 0 ? withoutBuild.slice(dash + 1) : '';
  const core = corePart.split('.').map((x) => parseInt(x, 10) || 0);
  const pre = prePart ? prePart.split('.').filter((x) => x.length > 0) : [];
  return { core, pre };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  // A release without a prerelease tag is newer than any prerelease of the same version.
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    if (va === undefined) return -1;
    if (vb === undefined) return 1;
    const na = /^\d+$/.test(va) ? Number(va) : null;
    const nb = /^\d+$/.test(vb) ? Number(vb) : null;
    if (na !== null && nb !== null) {
      if (na > nb) return 1;
      if (na < nb) return -1;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else if (va !== vb) {
      return va > vb ? 1 : -1;
    }
  }
  return 0;
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < len; i++) {
    const va = pa.core[i] ?? 0;
    const vb = pb.core[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return comparePrerelease(pa.pre, pb.pre);
}

export async function checkForUpdate(url: string = DEFAULT_UPDATE_URL): Promise<UpdateCheckResult> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store' });
  } catch {
    return {
      available: false,
      info: null,
      error: 'اتصال به آدرس به‌روزرسانی برقرار نشد. اینترنت و آدرس را بررسی کنید.',
    };
  }
  if (!res.ok) {
    return {
      available: false,
      info: null,
      error: `آدرس به‌روزرسانی در دسترس نیست (کد ${res.status}). آدرس را بررسی کنید.`,
    };
  }
  let info: RemoteVersion;
  try {
    info = (await res.json()) as RemoteVersion;
  } catch {
    return {
      available: false,
      info: null,
      error: 'پاسخ آدرس به‌روزرسانی معتبر نیست (فایل JSON خوانده نشد).',
    };
  }
  if (!info?.latestVersion || !info?.apkUrl) {
    return {
      available: false,
      info: null,
      error: 'فایل به‌روزرسانی نسخه یا لینک دانلود را ندارد.',
    };
  }
  const available = compareVersions(info.latestVersion, INSTALLED_VERSION) > 0;
  return { available, info: available ? info : null };
}

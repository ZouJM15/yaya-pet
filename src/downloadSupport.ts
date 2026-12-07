export type DownloadDevice = {
  userAgent: string;
  platform: string;
  mobile?: boolean;
  architecture?: string;
  bitness?: string;
};

export type DownloadSupport =
  | { supported: true; installer: 'windows-x64' | 'macos-universal' }
  | { supported: false; title: string; message: string };

const webAlternative = '你可以继续在当前网页体验鸦鸦。';

export function detectDownloadSupport(device: DownloadDevice): DownloadSupport {
  const ua = device.userAgent.toLowerCase();
  const platform = device.platform.toLowerCase();
  const unsupported = (title: string, message: string): DownloadSupport => ({
    supported: false, title, message: `${message}${webAlternative}`,
  });

  if (device.mobile || /android|iphone|ipad|ipod/.test(ua)) {
    return unsupported('当前设备无需安装', '电脑版安装包适用于 Windows x64 和 Mac。');
  }
  if (platform.startsWith('mac') || /macintosh|mac os x/.test(ua)) {
    return { supported: true, installer: 'macos-universal' };
  }
  if (platform.startsWith('win') || /windows/.test(ua)) {
    const architecture = device.architecture?.toLowerCase() ?? '';
    const bitness = device.bitness ?? '';
    if (architecture.includes('arm') || /arm64|aarch64/.test(ua)) {
      return unsupported('暂不支持 Windows ARM', '目前没有 ARM64 安装包。');
    }
    if (bitness === '32') {
      return unsupported('暂不支持 32 位 Windows', '目前没有 32 位安装包。');
    }
    if ((architecture === 'x86' && bitness === '64') || /win64|x64|wow64/.test(ua)) {
      return { supported: true, installer: 'windows-x64' };
    }
    return unsupported('无法确认电脑架构', 'Windows 安装包需要 x64 电脑。');
  }
  return unsupported('当前系统暂无安装包', '电脑版安装包适用于 Windows x64 和 Mac。');
}

type UserAgentData = {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    architecture?: string;
    bitness?: string;
  }>;
};

export async function detectCurrentDownloadSupport(): Promise<DownloadSupport> {
  const clientHints = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  let highEntropy: { platform?: string; architecture?: string; bitness?: string } = {};
  try {
    highEntropy = await clientHints?.getHighEntropyValues?.(['platform', 'architecture', 'bitness']) ?? {};
  } catch { /* Older browsers still provide a user agent. */ }
  return detectDownloadSupport({
    userAgent: navigator.userAgent,
    platform: highEntropy.platform || clientHints?.platform || navigator.platform || '',
    mobile: clientHints?.mobile,
    architecture: highEntropy.architecture,
    bitness: highEntropy.bitness,
  });
}

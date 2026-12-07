import packageInfo from '../../package.json' with { type: 'json' };

const installers = new Set([
  '/downloads/yaya-pet-windows-x64-setup.exe',
  '/downloads/yaya-pet-macos-universal.dmg',
]);
const macUpdate = /^\/downloads\/(yaya-pet-v(\d+\.\d+\.\d+)-macos-universal\.app\.tar\.gz)$/;
const binaryTypes = new Set([
  'application/octet-stream',
  'application/gzip',
  'application/x-gzip',
  'application/x-apple-diskimage',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-dosexec',
  'application/vnd.microsoft.portable-executable',
]);

export async function onRequest({ request, env, next }) {
  const path = new URL(request.url).pathname;
  const update = path.match(macUpdate);
  const isMacInstaller = path === '/downloads/yaya-pet-macos-universal.dmg';
  let response;
  if ((isMacInstaller || update) && (request.method === 'GET' || request.method === 'HEAD')) {
    const version = update?.[2] ?? packageInfo.version;
    const asset = update?.[1] ?? `yaya-pet-v${version}-macos-universal.dmg`;
    const headers = new Headers();
    const range = request.headers.get('Range');
    if (range) headers.set('Range', range);
    try {
      // Stream GitHub's release asset through the official URL. This avoids Pages' static
      // file size limit and still counts the actual file response.
      response = await fetch(`https://github.com/ZouJM15/yaya-pet/releases/download/v${version}/${asset}`, {
        method: request.method,
        headers,
      });
      if (response.ok && isMacInstaller) {
        const outputHeaders = new Headers(response.headers);
        outputHeaders.set('Content-Disposition', `attachment; filename="${asset}"`);
        outputHeaders.set('Cache-Control', 'no-cache');
        response = new Response(response.body, { status: response.status, headers: outputHeaders });
      }
    } catch {
      return new Response('安装包暂时无法下载，请稍后重试。', { status: 502 });
    }
  } else {
    response = await next();
  }
  // Count the actual full-file response, including updater requests with a version query.
  // HEADs, resumed ranges, update metadata, and the SPA's HTML fallback do not count.
  const type = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (request.method !== 'GET' || request.headers.has('Range') || response.status !== 200 ||
      (!installers.has(path) && !update) || !binaryTypes.has(type)) {
    return response;
  }

  try {
    await env.DB?.prepare(
      'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1'
    ).bind('downloads').run();
  } catch { /* Statistics failures do not interrupt installer delivery. */ }
  return response;
}

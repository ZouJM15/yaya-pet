const installers = new Set([
  '/downloads/yaya-pet-windows-x64-setup.exe',
]);
const withdrawnMacFile = /^\/downloads\/(?:macos\.json|yaya-pet-macos-universal\.dmg|yaya-pet-v\d+\.\d+\.\d+-macos-universal\.app\.tar\.gz(?:\.sig)?)$/;
const binaryTypes = new Set([
  'application/octet-stream',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-dosexec',
  'application/vnd.microsoft.portable-executable',
]);

export async function onRequest({ request, env, next }) {
  const path = new URL(request.url).pathname;
  if (withdrawnMacFile.test(path)) {
    return new Response(request.method === 'HEAD' ? null : 'Mac 版暂未发布。', {
      status: 410,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const response = await next();
  // Count the actual full-file response, including updater requests with a version query.
  // HEADs, resumed ranges, update metadata, and the SPA's HTML fallback do not count.
  const type = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (request.method !== 'GET' || request.headers.has('Range') || response.status !== 200 ||
      !installers.has(path) || !binaryTypes.has(type)) {
    return response;
  }

  try {
    await env.DB?.prepare(
      'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1'
    ).bind('downloads').run();
  } catch { /* Statistics failures do not interrupt installer delivery. */ }
  return response;
}

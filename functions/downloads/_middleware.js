const installers = new Set([
  '/downloads/yaya-pet-windows-x64-setup.exe',
  '/downloads/yaya-pet-macos-universal.dmg',
]);
const macUpdate = /^\/downloads\/yaya-pet-v\d+\.\d+\.\d+-macos-universal\.app\.tar\.gz$/;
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
  const response = await next();
  const path = new URL(request.url).pathname;
  // Count the actual full-file response, including updater requests with a version query.
  // HEADs, resumed ranges, update metadata, and the SPA's HTML fallback do not count.
  const type = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (request.method !== 'GET' || request.headers.has('Range') || response.status !== 200 ||
      (!installers.has(path) && !macUpdate.test(path)) || !binaryTypes.has(type)) {
    return response;
  }

  try {
    await env.DB?.prepare(
      'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1'
    ).bind('downloads').run();
  } catch { /* Statistics failures do not interrupt installer delivery. */ }
  return response;
}

const installerPath = '/downloads/yaya-pet-windows-x64-setup.exe';

export async function onRequestGet({ request, env }) {
  const ua = (request.headers.get('User-Agent') ?? '').toLowerCase();
  const platform = (request.headers.get('Sec-CH-UA-Platform') ?? '').toLowerCase();
  const architecture = (request.headers.get('Sec-CH-UA-Arch') ?? '').toLowerCase();
  const bitness = (request.headers.get('Sec-CH-UA-Bitness') ?? '').replaceAll('"', '');
  const windows = platform.includes('windows') || /windows/.test(ua);
  const arm = architecture.includes('arm') || /arm64|aarch64/.test(ua);
  const x64 = (architecture.includes('x86') && bitness === '64') || /win64|x64|wow64/.test(ua);
  if (!windows || arm || bitness === '32' || !x64) {
    return Response.json({ error: '当前仅提供 Windows x64 安装包，请使用网页版。' }, {
      status: 403,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  // A missing statistics binding must never prevent the installer download.
  try {
    if (env.DB) await env.DB.prepare(
      'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1'
    ).bind('downloads').run();
  } catch { /* The static installer can still be served. */ }
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(installerPath, request.url).toString(),
      'Cache-Control': 'no-store',
    },
  });
}

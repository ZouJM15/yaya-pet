export function onRequestGet({ request }) {
  const ua = (request.headers.get('User-Agent') ?? '').toLowerCase();
  const platform = (request.headers.get('Sec-CH-UA-Platform') ?? '').toLowerCase();
  const architecture = (request.headers.get('Sec-CH-UA-Arch') ?? '').toLowerCase();
  const bitness = (request.headers.get('Sec-CH-UA-Bitness') ?? '').replaceAll('"', '');
  const windows = platform.includes('windows') || /windows/.test(ua);
  const mobile = request.headers.get('Sec-CH-UA-Mobile') === '?1' || /android|iphone|ipad|ipod/.test(ua);
  const macos = platform.includes('macos') || /macintosh/.test(ua);
  const arm = architecture.includes('arm') || /arm64|aarch64/.test(ua);
  const x64 = (architecture.includes('x86') && bitness === '64') || /win64|x64|wow64/.test(ua);
  const installerPath = mobile ? null
    : windows && !arm && bitness !== '32' && x64 ? '/downloads/yaya-pet-windows-x64-setup.exe'
    : macos && !windows ? '/downloads/yaya-pet-macos-universal.dmg'
    : null;
  if (!installerPath) {
    return Response.json({ error: '当前提供 Windows x64 和 Mac 通用版安装包，也可以使用网页版。' }, {
      status: 403,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(installerPath, request.url).toString(),
      'Cache-Control': 'no-store',
    },
  });
}

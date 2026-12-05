const installerPath = '/downloads/yaya-pet-windows-x64-setup.exe';

export async function onRequestGet({ request, env }) {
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

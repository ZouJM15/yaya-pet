const headers = { 'Cache-Control': 'no-store' };

export async function onRequestGet({ env }) {
  if (!env.DB) return Response.json({ error: 'Statistics database is not configured' }, { status: 503, headers });
  const [views, downloads] = await Promise.all(['views', 'downloads'].map((name) =>
    env.DB.prepare('SELECT value FROM counters WHERE name = ?').bind(name).first()
  ));
  return Response.json({ views: views?.value ?? 0, downloads: downloads?.value ?? 0 }, { headers });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return Response.json({ error: 'Statistics database is not configured' }, { status: 503, headers });
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const row = await env.DB.prepare(
    'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value'
  ).bind('views').first();
  return Response.json({ views: row.value }, { headers });
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url)
  const path = url.pathname.replace(/\/+$/, '')
  if (path === '/login' || path === '/logout') {
    return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store' } })
  }
  if (path === '/api/session' || path === '/api/map-tile') {
    return new Response(null, { status: 410, headers: { 'Cache-Control': 'no-store' } })
  }

  const response = await context.next()
  const result = new Response(response.body, response)
  const canCache = (context.request.method === 'GET' || context.request.method === 'HEAD') &&
    (response.status === 200 || response.status === 304)
  const contentType = response.headers.get('Content-Type') ?? ''
  // Only versioned code is fresh without revalidation. Data needs
  // ETag revalidation so daily updates are visible on reopen.
  const isVersionedAsset = /^\/assets\/[^/]+-[\w-]{8}\.(js|css)$/.test(url.pathname) &&
    (response.status === 304 || /^(application\/javascript|text\/(javascript|css))\b/i.test(contentType))
  const isObservationData = /^\/data\/[^/]+\.(json|geojson)$/.test(url.pathname) &&
    (response.status === 304 || /^application\/(json|geo\+json)\b/i.test(contentType))
  result.headers.set('Cache-Control', canCache && isVersionedAsset
    ? 'public, max-age=31536000, immutable'
    : canCache && isObservationData
      ? 'public, no-cache'
      : 'no-store, max-age=0')
  return result
}

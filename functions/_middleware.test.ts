import { describe, expect, it } from 'vitest'
import { onRequest } from './_middleware'

describe('anonymous browser caching', () => {
  const serve = async (path: string, response: Response, method = 'GET') => {
    return onRequest({ request: new Request(`https://site.test${path}`, {
      method, headers: { 'If-None-Match': '"data-v1"' },
    }), next: async () => response } as unknown as Parameters<typeof onRequest>[0])
  }

  it.each(['/', '/api/weather?all=1', '/api/health', '/data/orbit-passes.json'])(
    'allows access without credentials to %s', async path => {
      const response = await serve(path, new Response('ok'))
      expect(await response.text()).toBe('ok')
    },
  )
  it.each(['/login', '/logout/'])('redirects old bookmarks %s', async path => {
    const response = await serve(path, new Response())
    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe('/')
  })
  it.each(['/api/session', '/api/map-tile'])('retires %s', async path => {
    expect((await serve(path, new Response(), 'POST')).status).toBe(410)
    expect((await serve(path, new Response())).status).toBe(410)
  })

  it.each([
    ['/assets/index-Ab12cd34.js', 'application/javascript'],
    ['/assets/index-Ab12cd34.css', 'text/css; charset=utf-8'],
  ])('reuses versioned code publicly: %s', async (path, contentType) => {
    const response = await serve(path, new Response('asset', { headers: { 'Content-Type': contentType } }))
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
  })

  it.each(['/data/orbit-passes.json', '/data/reservoirs.geojson'])(
    'requires revalidation for %s', async (path) => {
      const response = await serve(path, new Response('{}', {
        headers: { 'Content-Type': 'application/json', ETag: '"data-v1"' },
      }))
      expect(response.headers.get('Cache-Control')).toBe('public, no-cache')
      expect(response.headers.get('ETag')).toBe('"data-v1"')
      const unchanged = await serve(path, new Response(null, { status: 304, headers: { ETag: '"data-v1"' } }))
      expect(unchanged.status).toBe(304)
      expect(unchanged.headers.get('Cache-Control')).toBe('public, no-cache')
    },
  )

  it.each([
    ['/', 'text/html', 200, 'GET'],
    ['/assets/index-Ab12cd34.js', 'text/html', 200, 'GET'],
    ['/assets/unversioned.js', 'application/javascript', 200, 'GET'],
    ['/assets/index-Ab12cd34.js', 'application/javascript', 404, 'GET'],
    ['/data/orbit-passes.json', 'application/json', 500, 'GET'],
    ['/api/weather?all=1', 'application/json', 200, 'GET'],
    ['/data/orbit-passes.json', 'application/json', 200, 'POST'],
  ])('does not store dynamic pages, errors or writes: %s %s %s %s', async (path, contentType, status, method) => {
    const response = await serve(path, new Response('body', { status, headers: { 'Content-Type': contentType } }), method)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
  })
})

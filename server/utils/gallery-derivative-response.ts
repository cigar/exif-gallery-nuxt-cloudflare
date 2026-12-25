import { GALLERY_MAX_BYTES, galleryDetailWidths, getGalleryDerivativeKey, getGalleryDetailManifestKey } from '~~/shared/utils/gallery-derivatives'

const imageHeaders = { 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' }

const DEFAULT_MANIFEST_ORIGIN = 'https://cigatang.xyz'

function resolveManifestAllowOrigin(requestOrigin?: string, allowedOrigins?: string[]) {
  if (!requestOrigin)
    return DEFAULT_MANIFEST_ORIGIN
  if (allowedOrigins?.includes('*'))
    return '*'
  if (
    requestOrigin === DEFAULT_MANIFEST_ORIGIN
    || allowedOrigins?.includes(requestOrigin)
    || /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(requestOrigin)
  ) {
    return requestOrigin
  }
  return DEFAULT_MANIFEST_ORIGIN
}

export async function galleryDerivativeResponse(input: {
  id: string
  variant: string
  origin: string
  isPublic: (id: string) => Promise<boolean>
  getImage: (key: string) => Promise<Blob | null>
  cache?: Pick<Cache, 'match' | 'put'>
}) {
  const { id, variant, origin, isPublic, getImage, cache } = input
  const widthMap = {
    '480.webp': 480,
    '960.webp': 960,
    '1600.webp': 1600,
    '2048.webp': 2048,
    '2560.webp': 2560,
    '3200.webp': 3200,
  } as const
  const width = variant in widthMap ? widthMap[variant as keyof typeof widthMap] : undefined
  const key = width && getGalleryDerivativeKey(id, width)
  const response = (body: ReadableStream | null, status = 200) => new Response(body, {
    status,
    headers: { ...(status === 200 ? imageHeaders : {}), 'Cache-Control': 'no-store' },
  })

  // Check current D1 visibility even for warmed byte entries. Never cache the
  // public HTTP response or consult cache before validating visibility.
  if (!key || !width || !await isPublic(id))
    return response(null, 404)

  const cacheKey = new Request(new URL(`/_gallery-byte-cache/${key}`, origin))
  const hit = await cache?.match(cacheKey).catch(() => undefined)
  if (hit?.ok && hit.body && hit.headers.get('Content-Type') === 'image/webp')
    return response(hit.body)

  const image = await getImage(key)
  if (!image || image.type !== 'image/webp' || image.size < 20 || image.size > GALLERY_MAX_BYTES[width])
    return response(null, 404)

  if (cache) {
    await cache.put(cacheKey, new Response(image, {
      headers: { ...imageHeaders, 'Cache-Control': 'public, max-age=3600' },
    })).catch(() => {})
  }
  return response(image.stream())
}

export async function galleryDetailManifestResponse(input: {
  id: string
  isPublic: (id: string) => Promise<boolean>
  getManifest: (key: string) => Promise<Blob | null>
  origin?: string
  requestOrigin?: string
  allowedOrigins?: string[]
  cache?: Pick<Cache, 'match' | 'put'>
}) {
  const headers = {
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': resolveManifestAllowOrigin(input.requestOrigin, input.allowedOrigins),
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  }
  const key = getGalleryDetailManifestKey(input.id)
  if (!key || !await input.isPublic(input.id))
    return new Response(null, { status: 404, headers })
  const cacheKey = input.origin ? new Request(new URL(`/_gallery-manifest-cache/${key}`, input.origin)) : null
  const hit = cacheKey && input.cache ? await input.cache.match(cacheKey).catch(() => undefined) : undefined
  if (hit?.ok && hit.body)
    return new Response(hit.body, { headers: { ...headers, 'Content-Type': 'application/json' } })
  const file = await input.getManifest(key)
  if (!file || file.size > 128)
    return new Response(null, { status: 404, headers })
  try {
    const widths = galleryDetailWidths(JSON.parse(await file.text())?.widths)
    if (widths.length) {
      const response = Response.json({ widths }, { headers })
      if (cacheKey && input.cache) {
        await input.cache.put(cacheKey, Response.json({ widths }, { headers: { 'Cache-Control': 'public, max-age=60' } })).catch(() => {})
      }
      return response
    }
  }
  catch { /* Invalid or incomplete marker: viewer stays on its standard cover. */ }
  return new Response(null, { status: 404, headers })
}

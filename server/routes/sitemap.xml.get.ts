import { db } from '@nuxthub/db'
import { desc, eq } from 'drizzle-orm'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function safeIsoDate(value: unknown): string | undefined {
  if (!(value instanceof Date))
    return undefined
  return Number.isNaN(value.getTime()) ? undefined : value.toISOString()
}

export default eventHandler(async (event) => {
  const reqUrl = getRequestURL(event)
  const origin = `${reqUrl.protocol}//${reqUrl.host}`

  const [photos, albums, tags] = await Promise.all([
    db.query.photo.findMany({
      where: eq(schema.photo.hidden, false),
      columns: { id: true, updatedAt: true, createdAt: true },
      orderBy: desc(schema.photo.takenAt),
      limit: 1000,
    }),
    db.query.album.findMany({
      where: eq(schema.album.isPublic, true),
      columns: { slug: true, updatedAt: true },
    }),
    db.query.tag.findMany({
      columns: { name: true },
      limit: 200,
    }),
  ])

  const urls: Array<{ loc: string, lastmod?: string }> = [
    { loc: `${origin}/` },
    { loc: `${origin}/grid` },
    { loc: `${origin}/albums` },
    { loc: `${origin}/insights` },
  ]

  for (const a of albums) {
    urls.push({
      loc: `${origin}/albums/${encodeURIComponent(a.slug)}`,
      lastmod: safeIsoDate(a.updatedAt),
    })
  }

  for (const t of tags) {
    urls.push({
      loc: `${origin}/tag/${encodeURIComponent(t.name)}`,
    })
  }

  for (const p of photos) {
    urls.push({
      loc: `${origin}/p/${p.id}`,
      lastmod: safeIsoDate(p.updatedAt) || safeIsoDate(p.createdAt),
    })
  }

  const entries = urls.map(u => [
    '  <url>',
    `    <loc>${escapeXml(u.loc)}</loc>`,
    u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>` : '',
    '  </url>',
  ].filter(Boolean).join('\n')).join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=1800')
  return xml
})

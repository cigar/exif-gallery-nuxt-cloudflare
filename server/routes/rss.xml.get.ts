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

export default eventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const reqUrl = getRequestURL(event)
  const origin = `${reqUrl.protocol}//${reqUrl.host}`
  const siteTitle = String(config.public.title || 'Exif Gallery')
  const siteDesc = String(config.public.description || 'Photography portfolio powered by Exif Gallery')

  const photos = await db.query.photo.findMany({
    where: eq(schema.photo.hidden, false),
    orderBy: desc(schema.photo.takenAt),
    limit: 50,
  })

  const items = photos.map((p) => {
    const link = `${origin}/p/${p.id}`
    const title = escapeXml(p.title || p.fileName)
    const descParts = [p.caption, p.semanticDescription, p.locationName].filter(Boolean)
    const description = escapeXml(descParts.join(' — ') || p.fileName)
    const validDate = p.takenAt instanceof Date && !Number.isNaN(p.takenAt.getTime())
      ? p.takenAt
      : p.createdAt instanceof Date && !Number.isNaN(p.createdAt.getTime())
        ? p.createdAt
        : new Date()
    const pubDate = validDate.toUTCString()
    const imgPath = p.webp || p.jpeg || p.thumbnail || p.avif
    const enclosure = imgPath
      ? `<enclosure url="${escapeXml(`${origin}/photos/${imgPath}`)}" type="${imgPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg'}" />`
      : ''

    return [
      '    <item>',
      `      <title>${title}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${pubDate}</pubDate>`,
      `      <description>${description}</description>`,
      enclosure ? `      ${enclosure}` : '',
      '    </item>',
    ].filter(Boolean).join('\n')
  }).join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${escapeXml(origin)}</link>
    <description>${escapeXml(siteDesc)}</description>
    <atom:link href="${escapeXml(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`

  setHeader(event, 'Content-Type', 'application/rss+xml; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=1800')
  return xml
})

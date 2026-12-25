import { db } from '@nuxthub/db'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { purgeGalleryCache } from '../../utils/cache'

const createAlbumSchema = z.object({
  title: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/i, 'Slug must contain letters, numbers, or hyphens').optional(),
  subhead: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).optional(),
  locationName: z.string().trim().max(100).optional(),
  sortOrder: z.number().int().optional().default(0),
  isPublic: z.boolean().optional().default(true),
})

function slugifyTitle(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return ascii || `album-${createCuid(6)}`
}

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const rawBody: unknown = await readBody(event)
  const parsed = createAlbumSchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: parsed.error.issues[0]?.message || 'Invalid album data',
    })
  }

  const slug = (parsed.data.slug || slugifyTitle(parsed.data.title)).toLowerCase()
  const existing = await db.query.album.findFirst({
    where: eq(schema.album.slug, slug),
    columns: { id: true },
  })
  if (existing) {
    throw createError({
      statusCode: 409,
      statusMessage: `Album slug "${slug}" already exists`,
    })
  }

  const [created] = await db.insert(schema.album)
    .values({
      slug,
      title: parsed.data.title,
      subhead: parsed.data.subhead || null,
      description: parsed.data.description || null,
      locationName: parsed.data.locationName || null,
      sortOrder: parsed.data.sortOrder,
      isPublic: parsed.data.isPublic,
    })
    .returning()

  await purgeGalleryCache(event)

  return { success: true, data: created }
})

import { db } from '@nuxthub/db'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { purgeGalleryCache } from '../../utils/cache'

const updateAlbumSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  subhead: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  locationName: z.string().trim().max(100).nullable().optional(),
  coverPhotoId: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
  isPublic: z.boolean().optional(),
})

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const slug = getRouterParam(event, 'slug')
  if (!slug) {
    throw createError({ statusCode: 400, statusMessage: 'Album slug is required' })
  }

  const rawBody: unknown = await readBody(event)
  const parsed = updateAlbumSchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: parsed.error.issues[0]?.message || 'Invalid album payload',
    })
  }

  const [updated] = await db.update(schema.album)
    .set({
      ...parsed.data,
      updatedAt: new Date(),
    })
    .where(eq(schema.album.slug, slug))
    .returning()

  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Album not found' })
  }

  await purgeGalleryCache(event)

  return { success: true, data: updated }
})

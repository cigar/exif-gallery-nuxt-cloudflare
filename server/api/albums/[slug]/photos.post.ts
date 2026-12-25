import { db } from '@nuxthub/db'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { purgeGalleryCache } from '../../../utils/cache'

const bodySchema = z.object({
  photoIds: z.array(z.string().min(1)).min(1).max(200),
})

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const slug = getRouterParam(event, 'slug')
  if (!slug) {
    throw createError({ statusCode: 400, statusMessage: 'Album slug is required' })
  }

  const rawBody: unknown = await readBody(event)
  const parsed = bodySchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid photoIds payload' })
  }

  const albumRow = await db.query.album.findFirst({
    where: eq(schema.album.slug, slug),
    columns: { id: true, slug: true, title: true },
  })

  if (!albumRow) {
    throw createError({ statusCode: 404, statusMessage: 'Album not found' })
  }

  const uniqueIds = Array.from(new Set(parsed.data.photoIds))
  await db
    .insert(schema.albumPhoto)
    .values(uniqueIds.map(photoId => ({
      albumId: albumRow.id,
      photoId,
      sortOrder: 0,
    })))
    .onConflictDoNothing()

  await purgeGalleryCache(event)

  return {
    success: true,
    album: albumRow,
    addedCount: uniqueIds.length,
  }
})

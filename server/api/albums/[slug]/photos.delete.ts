import { db } from '@nuxthub/db'
import { and, eq, inArray } from 'drizzle-orm'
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
    columns: { id: true },
  })
  if (!albumRow) {
    throw createError({ statusCode: 404, statusMessage: 'Album not found' })
  }

  await db.delete(schema.albumPhoto)
    .where(and(
      eq(schema.albumPhoto.albumId, albumRow.id),
      inArray(schema.albumPhoto.photoId, parsed.data.photoIds),
    ))

  await purgeGalleryCache(event)

  return { success: true }
})

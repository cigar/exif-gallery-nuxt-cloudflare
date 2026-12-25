import { db } from '@nuxthub/db'
import { eq } from 'drizzle-orm'
import { purgeGalleryCache } from '../../utils/cache'

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const slug = getRouterParam(event, 'slug')
  if (!slug) {
    throw createError({ statusCode: 400, statusMessage: 'Album slug is required' })
  }

  const [deleted] = await db.delete(schema.album)
    .where(eq(schema.album.slug, slug))
    .returning()

  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Album not found' })
  }

  await purgeGalleryCache(event)

  return { success: true, deletedSlug: slug }
})

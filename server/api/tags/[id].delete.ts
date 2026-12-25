import { db } from '@nuxthub/db'
import { eq, inArray } from 'drizzle-orm'
import { purgeGalleryCache } from '../../utils/cache'

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Tag id is required' })
  }

  const currentTag = await db.query.tag.findFirst({
    where: eq(schema.tag.id, id),
  })
  if (!currentTag) {
    throw createError({ statusCode: 404, statusMessage: 'Tag not found' })
  }

  const linkedRows = await db
    .select({ photoId: schema.photoTag.photoId })
    .from(schema.photoTag)
    .where(eq(schema.photoTag.tagId, currentTag.id))

  const photoIds = linkedRows.map(r => r.photoId)

  if (photoIds.length > 0) {
    const relatedPhotos = await db.query.photo.findMany({
      where: inArray(schema.photo.id, photoIds),
      columns: { id: true, tags: true },
    })

    for (const p of relatedPhotos) {
      const nextTags = (p.tags || '')
        .split(',')
        .map(s => s.trim())
        .filter(s => Boolean(s) && s !== currentTag.name)
        .join(',')
      await db.update(schema.photo)
        .set({ tags: nextTags })
        .where(eq(schema.photo.id, p.id))
    }
  }

  await db.delete(schema.tag).where(eq(schema.tag.id, currentTag.id))
  await purgeGalleryCache(event)

  return { success: true, deletedId: id }
})

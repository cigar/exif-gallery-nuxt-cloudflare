import { db } from '@nuxthub/db'
import { eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { purgeGalleryCache } from '../../utils/cache'

const bodySchema = z.object({
  name: z.string().trim().min(1).max(60),
})

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Tag id is required' })
  }

  const rawBody: unknown = await readBody(event)
  const parsed = bodySchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid tag name' })
  }

  const newName = parsed.data.name

  const currentTag = await db.query.tag.findFirst({
    where: eq(schema.tag.id, id),
  })
  if (!currentTag) {
    throw createError({ statusCode: 404, statusMessage: 'Tag not found' })
  }

  if (currentTag.name === newName) {
    return { success: true, merged: false, tag: currentTag }
  }

  const targetTag = await db.query.tag.findFirst({
    where: eq(schema.tag.name, newName),
  })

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
      const list = (p.tags || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => (s === currentTag.name ? newName : s))
      const deduped = Array.from(new Set(list)).join(',')
      await db.update(schema.photo)
        .set({ tags: deduped })
        .where(eq(schema.photo.id, p.id))
    }
  }

  if (targetTag) {
    // 合并到已存在的目标标签
    for (const photoId of photoIds) {
      await db.insert(schema.photoTag)
        .values({ photoId, tagId: targetTag.id })
        .onConflictDoNothing()
    }

    await db.delete(schema.tag).where(eq(schema.tag.id, currentTag.id))

    const countRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.photoTag)
      .where(eq(schema.photoTag.tagId, targetTag.id))
      .get()

    const [updatedTarget] = await db.update(schema.tag)
      .set({ photoCount: countRow?.count ?? 0 })
      .where(eq(schema.tag.id, targetTag.id))
      .returning()

    await purgeGalleryCache(event)
    return { success: true, merged: true, tag: updatedTarget }
  }

  const [renamed] = await db.update(schema.tag)
    .set({ name: newName })
    .where(eq(schema.tag.id, currentTag.id))
    .returning()

  await purgeGalleryCache(event)
  return { success: true, merged: false, tag: renamed }
})

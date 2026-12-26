import { db } from '@nuxthub/db'
import { inArray, lte } from 'drizzle-orm'
import { purgeGalleryCache } from '../../utils/cache'

export default eventHandler(async (event) => {
  await requireUserSession(event)

  // 找出所有 photoCount <= 0 的标签，并二次校验 photo_tags 中确实无关联照片
  const candidates = await db
    .select({ id: schema.tag.id })
    .from(schema.tag)
    .where(lte(schema.tag.photoCount, 0))

  if (candidates.length === 0) {
    return { success: true, deletedCount: 0 }
  }

  const candidateIds = candidates.map(c => c.id)
  const usedTagIds = new Set<string>()

  // 分批查询防止超出 D1/SQLite 参数数量限制
  const CHUNK_SIZE = 80
  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const chunk = candidateIds.slice(i, i + CHUNK_SIZE)
    const linked = await db
      .select({ tagId: schema.photoTag.tagId })
      .from(schema.photoTag)
      .where(inArray(schema.photoTag.tagId, chunk))
    for (const row of linked) {
      usedTagIds.add(row.tagId)
    }
  }

  const deletableIds = candidateIds.filter(id => !usedTagIds.has(id))
  if (deletableIds.length === 0) {
    return { success: true, deletedCount: 0 }
  }

  for (let i = 0; i < deletableIds.length; i += CHUNK_SIZE) {
    const chunk = deletableIds.slice(i, i + CHUNK_SIZE)
    await db.delete(schema.tag).where(inArray(schema.tag.id, chunk))
  }

  await purgeGalleryCache(event)

  return {
    success: true,
    deletedCount: deletableIds.length,
  }
})

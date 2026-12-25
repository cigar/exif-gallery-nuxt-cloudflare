import { db } from '@nuxthub/db'
import { desc, eq, isNull, or, sql } from 'drizzle-orm'

export default eventHandler(async (event) => {
  await requireUserSession(event)
  setHeader(event, 'Cache-Control', 'private, no-store')

  const query = getQuery(event)
  const includeComplete = query.includeComplete === 'true'

  const missingCondition = or(
    isNull(schema.photo.title),
    eq(schema.photo.title, ''),
    isNull(schema.photo.caption),
    eq(schema.photo.caption, ''),
    isNull(schema.photo.tags),
    eq(schema.photo.tags, ''),
    isNull(schema.photo.semanticDescription),
    eq(schema.photo.semanticDescription, ''),
  )

  const [totalRow, missingRow, photos] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).where(missingCondition).get(),
    db.query.photo.findMany({
      where: includeComplete ? undefined : missingCondition,
      orderBy: desc(schema.photo.takenAt),
      limit: 500,
    }),
  ])

  return {
    totalCount: totalRow?.count ?? 0,
    missingCount: missingRow?.count ?? 0,
    photos,
  }
})

import { db } from '@nuxthub/db'
import { eq, gt, isNull, or, sql } from 'drizzle-orm'
import { getServerAICandidates } from '../../utils/ai'

export default eventHandler(async (event) => {
  await requireUserSession(event)
  setHeader(event, 'Cache-Control', 'private, no-store')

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

  const [
    totalPhotos,
    hiddenPhotos,
    favoritePhotos,
    missingMetaPhotos,
    totalTags,
    totalAlbums,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).where(eq(schema.photo.hidden, true)).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).where(gt(schema.photo.priorityOrder, 0)).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.photo).where(missingCondition).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.tag).get(),
    db.select({ count: sql<number>`count(*)` }).from(schema.album).get(),
  ])

  const aiCandidates = getServerAICandidates(event)

  return {
    counts: {
      totalPhotos: totalPhotos?.count ?? 0,
      publicPhotos: (totalPhotos?.count ?? 0) - (hiddenPhotos?.count ?? 0),
      hiddenPhotos: hiddenPhotos?.count ?? 0,
      favoritePhotos: favoritePhotos?.count ?? 0,
      missingMetaPhotos: missingMetaPhotos?.count ?? 0,
      totalTags: totalTags?.count ?? 0,
      totalAlbums: totalAlbums?.count ?? 0,
    },
    ai: {
      configured: aiCandidates.length > 0,
      providers: aiCandidates.map(c => ({
        provider: c.provider,
        model: c.model,
      })),
    },
    storage: {
      database: 'Cloudflare D1 (SQLite)',
      blob: 'Cloudflare R2',
    },
  }
})

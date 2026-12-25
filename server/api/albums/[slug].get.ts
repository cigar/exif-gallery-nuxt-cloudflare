import { db } from '@nuxthub/db'
import { and, asc, desc, eq } from 'drizzle-orm'
import { setGalleryPhotosCacheHeaders } from '../../utils/cache'

export default eventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')
  if (!slug) {
    throw createError({ statusCode: 400, statusMessage: 'Album slug is required' })
  }

  const session = await getUserSession(event)
  const isAdmin = Boolean(session?.user)

  const albumRow = await db.query.album.findFirst({
    where: eq(schema.album.slug, slug),
  })

  if (!albumRow || (!albumRow.isPublic && !isAdmin)) {
    throw createError({ statusCode: 404, statusMessage: 'Album not found' })
  }

  if (isAdmin) {
    setHeader(event, 'Cache-Control', 'private, no-store')
  }
  else {
    setGalleryPhotosCacheHeaders(event)
  }

  const photoWhere = isAdmin
    ? eq(schema.albumPhoto.albumId, albumRow.id)
    : and(eq(schema.albumPhoto.albumId, albumRow.id), eq(schema.photo.hidden, false))

  const rows = await db
    .select({ photo: schema.photo })
    .from(schema.albumPhoto)
    .innerJoin(schema.photo, eq(schema.albumPhoto.photoId, schema.photo.id))
    .where(photoWhere)
    .orderBy(asc(schema.albumPhoto.sortOrder), desc(schema.photo.takenAt))

  return {
    album: albumRow,
    photos: rows.map(r => r.photo),
  }
})

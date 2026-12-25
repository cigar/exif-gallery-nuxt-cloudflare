import { and, asc, count, eq, isNull } from 'drizzle-orm'
import { setGalleryPhotosCacheHeaders } from '../../utils/cache'

const PUBLIC_ORIGIN = 'https://myshots.cigatang.xyz'
type AlbumRow = typeof schema.album.$inferSelect
type PhotoRow = typeof schema.photo.$inferSelect
interface SerializedAlbum {
  id: string
  slug: string
  title: string
  subhead: string | null
  description: string | null
  location: string | null
  photoCount: number
  durationDays: number | null
  distanceKm: number | null
  sortOrder: number
  isPublic: boolean
  coverPhotoId: string | null
  albums: SerializedAlbum[]
  cover: ReturnType<typeof photoCover>
}

export default eventHandler(async (event) => {
  const query = getQuery(event)
  const wantsAll = query.includeAll === 'true'
  let isAdmin = false
  if (wantsAll) {
    const session = await getUserSession(event)
    isAdmin = Boolean(session?.user)
  }

  if (isAdmin && wantsAll) {
    setHeader(event, 'Cache-Control', 'private, no-store')
  }
  else {
    setGalleryPhotosCacheHeaders(event)
  }

  const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 200)
  const rootCondition = isAdmin && wantsAll
    ? isNull(schema.album.parentId)
    : and(eq(schema.album.isPublic, true), isNull(schema.album.parentId))

  const roots = await db.select({ album: schema.album })
    .from(schema.album)
    .where(rootCondition)
    .orderBy(asc(schema.album.sortOrder), asc(schema.album.title))
    .limit(limit)

  const data = []
  for (const { album: root } of roots) {
    const childCondition = isAdmin && wantsAll
      ? eq(schema.album.parentId, root.id)
      : and(eq(schema.album.parentId, root.id), eq(schema.album.isPublic, true))

    const children = query.include === 'none'
      ? []
      : (await db.select({ album: schema.album }).from(schema.album).where(childCondition).orderBy(asc(schema.album.sortOrder), asc(schema.album.title)))
          .map((row: { album: AlbumRow }) => row.album)
    const serialized = await serializeAlbum(root, children, isAdmin && wantsAll)
    if ((isAdmin && wantsAll) || serialized.photoCount > 0 || serialized.albums.length > 0)
      data.push(serialized)
  }

  return { data, collections: data, meta: { total: data.length, hasMore: false, nextCursor: null } }
})

async function serializeAlbum(album: AlbumRow, children: AlbumRow[], includeHidden = false): Promise<SerializedAlbum> {
  const photoWhere = includeHidden
    ? eq(schema.albumPhoto.albumId, album.id)
    : and(eq(schema.albumPhoto.albumId, album.id), eq(schema.photo.hidden, false))

  const photoRows = await db.select({ count: count() }).from(schema.albumPhoto).innerJoin(schema.photo, eq(schema.albumPhoto.photoId, schema.photo.id)).where(photoWhere)
  const childData = []
  for (const child of children) childData.push(await serializeAlbum(child, [], includeHidden))
  const cover = album.coverPhotoId
    ? await db.query.photo.findFirst({
        where: includeHidden
          ? eq(schema.photo.id, album.coverPhotoId)
          : and(eq(schema.photo.id, album.coverPhotoId), eq(schema.photo.hidden, false)),
      })
    : await db.select({ photo: schema.photo }).from(schema.albumPhoto).innerJoin(schema.photo, eq(schema.albumPhoto.photoId, schema.photo.id)).where(photoWhere).orderBy(asc(schema.albumPhoto.sortOrder)).limit(1).then((rows: Array<{ photo: PhotoRow }>) => rows[0]?.photo)
  return {
    id: album.id,
    slug: album.slug,
    title: album.title,
    subhead: album.subhead,
    description: album.description,
    location: album.locationName,
    photoCount: Number(photoRows[0]?.count || 0),
    durationDays: album.durationDays,
    distanceKm: album.distanceKm,
    sortOrder: album.sortOrder,
    isPublic: album.isPublic,
    coverPhotoId: album.coverPhotoId,
    albums: childData,
    cover: cover ? photoCover(cover) : null,
  }
}

function photoCover(photo: typeof schema.photo.$inferSelect) {
  const path = photo.thumbnail || photo.webp || photo.avif || photo.jpeg
  if (!path)
    return null
  const url = `${PUBLIC_ORIGIN}/photos/${path}`
  const aspectRatio = photo.aspectRatio || 1.5
  return { id: photo.id, title: photo.title, url, aspectRatio, src: { large: { url, width: 1200, height: Math.round(1200 / aspectRatio) } } }
}

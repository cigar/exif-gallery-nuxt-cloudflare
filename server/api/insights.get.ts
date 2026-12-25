import { db } from '@nuxthub/db'
import { desc, eq } from 'drizzle-orm'
import { setGalleryPhotosCacheHeaders } from '../utils/cache'

interface CountBucket {
  label: string
  count: number
}

function topBuckets(map: Map<string, number>, limit = 8): CountBucket[] {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }))
}

export default eventHandler(async (event) => {
  setGalleryPhotosCacheHeaders(event)

  const photos = await db.query.photo.findMany({
    where: eq(schema.photo.hidden, false),
    orderBy: desc(schema.photo.takenAt),
  })

  const cameras = new Map<string, number>()
  const lenses = new Map<string, number>()
  const years = new Map<string, number>()
  const months = new Map<string, number>()
  const apertures = new Map<string, number>()
  const focalBuckets: Record<string, number> = {
    ultraWide: 0, // < 24mm
    wide: 0, // 24 - 35mm
    standard: 0, // 36 - 60mm
    portrait: 0, // 61 - 135mm
    telephoto: 0, // > 135mm
  }

  const locations: Array<{
    id: string
    title: string
    locationName: string
    latitude: number
    longitude: number
    thumbnail: string
    takenAt: string | null
  }> = []

  for (const p of photos) {
    const cleanMake = p.make?.replace(/ Corporation/i, '').trim()
    const cleanModel = p.model?.replace(cleanMake ? `${cleanMake} ` : '', '').trim()
    const cameraLabel = [cleanMake, cleanModel].filter(Boolean).join(' ')
    if (cameraLabel) {
      cameras.set(cameraLabel, (cameras.get(cameraLabel) || 0) + 1)
    }

    if (p.lensModel?.trim()) {
      const lens = p.lensModel.trim()
      lenses.set(lens, (lenses.get(lens) || 0) + 1)
    }

    const focal = p.focalLengthIn35mmFormat || p.focalLength
    if (focal && Number.isFinite(focal)) {
      if (focal < 24)
        focalBuckets.ultraWide!++
      else if (focal <= 35)
        focalBuckets.wide!++
      else if (focal <= 60)
        focalBuckets.standard!++
      else if (focal <= 135)
        focalBuckets.portrait!++
      else
        focalBuckets.telephoto!++
    }

    if (p.fNumber && Number.isFinite(p.fNumber)) {
      const ap = `f/${Number(p.fNumber).toFixed(1).replace(/\.0$/, '')}`
      apertures.set(ap, (apertures.get(ap) || 0) + 1)
    }

    if (p.takenAt instanceof Date && !Number.isNaN(p.takenAt.getTime())) {
      const y = String(p.takenAt.getFullYear())
      const m = `${y}-${String(p.takenAt.getMonth() + 1).padStart(2, '0')}`
      years.set(y, (years.get(y) || 0) + 1)
      months.set(m, (months.get(m) || 0) + 1)
    }

    if (
      typeof p.latitude === 'number'
      && typeof p.longitude === 'number'
      && Number.isFinite(p.latitude)
      && Number.isFinite(p.longitude)
      && (p.latitude !== 0 || p.longitude !== 0)
    ) {
      const thumb = p.thumbnail || p.webp || p.jpeg || p.avif || ''
      locations.push({
        id: p.id,
        title: p.title || p.fileName,
        locationName: p.locationName || `${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}`,
        latitude: p.latitude,
        longitude: p.longitude,
        thumbnail: thumb,
        takenAt: p.takenAt instanceof Date && !Number.isNaN(p.takenAt.getTime()) ? p.takenAt.toISOString() : null,
      })
    }
  }

  const timelineByYear = Array.from(years.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([label, count]) => ({ label, count }))

  const recentMonths = Array.from(months.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([label, count]) => ({ label, count }))

  return {
    summary: {
      totalPhotos: photos.length,
      geotaggedPhotos: locations.length,
      uniqueCameras: cameras.size,
      uniqueLenses: lenses.size,
    },
    cameras: topBuckets(cameras, 8),
    lenses: topBuckets(lenses, 8),
    apertures: topBuckets(apertures, 6),
    focalBuckets,
    timelineByYear,
    recentMonths,
    locations,
  }
})

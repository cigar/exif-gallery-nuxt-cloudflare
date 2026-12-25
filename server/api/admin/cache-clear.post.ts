import { purgeGalleryCache } from '../../utils/cache'

export default eventHandler(async (event) => {
  await requireUserSession(event)
  await purgeGalleryCache(event)
  return { success: true, clearedAt: new Date().toISOString() }
})

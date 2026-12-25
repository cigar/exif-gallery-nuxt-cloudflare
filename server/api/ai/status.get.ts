import { getServerAICandidates } from '../../utils/ai'

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const candidates = getServerAICandidates(event)
  const primary = candidates[0]

  return {
    configured: candidates.length > 0,
    provider: primary?.provider ?? null,
    model: primary?.model ?? '',
    providers: candidates.map(c => ({
      provider: c.provider,
      model: c.model,
    })),
  }
})

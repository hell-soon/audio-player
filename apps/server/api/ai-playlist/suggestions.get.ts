export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  return { available: Boolean(await aiPlaylistPreviewKey(userId)) }
})

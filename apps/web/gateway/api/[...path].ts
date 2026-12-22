import { request, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { createError, defineEventHandler, readRawBody, sendStream } from 'h3'

// Режим разработки на одной машине. Ни адрес назначения, ни публичный
// Host для OAuth/WebAuthn не берём из запроса браузера.
function localOrigin(value?: string) {
  if (!value || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(value)) {
    throw createError({ statusCode: 503, message: 'Укажите локальные AUDIO_API_ORIGIN и AUDIO_WEB_ORIGIN' })
  }
  return new URL(value)
}

function endToEnd(headers: IncomingHttpHeaders) {
  const skip = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te',
    'trailer', 'transfer-encoding', 'upgrade', 'host', 'forwarded', 'x-real-ip',
    ...(headers.connection || '').toLowerCase().split(',').map(name => name.trim()),
  ])
  return Object.fromEntries(Object.entries(headers).filter(([key]) =>
    !skip.has(key) && !key.startsWith('x-forwarded-')))
}

export default defineEventHandler(async event => {
  const api = localOrigin(process.env.AUDIO_API_ORIGIN)
  const web = localOrigin(process.env.AUDIO_WEB_ORIGIN)
  if (api.origin === web.origin) throw createError({ statusCode: 503 })
  const { req, res } = event.node
  const path = req.url || ''
  if (!path.startsWith('/api/')) throw createError({ statusCode: 400 })

  const body = !req.socket ? await readRawBody(event, false) : undefined
  const upstream = await new Promise<IncomingMessage>((resolve, reject) => {
    const outgoing = request(api, {
      path, method: req.method,
      headers: { ...endToEnd(req.headers), host: web.host },
    }, resolve)
    outgoing.on('error', () => reject(createError({ statusCode: 502, message: 'API недоступен' })))
    res.once('close', () => outgoing.destroy())
    if (req.method === 'GET' || req.method === 'HEAD') outgoing.end()
    else if (!req.socket) outgoing.end(body)
    else req.pipe(outgoing)
  })
  res.statusCode = upstream.statusCode || 502
  for (const [name, value] of Object.entries(endToEnd(upstream.headers))) {
    if (value !== undefined) res.setHeader(name, value)
  }
  return sendStream(event, upstream)
})

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { PGlite } from '@electric-sql/pglite'
import { sealSession } from 'h3'

const host = '127.0.0.1'
const env = { PATH: process.env.PATH, HOST: host, NUXT_TELEMETRY_DISABLED: '1' }
const secrets = {
  NUXT_SESSION_PASSWORD: randomUUID(), NUXT_SPOTIFY_CLIENT_ID: 'dummy',
  NUXT_SPOTIFY_CLIENT_SECRET: 'dummy', NUXT_LASTFM_API_KEY: 'dummy', NUXT_LASTFM_SECRET: 'dummy',
}
mkdirSync('.checks', { recursive: true })
const cwd = mkdtempSync(resolve('.checks/smoke-'))
const cleanups = []
const name = 'nuxt-session'
const session = { id: randomUUID(), createdAt: Date.now(), data: { user: { id: 'test', name: 'Test' }, epoch: 0 } }
const cookie = name + '=' + await sealSession({ context: { sessions: { [name]: session } } },
  { name, password: secrets.NUXT_SESSION_PASSWORD })

async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  return server.address().port
}

async function start(dir, api) {
  const reservation = createServer()
  const port = await listen(reservation)
  await new Promise(done => reservation.close(done))
  const origin = 'http://' + host + ':' + port
  const child = spawn(process.execPath, [resolve(dir, 'server/index.mjs')], {
    cwd, stdio: 'inherit', env: {
      ...env, PORT: String(port),
      ...(api ? { AUDIO_API_ORIGIN: api, AUDIO_WEB_ORIGIN: origin } : secrets),
    },
  })
  async function stop() {
    if (child.exitCode === null && !child.signalCode) {
      const done = once(child, 'exit')
      child.kill()
      await done
    }
  }
  cleanups.push(stop)
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) break
    try {
      await fetch(origin + (api ? '/robots.txt' : '/api/_auth/session'), { signal: AbortSignal.timeout(1000) })
      return { origin, stop }
    } catch { await sleep(100) }
  }
  throw new Error('Не запустился ' + dir)
}

async function verify(origin, ui, split = false) {
  async function check(path, status, auth = false, method = 'GET', body) {
    const headers = { ...(auth && { cookie }), ...(body && { 'content-type': 'application/json' }) }
    if (split) Object.assign(headers, { 'x-forwarded-host': 'example.invalid', 'x-forwarded-proto': 'https', forwarded: 'host=example.invalid' })
    const response = await fetch(origin + path, {
      redirect: 'manual', headers, method, body, signal: AbortSignal.timeout(10000),
    })
    assert.equal(response.status, status, method + ' ' + path + ' → ' + response.status)
    return response
  }
  if (ui) {
    assert.match(await (await check('/login', 200)).text(), /<form|<button/)
    await check('/login', 302, true)
    for (const path of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png']) await check(path, 200)
  } else await check('/login', 404)
  await check('/api/_auth/session', 200)
  await check('/api/auth/config', 200)
  await check('/api/me/like-both', 401)
  assert.equal((await (await check('/api/_auth/session', 200, true)).json()).user.id, 'test')
  assert.equal((await (await check('/api/me/like-both', 200, true, 'PATCH', '{"on":true}')).json()).on, true)
  await check('/api/me/like-both', 200, true)
  const options = await check('/api/webauthn/authenticate', 200, false, 'POST', '{}')
  assert.equal((await options.json()).requestOptions.rpId, host)
  for (const [service, param] of [['spotify', 'redirect_uri'], ['lastfm', 'cb']]) {
    const response = await check('/api/auth/' + service + '/login', 302, service === 'lastfm')
    assert.equal(new URL(response.headers.get('location')).searchParams.get(param), origin + '/api/auth/' + service + '/callback')
    if (service === 'spotify') assert.match(response.headers.get('set-cookie'), /spotify_oauth=/)
  }
  const logout = await check('/api/_auth/session', 200, true, 'DELETE')
  assert.match(logout.headers.get('set-cookie'), /nuxt-session=;/)
  console.log('OK', origin, split ? 'web + API' : ui ? 'SSR + API' : 'API')
}

async function rangeFixture() {
  const fixture = createServer((req, res) => {
    if (req.url !== '/api/audio?id=1' || req.headers.range !== 'bytes=2-5' || req.headers['x-forwarded-host']) {
      return res.writeHead(400).end()
    }
    res.writeHead(206, { 'Content-Range': 'bytes 2-5/8', 'Content-Length': 4, 'Accept-Ranges': 'bytes' })
    res.write('23')
    setTimeout(() => res.end('45'), 40)
  })
  const port = await listen(fixture)
  cleanups.push(() => fixture.close())
  const { origin } = await start('.output-web', 'http://' + host + ':' + port)
  const res = await fetch(origin + '/api/audio?id=1', {
    headers: { Range: 'bytes=2-5', 'x-forwarded-host': 'example.invalid' }, signal: AbortSignal.timeout(5000),
  })
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('content-range'), 'bytes 2-5/8')
  assert.equal(await res.text(), '2345')
  console.log('OK Range 206')
}

try {
  // Отдельная конфигурация Drizzle без loadEnvFile и без подключения к Neon.
  mkdirSync(resolve(cwd, '.data'))
  const config = { dialect: 'postgresql', driver: 'pglite', schema: resolve('apps/server/db/schema.ts'), dbCredentials: { url: './.data/pglite' } }
  writeFileSync(resolve(cwd, 'drizzle.config.ts'), 'export default ' + JSON.stringify(config))
  execFileSync(process.execPath, [resolve('node_modules/drizzle-kit/bin.cjs'), 'push'], { cwd, env, stdio: 'inherit' })
  const db = new PGlite(resolve(cwd, '.data/pglite'))
  try { await db.exec("INSERT INTO users(id,name,created_at) VALUES ('test','Test',1)") }
  finally { await db.close() }

  const integrated = await start('.output')
  await verify(integrated.origin, true)
  await integrated.stop()
  const api = await start('.output-api')
  await verify(api.origin, false)
  const web = await start('.output-web', api.origin)
  await verify(web.origin, true, true)
  await rangeFixture()
} finally {
  for (const close of cleanups.reverse()) await close()
  rmSync(cwd, { recursive: true, force: true })
}

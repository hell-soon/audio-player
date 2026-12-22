import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const root = '.output-web'
const routes = readdirSync(join(root, 'server/chunks/routes/api'), { recursive: true })
assert.deepEqual(routes.filter(p => p.endsWith('.mjs')), ['_...path_.mjs'], 'В web разрешён только API-прокси')
const forbidden = /apps\/server\/|drizzle-orm|@neondatabase\/|@electric-sql\/|nuxt-auth-utils\/dist\/runtime\/server\/|["'`]@simplewebauthn\/server|geminiApiKey|vapidPrivateKey|NUXT_SESSION_PASSWORD|NUXT_SPOTIFY_CLIENT_SECRET|DATABASE_URL|BEGIN PRIVATE KEY/
for (const file of readdirSync(root, { recursive: true })) {
  assert(!file.includes('node_modules/@simplewebauthn/server/'))
  if (!/\.(?:[cm]?js|map|json|html)$/.test(file)) continue
  const content = readFileSync(join(root, file), 'utf8')
  if (forbidden.test(content)) throw new Error('Серверная зависимость или приватная конфигурация в ' + file)
}
console.log('OK: web SSR и API-прокси без серверных маршрутов, драйверов БД и маркеров приватной конфигурации')

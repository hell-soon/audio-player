import { resolve } from 'node:path'
import { web, publicConfig } from './apps/web/config'
import { server, privateConfig } from './apps/server/config'

const api = process.env.AUDIO_API_ONLY === '1'
const ui = process.env.AUDIO_WEB_ONLY === '1'
if (api && ui) throw new Error('Выберите один режим сборки Audio')

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  devServer: { host: '127.0.0.1' },
  ...(api ? { srcDir: 'apps/server/empty' } : web),
  ...(ui ? { serverDir: 'apps/web/gateway', modules: ['./apps/web/auth-client'] } : server),
  dir: { shared: 'packages/contracts', ...(api ? { public: 'apps/server/empty' } : web.dir) },
  buildDir: api ? '.nuxt-api' : ui ? '.nuxt-web' : '.nuxt',
  nitro: api || ui ? {
    preset: 'node-server',
    ...(api && { renderer: '' }),
    output: { dir: resolve(api ? '.output-api' : '.output-web') },
  } : { vercel: { functions: { regions: ['fra1'] } } },
  runtimeConfig: { public: publicConfig, ...(!ui && privateConfig) },
})

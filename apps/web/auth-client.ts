import { dirname } from 'node:path'
import { addImports, addPlugin, createResolver, defineNuxtModule, resolveModule } from '@nuxt/kit'

// Только клиентская часть nuxt-auth-utils из зафиксированной версии.
// Даже во время SSR сессию читает API через useRequestFetch.
export default defineNuxtModule({
  setup(_, nuxt) {
    nuxt.options.build.transpile.push('nuxt-auth-utils')
    const { resolve } = createResolver(dirname(resolveModule('nuxt-auth-utils')))
    nuxt.options.alias['#auth-utils'] = resolve('./runtime/types/index')
    nuxt.options.runtimeConfig.public.auth = { loadStrategy: 'server-first' }
    addImports([
      { name: 'useUserSession', from: resolve('./runtime/app/composables/session') },
      { name: 'useWebAuthn', from: resolve('./runtime/app/composables/webauthn') },
    ])
    addPlugin(resolve('./runtime/app/plugins/session.server'))
    addPlugin(resolve('./runtime/app/plugins/session.client'))
  },
})

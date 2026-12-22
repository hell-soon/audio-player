export const server = {
  serverDir: 'apps/server',
  modules: ['nuxt-auth-utils'],
  auth: { webAuthn: true },
}

export const privateConfig = {
  geminiApiKey: '',
  aiPlaylistPreview: '',
  // Секретный ключ VAPID и контакт для push-сервисов (NUXT_VAPID_PRIVATE_KEY, NUXT_VAPID_SUBJECT — mailto: или https:)
  vapidPrivateKey: '',
  vapidSubject: '',
  inviteCode: '',
  session: {
    password: '',
    maxAge: 60 * 60 * 24 * 365,
  },
  spotify: {
    clientId: '',
    clientSecret: '',
  },
  db: {
    url: '',
  },
  lastfm: {
    apiKey: '',
    secret: '',
  },
  genius: {
    token: '',
  },
}

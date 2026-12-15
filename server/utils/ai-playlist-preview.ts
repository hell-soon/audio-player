import { eq, sql } from 'drizzle-orm'
import { previewKey } from '../music-curator/preview.ts'

export async function aiPlaylistPreviewKey(userId: string) {
  if (!userId) return
  const key = previewKey(useRuntimeConfig())
  if (!key) return
  try {
    const user = await useDb().query.users.findFirst({ where: eq(schema.users.id, userId), columns: { id: true } })
    if (user) return key
  }
  catch {
    throw createError({ statusCode: 503, message: 'Не удалось проверить доступ к превью. Попробуйте позже.' })
  }
}

export async function reserveAiPlaylistAttempt(userId: string) {
  const config = useRuntimeConfig()
  if ((process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) && !(config.db.url || process.env.DATABASE_URL)) {
    throw new Error('В serverless-окружении для общей квоты нужен PostgreSQL')
  }
  const user = await useDb().query.users.findFirst({ where: eq(schema.users.id, userId), columns: { role: true } })
  if (!user) throw new Error('Аккаунт для резервирования квоты не найден')

  const now = Date.now()
  const hour = 3_600_000
  const day = hour * 24

  // Если общая квота исчерпана, записанная личная попытка остаётся учтённой.
  if (user.role !== 'owner' && !await incrementQuota(`user:${userId}`, Math.floor(now / hour) * hour, 3)) {
    return false
  }
  return incrementQuota('global', Math.floor(now / day) * day, 20)
}

async function incrementQuota(scope: string, start: number, limit: number) {
  const result = await useDb().execute(sql`
    insert into ai_playlist_quotas (scope, window_start, attempts)
    values (${scope}, ${start}, 1)
    on conflict (scope) do update set
      window_start = excluded.window_start,
      attempts = case when ai_playlist_quotas.window_start < excluded.window_start
        then 1 else ai_playlist_quotas.attempts + 1 end
    where ai_playlist_quotas.window_start < excluded.window_start
      or (ai_playlist_quotas.window_start = excluded.window_start and ai_playlist_quotas.attempts < ${limit})
    returning scope
  `)
  return result.rows.length === 1
}

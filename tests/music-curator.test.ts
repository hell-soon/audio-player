import assert from 'node:assert/strict'
import { test } from 'node:test'
import { curatePlaylist, type IndependentCandidate } from '../server/music-curator/curate.ts'
import { validatePlaylist } from '../server/music-curator/validate.ts'

const track = (id: string, fields: Partial<IndependentCandidate> = {}): IndependentCandidate => ({
  source: 'independent',
  id,
  title: 'Условная запись',
  artist: 'Условный исполнитель',
  artistId: 'artist-a',
  language: 'en',
  ...fields,
})

const result = (trackIds: unknown) => JSON.stringify({
  title: 'Тихий вечер',
  description: 'Музыка для отдыха',
  trackIds,
})

test('передаёт только разрешённые записи, поля и ID предыдущей подборки', async () => {
  const withExtras = { ...track('a', { mood: 'calm', tempo: 'slow', genre: 'ambient' }), extra: 'лишнее поле' }
  const playlist = await curatePlaylist(async (request) => {
    assert.equal(request.instructions, 'Правила')
    const input = JSON.parse(request.input)
    assert.equal(input.limit, 30)
    assert.equal(input.prompt, 'Спокойная музыка')
    assert.deepEqual(input.languages, ['en', 'unknown'])
    assert.equal(input.requestedArtistId, 'artist-a')
    assert.deepEqual(input.previousTrackIds, ['a'])
    assert.deepEqual(input.candidates, [
      { id: 'a', title: 'Условная запись', artist: 'Условный исполнитель', artistId: 'artist-a', language: 'en', mood: 'calm', tempo: 'slow', genre: 'ambient' },
      { id: 'instrumental', title: 'Условная запись', artist: 'Условный исполнитель', artistId: 'artist-a', language: 'instrumental' },
    ])
    assert.equal('blockedArtistIds' in input, false)
    return result(['instrumental', 'a'])
  }, 'Правила', {
    prompt: 'Спокойная музыка',
    candidates: [
      withExtras,
      track('a'),
      track('unknown', { language: 'unknown' }),
      track('instrumental', { language: 'instrumental' }),
      track('other-language', { language: 'de' }),
      track('blocked', { artistId: 'blocked-artist' }),
    ],
    languages: ['en', 'unknown'],
    blockedArtistIds: ['blocked-artist'],
    requestedArtistId: 'artist-a',
    previousTrackIds: ['a', 'unknown', 'blocked', 'a'],
  })

  assert.deepEqual(playlist.trackIds, ['instrumental', 'a'])
})

test('отклоняет посторонний источник до вызова модели', async () => {
  const candidate = { ...track('b'), source: 'spotify' } as unknown as IndependentCandidate
  await assert.rejects(curatePlaylist(async () => assert.fail('Вызов модели'), 'Правила', {
    prompt: 'Спокойная музыка',
    candidates: [track('a'), candidate],
    languages: ['en'],
  }), /Источник кандидатов/)
})

test('пропускает вызов модели при отсутствии допустимых кандидатов', async () => {
  const playlist = await curatePlaylist(async () => assert.fail('Вызов модели'), 'Правила', {
    prompt: 'Спокойная музыка',
    candidates: [track('a', { language: 'unknown' })],
    languages: ['en'],
  })
  assert.deepEqual(playlist.trackIds, [])
})

test('отклоняет ID отфильтрованного кандидата', async () => {
  await assert.rejects(curatePlaylist(async () => result(['unknown']), 'Правила', {
    prompt: 'Спокойная музыка',
    candidates: [track('a'), track('unknown', { language: 'unknown' })],
    languages: ['en'],
  }), /неизвестные треки/)
})

const eligible = new Map(['a', 'b', 'c', 'd'].map(id => [id, track(id)]))
const validate = (trackIds: unknown, limit = 30) => validatePlaylist(result(trackIds), eligible, limit)

test('принимает подборку короче лимита и сохраняет порядок', () => {
  assert.deepEqual(validate(['b', 'a']).trackIds, ['b', 'a'])
  assert.deepEqual(validate([]).trackIds, [])
})

test('отклоняет незнакомые, повторяющиеся и неверно типизированные ID', () => {
  assert.throws(() => validate(['a', 'missing']), /неизвестные треки/)
  assert.throws(() => validate(['a', 123]), /неизвестные треки/)
  assert.throws(() => validate(['a', 'a']), /дубли/)
  assert.throws(() => validate('a'), /неверном формате/)
})

test('проверяет лимит и исключение для явно запрошенного исполнителя', () => {
  assert.throws(() => validate(['a', 'b'], 1), /Превышено количество/)
  assert.throws(() => validate(['a', 'b', 'c']), /одного исполнителя/)
  assert.throws(() => validatePlaylist(result(['a', 'b', 'c']), eligible, 30, 'another'), /одного исполнителя/)
  assert.deepEqual(validatePlaylist(result(['a', 'b', 'c']), eligible, 30, 'artist-a').trackIds, ['a', 'b', 'c'])
})

test('сообщает об ошибке формата без содержимого ответа', () => {
  for (const raw of ['текст поставщика', '', 'null', '{"title":""}', '{"title":"Название","description":0,"trackIds":[]}']) {
    assert.throws(() => validatePlaylist(raw, eligible, 30), { message: 'Подборка вернулась в неверном формате' })
  }
})

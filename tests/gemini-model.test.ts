import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { createGeminiModel } from '../server/music-curator/gemini-model.ts'

const request = { instructions: 'Правила', input: '{"candidates":[]}' }
const headerValue = 'fixture'

test('формирует запрос Gemini и возвращает только финальный текст при STOP', async () => {
  const model = createGeminiModel(headerValue, async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent')
    assert.equal(options?.method, 'POST')
    assert.equal(options?.redirect, 'error')
    assert.equal(new Headers(options?.headers).get('x-goog-api-key'), headerValue)
    assert.ok(options?.signal)
    assert.deepEqual(JSON.parse(String(options?.body)), {
      systemInstruction: { parts: [{ text: request.instructions }] },
      contents: [{ role: 'user', parts: [{ text: request.input }] }],
      generationConfig: {
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: 'minimal' },
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            trackIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'description', 'trackIds'],
        },
      },
    })
    return Response.json({
      candidates: [{
        finishReason: 'STOP',
        content: { parts: [{ text: 'ход рассуждений', thought: true }, { text: '{' }, { text: '}' }] },
      }],
    })
  })

  assert.equal(await model(request), '{}')
})

test('пустой ключ отключает модель', () => {
  assert.throws(() => createGeminiModel('  ', async () => assert.fail('Вызов Gemini')), /отключена/)
})

test('обрабатывает HTTP 429 и 503 без тела ответа', async () => {
  for (const [status, message] of [
    [429, 'Лимит генерации исчерпан. Попробуйте позже'],
    [503, 'Сервис генерации недоступен. Попробуйте позже'],
  ] as const) {
    const model = createGeminiModel(headerValue, async () => new Response('текст поставщика', { status }))
    await assert.rejects(model(request), { message })
  }
})

test('прерывает ожидание ответа по таймауту', async () => {
  const model = createGeminiModel(headerValue, async (_url, options) => {
    await setTimeout(1000, undefined, { signal: options?.signal ?? undefined })
    return Response.json({})
  }, 5)
  await assert.rejects(model(request), /Превышено время ожидания/)
})

test('отклоняет неполный или заблокированный ответ', async () => {
  for (const data of [
    { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title":' }] } }] },
    { candidates: [{ finishReason: 'SAFETY' }] },
    { promptFeedback: { blockReason: 'SAFETY' } },
  ]) {
    const model = createGeminiModel(headerValue, async () => Response.json(data))
    await assert.rejects(model(request), /не завершил подборку/)
  }
})

test('отклоняет STOP без финального текста', async () => {
  const model = createGeminiModel(headerValue, async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'ход рассуждений', thought: true }, { text: ' ' }] } }],
  }))
  await assert.rejects(model(request), /пустую подборку/)
})

test('скрывает ошибки сети и неверный JSON оболочки', async () => {
  const invalidJson = createGeminiModel(headerValue, async () => new Response('текст поставщика'))
  const networkError = createGeminiModel(headerValue, async () => { throw new Error('ошибка поставщика') })
  for (const model of [invalidJson, networkError]) {
    await assert.rejects(model(request), { message: 'Сервис генерации недоступен. Попробуйте позже' })
  }
})

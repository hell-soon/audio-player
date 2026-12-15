import { curatePlaylist, type CuratorInput } from '../music-curator/curate.ts'
import { createGeminiModel } from '../music-curator/gemini-model.ts'

export async function generateCuratedPlaylist(input: CuratorInput) {
  const model = createGeminiModel(useRuntimeConfig().geminiApiKey)
  const storage = useStorage('assets:server')
  const rules = await Promise.all([
    storage.getItem<string>('music-curator:SKILL.md'),
    storage.getItem<string>('music-curator:references:selection-rules.md'),
    storage.getItem<string>('music-curator:references:output-format.md'),
  ])
  if (rules.some(rule => typeof rule !== 'string' || !rule.trim())) {
    throw new Error('Правила подбора музыки недоступны')
  }

  return curatePlaylist(model, rules.join('\n\n'), input)
}

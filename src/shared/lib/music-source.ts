/** Источник трека или карточки с идентификатором вида «сервис:ID». */
export function musicSourceLabel(sourceOrId: string) {
  return sourceOrId.split(':', 1)[0] === 'spotify' ? 'Spotify' : 'Яндекс Музыка'
}

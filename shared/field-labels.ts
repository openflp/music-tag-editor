// Названия полей тегов: одни и те же в истории правок и в предпросмотре записи.
import { EXTRA_TAGS, type ExtraField } from './extra-tags'
import type { Pack } from './i18n'
import type { TagField } from './types'

export function fieldLabels(pack: Pack, locale: string): Record<TagField, string> {
  const at = locale.startsWith('ru') ? 2 : 3
  const extra = Object.fromEntries(EXTRA_TAGS.map((item) => [item[0], item[at]])) as Record<ExtraField, string>
  return {
    title: pack.fieldTitle,
    artist: pack.fieldArtist,
    album: pack.fieldAlbum,
    albumArtist: pack.fieldAlbumArtist,
    genre: pack.fieldGenre,
    year: pack.fieldYear,
    trackNumber: pack.fieldTrack,
    trackTotal: pack.fieldTrackCount,
    discNumber: pack.fieldDisc,
    discTotal: pack.fieldDiscCount,
    comment: pack.comment,
    lyrics: pack.infoLyrics,
    ...extra
  }
}

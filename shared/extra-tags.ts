// Расширенные теги: [ключ и свойство node-taglib-sharp, вид (s — строка, a — список через «;», n — число), RU, EN]
export const EXTRA_TAGS = [
  ['subtitle','s','Подзаголовок','Subtitle'], ['description','s','Описание','Description'],
  ['composers','a','Композиторы','Composers'], ['conductor','s','Дирижёр','Conductor'],
  ['remixedBy','s','Автор ремикса','Remixed by'], ['grouping','s','Группировка','Grouping'],
  ['publisher','s','Издатель','Publisher'], ['copyright','s','Авторские права','Copyright'], ['isrc','s','ISRC','ISRC'],
  ['beatsPerMinute','n','Темп (BPM)','BPM'], ['initialKey','s','Тональность','Initial key'],
  ['titleSort','s','Название для сортировки','Title sort'], ['performersSort','a','Исполнитель для сортировки','Artist sort'],
  ['albumSort','s','Альбом для сортировки','Album sort'], ['albumArtistsSort','a','Исполнитель альбома для сортировки','Album artist sort'],
  ['composersSort','a','Композиторы для сортировки','Composer sort'], ['performersRole','a','Роли исполнителей','Performer roles'],
  ['replayGainTrackGain','n','ReplayGain трека, дБ','Track gain, dB'], ['replayGainTrackPeak','n','Пик трека','Track peak'],
  ['replayGainAlbumGain','n','ReplayGain альбома, дБ','Album gain, dB'], ['replayGainAlbumPeak','n','Пик альбома','Album peak'],
  ['musicBrainzTrackId','s','MusicBrainz: трек','MusicBrainz track ID'], ['musicBrainzReleaseId','s','MusicBrainz: релиз','MusicBrainz release ID'],
  ['musicBrainzReleaseGroupId','s','MusicBrainz: группа релизов','MusicBrainz release group ID'], ['musicBrainzArtistId','s','MusicBrainz: исполнитель','MusicBrainz artist ID'],
  ['musicBrainzReleaseArtistId','s','MusicBrainz: исполнитель релиза','MusicBrainz release artist ID'], ['musicBrainzDiscId','s','MusicBrainz: диск','MusicBrainz disc ID'],
  ['musicBrainzReleaseStatus','s','Статус релиза','Release status'], ['musicBrainzReleaseType','s','Тип релиза','Release type'],
  ['musicBrainzReleaseCountry','s','Страна релиза','Release country'], ['musicIpId','s','MusicIP ID','MusicIP ID'], ['amazonId','s','Amazon ID','Amazon ID']
] as const

export type ExtraField = (typeof EXTRA_TAGS)[number][0]
export const EXTRA_FIELDS: ExtraField[] = EXTRA_TAGS.map((item) => item[0])

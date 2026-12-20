export type Surah = {
  number: number
  name: string
  english: string
  secName: string
  ayahs: number
  type: string
  aliases: string[]
}

export type Reciter = {
  id: string
  name: string
  englishName: string
  country: string
  rewaya: string
  tilawa: string
  imgUrl: string
  surahs: number[]
  fullSurah: boolean
}

export type Track = {
  title: string
  subtitle: string
  url: string
  image?: string
}

export type AudioItem = { title: string; subtitle: string; url: string }

export type Speaker = { name: string; imgUrl: string; tracks: AudioItem[] }

export type Sheikh = { id: number; shikhId: string; name: string; imgUrl: string }

export type RadioStation = { title: string; country: string; url: string }

export type Channel = { id: number; name: string; cover: string }

export type VideoCard = { title: string; url: string; thumb: string; channel: string; tag: string }

export type AyahEntry = {
  surah: number
  number: number
  text: string
  norm: string
  /** The normalised words, kept so a near-miss search does not re-split them. */
  words: string[]
}

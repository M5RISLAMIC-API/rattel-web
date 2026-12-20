import { useEffect, useMemo, useState } from 'react'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import { IconChevronLeft, IconSearch } from '../components/Icons'

export function QuranScreen({ onOpenSurah }: { onOpenSurah: (surah: number) => void }) {
  const [ready, setReady] = useState(C.corpusReady())
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (ready) return
    void C.loadCorpus().then(() => setReady(true))
  }, [ready])

  const list = useMemo(() => (ready ? C.searchSurahs(query) : []), [query, ready])

  return (
    <div className="screen">
      <div className="chat__head">
        <div className="grow">
          <div className="chat__title">المصحف</div>
          <div className="chat__sub">
            {ready ? `${arabic(list.length)} سورة · ${arabic(6236)} آية` : 'جارٍ تحضير المصحف…'}
          </div>
        </div>
      </div>
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 4 }}>
          <label className="field">
            <IconSearch size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث باسم السورة…"
              aria-label="ابحث باسم السورة"
            />
          </label>

          <div className="list">
            {list.map((surah) => (
              <button key={surah.number} type="button" className="list-row" onClick={() => onOpenSurah(surah.number)}>
                <span className="list-row__num">{arabic(surah.number)}</span>
                <span className="grow">
                  <span className="list-row__title">{surah.name}</span>
                  <span className="list-row__meta">
                    {arabic(surah.ayahs)} آية · {surah.type}
                  </span>
                </span>
                <span className="list-row__chevron">
                  <IconChevronLeft size={18} />
                </span>
              </button>
            ))}
            {!ready &&
              Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 62 }} />)}
          </div>
        </div>
      </div>
    </div>
  )
}

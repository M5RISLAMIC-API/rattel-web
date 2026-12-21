import { useEffect, useState } from 'react'
import { arabic } from '../lib/arabic'
import * as Api from '../lib/api'
import type { Channel, VideoCard } from '../lib/types'
import { IconChevronLeft } from '../components/Icons'
import { Photo } from '../components/Monogram'
import { VideoRow } from '../components/VideoRow'

/**
 * The video tab as a library, not a feed: the channels it carries, then one ordered
 * block per channel with its newest clips as rows. A clip is reached from the channel
 * that made it, so nothing appears loose or out of place.
 */
export function VideosScreen({
  onOpenVideo,
  onOpenChannel,
}: {
  onOpenVideo: (video: { title: string; url: string; thumb?: string }) => void
  onOpenChannel: (channel: Channel) => void
}) {
  const [channels, setChannels] = useState<Channel[]>([])
  const [cards, setCards] = useState<Record<number, VideoCard[]>>({})
  const [loading, setLoading] = useState(true)
  // The counts are only true once every channel's list is in; before that a running
  // total climbs (١٢٦٥ then ١٧٩٦) and a channel without its list reads «قناة».
  const [countsReady, setCountsReady] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      // The bundled snapshot paints immediately; the live lists fill in behind it.
      const localChannels = await Api.channelsLocal().catch(() => [] as Channel[])
      if (!alive) return
      if (localChannels.length) setChannels(localChannels)
      const localCards = await Api.cardsLocal().catch(() => [] as VideoCard[])
      if (alive && localCards.length && localChannels.length) {
        setCards({ [localChannels[0].id]: localCards })
        setLoading(false)
      }

      const liveChannels = await Api.channels().catch(() => [] as Channel[])
      if (alive && liveChannels.length) setChannels(liveChannels)
      const list = liveChannels.length ? liveChannels : localChannels
      await Promise.all(
        list.map(async (channel) => {
          const found = await Api.cards(channel.id).catch(() => [] as VideoCard[])
          if (!alive || !found.length) return
          setCards((prev) => ({ ...prev, [channel.id]: found }))
        }),
      )
      if (alive) {
        setLoading(false)
        setCountsReady(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const total = channels.reduce((sum, channel) => sum + (cards[channel.id]?.length ?? 0), 0)

  return (
    <div className="screen">
      <div className="chat__head">
        <div className="grow">
          <div className="chat__title">الفيديو</div>
          <div className="chat__sub">
            {!countsReady ? (
              <span
                className="skeleton"
                style={{ display: 'inline-block', width: 108, height: 12, borderRadius: 6 }}
              />
            ) : (
              `${arabic(total)} مقطع · ${arabic(channels.length)} قنوات`
            )}
          </div>
        </div>
      </div>
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 4 }}>
          <div className="section-head">
            <span className="section-title">القنوات</span>
          </div>
          <div className="list">
            {channels.map((channel) => (
              <button
                key={channel.id}
                type="button"
                className="crow"
                onClick={() => onOpenChannel(channel)}
              >
                <Photo src={channel.cover} name={channel.name} size={44} className="crow__avatar" />
                <span className="grow">
                  <span className="crow__name">{channel.name}</span>
                  <span className="crow__meta">
                    {cards[channel.id]
                      ? `${arabic(cards[channel.id].length)} مقطع`
                      : ''}
                  </span>
                </span>
                <span className="list-row__chevron">
                  <IconChevronLeft size={18} />
                </span>
              </button>
            ))}
            {!channels.length ? <div className="skeleton" style={{ height: 64 }} /> : null}
          </div>

          {channels.map((channel) => {
            const list = cards[channel.id] ?? []
            if (!list.length) return null
            return (
              <div key={channel.id} className="channel-block">
                <div className="section-head">
                  <span className="section-title">{channel.name}</span>
                  <button type="button" className="section-link" onClick={() => onOpenChannel(channel)}>
                    عرض الكل
                  </button>
                </div>
                <div className="video-list">
                  {list.slice(0, 4).map((card, i) => (
                    <VideoRow
                      key={card.url + i}
                      title={card.title}
                      thumb={card.thumb}
                      meta={card.tag || undefined}
                      onOpen={() => onOpenVideo({ title: card.title, url: card.url, thumb: card.thumb })}
                    />
                  ))}
                </div>
              </div>
            )
          })}

          {!loading && !total ? <div className="empty">لا توجد مقاطع الآن</div> : null}
        </div>
      </div>
    </div>
  )
}

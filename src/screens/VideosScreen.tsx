import { useEffect, useState } from 'react'
import * as Api from '../lib/api'
import type { Channel, VideoCard } from '../lib/types'
import { IconPlay } from '../components/Icons'
import { HScroll } from '../components/HScroll'
import { Photo } from '../components/Monogram'

export function VideosScreen({
  onOpenVideo,
  channelId,
  onOpenChannel,
}: {
  onOpenVideo: (video: { title: string; url: string; thumb?: string }) => void
  channelId?: number
  onOpenChannel: (channel: Channel) => void
}) {
  const [channels, setChannels] = useState<Channel[]>([])
  const [cards, setCards] = useState<VideoCard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void (async () => {
      const localChannels = await Api.channelsLocal().catch(() => [])
      const localCards = await Api.cardsLocal().catch(() => [])
      if (!alive) return
      if (localChannels.length) setChannels(localChannels)
      if (localCards.length) {
        setCards(localCards)
        setLoading(false)
      }
      const liveChannels = await Api.channels().catch(() => [])
      if (liveChannels.length && alive) setChannels(liveChannels)
      const id = channelId ?? liveChannels[0]?.id ?? localChannels[0]?.id
      if (id) {
        const liveCards = await Api.cards(id).catch(() => [])
        if (alive && liveCards.length) setCards(liveCards)
      }
      if (alive) setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [channelId])

  return (
    <div className="screen">
      <div className="chat__head">
        <div className="grow">
          <div className="chat__title">الفيديو</div>
          <div className="chat__sub">فيديو وريلز من القنوات</div>
        </div>
      </div>
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 4 }}>
          <HScroll className="channel-row">
            {channels.map((channel) => (
              <button key={channel.id} type="button" className="channel" onClick={() => onOpenChannel(channel)}>
                <Photo src={channel.cover} name={channel.name} size={56} className="channel__avatar" />
                <span className="channel__name">{channel.name}</span>
              </button>
            ))}
          </HScroll>

          {loading && !cards.length ? (
            <div className="video-grid">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton" style={{ height: 148 }} />
              ))}
            </div>
          ) : (
            <div className="video-grid">
              {cards.map((card, i) => (
                <button
                  key={card.url + i}
                  type="button"
                  className="video-card"
                  onClick={() => onOpenVideo({ title: card.title, url: card.url, thumb: card.thumb })}
                >
                  <span className="video-card__thumb">
                    {card.thumb ? (
                      <img
                        src={card.thumb}
                        alt=""
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : null}
                    <span className="video-card__badge">
                      <IconPlay size={11} />
                    </span>
                  </span>
                  <span className="video-card__title">{card.title}</span>
                </button>
              ))}
            </div>
          )}
          {!loading && !cards.length ? <div className="empty">لا توجد مقاطع في هذه القناة</div> : null}
        </div>
      </div>
    </div>
  )
}

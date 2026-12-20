import { IconChevronLeft } from '../components/Icons'

export type AudioEntry = {
  title: string
  note: string
  path: string
  label: string
  speakerBased: boolean
}

export const AUDIO_ENTRIES: AudioEntry[] = [
  { title: 'الأدعية', note: 'دعاء بصوت الدعاة', path: '/doaa', label: 'دعاء', speakerBased: true },
  { title: 'الابتهالات', note: 'ابتهالات المنشدين', path: '/ebtihalet', label: 'ابتهال', speakerBased: true },
  { title: 'الأناشيد', note: 'أناشيد وموسوعة المسلم', path: '/anasheed', label: 'نشيد', speakerBased: true },
  { title: 'الأذكار', note: 'أذكار الصباح والمساء وغيرها', path: '/azkar', label: 'ذكر', speakerBased: false },
  { title: 'الأذان', note: 'أصوات المؤذنين', path: '/azan', label: 'أذان', speakerBased: false },
  { title: 'الإذاعات', note: 'بث مباشر', path: '/radio', label: 'إذاعة', speakerBased: false },
  { title: 'الخطب والدروس', note: 'خطب مرئية تُفتح في يوتيوب — ليست صوتًا داخل التطبيق', path: '', label: '', speakerBased: false },
]

export function AudioScreen({
  onOpenEntry,
  onOpenVideos,
}: {
  onOpenEntry: (entry: AudioEntry) => void
  onOpenVideos: () => void
}) {
  return (
    <div className="screen">
      <div className="chat__head">
        <div className="grow">
          <div className="chat__title">الصوتيات</div>
          <div className="chat__sub">أدعية وابتهالات وأناشيد وأذكار وإذاعات</div>
        </div>
      </div>
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 4 }}>
          <div className="list">
            {AUDIO_ENTRIES.map((entry) => (
              <button
                key={entry.title}
                type="button"
                className="list-row"
                onClick={() => (entry.path ? onOpenEntry(entry) : onOpenVideos())}
              >
                <span className="grow">
                  <span className="list-row__title">{entry.title}</span>
                  <span className="list-row__meta">{entry.note}</span>
                </span>
                <span className="list-row__chevron">
                  <IconChevronLeft size={18} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

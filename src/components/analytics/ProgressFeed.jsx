import ChartPanel from './ChartPanel.jsx'

function formatWhen(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ProgressFeed({ feed }) {
  return (
    <ChartPanel
      title="Son İlerleme Kayıtları"
      description="En son yüzdesi değişen 15 görev/ders (tamamlanıp arşivlenenler dahil)."
      empty={feed.length === 0}
      emptyText="Henüz ilerleme kaydı yok."
    >
      <ul className="divide-y divide-leaf-100">
        {feed.map((item) => {
          const delta = item.newProgress - item.previousProgress
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                style={{ backgroundColor: `${item.categoryColor}1f`, color: item.categoryColor }}
              >
                {item.categoryName}
              </span>
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-ink">
                {item.taskTitle}
                {item.isCourse && <span className="ml-1.5 text-xs font-normal text-ink-soft">(ders)</span>}
              </span>
              <span
                className={`text-sm font-semibold tabular-nums ${delta >= 0 ? 'text-forest-800' : 'text-red-700'}`}
              >
                %{item.previousProgress} → %{item.newProgress}
              </span>
              <time dateTime={item.recordedAt} className="w-full text-xs text-ink-soft sm:w-auto">
                {formatWhen(item.recordedAt)}
              </time>
            </li>
          )
        })}
      </ul>
    </ChartPanel>
  )
}

import { useSyncExternalStore } from 'react'
import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import ChartPanel from './ChartPanel.jsx'

const NARROW_QUERY = '(max-width: 480px)'

function subscribeNarrow(callback) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(NARROW_QUERY)
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}

function getNarrowSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(NARROW_QUERY).matches
}

function truncateLabel(value, maxLen) {
  const text = String(value ?? '')
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text
}

function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const item = payload[0].payload
  return (
    <div className="rounded-lg border border-leaf-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-semibold break-words" style={{ color: item.color }}>{item.name}</p>
      <p className="mt-1 text-ink">Ortalama ilerleme: <span className="font-semibold">%{item.averageProgress}</span></p>
      <p className="text-ink-soft">{item.taskCount} devam eden görev/ders</p>
      {item.completedCount > 0 && <p className="text-ink-soft">{item.completedCount} tamamlandı</p>}
    </div>
  )
}

// Her çubuk kategorinin veritabanındaki kendi rengiyle çizilir.
function ColoredBar(props) {
  return <Rectangle {...props} fill={props.payload?.color ?? '#94a3b8'} radius={[0, 4, 4, 0]} />
}

export default function CategoryChart({ categories }) {
  const isNarrow = useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false)
  // Yalnızca devam eden görevi olan kategoriler çizilir.
  const data = categories.filter((c) => c.taskCount > 0)
  const height = Math.max(160, data.length * 44 + 24)
  const labelLimit = isNarrow ? 12 : 17
  const yAxisWidth = isNarrow ? 88 : 118

  return (
    <ChartPanel
      title="Kategori Bazlı İlerleme"
      description="Her kategorideki aktif ve havuzdaki görev/derslerin ortalama ilerlemesi."
      empty={data.length === 0}
      emptyText="Henüz devam eden görev yok. Görev eklediğinde kategorilerin burada görünür."
    >
      <div className="w-full min-w-0" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: isNarrow ? 34 : 40, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#d8f3dc" />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              unit="%"
              tick={{ fontSize: 11, fill: '#5b6b63' }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={yAxisWidth}
              tick={{ fontSize: isNarrow ? 11 : 12, fill: '#1f2d27' }}
              tickFormatter={(value) => truncateLabel(value, labelLimit)}
            />
            <Tooltip
              content={<CategoryTooltip />}
              cursor={{ fill: '#d8f3dc55' }}
              allowEscapeViewBox={{ x: false, y: true }}
              wrapperStyle={{ maxWidth: 'min(220px, calc(100vw - 3rem))', pointerEvents: 'none', zIndex: 10 }}
            />
            <Bar
              dataKey="averageProgress"
              name="Ortalama ilerleme"
              shape={<ColoredBar />}
              barSize={24}
              label={{ position: 'right', fontSize: 11, fill: '#5b6b63', formatter: (v) => `%${v}` }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartPanel>
  )
}

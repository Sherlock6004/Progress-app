import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import ChartPanel from './ChartPanel.jsx'
import ProgressBar from '../common/ProgressBar.jsx'

function DailyLifeTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="rounded-lg border border-leaf-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-semibold text-forest-900">{d.label}</p>
      <p className="mt-1 text-forest-800">Tamamlanan öncelik: {d.prioritiesDone}</p>
      <p className="text-sky-700">Tamamlanan alışkanlık: {d.habitsDone}</p>
    </div>
  )
}

export default function LifeAnalyticsCharts({ lifeOverview }) {
  if (!lifeOverview) return null
  const { habitConsistency, goalProgress, dailyLifeSeries, hasDailyLifeData } = lifeOverview

  return (
    <div className="space-y-4">
      <ChartPanel
        title="Günlük Yaşam Aktivitesi (Öncelik & Alışkanlık)"
        description="Seçilen aralıkta her gün tamamlanan günlük öncelik ve alışkanlık sayıları."
        empty={!hasDailyLifeData}
        emptyText="Bu aralıkta henüz günlük öncelik veya alışkanlık kaydı yok."
      >
        <div className="h-56 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyLifeSeries} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d8f3dc" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#5b6b63' }}
                minTickGap={24}
                interval="preserveStartEnd"
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5b6b63' }} width={32} />
              <Tooltip
                content={<DailyLifeTooltip />}
                cursor={{ fill: '#d8f3dc55' }}
                allowEscapeViewBox={{ x: false, y: true }}
                wrapperStyle={{
                  maxWidth: 'min(220px, calc(100vw - 3rem))',
                  pointerEvents: 'none',
                  zIndex: 10,
                }}
              />
              <Bar
                dataKey="prioritiesDone"
                name="Öncelikler"
                fill="#2d6a4f"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="habitsDone"
                name="Alışkanlıklar"
                fill="#5b9bb5"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartPanel>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartPanel
          title="Alışkanlık Tutarlılığı (Son 30 Gün)"
          description="Aktif alışkanlıkların 30 günlük tutarlılık oranı ve güncel serileri."
          empty={habitConsistency.length === 0}
          emptyText="Henüz aktif alışkanlık yok."
        >
          <ul className="space-y-3">
            {habitConsistency.map((h) => (
              <li key={h.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-ink">{h.title}</span>
                  <span className="shrink-0 tabular-nums text-forest-900 font-semibold">
                    %{h.rate30d} · Seri {h.currentStreak}
                    {h.unit === 'week' ? 'h' : 'g'}
                  </span>
                </div>
                <ProgressBar value={h.rate30d} size="sm" color="#2d6a4f" label={h.title} />
              </li>
            ))}
          </ul>
        </ChartPanel>

        <ChartPanel
          title="Hedef İlerleme Özeti"
          description="Aktif ve duraklatılmış hedeflerin kilometre taşı ve görevlere göre ilerlemesi."
          empty={goalProgress.length === 0}
          emptyText="Henüz aktif hedef yok."
        >
          <ul className="space-y-3">
            {goalProgress.map((g) => (
              <li key={g.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-ink">{g.title}</span>
                  <span className="shrink-0 tabular-nums text-forest-900 font-semibold">
                    {g.hasMetrics ? `%${g.progress}` : '—'}
                  </span>
                </div>
                <ProgressBar value={g.progress} size="sm" color="#40916c" label={g.title} />
              </li>
            ))}
          </ul>
        </ChartPanel>
      </div>
    </div>
  )
}

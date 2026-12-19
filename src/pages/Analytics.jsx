import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import ProgressBar from '../components/common/ProgressBar.jsx'
import KpiCard from '../components/analytics/KpiCard.jsx'
import RangeSelector from '../components/analytics/RangeSelector.jsx'
import DailyActivityChart from '../components/analytics/DailyActivityChart.jsx'
import ProgressChangeChart from '../components/analytics/ProgressChangeChart.jsx'
import CategoryChart from '../components/analytics/CategoryChart.jsx'
import ProgressFeed from '../components/analytics/ProgressFeed.jsx'
import LifeAnalyticsCharts from '../components/analytics/LifeAnalyticsCharts.jsx'
import {
  STREAK_LOOKBACK_DAYS,
  getAnalyticsOverview,
  getLifeAnalyticsOverview,
} from '../services/analyticsService.js'

export default function Analytics() {
  const [rangeDays, setRangeDays] = useState(7)
  // Canlı sorgu: görev/ilerleme/aktivite/yaşam kayıtları değişince sayfa kendiliğinden yenilenir.
  const overview = useLiveQuery(() => getAnalyticsOverview(rangeDays), [rangeDays])
  const lifeOverview = useLiveQuery(() => getLifeAnalyticsOverview(rangeDays), [rangeDays])

  if (overview === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const { summary, kpis, series, categories, feed } = overview
  const hasAverage = summary.averageProgress !== null

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">İstatistikler</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Gelişimini sayılarla ve grafiklerle takip et.
          </p>
        </div>
        <RangeSelector value={rangeDays} onChange={setRangeDays} />
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Genel Ortalama İlerleme"
          value={hasAverage ? `%${summary.averageProgress}` : '—'}
          hint={
            hasAverage
              ? `${summary.ongoingCount} devam eden görev/ders (aktif + havuz)`
              : 'Henüz devam eden görev yok'
          }
        >
          <div className="mt-2">
            <ProgressBar value={summary.averageProgress ?? 0} size="sm" label="Genel ortalama ilerleme" />
          </div>
        </KpiCard>

        <KpiCard
          label="Tamamlanan Görev / Ders"
          value={summary.completedCount}
          hint={`${summary.activeCount} aktif · ${summary.backlogCount} havuzda${
            summary.archivedUncompletedCount > 0
              ? ` · ${summary.archivedUncompletedCount} tamamlanmadan arşivlendi`
              : ''
          }`}
        />

        <KpiCard
          label="Aktif Gün"
          value={`${kpis.activeDays} / ${rangeDays}`}
          hint={
            kpis.currentStreak > 0
              ? `Güncel seri: ${kpis.currentStreak}${kpis.streakCapped ? '+' : ''} gün${
                  kpis.streakCapped ? ` (en çok ${STREAK_LOOKBACK_DAYS} gün sayılır)` : ''
                }`
              : 'Güncel seri yok. Bugün bir adım at!'
          }
        />

        <KpiCard
          label="Toplam İlerleme Hareketi"
          value={kpis.totalMovements}
          hint={`Son ${rangeDays} günde kaydedilen yüzde değişimi sayısı`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DailyActivityChart series={series} hasData={overview.hasActivity} />
        <ProgressChangeChart series={series} hasData={overview.hasProgressChange} />
      </div>

      <CategoryChart categories={categories} />
      <LifeAnalyticsCharts lifeOverview={lifeOverview} />
      <ProgressFeed feed={feed} />
    </div>
  )
}

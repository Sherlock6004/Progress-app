import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import ChartPanel from './ChartPanel.jsx'

function ActivityTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const day = payload[0].payload
  return (
    <div className="rounded-lg border border-leaf-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-semibold text-forest-900">{day.label}</p>
      <p className="mt-1 text-ink">
        Aktivite: <span className="font-semibold">{day.activityCount} işlem</span>
      </p>
      <p className="mt-0.5 text-ink-soft">Görev oluşturma, alt görev ekleme, ilerleme güncelleme, tamamlama</p>
    </div>
  )
}

// SAYI ölçümü: o gün kaç işlem yapıldı (activityLogs). İlerleme yüzdesiyle karıştırılmaz.
export default function DailyActivityChart({ series, hasData }) {
  return (
    <ChartPanel
      title="Günlük Aktivite Sayısı"
      description="Her gün yaptığın işlem adedi (yüzde değil, sayı)."
      empty={!hasData}
      emptyText="Bu aralıkta henüz aktivite kaydı yok. Bir görev oluşturup ilerlettiğinde burada görünür."
    >
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d8f3dc" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#5b6b63' }}
              minTickGap={24}
              interval="preserveStartEnd"
            />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5b6b63' }} width={32} />
            <Tooltip
              content={<ActivityTooltip />}
              cursor={{ fill: '#d8f3dc55' }}
              allowEscapeViewBox={{ x: false, y: true }}
              wrapperStyle={{ maxWidth: 'min(220px, calc(100vw - 3rem))', pointerEvents: 'none', zIndex: 10 }}
            />
            <Bar
              dataKey="activityCount"
              name="Aktivite (işlem sayısı)"
              fill="#40916c"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartPanel>
  )
}

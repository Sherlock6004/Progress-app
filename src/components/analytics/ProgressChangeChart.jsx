import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import ChartPanel from './ChartPanel.jsx'

// Projedeki mevcut palet: yeşil = ilerleme, kırmızı = gerileme.
const POSITIVE_COLOR = '#40916c'
const NEGATIVE_COLOR = '#dc2626'

// Sayıyı güvenli biçimde sonlu bir değere çevirir (NaN/Infinity/metin -> 0).
function toFinite(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0
}

// Net değişim: pozitifse "+5%", negatifse "-10%", sıfırsa "0%".
function formatNet(value) {
  const n = toFinite(value)
  if (n > 0) return `+${n}%`
  if (n < 0) return `-${Math.abs(n)}%`
  return '0%'
}

// Artış HER ZAMAN pozitif gösterilir ("+20%"); veri bozuk olsa bile işaret tutarlı kalır.
function formatGain(value) {
  const n = Math.abs(toFinite(value))
  return n > 0 ? `+${n}%` : '0%'
}

// Gerileme HER ZAMAN negatif gösterilir ("-15%"); veri bozuk olsa bile işaret tutarlı kalır.
function formatLoss(value) {
  const n = Math.abs(toFinite(value))
  return n > 0 ? `-${n}%` : '0%'
}

function ChangeTooltip({ active, payload }) {
  // payload yoksa, boşsa ya da günlük veri nesnesi bulunamazsa hiçbir şey çizilmez.
  if (!active || !Array.isArray(payload) || payload.length === 0) return null
  const day = payload[0]?.payload
  if (!day || typeof day !== 'object') return null

  const net = toFinite(day.netChange)
  const netColor = net > 0 ? 'text-forest-800' : net < 0 ? 'text-red-700' : 'text-ink'

  return (
    <div className="rounded-lg border border-leaf-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-semibold text-forest-900">{day.label}</p>
      <p className="mt-1 text-ink">
        Net değişim:{' '}
        <span className={`font-semibold ${netColor}`}>{formatNet(day.netChange)}</span>
      </p>
      <p className="text-forest-800">Artış: {formatGain(day.gain)}</p>
      <p className="text-red-700">Gerileme: {formatLoss(day.loss)}</p>
      <p className="mt-0.5 text-ink-soft">{toFinite(day.movements)} ilerleme kaydı</p>
    </div>
  )
}

// YÜZDE PUANI ölçümü: görevlerin ilerleme yüzdelerinin o gün toplamda ne kadar değiştiği
// (progressLogs: newProgress - previousProgress). Tek çubuk = günün NET değişimi:
// net >= 0 yeşil (sıfırın üstünde), net < 0 kırmızı (sıfırın altında).
// Artış/gerileme ayrıntısı tooltip'te gösterilir.
export default function ProgressChangeChart({ series, hasData }) {
  const days = Array.isArray(series) ? series : []

  return (
    <ChartPanel
      title="Günlük Net İlerleme Değişimi"
      description="Her gün, tüm görevlerdeki artış ve gerilemelerin net toplamı. Ayrıntı için çubuğa dokun veya üzerine gel."
      empty={!hasData}
      emptyText="Bu aralıkta henüz ilerleme değişimi yok."
    >
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d8f3dc" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#5b6b63' }}
              minTickGap={24}
              interval="preserveStartEnd"
            />
            {/* Alan her zaman 0'ı içerir ve en az [x, 1] genişliktedir: tüm günler 0 ise de
                eksen çökmez. Negatif değerler 0 çizgisinin altına, pozitifler üstüne çizilir. */}
            <YAxis
              allowDecimals={false}
              domain={[(dataMin) => Math.min(dataMin, 0), (dataMax) => Math.max(dataMax, 1)]}
              tick={{ fontSize: 11, fill: '#5b6b63' }}
              width={44}
              unit="%"
            />
            <Tooltip
              content={<ChangeTooltip />}
              cursor={{ fill: '#d8f3dc55' }}
              allowEscapeViewBox={{ x: false, y: true }}
              wrapperStyle={{ maxWidth: 'min(220px, calc(100vw - 3rem))', pointerEvents: 'none', zIndex: 10 }}
            />
            <ReferenceLine y={0} stroke="#5b6b63" />
            <Bar dataKey="netChange" name="Net değişim" maxBarSize={36}>
              {days.map((day) => (
                <Cell
                  key={day.date}
                  fill={Number(day.netChange) < 0 ? NEGATIVE_COLOR : POSITIVE_COLOR}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft" aria-label="Renk açıklaması">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: POSITIVE_COLOR }} />
          Net artış (veya değişim yok)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: NEGATIVE_COLOR }} />
          Net gerileme
        </li>
      </ul>
    </ChartPanel>
  )
}

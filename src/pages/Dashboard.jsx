import CategoryBadges from '../components/CategoryBadges.jsx'

export default function Dashboard() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-forest-900">Ana Panel</h1>
      <p className="text-ink-soft">Aktif görevlerin burada görünecek.</p>
      <CategoryBadges />
    </div>
  )
}
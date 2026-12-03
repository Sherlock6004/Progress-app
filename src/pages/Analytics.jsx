import CategoryBadges from '../components/CategoryBadges.jsx'

export default function Analytics() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-forest-900">İstatistikler</h1>
      <p className="text-ink-soft">Grafikler ve ilerleme geçmişi burada olacak.</p>
      <CategoryBadges />
    </div>
  )
}
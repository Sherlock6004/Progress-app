import CategoryBadges from '../components/CategoryBadges.jsx'

export default function Backlog() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-forest-900">Bekleyenler</h1>
      <p className="text-ink-soft">Bekleyen görev havuzu burada olacak.</p>
      <CategoryBadges />
    </div>
  )
}
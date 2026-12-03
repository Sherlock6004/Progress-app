import CategoryBadges from '../components/CategoryBadges.jsx'

export default function University() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-forest-900">Üniversite</h1>
      <p className="text-ink-soft">Dersler ve konu ilerlemesi burada olacak.</p>
      <CategoryBadges />
    </div>
  )
}
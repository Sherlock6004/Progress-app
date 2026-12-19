import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/database.js'

export default function CategoryBadges() {
  // Sorgudaki tablo değişince bileşen kendiliğinden yeniden çizilir.
  // İlk çizimde sonuç henüz gelmediği için undefined döner.
  const categories = useLiveQuery(() => db.categories.toArray(), [])

  if (categories === undefined) {
    return <p className="text-sm text-ink-soft">Veritabanı okunuyor…</p>
  }

  const visible = categories.filter((c) => !c.isDeleted)

  return (
    <section className="rounded-xl border border-leaf-200 bg-white p-4">
      <h3 className="text-sm font-medium text-ink-soft mb-3">
        Faz 1 doğrulaması — veritabanındaki kategoriler ({visible.length})
      </h3>
      <ul className="flex flex-wrap gap-2">
        {visible.map((c) => (
          <li
            key={c.id}
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium text-white"
            style={{ backgroundColor: c.color }}
          >
            {c.name}
          </li>
        ))}
      </ul>
    </section>
  )
}
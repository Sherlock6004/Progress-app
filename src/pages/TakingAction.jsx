import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Modal from '../components/common/Modal.jsx'
import ActionEntryModal from '../components/actions/ActionEntryModal.jsx'
import { getCategories } from '../db/taskService.js'
import { getGoals } from '../db/goalService.js'
import {
  TakingActionError,
  getTakingActions,
  softDeleteTakingAction,
} from '../db/takingActionService.js'
import { formatCalendarDate, localDateKey } from '../utils/dateUtils.js'

const BTN =
  'min-h-11 rounded-lg px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50'
const BTN_SOFT = `${BTN} bg-leaf-100 text-forest-900 hover:bg-leaf-200`

// 'YYYY-MM-DD' -> { key: 'YYYY-MM', label: 'Aralık 2026' }
function monthBucket(actionDate) {
  const key = actionDate.slice(0, 7)
  const label = formatCalendarDate(`${key}-01`, { month: 'long', year: 'numeric' })
  return { key, label }
}

function groupByMonth(entries) {
  const groups = []
  const byKey = new Map()
  for (const entry of entries) {
    const bucket = monthBucket(entry.actionDate)
    let group = byKey.get(bucket.key)
    if (!group) {
      group = { key: bucket.key, label: bucket.label, items: [] }
      byKey.set(bucket.key, group)
      groups.push(group)
    }
    group.items.push(entry)
  }
  return groups
}

export default function TakingAction({ onNavigate }) {
  const entries = useLiveQuery(() => getTakingActions(), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const goals = useLiveQuery(() => getGoals(), [])

  const [categoryFilter, setCategoryFilter] = useState('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState(null)

  if (entries === undefined || categories === undefined || goals === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const goalById = new Map(goals.map((g) => [g.id, g]))
  const currentMonthPrefix = localDateKey(new Date()).slice(0, 7)
  const thisMonthCount = entries.filter((e) => e.actionDate.startsWith(currentMonthPrefix)).length

  // Yalnızca kayıtlı adımlarda gerçekten kullanılmış kategoriler için hafif filtre göster.
  const usedCategoryIds = new Set(
    entries.map((e) => e.categoryId).filter((id) => id && categoryById.has(id))
  )
  const filterableCategories = categories.filter((c) => usedCategoryIds.has(c.id))
  const effectiveFilter =
    categoryFilter === 'all' || usedCategoryIds.has(categoryFilter) ? categoryFilter : 'all'

  const visible =
    effectiveFilter === 'all'
      ? entries
      : entries.filter((e) => e.categoryId === effectiveFilter)

  const groups = groupByMonth(visible)

  function openCreate() {
    setEditingEntry(null)
    setFormOpen(true)
  }

  function openEdit(entry) {
    setEditingEntry(entry)
    setFormOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    setEditingEntry(null)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleteError(null)
    try {
      await softDeleteTakingAction(deleteTarget.id)
      setDeleteTarget(null)
    } catch (err) {
      if (err instanceof TakingActionError) {
        setDeleteError(err.message)
      } else {
        console.error(err)
        setDeleteError('Kayıt silinirken beklenmeyen bir hata oluştu.')
      }
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">Harekete Geçme</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Ertelediğin ama sonunda ilk adımını attığın anlamlı başlangıçlar.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white transition-colors hover:bg-forest-900"
        >
          + İlk Adım Ekle
        </button>
      </header>

      {/* Özet / dönüm noktası şeridi */}
      {entries.length > 0 && (
        <section
          aria-label="Harekete geçme özeti"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-leaf-200 bg-white px-4 py-3.5"
        >
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <div>
              <p className="text-xs font-medium text-ink-soft">Toplam Atılan Adım</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums text-forest-900">
                {entries.length}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-ink-soft">Bu Ay</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums text-forest-800">
                {thisMonthCount}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-ink-soft">Son Adım</p>
              <p className="mt-0.5 text-sm font-medium text-ink">
                {formatCalendarDate(entries[0].actionDate)}
              </p>
            </div>
          </div>
          <p className="text-xs text-ink-soft">
            Planladıkların değil, gerçekten başlattıkların burada birikir.
          </p>
        </section>
      )}

      {/* Hafif kategori filtresi: yalnızca en az 1 kategorili kayıt varsa görünür */}
      {filterableCategories.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Kategori filtresi">
          <button
            type="button"
            aria-pressed={effectiveFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`min-h-11 rounded-full border px-3.5 text-sm ${
              effectiveFilter === 'all'
                ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                : 'border-leaf-200 text-ink-soft hover:bg-white'
            }`}
          >
            Tümü ({entries.length})
          </button>
          {filterableCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={effectiveFilter === c.id}
              onClick={() => setCategoryFilter(c.id)}
              className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm ${
                effectiveFilter === c.id
                  ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                  : 'border-leaf-200 text-ink-soft hover:bg-white'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
              {c.name}
            </button>
          ))}
        </div>
      )}

      {deleteError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          {deleteError}
        </p>
      )}

      {/* Boş durum veya ters kronolojik zaman akışı */}
      {entries.length === 0 ? (
        <section className="rounded-xl border border-dashed border-leaf-200 bg-white/70 px-5 py-10 text-center">
          <h2 className="text-base font-semibold text-forest-900">
            Henüz kayıtlı bir ilk adım yok
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            Spor salonuna yazılmak, satranca başlamak, yeni bir enstrüman denemek ya da uzun
            süredir düşündüğün bir projeye ilk adımı atmak… Günlük görevlerden ayrı olarak,
            gerçekten başlattığın şeyleri burada biriktirebilirsin.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 min-h-11 rounded-lg bg-forest-800 px-5 text-sm font-medium text-white transition-colors hover:bg-forest-900"
          >
            + İlk Adımını Kaydet
          </button>
        </section>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} className="space-y-3">
              <div className="flex items-center justify-between border-b border-leaf-200 pb-1.5">
                <h2 className="text-sm font-semibold capitalize text-forest-900">{group.label}</h2>
                <span className="text-xs tabular-nums text-ink-soft">
                  {group.items.length} adım
                </span>
              </div>

              <ul className="space-y-3">
                {group.items.map((entry) => {
                  const category = entry.categoryId ? categoryById.get(entry.categoryId) : null
                  const linkedGoal = entry.goalId ? goalById.get(entry.goalId) : null
                  return (
                    <li
                      key={entry.id}
                      className="rounded-xl border border-leaf-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <time
                          dateTime={entry.actionDate}
                          className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900"
                        >
                          {formatCalendarDate(entry.actionDate)}
                        </time>
                        {category && (
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                            style={{
                              backgroundColor: `${category.color}1f`,
                              color: category.color,
                            }}
                          >
                            {category.name}
                          </span>
                        )}
                        {linkedGoal && (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('goals', { goalId: linkedGoal.id })}
                            className="inline-flex items-center rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-100"
                          >
                            Hedef: {linkedGoal.title}
                          </button>
                        )}
                      </div>

                      <h3 className="mt-2 break-words text-base font-semibold text-forest-900">
                        {entry.title}
                      </h3>

                      {entry.note && (
                        <p className="mt-1.5 whitespace-pre-line break-words text-sm text-ink-soft">
                          {entry.note}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-leaf-100 pt-2">
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          className="min-h-11 rounded-lg px-3 text-sm font-medium text-forest-800 transition-colors hover:bg-leaf-100"
                        >
                          Düzenle
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(entry)
                          }}
                          className="min-h-11 rounded-lg px-3 text-sm text-ink-soft transition-colors hover:bg-red-50 hover:text-red-700"
                        >
                          Sil
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ActionEntryModal open={formOpen} onClose={closeForm} entry={editingEntry} />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Adım kaydı silinsin mi?"
      >
        <p className="text-sm text-ink-soft">
          "{deleteTarget?.title}" kaydı Harekete Geçme listenden kaldırılacak.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setDeleteTarget(null)} className={BTN_SOFT}>
            Vazgeç
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            className={`${BTN} bg-red-600 text-white hover:bg-red-700`}
          >
            Sil
          </button>
        </div>
      </Modal>
    </div>
  )
}

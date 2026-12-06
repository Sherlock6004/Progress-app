import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import TaskCard from '../components/tasks/TaskCard.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import {
  MAX_ACTIVE_TASKS,
  TASK_STATUS,
  getActiveTaskCount,
  getCategories,
  getTasksWithSubtasks,
} from '../db/taskService.js'

const TABS = [
  { key: TASK_STATUS.BACKLOG, label: 'Bekleme Havuzu' },
  { key: TASK_STATUS.ARCHIVED, label: 'Tamamlananlar / Arşiv' },
]

export default function Backlog({ onNavigate }) {
  const backlogTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.BACKLOG), [])
  const archivedTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ARCHIVED), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const activeCount = useLiveQuery(() => getActiveTaskCount(), [])

  const [tab, setTab] = useState(TASK_STATUS.BACKLOG)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)

  if (
    backlogTasks === undefined ||
    archivedTasks === undefined ||
    categories === undefined ||
    activeCount === undefined
  ) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const lists = { [TASK_STATUS.BACKLOG]: backlogTasks, [TASK_STATUS.ARCHIVED]: archivedTasks }
  const visible = lists[tab].filter(
    (task) => categoryFilter === 'all' || task.categoryId === categoryFilter
  )
  const slotsFull = activeCount >= MAX_ACTIVE_TASKS
  const goDashboard = onNavigate ? () => onNavigate('dashboard') : undefined

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-forest-900">Bekleyenler ve Arşiv</h1>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-10 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
        >
          + Yeni Görev
        </button>
      </header>

      {slotsFull && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            Aktif slotların hepsi dolu ({activeCount} / {MAX_ACTIVE_TASKS}). Havuzdan görev
            aktifleştirmek için önce Ana Panel'de bir görevi "Beklemeye Al" veya "Arşivle".
          </p>
          {goDashboard && (
            <button
              type="button"
              onClick={goDashboard}
              className="rounded-md bg-amber-100 px-3 py-1.5 text-xs font-medium hover:bg-amber-200"
            >
              Ana Panele git
            </button>
          )}
        </div>
      )}

      {/* Sekmeler */}
      <div role="tablist" className="flex gap-1 rounded-xl bg-leaf-100 p-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`min-h-10 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
              tab === item.key ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
            }`}
          >
            {item.label} ({lists[item.key].length})
          </button>
        ))}
      </div>

      {/* Kategori filtresi */}
      <div className="flex flex-wrap gap-2" aria-label="Kategori filtresi">
        <button
          type="button"
          aria-pressed={categoryFilter === 'all'}
          onClick={() => setCategoryFilter('all')}
          className={`min-h-9 rounded-full border px-3 text-sm ${
            categoryFilter === 'all'
              ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
              : 'border-leaf-200 text-ink-soft hover:bg-white'
          }`}
        >
          Tümü
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={categoryFilter === c.id}
            onClick={() => setCategoryFilter(c.id)}
            className={`flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm ${
              categoryFilter === c.id
                ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                : 'border-leaf-200 text-ink-soft hover:bg-white'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
            {c.name}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-leaf-200 bg-white/60 px-4 py-10 text-center text-sm text-ink-soft">
          {tab === TASK_STATUS.BACKLOG
            ? 'Bekleme havuzunda görev yok.'
            : 'Arşivde görev yok.'}
          {categoryFilter !== 'all' && ' (Seçili kategori için)'}
        </p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {visible.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              category={categoryById.get(task.categoryId)}
              onGoDashboard={goDashboard}
            />
          ))}
        </div>
      )}

      <NewTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultStatus={TASK_STATUS.BACKLOG}
      />
    </div>
  )
}

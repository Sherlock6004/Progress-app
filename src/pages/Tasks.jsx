import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import TaskCard from '../components/tasks/TaskCard.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import { getGoals, getProjects } from '../db/goalService.js'
import {
  MAX_ACTIVE_TASKS,
  TASK_STATUS,
  getCategories,
  getTasksWithSubtasks,
} from '../db/taskService.js'

const TABS = [
  { key: TASK_STATUS.ACTIVE, label: 'Odak (Aktif)' },
  { key: TASK_STATUS.BACKLOG, label: 'Bekleme Havuzu' },
  { key: TASK_STATUS.ARCHIVED, label: 'Tamamlananlar / Arşiv' },
]

export default function Tasks({ onNavigate }) {
  const activeTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ACTIVE), [])
  const backlogTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.BACKLOG), [])
  const archivedTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ARCHIVED), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const goals = useLiveQuery(() => getGoals(), [])
  const projects = useLiveQuery(() => getProjects(), [])

  const [tab, setTab] = useState(TASK_STATUS.ACTIVE)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalDefaultStatus, setModalDefaultStatus] = useState(TASK_STATUS.ACTIVE)

  if (
    activeTasks === undefined ||
    backlogTasks === undefined ||
    archivedTasks === undefined ||
    categories === undefined ||
    goals === undefined ||
    projects === undefined
  ) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const goalById = new Map(goals.map((g) => [g.id, g]))
  const projectById = new Map(projects.map((p) => [p.id, p]))
  const effectiveCategoryFilter =
    categoryFilter === 'all' || categoryById.has(categoryFilter) ? categoryFilter : 'all'

  const hasFreeSlot = activeTasks.length < MAX_ACTIVE_TASKS
  const slotsFull = !hasFreeSlot
  const lists = {
    [TASK_STATUS.ACTIVE]: activeTasks,
    [TASK_STATUS.BACKLOG]: backlogTasks,
    [TASK_STATUS.ARCHIVED]: archivedTasks,
  }
  const visible = lists[tab].filter(
    (task) => effectiveCategoryFilter === 'all' || task.categoryId === effectiveCategoryFilter
  )

  function openNewTask(defaultStatus) {
    setModalDefaultStatus(defaultStatus)
    setModalOpen(true)
  }

  const openGoal = (goalId) => onNavigate?.('goals', { goalId })

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">
            Görevler ({activeTasks.length} / {MAX_ACTIVE_TASKS} Aktif Slot)
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            Aynı anda en fazla {MAX_ACTIVE_TASKS} göreve odaklan; diğerlerini bekleme havuzunda sıraya koy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1.5"
            role="img"
            aria-label={`${activeTasks.length} / ${MAX_ACTIVE_TASKS} slot dolu`}
          >
            {Array.from({ length: MAX_ACTIVE_TASKS }, (_, index) => (
              <span
                key={index}
                className={`h-3 w-8 rounded-full ${
                  index < activeTasks.length ? 'bg-forest-700' : 'bg-leaf-200'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => openNewTask(hasFreeSlot ? TASK_STATUS.ACTIVE : TASK_STATUS.BACKLOG)}
            className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
          >
            + Yeni Görev
          </button>
        </div>
      </header>

      {slotsFull && tab !== TASK_STATUS.ACTIVE && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            Aktif slotların hepsi dolu ({activeTasks.length} / {MAX_ACTIVE_TASKS}). Yeni bir görevi
            aktifleştirmek için önce Odak sekmesindeki bir görevi "Beklemeye Al" veya "Arşivle".
          </p>
          <button
            type="button"
            onClick={() => setTab(TASK_STATUS.ACTIVE)}
            className="min-h-11 rounded-md bg-amber-100 px-3.5 py-2 text-xs font-medium hover:bg-amber-200"
          >
            Aktif görevlere git
          </button>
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
            className={`min-h-11 flex-1 rounded-lg px-2.5 text-xs font-medium transition-colors sm:text-sm ${
              tab === item.key ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
            }`}
          >
            {item.label} ({lists[item.key].length})
          </button>
        ))}
      </div>

      {/* Kategori filtresi (Havuz ve Arşivde) */}
      {tab !== TASK_STATUS.ACTIVE && (
        <div className="flex flex-wrap gap-2" aria-label="Kategori filtresi">
          <button
            type="button"
            aria-pressed={effectiveCategoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`min-h-11 rounded-full border px-3.5 text-sm ${
              effectiveCategoryFilter === 'all'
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
              aria-pressed={effectiveCategoryFilter === c.id}
              onClick={() => setCategoryFilter(c.id)}
              className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm ${
                effectiveCategoryFilter === c.id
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

      {tab === TASK_STATUS.ACTIVE ? (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {activeTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              category={categoryById.get(task.categoryId)}
              goal={task.goalId ? goalById.get(task.goalId) : null}
              project={task.projectId ? projectById.get(task.projectId) : null}
              defaultExpanded
              onOpenGoal={openGoal}
            />
          ))}
          {hasFreeSlot && (
            <button
              type="button"
              onClick={() => openNewTask(TASK_STATUS.ACTIVE)}
              className="flex min-h-36 w-full items-center justify-center rounded-xl border-2 border-dashed border-leaf-200 bg-white/60 px-4 text-sm font-medium text-forest-800 transition-colors hover:border-forest-700 hover:bg-leaf-100"
            >
              + Yeni Odak Görevi Ekle
            </button>
          )}
        </div>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-leaf-200 bg-white/60 px-4 py-10 text-center text-sm text-ink-soft">
          {tab === TASK_STATUS.BACKLOG ? 'Bekleme havuzunda görev yok.' : 'Arşivde görev yok.'}
          {effectiveCategoryFilter !== 'all' && ' (Seçili kategori için)'}
        </p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {visible.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              category={categoryById.get(task.categoryId)}
              goal={task.goalId ? goalById.get(task.goalId) : null}
              project={task.projectId ? projectById.get(task.projectId) : null}
              onGoDashboard={() => setTab(TASK_STATUS.ACTIVE)}
              onOpenGoal={openGoal}
            />
          ))}
        </div>
      )}

      <NewTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultStatus={modalDefaultStatus}
      />
    </div>
  )
}

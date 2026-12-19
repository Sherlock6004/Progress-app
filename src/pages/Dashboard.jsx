import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import TaskCard from '../components/tasks/TaskCard.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import {
  MAX_ACTIVE_TASKS,
  TASK_STATUS,
  getCategories,
  getTasksWithSubtasks,
} from '../db/taskService.js'

export default function Dashboard() {
  // İki sorgu da "canlı": veritabanında ilgili tablo değişince sayfa kendiliğinden yenilenir.
  const tasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ACTIVE), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const [modalOpen, setModalOpen] = useState(false)

  if (tasks === undefined || categories === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const hasFreeSlot = tasks.length < MAX_ACTIVE_TASKS

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">
            Aktif Odak Alanı ({tasks.length} / {MAX_ACTIVE_TASKS} Slot)
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            Aynı anda en fazla {MAX_ACTIVE_TASKS} göreve odaklan. Yenisi için bir slot boşaltman gerekir.
          </p>
        </div>
        <div
          className="flex items-center gap-1.5"
          role="img"
          aria-label={`${tasks.length} / ${MAX_ACTIVE_TASKS} slot dolu`}
        >
          {Array.from({ length: MAX_ACTIVE_TASKS }, (_, index) => (
            <span
              key={index}
              className={`h-3 w-8 rounded-full ${index < tasks.length ? 'bg-forest-700' : 'bg-leaf-200'}`}
            />
          ))}
        </div>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            category={categoryById.get(task.categoryId)}
            defaultExpanded
          />
        ))}

        {hasFreeSlot && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex min-h-36 w-full items-center justify-center rounded-xl border-2 border-dashed border-leaf-200 bg-white/60 px-4 text-sm font-medium text-forest-800 transition-colors hover:border-forest-700 hover:bg-leaf-100"
          >
            + Yeni Odak Görevi Ekle
          </button>
        )}
      </div>

      <NewTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultStatus={TASK_STATUS.ACTIVE}
      />
    </div>
  )
}

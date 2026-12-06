import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import TaskCard from '../components/tasks/TaskCard.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import ProgressBar from '../components/common/ProgressBar.jsx'
import {
  MAX_ACTIVE_TASKS,
  TASK_STATUS,
  getActiveTaskCount,
  getCategories,
  getCourses,
} from '../db/taskService.js'

const FILTERS = [
  { key: 'all', label: 'Tümü' },
  { key: TASK_STATUS.ACTIVE, label: 'Odaktakiler (Aktif)' },
  { key: TASK_STATUS.BACKLOG, label: 'Dönem Havuzu (Backlog)' },
  { key: TASK_STATUS.ARCHIVED, label: 'Tamamlananlar (Arşiv)' },
]

const EMPTY_TEXT = {
  all: 'Henüz ders eklemedin. "+ Yeni Ders Ekle" ile ilk dersini oluştur.',
  [TASK_STATUS.ACTIVE]: 'Odakta ders yok. Dönem havuzundan bir dersi aktifleştirebilirsin.',
  [TASK_STATUS.BACKLOG]: 'Dönem havuzunda ders yok.',
  [TASK_STATUS.ARCHIVED]: 'Arşivde ders yok.',
}

function SummaryCard({ label, value, hint, children }) {
  return (
    <div className="rounded-xl border border-leaf-200 bg-white p-4">
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-forest-900">{value}</p>
      {children}
      <p className="mt-1.5 text-xs text-ink-soft">{hint}</p>
    </div>
  )
}

export default function University({ onNavigate }) {
  // Dersler tasks tablosunda type === 'course' olarak durur; ayrı bir tablo yok.
  const courses = useLiveQuery(() => getCourses(), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const activeCount = useLiveQuery(() => getActiveTaskCount(), [])

  const [filter, setFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)

  if (courses === undefined || categories === undefined || activeCount === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const byStatus = (status) => courses.filter((c) => c.status === status)

  const counts = {
    all: courses.length,
    [TASK_STATUS.ACTIVE]: byStatus(TASK_STATUS.ACTIVE).length,
    [TASK_STATUS.BACKLOG]: byStatus(TASK_STATUS.BACKLOG).length,
    [TASK_STATUS.ARCHIVED]: byStatus(TASK_STATUS.ARCHIVED).length,
  }

  // Ortalama: arşivdekiler hariç, yani devam eden (aktif + havuz) derslerin ortalaması.
  const ongoing = courses.filter((c) => c.status !== TASK_STATUS.ARCHIVED)
  const average = ongoing.length
    ? Math.round(ongoing.reduce((sum, c) => sum + c.progress, 0) / ongoing.length)
    : 0

  const visible = filter === 'all' ? courses : courses.filter((c) => c.status === filter)
  const slotsFull = activeCount >= MAX_ACTIVE_TASKS
  const goDashboard = onNavigate ? () => onNavigate('dashboard') : undefined

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">Üniversite</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Derslerini konulara böl, öğrendikçe ilerlemeni işaretle.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-10 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
        >
          + Yeni Ders Ekle
        </button>
      </header>

      {/* Akademik özet */}
      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Kayıtlı Ders"
          value={counts.all}
          hint={`${counts[TASK_STATUS.ACTIVE]} aktif · ${counts[TASK_STATUS.BACKLOG]} havuzda · ${counts[TASK_STATUS.ARCHIVED]} arşivde`}
        />
        <SummaryCard
          label="Ortalama Ders İlerlemesi"
          value={ongoing.length ? `%${average}` : '—'}
          hint="Aktif ve havuzdaki derslerin ortalaması"
        >
          <div className="mt-2">
            <ProgressBar value={average} size="sm" label="Ortalama ders ilerlemesi" />
          </div>
        </SummaryCard>
        <SummaryCard
          label="Odaktaki Ders"
          value={counts[TASK_STATUS.ACTIVE]}
          hint={`Tüm aktif slotlar: ${activeCount} / ${MAX_ACTIVE_TASKS}`}
        />
      </div>

      {slotsFull && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            Aktif slotların hepsi dolu ({activeCount} / {MAX_ACTIVE_TASKS}). Bir dersi aktifleştirmek
            için önce aktif görev veya derslerden birini "Beklemeye Al" ya da "Arşivle".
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

      {/* Durum filtresi */}
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-leaf-100 p-1 sm:grid-cols-4">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            onClick={() => setFilter(item.key)}
            className={`min-h-10 rounded-lg px-2 text-xs font-medium transition-colors sm:text-sm ${
              filter === item.key ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
            }`}
          >
            {item.label} ({counts[item.key]})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-leaf-200 bg-white/60 px-4 py-10 text-center text-sm text-ink-soft">
          {EMPTY_TEXT[filter]}
        </p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {visible.map((course) => (
            <TaskCard
              key={course.id}
              task={course}
              category={categoryById.get(course.categoryId)}
              onGoDashboard={goDashboard}
            />
          ))}
        </div>
      )}

      <NewTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultStatus={TASK_STATUS.BACKLOG}
        defaultType="course"
        lockCourseMode
      />
    </div>
  )
}

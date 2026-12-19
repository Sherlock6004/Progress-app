import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Archive,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  MinusCircle,
  Target,
} from 'lucide-react'
import Modal from '../components/common/Modal.jsx'
import HabitModal from '../components/habits/HabitModal.jsx'
import { getGoals } from '../db/goalService.js'
import {
  HABIT_FREQUENCY,
  HABIT_LOG_STATUS,
  deleteHabit,
  getHabitsWithStats,
  setHabitLog,
  updateHabit,
} from '../db/habitService.js'
import { monthGridCells, todayKey } from '../utils/dateUtils.js'

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt']
const HEADER_DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']

function scheduleLabel(habit) {
  if (habit.frequencyType === HABIT_FREQUENCY.DAILY) return 'Her gün'
  if (habit.frequencyType === HABIT_FREQUENCY.WEEKLY) return `Haftada ${habit.targetPerWeek} gün`
  return (habit.targetDaysOfWeek ?? []).map((d) => DAY_NAMES[d]).join(', ')
}

export default function Habits({ onNavigate }) {
  const today = todayKey()
  const habits = useLiveQuery(() => getHabitsWithStats(today, { includeArchived: true }), [today])
  const goals = useLiveQuery(() => getGoals(), [])

  const [showArchived, setShowArchived] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingHabit, setEditingHabit] = useState(null)
  const [expandedId, setExpandedId] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  if (habits === undefined || goals === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const goalById = new Map(goals.map((g) => [g.id, g]))
  const activeHabits = habits.filter((h) => !h.archived)
  const archivedHabits = habits.filter((h) => h.archived)
  const visible = showArchived ? archivedHabits : activeHabits

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    await deleteHabit(deleteTarget.id)
    setDeleteTarget(null)
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">Alışkanlıklar</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Suçluluk duymadan sürdürülebilir ritim kur: dinlenme günleri serini bozmaz.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingHabit(null)
            setModalOpen(true)
          }}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
        >
          + Yeni Alışkanlık
        </button>
      </header>

      <div role="tablist" className="flex gap-1 rounded-xl bg-leaf-100 p-1">
        <button
          type="button"
          role="tab"
          aria-selected={!showArchived}
          onClick={() => setShowArchived(false)}
          className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
            !showArchived ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
          }`}
        >
          Aktif ({activeHabits.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={showArchived}
          onClick={() => setShowArchived(true)}
          className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
            showArchived ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
          }`}
        >
          Arşiv ({archivedHabits.length})
        </button>
      </div>

      {visible.length === 0 ? (
        <section className="rounded-xl border border-dashed border-leaf-200 bg-white/70 px-5 py-10 text-center">
          <h2 className="text-base font-semibold text-forest-900">
            {showArchived ? 'Arşivde alışkanlık yok' : 'Henüz aktif alışkanlık yok'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-soft">
            Günlük, haftalık veya belirli günlere göre küçük ve sürdürülebilir bir alışkanlık ekleyerek başla.
          </p>
          {!showArchived && (
            <button
              type="button"
              onClick={() => {
                setEditingHabit(null)
                setModalOpen(true)
              }}
              className="mt-4 min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
            >
              + İlk Alışkanlığını Ekle
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {visible.map((habit) => {
            const doneToday = habit.todayLog?.status === HABIT_LOG_STATUS.COMPLETED
            const skippedToday = habit.todayLog?.status === HABIT_LOG_STATUS.SKIPPED
            const linkedGoal = habit.goalId ? goalById.get(habit.goalId) : null
            const isExpanded = expandedId === habit.id
            const { stats } = habit

            return (
              <article
                key={habit.id}
                className="rounded-xl border border-leaf-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900">
                        {scheduleLabel(habit)}
                      </span>
                      {habit.category && (
                        <span className="rounded-full border border-leaf-200 px-2.5 py-0.5 text-xs text-ink-soft">
                          {habit.category}
                        </span>
                      )}
                      {linkedGoal && (
                        <button
                          type="button"
                          onClick={() => onNavigate?.('goals', { goalId: linkedGoal.id })}
                          className="inline-flex items-center gap-1 rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-100"
                        >
                          <Target className="h-3 w-3" />
                          {linkedGoal.title}
                        </button>
                      )}
                    </div>
                    <h2 className="mt-1.5 break-words text-base font-semibold text-forest-900">
                      {habit.title}
                    </h2>
                    {habit.description && (
                      <p className="mt-0.5 text-xs text-ink-soft">{habit.description}</p>
                    )}
                  </div>

                  {!habit.archived && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHabitLog(habit.id, today, HABIT_LOG_STATUS.COMPLETED)}
                        aria-pressed={doneToday}
                        className={`flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                          doneToday
                            ? 'bg-forest-800 text-white'
                            : 'border border-leaf-200 bg-paper text-forest-900 hover:bg-leaf-100'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                        Bugün Yapıldı
                      </button>
                      <button
                        type="button"
                        onClick={() => setHabitLog(habit.id, today, HABIT_LOG_STATUS.SKIPPED)}
                        aria-pressed={skippedToday}
                        title="Dinlenme / izin günü (tutarlılığı düşürmez, seriyi kırmaz)"
                        className={`flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs font-medium transition-colors ${
                          skippedToday
                            ? 'bg-mist text-forest-900 ring-1 ring-sky-500'
                            : 'border border-leaf-200 bg-white text-ink-soft hover:bg-paper'
                        }`}
                      >
                        <MinusCircle className="h-4 w-4" />
                        İzin
                      </button>
                    </div>
                  )}
                </div>

                {/* Tutarlılık ve Seri Göstergeleri */}
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-paper p-3 sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] font-medium text-ink-soft">30 Gün Tutarlılık</p>
                    <p className="text-lg font-semibold tabular-nums text-forest-900">
                      {stats.rate30d !== null ? `%${stats.rate30d}` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-ink-soft">Genel Tutarlılık</p>
                    <p className="text-lg font-semibold tabular-nums text-forest-800">
                      {stats.rateOverall !== null ? `%${stats.rateOverall}` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-ink-soft">Güncel Seri</p>
                    <p className="text-lg font-semibold tabular-nums text-ink">
                      {stats.currentStreak} {stats.unit === 'week' ? 'hafta' : 'gün'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-ink-soft">
                      {stats.unit === 'week' ? 'Bu Hafta / En İyi' : 'En İyi Seri'}
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-ink">
                      {stats.unit === 'week'
                        ? `${stats.thisWeekCompleted}/${stats.targetPerWeek} · ${stats.bestStreak}h`
                        : `${stats.bestStreak} gün`}
                    </p>
                  </div>
                </div>

                {/* Takvim Geçmişi Aç/Kapa + Aksiyonlar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-leaf-100 pt-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : habit.id)}
                    aria-expanded={isExpanded}
                    className="flex min-h-11 items-center gap-1.5 rounded-lg bg-leaf-100 px-3 text-xs font-medium text-forest-900 hover:bg-leaf-200"
                  >
                    <CalendarDays className="h-4 w-4" />
                    {isExpanded ? 'Takvimi Gizle' : 'Takvim Geçmişi'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHabit(habit)
                        setModalOpen(true)
                      }}
                      className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
                    >
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => updateHabit(habit.id, { archived: !habit.archived })}
                      className="flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-paper"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {habit.archived ? 'Geri Al' : 'Arşivle'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(habit)}
                      className="min-h-11 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-red-50 hover:text-red-700"
                    >
                      Sil
                    </button>
                  </div>
                </div>

                {isExpanded && <HabitCalendar habit={habit} today={today} />}
              </article>
            )
          })}
        </div>
      )}

      <HabitModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        habit={editingHabit}
        goals={goals}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Alışkanlık silinsin mi?"
      >
        <p className="text-sm text-ink-soft">
          "{deleteTarget?.title}" alışkanlığı ve ona ait tüm geçmiş gün kayıtları kalıcı olarak silinecek.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
          >
            Sil
          </button>
        </div>
      </Modal>
    </div>
  )
}

function HabitCalendar({ habit, today }) {
  const now = new Date()
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() })
  const logByDate = new Map((habit.logs ?? []).map((l) => [l.date, l]))
  const cells = monthGridCells(view.year, view.month)
  const label = new Date(view.year, view.month, 1).toLocaleDateString('tr-TR', {
    month: 'long',
    year: 'numeric',
  })

  function shiftMonth(delta) {
    setView((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  async function cycleDay(dateKey) {
    if (dateKey > today) return
    const existing = logByDate.get(dateKey)
    if (!existing) {
      await setHabitLog(habit.id, dateKey, HABIT_LOG_STATUS.COMPLETED)
    } else if (existing.status === HABIT_LOG_STATUS.COMPLETED) {
      await setHabitLog(habit.id, dateKey, HABIT_LOG_STATUS.SKIPPED)
    } else {
      await setHabitLog(habit.id, dateKey, null)
    }
  }

  return (
    <div className="rounded-lg border border-leaf-100 bg-paper/70 p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Önceki ay"
          className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-leaf-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center">
          <p className="text-xs font-semibold capitalize text-forest-900">{label}</p>
          <p className="text-[11px] text-ink-soft">
            Dokunarak değiştir: Yapıldı → İzin → Boş
          </p>
        </div>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Sonraki ay"
          className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-leaf-100"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-soft">
        {HEADER_DAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map(({ dateKey, inMonth }) => {
          const log = logByDate.get(dateKey)
          const isFuture = dateKey > today
          const isDone = log?.status === HABIT_LOG_STATUS.COMPLETED
          const isSkip = log?.status === HABIT_LOG_STATUS.SKIPPED
          return (
            <button
              key={dateKey}
              type="button"
              disabled={isFuture}
              onClick={() => cycleDay(dateKey)}
              className={`min-h-10 rounded-md text-xs font-medium transition-colors disabled:opacity-35 ${
                isDone
                  ? 'bg-forest-700 text-white'
                  : isSkip
                    ? 'bg-mist text-forest-900 ring-1 ring-sky-500'
                    : inMonth
                      ? 'bg-white text-ink hover:bg-leaf-100'
                      : 'bg-transparent text-ink-soft/40'
              } ${dateKey === today ? 'ring-2 ring-forest-900' : ''}`}
            >
              {Number(dateKey.slice(8))}
            </button>
          )
        })}
      </div>
    </div>
  )
}

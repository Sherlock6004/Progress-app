import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowRight,
  CalendarClock,
  Check,
  FilePlus2,
  MinusCircle,
  Pin,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react'
import ProgressBar from '../components/common/ProgressBar.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import NoteModal from '../components/notes/NoteModal.jsx'
import ActionEntryModal from '../components/actions/ActionEntryModal.jsx'
import { GOAL_HORIZON_LABELS as HORIZON_LABELS } from '../db/goalService.js'
import { addDailyPriority, toggleDailyPriority } from '../db/dailyPlanService.js'
import { HABIT_LOG_STATUS, setHabitLog } from '../db/habitService.js'
import { MAX_ACTIVE_TASKS, TASK_STATUS } from '../db/taskService.js'
import { getDashboardSnapshot } from '../services/dashboardService.js'
import { formatCalendarDate, todayKey } from '../utils/dateUtils.js'

function formatDaysLeft(days) {
  if (days === 0) return 'Bugün'
  if (days === 1) return 'Yarın'
  if (days > 1) return `${days} gün`
  return `${Math.abs(days)} gün gecikti`
}

export default function Dashboard({ onNavigate }) {
  const today = todayKey()
  const snap = useLiveQuery(() => getDashboardSnapshot(today), [today])

  const [quickPriority, setQuickPriority] = useState('')
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [newNoteOpen, setNewNoteOpen] = useState(false)
  const [newActionOpen, setNewActionOpen] = useState(false)

  if (snap === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const priorities = snap.todayPlan?.priorities ?? []
  const hasFreeSlot = snap.activeTasks.length < MAX_ACTIVE_TASKS

  async function handleQuickAddPriority(event) {
    event.preventDefault()
    const text = quickPriority.trim()
    if (!text) return
    await addDailyPriority(today, { text })
    setQuickPriority('')
  }

  return (
    <div className="space-y-6">
      {/* Üst Başlık ve Hızlı Yakalama Çubuğu */}
      <header className="rounded-xl border border-leaf-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-ink-soft">
              {formatCalendarDate(today, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold text-forest-900">Komuta Merkezi</h1>
            <p className="mt-1 text-xs text-ink-soft">
              {snap.todayScore !== null
                ? `Bugünkü ritim: %${snap.todayScore} (${snap.todayDoneItems}/${snap.todayTotalItems} öncelik ve alışkanlık)`
                : 'Bugün için öncelik veya alışkanlık belirleyerek güne net bir başlangıç yap.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setNewNoteOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-lg bg-leaf-100 px-3.5 text-xs font-medium text-forest-900 hover:bg-leaf-200 sm:text-sm"
            >
              <FilePlus2 className="h-4 w-4" />
              Not / Fikir
            </button>
            <button
              type="button"
              onClick={() => setNewActionOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-lg bg-leaf-100 px-3.5 text-xs font-medium text-forest-900 hover:bg-leaf-200 sm:text-sm"
            >
              <Sparkles className="h-4 w-4" />
              İlk Adım
            </button>
            <button
              type="button"
              onClick={() => setNewTaskOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-lg bg-forest-800 px-3.5 text-xs font-medium text-white hover:bg-forest-900 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              Yeni Görev
            </button>
          </div>
        </div>

        {snap.todayScore !== null && (
          <div className="mt-3">
            <ProgressBar value={snap.todayScore} size="sm" label="Bugünkü günlük ilerleme" />
          </div>
        )}
      </header>

      {/* BÖLÜM 1: BİRİNCİL ODAK (Öncelikler, Aktif Görevler, Bugünün Alışkanlıkları) */}
      <section aria-label="Bugünün odağı" className="grid gap-4 lg:grid-cols-3">
        {/* Bugünün Öncelikleri */}
        <div className="flex flex-col rounded-xl border border-leaf-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-forest-900">Bugünün Öncelikleri</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('daily', { date: today })}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Günlük
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {priorities.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-5 text-center text-xs text-ink-soft">
              Bugün için öncelik ekle.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {priorities.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => toggleDailyPriority(today, p.id)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg bg-paper/70 px-2.5 py-1.5 text-left hover:bg-leaf-100/60"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        p.completed
                          ? 'border-forest-800 bg-forest-800 text-white'
                          : 'border-forest-700 bg-white'
                      }`}
                    >
                      {p.completed && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span
                      className={`min-w-0 flex-1 break-words text-sm ${
                        p.completed ? 'text-ink-soft line-through' : 'text-ink'
                      }`}
                    >
                      {p.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleQuickAddPriority} className="mt-auto flex gap-1.5 pt-3">
            <input
              type="text"
              value={quickPriority}
              maxLength={160}
              onChange={(e) => setQuickPriority(e.target.value)}
              placeholder="Hızlı öncelik ekle…"
              aria-label="Hızlı öncelik ekle"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-leaf-200 px-3 text-xs focus:border-forest-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickPriority.trim()}
              className="min-h-11 rounded-lg bg-leaf-100 px-3 text-xs font-medium text-forest-900 hover:bg-leaf-200 disabled:opacity-50"
            >
              Ekle
            </button>
          </form>
        </div>

        {/* Aktif Görevler (Max 3 Slot) */}
        <div className="flex flex-col rounded-xl border border-leaf-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-forest-900">
                Aktif Görevler ({snap.activeTasks.length}/{MAX_ACTIVE_TASKS})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('tasks')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Görevler
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {snap.activeTasks.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-5 text-center text-xs text-ink-soft">
              Aktif odak görevi yok. En fazla {MAX_ACTIVE_TASKS} odak görevi ekleyebilirsin.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {snap.activeTasks.map((task) => {
                const cat = snap.categoryById.get(task.categoryId)
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('tasks')}
                      className="w-full rounded-lg border border-leaf-100 bg-paper/70 p-2.5 text-left hover:bg-leaf-100/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-forest-900">
                          {task.title}
                        </span>
                        <span
                          className="shrink-0 text-xs font-semibold tabular-nums"
                          style={{ color: cat?.color ?? '#2d6a4f' }}
                        >
                          %{task.progress}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <ProgressBar
                          value={task.progress}
                          color={cat?.color}
                          size="sm"
                          label={task.title}
                        />
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {hasFreeSlot && (
            <button
              type="button"
              onClick={() => setNewTaskOpen(true)}
              className="mt-3 min-h-11 w-full rounded-lg border border-dashed border-leaf-200 bg-paper/50 text-xs font-medium text-forest-800 hover:border-forest-700 hover:bg-leaf-100"
            >
              + Odak Görevi Ekle
            </button>
          )}
        </div>

        {/* Bugünün Alışkanlıkları */}
        <div className="flex flex-col rounded-xl border border-leaf-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-forest-900">Bugünün Alışkanlıkları</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('habits')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Tümü
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {snap.todayHabits.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-5 text-center text-xs text-ink-soft">
              Bugün için planlı alışkanlık yok.
            </p>
          ) : (
            <ul className="space-y-2">
              {snap.todayHabits.map((h) => {
                const done = h.todayLog?.status === HABIT_LOG_STATUS.COMPLETED
                const skipped = h.todayLog?.status === HABIT_LOG_STATUS.SKIPPED
                return (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-paper/70 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{h.title}</p>
                      <p className="text-[11px] text-ink-soft">
                        30g: {h.stats.rate30d !== null ? `%${h.stats.rate30d}` : '—'}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setHabitLog(h.id, today, HABIT_LOG_STATUS.COMPLETED)}
                        aria-label={`${h.title} yapıldı`}
                        aria-pressed={done}
                        className={`flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
                          done
                            ? 'bg-forest-800 text-white'
                            : 'border border-leaf-200 bg-white text-forest-900 hover:bg-leaf-100'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHabitLog(h.id, today, HABIT_LOG_STATUS.SKIPPED)}
                        aria-label={`${h.title} izin günü`}
                        aria-pressed={skipped}
                        className={`flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
                          skipped
                            ? 'bg-mist text-forest-900 ring-1 ring-sky-500'
                            : 'border border-leaf-200 bg-white text-ink-soft hover:bg-paper'
                        }`}
                      >
                        <MinusCircle className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* BÖLÜM 2: STRATEJİK İLERLEME (Aktif Hedefler & Yaklaşan Tarihler) */}
      <section aria-label="Stratejik ilerleme" className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-forest-800" />
              <h2 className="text-base font-semibold text-forest-900">Aktif Hedefler</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('goals')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Hedefler
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {snap.activeGoals.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-6 text-center text-xs text-ink-soft">
              Henüz aktif hedef yok. Vizyonunu netleştirmek için ilk hedefini oluştur.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {snap.activeGoals.slice(0, 4).map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('goals', { goalId: g.id })}
                    className="w-full rounded-lg bg-paper/70 p-3 text-left hover:bg-leaf-100/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-forest-900">
                        {g.title}
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-forest-800">
                        {g.progress !== null ? `%${g.progress}` : '—'}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressBar value={g.progress ?? 0} size="sm" label={g.title} />
                    </div>
                    <p className="mt-1 text-[11px] text-ink-soft">
                      {HORIZON_LABELS[g.horizon]}
                      {g.targetDate
                        ? ` · ${formatCalendarDate(g.targetDate, { day: 'numeric', month: 'short' })}`
                        : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-forest-800" />
            <h2 className="text-base font-semibold text-forest-900">Yaklaşan Tarihler</h2>
          </div>

          {snap.upcomingDeadlines.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-6 text-center text-xs text-ink-soft">
              Önümüzdeki 30 gün içinde tanımlı hedef veya kilometre taşı tarihi yok.
            </p>
          ) : (
            <ul className="divide-y divide-leaf-100">
              {snap.upcomingDeadlines.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate?.('goals', { goalId: item.entityId })
                    }
                    className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left hover:bg-paper/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                      <p className="text-[11px] text-ink-soft">
                        {item.kind === 'goal'
                          ? 'Hedef'
                          : item.kind === 'milestone'
                            ? `Kilometre Taşı · ${item.subtitle}`
                            : `Proje${item.subtitle ? ` · ${item.subtitle}` : ''}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                        item.daysLeft < 0
                          ? 'bg-red-50 text-red-700'
                          : item.daysLeft <= 3
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-leaf-100 text-forest-900'
                      }`}
                    >
                      {formatDaysLeft(item.daysLeft)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* BÖLÜM 3: İVME VE BAĞLAM (Haftalık Özet, Son Notlar, Son Harekete Geçme) */}
      <section aria-label="İvme ve bağlam" className="grid gap-4 lg:grid-cols-3">
        {/* Haftalık Özet */}
        <div className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-forest-900">Son 7 Gün Özeti</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('analytics')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              İstatistik
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-paper p-2.5">
              <p className="text-xl font-semibold tabular-nums text-forest-900">
                {snap.weekly.habitCompletions}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-soft">Alışkanlık</p>
            </div>
            <div className="rounded-lg bg-paper p-2.5">
              <p className="text-xl font-semibold tabular-nums text-forest-900">
                {snap.weekly.prioritiesDone}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-soft">Öncelik</p>
            </div>
            <div className="rounded-lg bg-paper p-2.5">
              <p className="text-xl font-semibold tabular-nums text-forest-900">
                {snap.weekly.tasksCompleted}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-soft">Biten Görev</p>
            </div>
          </div>
        </div>

        {/* Son Notlar ve Fikirler */}
        <div className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-forest-900">Son Notlar & Fikirler</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('notes')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Notlar
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {snap.recentNotes.length === 0 ? (
            <p className="text-xs text-ink-soft">Henüz not yok.</p>
          ) : (
            <ul className="space-y-1.5">
              {snap.recentNotes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('notes')}
                    className="flex w-full items-center gap-2 rounded-lg bg-paper/70 px-3 py-2 text-left text-xs hover:bg-leaf-100/70"
                  >
                    {n.pinned && <Pin className="h-3 w-3 shrink-0 text-forest-800" />}
                    <span className="truncate font-medium text-ink">{n.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Son Harekete Geçme Kayıtları */}
        <div className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-forest-900">Harekete Geçme</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('actions')}
              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-forest-800 hover:bg-leaf-100"
            >
              Adımlar
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {snap.recentActions.length === 0 ? (
            <p className="text-xs text-ink-soft">Ertelediğin bir şeye ilk adımı attığında buraya ekle.</p>
          ) : (
            <ul className="space-y-1.5">
              {snap.recentActions.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('actions')}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-paper/70 px-3 py-2 text-left text-xs hover:bg-leaf-100/70"
                  >
                    <span className="truncate font-medium text-ink">{a.title}</span>
                    <span className="shrink-0 text-[11px] text-ink-soft">
                      {formatCalendarDate(a.actionDate, { day: 'numeric', month: 'short' })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <NewTaskModal
        open={newTaskOpen}
        onClose={() => setNewTaskOpen(false)}
        defaultStatus={hasFreeSlot ? TASK_STATUS.ACTIVE : TASK_STATUS.BACKLOG}
      />
      <NoteModal open={newNoteOpen} onClose={() => setNewNoteOpen(false)} />
      <ActionEntryModal open={newActionOpen} onClose={() => setNewActionOpen(false)} />
    </div>
  )
}

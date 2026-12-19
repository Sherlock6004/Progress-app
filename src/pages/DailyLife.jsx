import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Link2,
  MinusCircle,
  Plus,
  Trash2,
} from 'lucide-react'
import ProgressBar from '../components/common/ProgressBar.jsx'
import {
  DailyPlanError,
  RECOMMENDED_MAX_PRIORITIES,
  addDailyPriority,
  getDailyPlan,
  getRecordedDatesInMonth,
  promoteDailyNoteToNotes,
  removeDailyPriority,
  saveDailyPlanFields,
  toggleDailyPriority,
} from '../db/dailyPlanService.js'
import { getGoals } from '../db/goalService.js'
import {
  HABIT_LOG_STATUS,
  getHabitLogsForDate,
  getHabits,
  isHabitScheduledOnDate,
  setHabitLog,
} from '../db/habitService.js'
import { getNotes } from '../db/noteService.js'
import { TASK_STATUS, getCategories, getTasksWithSubtasks } from '../db/taskService.js'
import {
  formatCalendarDate,
  monthGridCells,
  parseCalendarDate,
  shiftDateKey,
  todayKey,
} from '../utils/dateUtils.js'

const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']

export default function DailyLife({ initialDate = null, onNavigate }) {
  const today = todayKey()
  const [selectedDate, setSelectedDate] = useState(() => initialDate || today)
  const [calendarOpen, setCalendarOpen] = useState(false)

  const selectedObj = parseCalendarDate(selectedDate) ?? new Date()
  const [calendarMonth, setCalendarMonth] = useState(() => ({
    year: selectedObj.getFullYear(),
    month: selectedObj.getMonth(),
  }))

  const plan = useLiveQuery(() => getDailyPlan(selectedDate), [selectedDate])
  const activeTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ACTIVE), [])
  const backlogTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.BACKLOG), [])
  const categories = useLiveQuery(() => getCategories(), [])
  const goals = useLiveQuery(() => getGoals(), [])
  const habits = useLiveQuery(() => getHabits({ includeArchived: false }), [])
  const dayHabitLogs = useLiveQuery(() => getHabitLogsForDate(selectedDate), [selectedDate])
  const linkedNotes = useLiveQuery(() => getNotes({ dailyDate: selectedDate, archived: 'all' }), [
    selectedDate,
  ])
  const recordedDates = useLiveQuery(
    () => getRecordedDatesInMonth(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month]
  )

  const [priorityText, setPriorityText] = useState('')
  const [priorityTaskId, setPriorityTaskId] = useState('')
  const [error, setError] = useState(null)
  const [promoteNotice, setPromoteNotice] = useState(null)

  const isLoading =
    plan === undefined ||
    activeTasks === undefined ||
    backlogTasks === undefined ||
    categories === undefined ||
    goals === undefined ||
    habits === undefined ||
    dayHabitLogs === undefined

  if (isLoading) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const isToday = selectedDate === today
  const priorities = plan?.priorities ?? []
  const allLinkableTasks = [...activeTasks, ...backlogTasks]
  const taskById = new Map(allLinkableTasks.map((t) => [t.id, t]))
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const goalById = new Map(goals.map((g) => [g.id, g]))

  const scheduledHabits = habits.filter((h) => isHabitScheduledOnDate(h, selectedDate))
  const logByHabitId = new Map(dayHabitLogs.map((l) => [l.habitId, l]))

  // Bugünkü öncelikler ve alışkanlıkların katkı sağladığı hedefler
  const contributedGoalIds = new Set()
  for (const p of priorities) {
    if (!p.completed || !p.taskId) continue
    const t = taskById.get(p.taskId)
    if (t?.goalId && goalById.has(t.goalId)) contributedGoalIds.add(t.goalId)
  }
  for (const h of scheduledHabits) {
    const log = logByHabitId.get(h.id)
    if (log?.status === HABIT_LOG_STATUS.COMPLETED && h.goalId && goalById.has(h.goalId)) {
      contributedGoalIds.add(h.goalId)
    }
  }
  const contributedGoals = [...contributedGoalIds].map((id) => goalById.get(id))

  const prioritiesDone = priorities.filter((p) => p.completed).length
  const habitsDone = scheduledHabits.filter(
    (h) => logByHabitId.get(h.id)?.status === HABIT_LOG_STATUS.COMPLETED
  ).length

  function selectDate(nextKey) {
    setSelectedDate(nextKey)
    const d = parseCalendarDate(nextKey)
    if (d) setCalendarMonth({ year: d.getFullYear(), month: d.getMonth() })
    setError(null)
    setPromoteNotice(null)
  }

  function shiftCalendarMonth(delta) {
    setCalendarMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  async function handleAddPriority(event) {
    event.preventDefault()
    setError(null)
    const linkedTask = priorityTaskId ? taskById.get(priorityTaskId) : null
    const textToSave = priorityText.trim() || linkedTask?.title || ''
    if (!textToSave) return
    try {
      await addDailyPriority(selectedDate, {
        text: textToSave,
        taskId: priorityTaskId || null,
      })
      setPriorityText('')
      setPriorityTaskId('')
    } catch (err) {
      setError(err instanceof DailyPlanError ? err.message : 'Öncelik eklenemedi.')
    }
  }

  async function handleTogglePriority(id) {
    setError(null)
    try {
      await toggleDailyPriority(selectedDate, id)
    } catch (err) {
      setError(err instanceof DailyPlanError ? err.message : 'Öncelik güncellenemedi.')
    }
  }

  async function handleRemovePriority(id) {
    setError(null)
    try {
      await removeDailyPriority(selectedDate, id)
    } catch (err) {
      setError(err instanceof DailyPlanError ? err.message : 'Öncelik silinemedi.')
    }
  }

  async function handleHabitAction(habitId, status) {
    setError(null)
    try {
      await setHabitLog(habitId, selectedDate, status)
    } catch (err) {
      setError(err?.message || 'Alışkanlık kaydı güncellenemedi.')
    }
  }

  async function handlePromoteNote(title, content) {
    setError(null)
    setPromoteNotice(null)
    try {
      await promoteDailyNoteToNotes(selectedDate, { title, content })
      setPromoteNotice('Notlar ve Fikirler deposuna eklendi.')
    } catch (err) {
      setError(err instanceof DailyPlanError ? err.message : 'Not aktarılamadı.')
    }
  }

  const gridCells = monthGridCells(calendarMonth.year, calendarMonth.month)
  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
    'tr-TR',
    { month: 'long', year: 'numeric' }
  )

  return (
    <div className="space-y-5">
      {/* Tarih Gezinme Çubuğu */}
      <header className="rounded-xl border border-leaf-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-soft">
              {isToday ? 'Bugün' : selectedDate < today ? 'Geçmiş Gün Kaydı' : 'Gelecek Plan'}
            </p>
            <h1 className="text-xl font-semibold text-forest-900 sm:text-2xl">
              {formatCalendarDate(selectedDate, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => selectDate(shiftDateKey(selectedDate, -1))}
              aria-label="Önceki gün"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-leaf-200 bg-paper text-forest-900 hover:bg-leaf-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              aria-expanded={calendarOpen}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-paper px-3.5 text-sm font-medium text-forest-900 hover:bg-leaf-100"
            >
              <Calendar className="h-4 w-4" />
              Takvim
            </button>

            <button
              type="button"
              onClick={() => selectDate(shiftDateKey(selectedDate, 1))}
              aria-label="Sonraki gün"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-leaf-200 bg-paper text-forest-900 hover:bg-leaf-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            {!isToday && (
              <button
                type="button"
                onClick={() => selectDate(today)}
                className="min-h-11 rounded-lg bg-forest-800 px-3.5 text-sm font-medium text-white hover:bg-forest-900"
              >
                Bugün
              </button>
            )}
          </div>
        </div>

        {/* Kompakt Takvim Seçicisi */}
        {calendarOpen && (
          <div className="mt-4 border-t border-leaf-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftCalendarMonth(-1)}
                aria-label="Önceki ay"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-forest-900 hover:bg-leaf-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-semibold capitalize text-forest-900">{monthLabel}</span>
              <button
                type="button"
                onClick={() => shiftCalendarMonth(1)}
                aria-label="Sonraki ay"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-forest-900 hover:bg-leaf-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-ink-soft">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {gridCells.map(({ dateKey, inMonth }) => {
                const selected = dateKey === selectedDate
                const isCellToday = dateKey === today
                const hasRecord = recordedDates?.has(dateKey)
                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => {
                      selectDate(dateKey)
                      setCalendarOpen(false)
                    }}
                    className={`relative flex min-h-11 flex-col items-center justify-center rounded-lg text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-forest-800 text-white'
                        : isCellToday
                          ? 'border border-forest-700 bg-leaf-100 text-forest-900'
                          : inMonth
                            ? 'text-ink hover:bg-leaf-100/70'
                            : 'text-ink-soft/45 hover:bg-paper'
                    }`}
                  >
                    <span>{Number(dateKey.slice(8))}</span>
                    {hasRecord && (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                          selected ? 'bg-leaf-200' : 'bg-forest-700'
                        }`}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </header>

      {/* Günlük Özet Şeridi */}
      <section
        aria-label="Günlük özet"
        className="grid gap-3 sm:grid-cols-3"
      >
        <div className="rounded-xl border border-leaf-200 bg-white px-4 py-3">
          <p className="text-xs font-medium text-ink-soft">Günlük Öncelikler</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums text-forest-900">
            {prioritiesDone} / {priorities.length}
          </p>
        </div>
        <div className="rounded-xl border border-leaf-200 bg-white px-4 py-3">
          <p className="text-xs font-medium text-ink-soft">Alışkanlıklar</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums text-forest-900">
            {habitsDone} / {scheduledHabits.length}
          </p>
        </div>
        <div className="rounded-xl border border-leaf-200 bg-white px-4 py-3">
          <p className="text-xs font-medium text-ink-soft">Katkı Sağlanan Hedefler</p>
          {contributedGoals.length === 0 ? (
            <p className="mt-1 text-xs text-ink-soft">Henüz hedefe bağlı tamamlama yok</p>
          ) : (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {contributedGoals.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onNavigate?.('goals', { goalId: g.id })}
                  className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-200"
                >
                  {g.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {/* Ana 2 Sütun: Öncelikler + Alışkanlıklar / Aktif Görevler */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Günlük Öncelikler */}
        <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-forest-900">Günün Öncelikleri</h2>
              <p className="text-xs text-ink-soft">
                En fazla {RECOMMENDED_MAX_PRIORITIES} net öncelik belirle; istersen mevcut bir göreve bağla.
              </p>
            </div>
          </div>

          {priorities.length === 0 ? (
            <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-6 text-center text-sm text-ink-soft">
              Bu gün için henüz öncelik eklenmedi.
            </p>
          ) : (
            <ul className="space-y-2">
              {priorities.map((p) => {
                const linkedTask = p.taskId ? taskById.get(p.taskId) : null
                return (
                  <li
                    key={p.id}
                    className="flex items-start gap-2 rounded-lg border border-leaf-100 bg-paper/60 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleTogglePriority(p.id)}
                      aria-label={p.completed ? 'Tamamlandı işaretini kaldır' : 'Tamamlandı işaretle'}
                      className={`mt-0.5 flex h-11 w-11 -ml-2 -my-1 shrink-0 items-center justify-center rounded-lg`}
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                          p.completed
                            ? 'border-forest-800 bg-forest-800 text-white'
                            : 'border-forest-700 bg-white'
                        }`}
                      >
                        {p.completed && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                    <div className="min-w-0 flex-1 py-1">
                      <p
                        className={`break-words text-sm ${
                          p.completed ? 'text-ink-soft line-through' : 'text-ink font-medium'
                        }`}
                      >
                        {p.text}
                      </p>
                      {linkedTask && (
                        <button
                          type="button"
                          onClick={() => onNavigate?.('tasks')}
                          className="mt-1 inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-200"
                        >
                          <Link2 className="h-3 w-3" />
                          {linkedTask.title} (%{linkedTask.progress})
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemovePriority(p.id)}
                      aria-label="Önceliği sil"
                      className="-mr-2 -my-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {priorities.length >= RECOMMENDED_MAX_PRIORITIES && (
            <p className="text-xs text-amber-800">
              Önerilen günlük odak sınırına ({RECOMMENDED_MAX_PRIORITIES}) ulaştın.
            </p>
          )}

          <form onSubmit={handleAddPriority} className="space-y-2 pt-1">
            <div className="flex gap-2">
              <input
                type="text"
                value={priorityText}
                maxLength={160}
                onChange={(e) => setPriorityText(e.target.value)}
                placeholder="Öncelik ekle…"
                aria-label="Günlük öncelik"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-leaf-200 px-3 text-sm focus:border-forest-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!priorityText.trim() && !priorityTaskId}
                className="flex min-h-11 items-center gap-1 rounded-lg bg-forest-800 px-3.5 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Ekle
              </button>
            </div>

            {allLinkableTasks.length > 0 && (
              <select
                value={priorityTaskId}
                onChange={(e) => setPriorityTaskId(e.target.value)}
                aria-label="Mevcut bir göreve bağla (isteğe bağlı)"
                className="min-h-11 w-full rounded-lg border border-leaf-200 bg-paper px-3 text-xs text-ink focus:border-forest-700 focus:outline-none"
              >
                <option value="">Mevcut bir göreve bağla (isteğe bağlı)</option>
                {allLinkableTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.status === TASK_STATUS.ACTIVE ? 'Aktif' : 'Havuz'}] {t.title} (%{t.progress})
                  </option>
                ))}
              </select>
            )}
          </form>
        </section>

        {/* Günün Alışkanlıkları + Aktif Görev Özeti */}
        <div className="space-y-5">
          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-forest-900">Günün Alışkanlıkları</h2>
              <button
                type="button"
                onClick={() => onNavigate?.('habits')}
                className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
              >
                Tümünü gör
              </button>
            </div>

            {scheduledHabits.length === 0 ? (
              <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-5 text-center text-sm text-ink-soft">
                Bu gün için planlı alışkanlık yok.
              </p>
            ) : (
              <ul className="space-y-2">
                {scheduledHabits.map((h) => {
                  const log = logByHabitId.get(h.id)
                  const done = log?.status === HABIT_LOG_STATUS.COMPLETED
                  const skipped = log?.status === HABIT_LOG_STATUS.SKIPPED
                  return (
                    <li
                      key={h.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-leaf-100 bg-paper/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{h.title}</p>
                        {h.category && <p className="text-xs text-ink-soft">{h.category}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleHabitAction(h.id, HABIT_LOG_STATUS.COMPLETED)}
                          aria-pressed={done}
                          className={`flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs font-medium transition-colors ${
                            done
                              ? 'bg-forest-800 text-white'
                              : 'border border-leaf-200 bg-white text-forest-900 hover:bg-leaf-100'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Yapıldı
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHabitAction(h.id, HABIT_LOG_STATUS.SKIPPED)}
                          aria-pressed={skipped}
                          title="İzin / dinlenme günü (seriyi kırmaz)"
                          className={`flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                            skipped
                              ? 'bg-mist text-forest-900 ring-1 ring-sky-500'
                              : 'border border-leaf-200 bg-white text-ink-soft hover:bg-paper'
                          }`}
                        >
                          <MinusCircle className="h-3.5 w-3.5" />
                          İzin
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-forest-900">
                Aktif Görevler ({activeTasks.length} / 3)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate?.('tasks')}
                className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
              >
                Görevleri yönet
              </button>
            </div>
            {activeTasks.length === 0 ? (
              <p className="text-sm text-ink-soft">Aktif odak görevi yok.</p>
            ) : (
              <ul className="space-y-2.5">
                {activeTasks.map((t) => {
                  const cat = categoryById.get(t.categoryId)
                  return (
                    <li key={t.id} className="space-y-1.5 rounded-lg bg-paper/70 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{t.title}</span>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-forest-900">
                          %{t.progress}
                        </span>
                      </div>
                      <ProgressBar value={t.progress} color={cat?.color} size="sm" label={t.title} />
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Günlük Not & Gün Sonu Yansıtması */}
      <DailyReflectionSection
        key={selectedDate}
        dateKey={selectedDate}
        plan={plan}
        linkedNotes={linkedNotes ?? []}
        promoteNotice={promoteNotice}
        onPromote={handlePromoteNote}
        onError={setError}
        onOpenNotes={() => onNavigate?.('notes')}
      />
    </div>
  )
}

function DailyReflectionSection({
  dateKey,
  plan,
  linkedNotes,
  promoteNotice,
  onPromote,
  onError,
  onOpenNotes,
}) {
  const [focusNote, setFocusNote] = useState(plan?.focusNote ?? '')
  const [dailyNote, setDailyNote] = useState(plan?.dailyNote ?? '')
  const [reflection, setReflection] = useState(plan?.reflection ?? '')
  const [savedNotice, setSavedNotice] = useState(false)

  async function saveFields(patch) {
    try {
      await saveDailyPlanFields(dateKey, patch)
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 1800)
    } catch (err) {
      onError?.(err?.message || 'Günlük not kaydedilemedi.')
    }
  }

  return (
    <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-forest-900">Günlük Not & Yansıtma</h2>
          <p className="text-xs text-ink-soft">
            Odaktan çıkınca otomatik kaydedilir; kalıcı bir fikre dönüştürmek için Notlar'a aktarabilirsin.
          </p>
        </div>
        {savedNotice && (
          <span role="status" className="text-xs font-medium text-forest-800">
            Kaydedildi
          </span>
        )}
      </div>

      <div>
        <label htmlFor="daily-focus-note" className="mb-1 block text-xs font-medium text-ink">
          Günün Ana Odağı
        </label>
        <input
          id="daily-focus-note"
          type="text"
          value={focusNote}
          onChange={(e) => setFocusNote(e.target.value)}
          onBlur={() => saveFields({ focusNote })}
          placeholder="Bugün tek bir şey yolunda gidecek olsa ne olurdu?"
          className="min-h-11 w-full rounded-lg border border-leaf-200 px-3 text-sm focus:border-forest-700 focus:outline-none"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="daily-scratchpad" className="mb-1 block text-xs font-medium text-ink">
            Günlük Notlar
          </label>
          <textarea
            id="daily-scratchpad"
            rows={4}
            value={dailyNote}
            onChange={(e) => setDailyNote(e.target.value)}
            onBlur={() => saveFields({ dailyNote })}
            placeholder="Gün içinde aklına gelenler, kısa gözlemler…"
            className="w-full rounded-lg border border-leaf-200 p-3 text-sm focus:border-forest-700 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="daily-reflection" className="mb-1 block text-xs font-medium text-ink">
            Gün Sonu Yansıtması
          </label>
          <textarea
            id="daily-reflection"
            rows={4}
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            onBlur={() => saveFields({ reflection })}
            placeholder="Ne iyi gitti? Yarın neyi farklı yapabilirsin?"
            className="w-full rounded-lg border border-leaf-200 p-3 text-sm focus:border-forest-700 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={!dailyNote.trim() && !reflection.trim()}
          onClick={() => {
            const combined = [
              focusNote.trim() ? `Odak: ${focusNote.trim()}` : '',
              dailyNote.trim(),
              reflection.trim() ? `Yansıtma:\n${reflection.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n\n')
            onPromote?.(`Günlük Yansıtma · ${dateKey}`, combined)
          }}
          className="flex min-h-11 items-center gap-2 rounded-lg bg-leaf-100 px-3.5 text-xs font-medium text-forest-900 hover:bg-leaf-200 disabled:opacity-50"
        >
          <FilePlus2 className="h-4 w-4" />
          Notlar ve Fikirlere Aktar
        </button>

        {promoteNotice && (
          <span role="status" className="text-xs font-medium text-forest-800">
            {promoteNotice}
          </span>
        )}
      </div>

      {linkedNotes.length > 0 && (
        <div className="border-t border-leaf-100 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-ink-soft">
              Bu güne bağlı notlar ({linkedNotes.length})
            </p>
            <button
              type="button"
              onClick={onOpenNotes}
              className="text-xs font-medium text-forest-800 hover:underline"
            >
              Notlara git
            </button>
          </div>
          <ul className="space-y-1.5">
            {linkedNotes.map((n) => (
              <li
                key={n.id}
                className="rounded-lg bg-paper px-3 py-2 text-xs text-ink"
              >
                <span className="font-medium text-forest-900">{n.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

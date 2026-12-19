import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Circle,
  Clock,
  FolderKanban,
  Plus,
  Trash2,
} from 'lucide-react'
import Modal from '../components/common/Modal.jsx'
import ProgressBar from '../components/common/ProgressBar.jsx'
import NewTaskModal from '../components/tasks/NewTaskModal.jsx'
import { GoalFormModal, ProjectFormModal } from '../components/goals/GoalModals.jsx'
import {
  GOAL_HORIZON,
  GOAL_HORIZON_LABELS as HORIZON_LABELS,
  GOAL_STATUS,
  GOAL_STATUS_LABELS,
  MILESTONE_STATUS,
  computeGoalProgress,
  computeProjectProgress,
  createMilestone,
  deleteGoal,
  deleteMilestone,
  deleteProject,
  getGoalsOverview,
  reorderMilestones,
  updateMilestone,
} from '../db/goalService.js'
import { TASK_STATUS } from '../db/taskService.js'
import { formatCalendarDate } from '../utils/dateUtils.js'

const STATUS_TABS = [
  { key: GOAL_STATUS.ACTIVE, label: 'Aktif' },
  { key: GOAL_STATUS.PAUSED, label: 'Duraklatıldı' },
  { key: GOAL_STATUS.COMPLETED, label: 'Tamamlanan' },
  { key: GOAL_STATUS.ARCHIVED, label: 'Arşiv' },
  { key: 'all', label: 'Tümü' },
]

const MS_NEXT_STATUS = {
  [MILESTONE_STATUS.PENDING]: MILESTONE_STATUS.IN_PROGRESS,
  [MILESTONE_STATUS.IN_PROGRESS]: MILESTONE_STATUS.COMPLETED,
  [MILESTONE_STATUS.COMPLETED]: MILESTONE_STATUS.PENDING,
}

const MS_STATUS_LABEL = {
  [MILESTONE_STATUS.PENDING]: 'Bekliyor',
  [MILESTONE_STATUS.IN_PROGRESS]: 'Devam Ediyor',
  [MILESTONE_STATUS.COMPLETED]: 'Tamamlandı',
}

export default function Goals({ initialGoalId = null, onNavigate }) {
  const overview = useLiveQuery(() => getGoalsOverview(), [])

  const [selectedGoalId, setSelectedGoalId] = useState(initialGoalId)
  const [statusFilter, setStatusFilter] = useState(GOAL_STATUS.ACTIVE)
  const [horizonFilter, setHorizonFilter] = useState('all')

  const [goalModalOpen, setGoalModalOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState(null)
  const [deleteGoalTarget, setDeleteGoalTarget] = useState(null)

  const [projectModalOpen, setProjectModalOpen] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [projectDefaultGoalId, setProjectDefaultGoalId] = useState(null)
  const [deleteProjectTarget, setDeleteProjectTarget] = useState(null)

  const [newTaskForGoal, setNewTaskForGoal] = useState(null)
  const [msTitle, setMsTitle] = useState('')
  const [msTargetDate, setMsTargetDate] = useState('')
  const [actionError, setActionError] = useState(null)

  if (overview === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const { goals, milestones, projects, tasks, habits, notes } = overview
  const goalById = new Map(goals.map((g) => [g.id, g]))
  const selectedGoal = selectedGoalId ? goalById.get(selectedGoalId) ?? null : null

  async function handleConfirmDeleteGoal() {
    if (!deleteGoalTarget) return
    setActionError(null)
    try {
      await deleteGoal(deleteGoalTarget.id)
      if (selectedGoalId === deleteGoalTarget.id) setSelectedGoalId(null)
      setDeleteGoalTarget(null)
    } catch (err) {
      setActionError(err?.message || 'Hedef silinemedi.')
    }
  }

  async function handleConfirmDeleteProject() {
    if (!deleteProjectTarget) return
    setActionError(null)
    try {
      await deleteProject(deleteProjectTarget.id)
      setDeleteProjectTarget(null)
    } catch (err) {
      setActionError(err?.message || 'Proje silinemedi.')
    }
  }

  async function handleAddMilestone(event) {
    event.preventDefault()
    if (!selectedGoal || !msTitle.trim()) return
    setActionError(null)
    try {
      await createMilestone({
        goalId: selectedGoal.id,
        title: msTitle,
        targetDate: msTargetDate || null,
      })
      setMsTitle('')
      setMsTargetDate('')
    } catch (err) {
      setActionError(err?.message || 'Kilometre taşı eklenemedi.')
    }
  }

  async function handleMoveMilestone(goalMilestones, index, delta) {
    const targetIdx = index + delta
    if (targetIdx < 0 || targetIdx >= goalMilestones.length) return
    const nextOrder = goalMilestones.map((m) => m.id)
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(targetIdx, 0, moved)
    await reorderMilestones(selectedGoal.id, nextOrder)
  }

  /* ---------- HEDEF DETAY GÖRÜNÜMÜ ---------- */
  if (selectedGoal) {
    const goalMilestones = milestones
      .filter((m) => m.goalId === selectedGoal.id)
      .sort((a, b) => a.order - b.order)
    const goalProjects = projects.filter((p) => p.goalId === selectedGoal.id)
    const goalProjectIds = new Set(goalProjects.map((p) => p.id))
    const goalTasks = tasks.filter(
      (t) => t.goalId === selectedGoal.id || (t.projectId && goalProjectIds.has(t.projectId))
    )
    const goalHabits = habits.filter((h) => !h.archived && h.goalId === selectedGoal.id)
    const goalNotes = notes.filter((n) => n.linkedGoalId === selectedGoal.id)
    const subgoals = goals.filter((g) => g.parentGoalId === selectedGoal.id)
    const parentGoal = selectedGoal.parentGoalId ? goalById.get(selectedGoal.parentGoalId) : null
    const progress = computeGoalProgress(selectedGoal, {
      milestones: goalMilestones,
      projects: goalProjects,
      tasks: goalTasks,
    })

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedGoalId(null)}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-white px-3.5 text-sm font-medium text-forest-900 hover:bg-leaf-100"
          >
            <ArrowLeft className="h-4 w-4" />
            Tüm Hedefler
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingGoal(selectedGoal)
                setGoalModalOpen(true)
              }}
              className="min-h-11 rounded-lg bg-leaf-100 px-3.5 text-sm font-medium text-forest-900 hover:bg-leaf-200"
            >
              Düzenle
            </button>
            <button
              type="button"
              onClick={() => setDeleteGoalTarget(selectedGoal)}
              className="min-h-11 rounded-lg px-3.5 text-sm text-ink-soft hover:bg-red-50 hover:text-red-700"
            >
              Sil
            </button>
          </div>
        </div>

        {/* Başlık ve İlerleme Kartı */}
        <section className="rounded-xl border border-leaf-200 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900">
              {HORIZON_LABELS[selectedGoal.horizon]}
            </span>
            <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-forest-900">
              {GOAL_STATUS_LABELS[selectedGoal.status]}
            </span>
            {selectedGoal.category && (
              <span className="rounded-full border border-leaf-200 px-2.5 py-0.5 text-xs text-ink-soft">
                {selectedGoal.category}
              </span>
            )}
            {selectedGoal.targetDate && (
              <span className="text-xs text-ink-soft">
                Hedef: {formatCalendarDate(selectedGoal.targetDate)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h1 className="break-words text-2xl font-semibold text-forest-900">
              {selectedGoal.title}
            </h1>
            <span className="text-2xl font-semibold tabular-nums text-forest-800">
              {progress !== null ? `%${progress}` : '—'}
            </span>
          </div>

          <ProgressBar value={progress ?? 0} label={`${selectedGoal.title} ilerlemesi`} />

          {selectedGoal.description && (
            <p className="whitespace-pre-line break-words text-sm text-ink-soft">
              {selectedGoal.description}
            </p>
          )}

          {parentGoal && (
            <p className="text-xs text-ink-soft">
              Üst hedef:{' '}
              <button
                type="button"
                onClick={() => setSelectedGoalId(parentGoal.id)}
                className="font-medium text-forest-800 hover:underline"
              >
                {parentGoal.title}
              </button>
            </p>
          )}
        </section>

        {actionError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {actionError}
          </p>
        )}

        {/* Kilometre Taşları */}
        <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
          <h2 className="text-base font-semibold text-forest-900">
            Kilometre Taşları ({goalMilestones.length})
          </h2>

          {goalMilestones.length === 0 ? (
            <p className="text-sm text-ink-soft">
              Bu hedefi ölçülebilir ara duraklara bölmek için kilometre taşı ekleyebilirsin.
            </p>
          ) : (
            <ul className="space-y-2">
              {goalMilestones.map((ms, idx) => (
                <li
                  key={ms.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-leaf-100 bg-paper/60 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => updateMilestone(ms.id, { status: MS_NEXT_STATUS[ms.status] })}
                    title="Durumu değiştir"
                    className="flex min-h-11 items-center gap-2 text-left text-sm font-medium text-ink"
                  >
                    {ms.status === MILESTONE_STATUS.COMPLETED ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-forest-700" />
                    ) : ms.status === MILESTONE_STATUS.IN_PROGRESS ? (
                      <Clock className="h-5 w-5 shrink-0 text-amber-600" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-ink-soft" />
                    )}
                    <span className={ms.status === MILESTONE_STATUS.COMPLETED ? 'line-through text-ink-soft' : ''}>
                      {ms.title}
                    </span>
                  </button>

                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-ink-soft">
                    {MS_STATUS_LABEL[ms.status]}
                  </span>
                  {ms.targetDate && (
                    <span className="text-xs text-ink-soft">
                      {formatCalendarDate(ms.targetDate, { day: 'numeric', month: 'short' })}
                    </span>
                  )}

                  <div className="ml-auto flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveMilestone(goalMilestones, idx, -1)}
                      aria-label="Yukarı taşı"
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-leaf-100 disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === goalMilestones.length - 1}
                      onClick={() => handleMoveMilestone(goalMilestones, idx, 1)}
                      aria-label="Aşağı taşı"
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-leaf-100 disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMilestone(ms.id)}
                      aria-label="Kilometre taşını sil"
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleAddMilestone} className="flex flex-wrap gap-2 pt-1">
            <input
              type="text"
              value={msTitle}
              maxLength={120}
              onChange={(e) => setMsTitle(e.target.value)}
              placeholder="Yeni kilometre taşı ekle…"
              aria-label="Kilometre taşı başlığı"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-leaf-200 px-3 text-sm focus:border-forest-700 focus:outline-none"
            />
            <input
              type="date"
              value={msTargetDate}
              onChange={(e) => setMsTargetDate(e.target.value)}
              aria-label="Kilometre taşı hedef tarihi"
              className="min-h-11 rounded-lg border border-leaf-200 px-3 text-sm focus:border-forest-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!msTitle.trim()}
              className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
            >
              Ekle
            </button>
          </form>
        </section>

        {/* Projeler ve Görevler */}
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-forest-900">
                Bağlı Projeler ({goalProjects.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingProject(null)
                  setProjectDefaultGoalId(selectedGoal.id)
                  setProjectModalOpen(true)
                }}
                className="flex min-h-11 items-center gap-1 rounded-lg bg-leaf-100 px-3 text-xs font-medium text-forest-900 hover:bg-leaf-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Proje Ekle
              </button>
            </div>
            {goalProjects.length === 0 ? (
              <p className="text-sm text-ink-soft">Bu hedefe bağlı proje yok.</p>
            ) : (
              <ul className="space-y-2.5">
                {goalProjects.map((proj) => {
                  const pProg = computeProjectProgress(proj, tasks)
                  return (
                    <li key={proj.id} className="rounded-lg border border-leaf-100 bg-paper/60 p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-forest-900">{proj.title}</p>
                          <p className="text-xs text-ink-soft">
                            {GOAL_STATUS_LABELS[proj.status]}
                            {proj.targetDate ? ` · ${formatCalendarDate(proj.targetDate, { day: 'numeric', month: 'short' })}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-forest-800">
                          {pProg !== null ? `%${pProg}` : '—'}
                        </span>
                      </div>
                      <ProgressBar value={pProg ?? 0} size="sm" label={proj.title} />
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProject(proj)
                            setProjectDefaultGoalId(selectedGoal.id)
                            setProjectModalOpen(true)
                          }}
                          className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
                        >
                          Düzenle
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteProjectTarget(proj)}
                          className="min-h-11 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-red-50 hover:text-red-700"
                        >
                          Sil
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-forest-900">
                Bağlı Görevler ({goalTasks.length})
              </h2>
              <button
                type="button"
                onClick={() => setNewTaskForGoal(selectedGoal.id)}
                className="flex min-h-11 items-center gap-1 rounded-lg bg-leaf-100 px-3 text-xs font-medium text-forest-900 hover:bg-leaf-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Görev Ekle
              </button>
            </div>
            {goalTasks.length === 0 ? (
              <p className="text-sm text-ink-soft">Henüz bağlı görev yok.</p>
            ) : (
              <ul className="space-y-2">
                {goalTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-paper/70 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate?.('tasks')}
                      className="min-w-0 flex-1 text-left text-sm font-medium text-ink hover:text-forest-800"
                    >
                      <span className="block truncate">{t.title}</span>
                      <span className="text-xs text-ink-soft">
                        {t.status === TASK_STATUS.ACTIVE ? 'Aktif' : t.status === TASK_STATUS.BACKLOG ? 'Havuz' : 'Arşiv'}
                      </span>
                    </button>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-forest-900">
                      %{t.progress}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Alt Hedefler, Bağlı Alışkanlıklar ve Notlar */}
        <div className="grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2">
            <h3 className="text-sm font-semibold text-forest-900">Alt Hedefler ({subgoals.length})</h3>
            {subgoals.length === 0 ? (
              <p className="text-xs text-ink-soft">Alt hedef yok.</p>
            ) : (
              <ul className="space-y-1.5">
                {subgoals.map((sg) => (
                  <li key={sg.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedGoalId(sg.id)}
                      className="w-full rounded-lg bg-paper px-3 py-2 text-left text-xs font-medium text-forest-900 hover:bg-leaf-100"
                    >
                      {sg.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-forest-900">
                Bağlı Alışkanlıklar ({goalHabits.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate?.('habits')}
                className="text-xs font-medium text-forest-800 hover:underline"
              >
                Aç
              </button>
            </div>
            {goalHabits.length === 0 ? (
              <p className="text-xs text-ink-soft">Bağlı alışkanlık yok.</p>
            ) : (
              <ul className="space-y-1.5">
                {goalHabits.map((h) => (
                  <li key={h.id} className="rounded-lg bg-paper px-3 py-2 text-xs font-medium text-ink">
                    {h.title}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-forest-900">
                Bağlı Notlar ({goalNotes.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate?.('notes')}
                className="text-xs font-medium text-forest-800 hover:underline"
              >
                Aç
              </button>
            </div>
            {goalNotes.length === 0 ? (
              <p className="text-xs text-ink-soft">Bağlı not yok.</p>
            ) : (
              <ul className="space-y-1.5">
                {goalNotes.map((n) => (
                  <li key={n.id} className="rounded-lg bg-paper px-3 py-2 text-xs font-medium text-ink">
                    {n.title}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Modallar */}
        <GoalFormModal
          open={goalModalOpen}
          onClose={() => setGoalModalOpen(false)}
          goal={editingGoal}
          allGoals={goals}
        />
        <ProjectFormModal
          open={projectModalOpen}
          onClose={() => setProjectModalOpen(false)}
          project={editingProject}
          defaultGoalId={projectDefaultGoalId}
          goals={goals}
          milestones={milestones}
        />
        <NewTaskModal
          open={Boolean(newTaskForGoal)}
          onClose={() => setNewTaskForGoal(null)}
          defaultStatus={TASK_STATUS.BACKLOG}
          defaultGoalId={newTaskForGoal}
        />
        <DeleteDialogs
          deleteGoalTarget={deleteGoalTarget}
          goalMilestoneCount={
            deleteGoalTarget
              ? milestones.filter((m) => m.goalId === deleteGoalTarget.id).length
              : 0
          }
          onCancelGoal={() => setDeleteGoalTarget(null)}
          onConfirmGoal={handleConfirmDeleteGoal}
          deleteProjectTarget={deleteProjectTarget}
          onCancelProject={() => setDeleteProjectTarget(null)}
          onConfirmProject={handleConfirmDeleteProject}
        />
      </div>
    )
  }

  /* ---------- HEDEFLER LİSTE GÖRÜNÜMÜ ---------- */
  const visibleGoals = goals.filter((g) => {
    if (statusFilter !== 'all' && g.status !== statusFilter) return false
    if (horizonFilter !== 'all' && g.horizon !== horizonFilter) return false
    return true
  })

  const standaloneProjects = projects.filter((p) => !p.goalId)

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">Hedefler ve Projeler</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Uzun vadeli vizyonunu kilometre taşları, projeler ve günlük adımlarla birleştir.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingProject(null)
              setProjectDefaultGoalId(null)
              setProjectModalOpen(true)
            }}
            className="min-h-11 rounded-lg bg-leaf-100 px-3.5 text-sm font-medium text-forest-900 hover:bg-leaf-200"
          >
            + Yeni Proje
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingGoal(null)
              setGoalModalOpen(true)
            }}
            className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
          >
            + Yeni Hedef
          </button>
        </div>
      </header>

      {/* Durum ve Vade Filtreleri */}
      <div className="space-y-2.5">
        <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-leaf-100 p-1">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === 'all' ? goals.length : goals.filter((g) => g.status === tab.key).length
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-11 flex-1 rounded-lg px-2.5 text-xs font-medium transition-colors sm:text-sm ${
                  statusFilter === tab.key ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
                }`}
              >
                {tab.label} ({count})
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Vade filtresi">
          {[
            { key: 'all', label: 'Tüm Vadeler' },
            { key: GOAL_HORIZON.SHORT, label: 'Kısa Vade' },
            { key: GOAL_HORIZON.MEDIUM, label: 'Orta Vade' },
            { key: GOAL_HORIZON.LONG, label: 'Uzun Vade' },
          ].map((h) => (
            <button
              key={h.key}
              type="button"
              aria-pressed={horizonFilter === h.key}
              onClick={() => setHorizonFilter(h.key)}
              className={`min-h-11 rounded-full border px-3.5 text-sm ${
                horizonFilter === h.key
                  ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                  : 'border-leaf-200 text-ink-soft hover:bg-white'
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      {visibleGoals.length === 0 ? (
        <section className="rounded-xl border border-dashed border-leaf-200 bg-white/70 px-5 py-10 text-center">
          <h2 className="text-base font-semibold text-forest-900">Bu görünümde hedef yok</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-soft">
            Kısa, orta veya uzun vadeli bir hedef oluşturup kilometre taşları ve görevlerle takip edebilirsin.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingGoal(null)
              setGoalModalOpen(true)
            }}
            className="mt-4 min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
          >
            + İlk Hedefini Oluştur
          </button>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleGoals.map((goal) => {
            const gMs = milestones.filter((m) => m.goalId === goal.id)
            const gProj = projects.filter((p) => p.goalId === goal.id)
            const gProjIds = new Set(gProj.map((p) => p.id))
            const gTasks = tasks.filter(
              (t) => t.goalId === goal.id || (t.projectId && gProjIds.has(t.projectId))
            )
            const progress = computeGoalProgress(goal, {
              milestones: gMs,
              projects: gProj,
              tasks: gTasks,
            })

            return (
              <article
                key={goal.id}
                className="flex flex-col rounded-xl border border-leaf-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900">
                    {HORIZON_LABELS[goal.horizon]}
                  </span>
                  {goal.category && (
                    <span className="rounded-full border border-leaf-200 px-2.5 py-0.5 text-xs text-ink-soft">
                      {goal.category}
                    </span>
                  )}
                  {goal.targetDate && (
                    <span className="ml-auto text-xs text-ink-soft">
                      {formatCalendarDate(goal.targetDate, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  )}
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <h2 className="min-w-0 break-words text-base font-semibold text-forest-900">
                    {goal.title}
                  </h2>
                  <span className="shrink-0 text-lg font-semibold tabular-nums text-forest-800">
                    {progress !== null ? `%${progress}` : '—'}
                  </span>
                </div>

                {goal.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-ink-soft">{goal.description}</p>
                )}

                <div className="mt-3">
                  <ProgressBar value={progress ?? 0} size="sm" label={`${goal.title} ilerlemesi`} />
                </div>

                <p className="mt-2.5 text-xs text-ink-soft">
                  {gMs.length} kilometre taşı · {gProj.length} proje · {gTasks.length} görev
                </p>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-leaf-100 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedGoalId(goal.id)}
                    className="min-h-11 rounded-lg bg-leaf-100 px-3.5 text-xs font-medium text-forest-900 hover:bg-leaf-200"
                  >
                    Detayı Aç
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGoal(goal)
                        setGoalModalOpen(true)
                      }}
                      className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
                    >
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteGoalTarget(goal)}
                      className="min-h-11 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-red-50 hover:text-red-700"
                    >
                      Sil
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Hedefe Bağlı Olmayan Bağımsız Projeler */}
      {standaloneProjects.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-forest-800" />
            <h2 className="text-base font-semibold text-forest-900">
              Bağımsız Projeler ({standaloneProjects.length})
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {standaloneProjects.map((proj) => {
              const pProg = computeProjectProgress(proj, tasks)
              return (
                <div
                  key={proj.id}
                  className="rounded-xl border border-leaf-200 bg-white p-4 space-y-2"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="break-words text-sm font-semibold text-forest-900">{proj.title}</h3>
                    <span className="text-sm font-semibold tabular-nums text-forest-800">
                      {pProg !== null ? `%${pProg}` : '—'}
                    </span>
                  </div>
                  <ProgressBar value={pProg ?? 0} size="sm" label={proj.title} />
                  <div className="flex items-center justify-between text-xs text-ink-soft">
                    <span>{GOAL_STATUS_LABELS[proj.status]}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProject(proj)
                          setProjectDefaultGoalId(null)
                          setProjectModalOpen(true)
                        }}
                        className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
                      >
                        Düzenle
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteProjectTarget(proj)}
                        className="min-h-11 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-red-50 hover:text-red-700"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <GoalFormModal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        goal={editingGoal}
        allGoals={goals}
      />
      <ProjectFormModal
        open={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        project={editingProject}
        defaultGoalId={projectDefaultGoalId}
        goals={goals}
        milestones={milestones}
      />
      <DeleteDialogs
        deleteGoalTarget={deleteGoalTarget}
        goalMilestoneCount={
          deleteGoalTarget
            ? milestones.filter((m) => m.goalId === deleteGoalTarget.id).length
            : 0
        }
        onCancelGoal={() => setDeleteGoalTarget(null)}
        onConfirmGoal={handleConfirmDeleteGoal}
        deleteProjectTarget={deleteProjectTarget}
        onCancelProject={() => setDeleteProjectTarget(null)}
        onConfirmProject={handleConfirmDeleteProject}
      />
    </div>
  )
}

function DeleteDialogs({
  deleteGoalTarget,
  goalMilestoneCount,
  onCancelGoal,
  onConfirmGoal,
  deleteProjectTarget,
  onCancelProject,
  onConfirmProject,
}) {
  return (
    <>
      <Modal open={Boolean(deleteGoalTarget)} onClose={onCancelGoal} title="Hedef silinsin mi?">
        <div className="space-y-2 text-sm text-ink-soft">
          <p>
            "{deleteGoalTarget?.title}" hedefi kalıcı olarak silinecek.
            {goalMilestoneCount > 0 &&
              ` Bu hedefe ait ${goalMilestoneCount} kilometre taşı da silinecek.`}
          </p>
          <p className="text-xs text-forest-900">
            Bağlı projeler, görevler, alışkanlıklar ve notlar silinmez; yalnızca hedef bağlantıları kaldırılır.
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancelGoal}
            className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={onConfirmGoal}
            className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
          >
            Sil
          </button>
        </div>
      </Modal>

      <Modal open={Boolean(deleteProjectTarget)} onClose={onCancelProject} title="Proje silinsin mi?">
        <p className="text-sm text-ink-soft">
          "{deleteProjectTarget?.title}" projesi silinecek. Bağlı görevler ve notlar korunur; yalnızca proje bağlantısı kaldırılır.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancelProject}
            className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={onConfirmProject}
            className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
          >
            Sil
          </button>
        </div>
      </Modal>
    </>
  )
}

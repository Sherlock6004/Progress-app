import { useEffect, useRef, useState } from 'react'
import Modal from '../common/Modal.jsx'
import {
  GOAL_CATEGORY_MAX,
  GOAL_DESC_MAX,
  GOAL_HORIZON,
  GOAL_HORIZON_LABELS,
  GOAL_STATUS,
  GOAL_STATUS_LABELS,
  GOAL_TITLE_MAX,
  GoalServiceError,
  PROJECT_STATUS,
  createGoal,
  createProject,
  updateGoal,
  updateProject,
} from '../../db/goalService.js'

const INPUT =
  'w-full rounded-lg border border-leaf-200 bg-white px-3 py-2.5 text-sm text-ink focus:border-forest-700 focus:outline-none'

export function GoalFormModal({ open, onClose, goal = null, allGoals = [] }) {
  return (
    <Modal open={open} onClose={onClose} title={goal ? 'Hedefi Düzenle' : 'Yeni Hedef'}>
      <GoalForm key={goal?.id ?? 'new'} goal={goal} allGoals={allGoals} onClose={onClose} />
    </Modal>
  )
}

function GoalForm({ goal, allGoals, onClose }) {
  const titleRef = useRef(null)
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [horizon, setHorizon] = useState(goal?.horizon ?? GOAL_HORIZON.MEDIUM)
  const [category, setCategory] = useState(goal?.category ?? '')
  const [status, setStatus] = useState(goal?.status ?? GOAL_STATUS.ACTIVE)
  const [startDate, setStartDate] = useState(goal?.startDate ?? '')
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '')
  const [parentGoalId, setParentGoalId] = useState(goal?.parentGoalId ?? '')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: fine) and (min-width: 768px)').matches
    ) {
      titleRef.current?.focus()
    }
  }, [])

  const parentCandidates = allGoals.filter((g) => g.id !== goal?.id)

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        title,
        description,
        horizon,
        category,
        status,
        startDate: startDate || null,
        targetDate: targetDate || null,
        parentGoalId: parentGoalId || null,
      }
      if (goal) await updateGoal(goal.id, payload)
      else await createGoal(payload)
      onClose()
    } catch (err) {
      setError(err instanceof GoalServiceError ? err.message : 'Hedef kaydedilemedi.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="goal-title" className="mb-1 block text-sm font-medium text-ink">
          Hedef Başlığı
        </label>
        <input
          ref={titleRef}
          id="goal-title"
          type="text"
          value={title}
          maxLength={GOAL_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Örn. B2 düzeyinde İngilizce, 10K koşu, kendi ürünümü yayınlamak…"
          className={INPUT}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="goal-horizon" className="mb-1 block text-sm font-medium text-ink">
            Vade
          </label>
          <select
            id="goal-horizon"
            value={horizon}
            onChange={(e) => setHorizon(e.target.value)}
            className={`${INPUT} min-h-11`}
          >
            {Object.entries(GOAL_HORIZON_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="goal-status" className="mb-1 block text-sm font-medium text-ink">
            Durum
          </label>
          <select
            id="goal-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={`${INPUT} min-h-11`}
          >
            {Object.entries(GOAL_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="goal-category" className="mb-1 block text-sm font-medium text-ink">
            Alan / Kategori <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </label>
          <input
            id="goal-category"
            type="text"
            value={category}
            maxLength={GOAL_CATEGORY_MAX}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Kariyer, Sağlık, Akademik…"
            className={INPUT}
          />
        </div>

        <div>
          <label htmlFor="goal-parent" className="mb-1 block text-sm font-medium text-ink">
            Üst Hedef <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </label>
          <select
            id="goal-parent"
            value={parentGoalId}
            onChange={(e) => setParentGoalId(e.target.value)}
            className={`${INPUT} min-h-11`}
          >
            <option value="">Üst hedef yok</option>
            {parentCandidates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="goal-start" className="mb-1 block text-sm font-medium text-ink">
            Başlangıç Tarihi
          </label>
          <input
            id="goal-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={`${INPUT} min-h-11`}
          />
        </div>
        <div>
          <label htmlFor="goal-target" className="mb-1 block text-sm font-medium text-ink">
            Hedef Tarihi
          </label>
          <input
            id="goal-target"
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className={`${INPUT} min-h-11`}
          />
        </div>
      </div>

      <div>
        <label htmlFor="goal-desc" className="mb-1 block text-sm font-medium text-ink">
          Açıklama / Neden Önemli?
        </label>
        <textarea
          id="goal-desc"
          rows={3}
          value={description}
          maxLength={GOAL_DESC_MAX}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Bu hedefe ulaştığında hayatında ne değişecek?"
          className={INPUT}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
        >
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
        >
          {saving ? 'Kaydediliyor…' : goal ? 'Güncelle' : 'Hedefi Oluştur'}
        </button>
      </div>
    </form>
  )
}

export function ProjectFormModal({
  open,
  onClose,
  project = null,
  defaultGoalId = null,
  goals = [],
  milestones = [],
}) {
  return (
    <Modal open={open} onClose={onClose} title={project ? 'Projeyi Düzenle' : 'Yeni Proje'}>
      <ProjectForm
        key={project?.id ?? defaultGoalId ?? 'new-proj'}
        project={project}
        defaultGoalId={defaultGoalId}
        goals={goals}
        milestones={milestones}
        onClose={onClose}
      />
    </Modal>
  )
}

function ProjectForm({ project, defaultGoalId, goals, milestones, onClose }) {
  const [title, setTitle] = useState(project?.title ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [status, setStatus] = useState(project?.status ?? PROJECT_STATUS.ACTIVE)
  const [goalId, setGoalId] = useState(project?.goalId ?? defaultGoalId ?? '')
  const [milestoneId, setMilestoneId] = useState(project?.milestoneId ?? '')
  const [targetDate, setTargetDate] = useState(project?.targetDate ?? '')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const goalMilestones = goalId ? milestones.filter((m) => m.goalId === goalId) : []

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        title,
        description,
        status,
        goalId: goalId || null,
        milestoneId: goalMilestones.some((m) => m.id === milestoneId) ? milestoneId : null,
        targetDate: targetDate || null,
      }
      if (project) await updateProject(project.id, payload)
      else await createProject(payload)
      onClose()
    } catch (err) {
      setError(err instanceof GoalServiceError ? err.message : 'Proje kaydedilemedi.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="proj-title" className="mb-1 block text-sm font-medium text-ink">
          Proje Adı
        </label>
        <input
          id="proj-title"
          type="text"
          value={title}
          maxLength={GOAL_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Örn. Portföy Sitesi, Vize Hazırlık Paketi…"
          className={INPUT}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="proj-goal" className="mb-1 block text-sm font-medium text-ink">
            Bağlı Hedef
          </label>
          <select
            id="proj-goal"
            value={goalId}
            onChange={(e) => {
              setGoalId(e.target.value)
              setMilestoneId('')
            }}
            className={`${INPUT} min-h-11`}
          >
            <option value="">Hedefe bağlı değil</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="proj-ms" className="mb-1 block text-sm font-medium text-ink">
            Kilometre Taşı
          </label>
          <select
            id="proj-ms"
            value={milestoneId}
            disabled={!goalId || goalMilestones.length === 0}
            onChange={(e) => setMilestoneId(e.target.value)}
            className={`${INPUT} min-h-11 disabled:opacity-60`}
          >
            <option value="">Seçilmedi</option>
            {goalMilestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="proj-status" className="mb-1 block text-sm font-medium text-ink">
            Durum
          </label>
          <select
            id="proj-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={`${INPUT} min-h-11`}
          >
            {Object.entries(GOAL_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="proj-date" className="mb-1 block text-sm font-medium text-ink">
            Hedef Tarih
          </label>
          <input
            id="proj-date"
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className={`${INPUT} min-h-11`}
          />
        </div>
      </div>

      <div>
        <label htmlFor="proj-desc" className="mb-1 block text-sm font-medium text-ink">
          Açıklama
        </label>
        <textarea
          id="proj-desc"
          rows={2}
          value={description}
          maxLength={GOAL_DESC_MAX}
          onChange={(e) => setDescription(e.target.value)}
          className={INPUT}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
        >
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
        >
          {saving ? 'Kaydediliyor…' : project ? 'Güncelle' : 'Projeyi Oluştur'}
        </button>
      </div>
    </form>
  )
}

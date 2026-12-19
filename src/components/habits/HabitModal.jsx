import { useEffect, useRef, useState } from 'react'
import Modal from '../common/Modal.jsx'
import {
  HABIT_CATEGORY_MAX,
  HABIT_DESC_MAX,
  HABIT_FREQUENCY,
  HABIT_TITLE_MAX,
  HabitServiceError,
  createHabit,
  updateHabit,
} from '../../db/habitService.js'

const INPUT =
  'w-full rounded-lg border border-leaf-200 bg-white px-3 py-2.5 text-sm text-ink focus:border-forest-700 focus:outline-none'

// Pazartesi-başlangıçlı haftanın günleri (JS getDay() karşılığı)
const DAY_CHOICES = [
  { day: 1, label: 'Pzt' },
  { day: 2, label: 'Sal' },
  { day: 3, label: 'Çar' },
  { day: 4, label: 'Per' },
  { day: 5, label: 'Cum' },
  { day: 6, label: 'Cmt' },
  { day: 0, label: 'Paz' },
]

export default function HabitModal({ open, onClose, habit = null, goals = [] }) {
  return (
    <Modal open={open} onClose={onClose} title={habit ? 'Alışkanlığı Düzenle' : 'Yeni Alışkanlık'}>
      <HabitForm key={habit?.id ?? 'new'} habit={habit} goals={goals} onClose={onClose} />
    </Modal>
  )
}

function HabitForm({ habit, goals, onClose }) {
  const titleRef = useRef(null)
  const [title, setTitle] = useState(habit?.title ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [category, setCategory] = useState(habit?.category ?? '')
  const [frequencyType, setFrequencyType] = useState(habit?.frequencyType ?? HABIT_FREQUENCY.DAILY)
  const [targetDaysOfWeek, setTargetDaysOfWeek] = useState(
    habit?.targetDaysOfWeek?.length ? habit.targetDaysOfWeek : [1, 3, 5]
  )
  const [targetPerWeek, setTargetPerWeek] = useState(habit?.targetPerWeek ?? 3)
  const [goalId, setGoalId] = useState(habit?.goalId ?? '')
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

  function toggleDay(day) {
    setTargetDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        title,
        description,
        category,
        frequencyType,
        targetDaysOfWeek:
          frequencyType === HABIT_FREQUENCY.CUSTOM ? targetDaysOfWeek : [0, 1, 2, 3, 4, 5, 6],
        targetPerWeek: frequencyType === HABIT_FREQUENCY.WEEKLY ? Number(targetPerWeek) : 7,
        goalId: goalId || null,
      }
      if (habit) await updateHabit(habit.id, payload)
      else await createHabit(payload)
      onClose()
    } catch (err) {
      setError(err instanceof HabitServiceError ? err.message : 'Alışkanlık kaydedilemedi.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="habit-title" className="mb-1 block text-sm font-medium text-ink">
          Alışkanlık Adı
        </label>
        <input
          ref={titleRef}
          id="habit-title"
          type="text"
          value={title}
          maxLength={HABIT_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Örn. 20 dakika kitap oku, yürüyüş yap, dil pratiği…"
          className={INPUT}
        />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Sıklık</legend>
        <div className="grid grid-cols-3 gap-2">
          {[
            { key: HABIT_FREQUENCY.DAILY, label: 'Her Gün' },
            { key: HABIT_FREQUENCY.WEEKLY, label: 'Haftalık' },
            { key: HABIT_FREQUENCY.CUSTOM, label: 'Belirli Günler' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={frequencyType === opt.key}
              onClick={() => setFrequencyType(opt.key)}
              className={`min-h-11 rounded-lg border px-2 text-xs font-medium transition-colors sm:text-sm ${
                frequencyType === opt.key
                  ? 'border-forest-800 bg-leaf-100 text-forest-900'
                  : 'border-leaf-200 text-ink-soft hover:bg-paper'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>

      {frequencyType === HABIT_FREQUENCY.WEEKLY && (
        <div>
          <label htmlFor="habit-per-week" className="mb-1 block text-sm font-medium text-ink">
            Haftada Kaç Gün? ({targetPerWeek} gün)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={targetPerWeek === n}
                onClick={() => setTargetPerWeek(n)}
                className={`h-11 w-11 rounded-lg text-sm font-medium transition-colors ${
                  targetPerWeek === n
                    ? 'bg-forest-800 text-white'
                    : 'border border-leaf-200 bg-white text-ink hover:bg-leaf-100'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {frequencyType === HABIT_FREQUENCY.CUSTOM && (
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Hangi Günler?</p>
          <div className="flex flex-wrap gap-1.5">
            {DAY_CHOICES.map(({ day, label }) => {
              const selected = targetDaysOfWeek.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleDay(day)}
                  className={`min-h-11 min-w-11 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-forest-800 text-white'
                      : 'border border-leaf-200 bg-white text-ink hover:bg-leaf-100'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="habit-cat" className="mb-1 block text-sm font-medium text-ink">
            Kategori <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </label>
          <input
            id="habit-cat"
            type="text"
            value={category}
            maxLength={HABIT_CATEGORY_MAX}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Sağlık, Zihin, Dil…"
            className={INPUT}
          />
        </div>

        <div>
          <label htmlFor="habit-goal" className="mb-1 block text-sm font-medium text-ink">
            Bağlı Hedef <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </label>
          <select
            id="habit-goal"
            value={goalId}
            onChange={(e) => setGoalId(e.target.value)}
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
      </div>

      <div>
        <label htmlFor="habit-desc" className="mb-1 block text-sm font-medium text-ink">
          Kısa Not / Tetikleyici <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
        </label>
        <textarea
          id="habit-desc"
          rows={2}
          value={description}
          maxLength={HABIT_DESC_MAX}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Örn. Kahvaltıdan hemen sonra, yatmadan önce…"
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
          {saving ? 'Kaydediliyor…' : habit ? 'Güncelle' : 'Alışkanlığı Ekle'}
        </button>
      </div>
    </form>
  )
}

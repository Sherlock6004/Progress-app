import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Modal from '../common/Modal.jsx'
import { getCategories } from '../../db/taskService.js'
import { getGoals } from '../../db/goalService.js'
import {
  ACTION_NOTE_MAX,
  ACTION_TITLE_MAX,
  TakingActionError,
  createTakingAction,
  updateTakingAction,
} from '../../db/takingActionService.js'
import { localDateKey } from '../../utils/dateUtils.js'

const INPUT =
  'w-full rounded-lg border border-leaf-200 bg-white px-3 py-2.5 text-sm text-ink focus:border-forest-700 focus:outline-none'

// entry verilmişse düzenleme, verilmemişse yeni kayıt oluşturma modunda açılır.
export default function ActionEntryModal({ open, onClose, entry = null }) {
  const isEdit = Boolean(entry)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Adımı Düzenle' : 'Yeni İlk Adım Kaydet'}
    >
      <ActionEntryForm key={entry?.id ?? 'new'} entry={entry} onClose={onClose} />
    </Modal>
  )
}

function ActionEntryForm({ entry, onClose }) {
  const categories = useLiveQuery(() => getCategories(), [])
  const goals = useLiveQuery(() => getGoals(), [])
  const titleInputRef = useRef(null)

  const [title, setTitle] = useState(entry?.title ?? '')
  const [actionDate, setActionDate] = useState(entry?.actionDate ?? localDateKey(new Date()))
  const [note, setNote] = useState(entry?.note ?? '')
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? null)
  const [goalId, setGoalId] = useState(entry?.goalId ?? '')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  // Yalnızca masaüstü ekranlarda otomatik odakla; mobilde klavye ekranı kaplamasın.
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: fine) and (min-width: 768px)').matches
    ) {
      titleInputRef.current?.focus()
    }
  }, [])

  // Düzenlenen kaydın kategorisi sonradan silinmişse seçim listesinde "Yok" olarak görünür.
  const activeCategoryId =
    categoryId && categories?.some((c) => c.id === categoryId) ? categoryId : null

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        title,
        actionDate,
        note,
        categoryId: activeCategoryId,
        goalId: goalId || null,
      }
      if (entry) {
        await updateTakingAction(entry.id, payload)
      } else {
        await createTakingAction(payload)
      }
      onClose()
    } catch (err) {
      if (err instanceof TakingActionError) {
        setError(err.message)
      } else {
        console.error(err)
        setError('Beklenmeyen bir hata oluştu. Lütfen tekrar dene.')
      }
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="action-entry-title" className="mb-1.5 block text-sm font-medium text-ink">
          Hangi adım için harekete geçtin?
        </label>
        <input
          ref={titleInputRef}
          id="action-entry-title"
          type="text"
          value={title}
          maxLength={ACTION_TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Örn. Spor salonuna yazıldım, gitara başladım…"
          className={INPUT}
        />
      </div>

      <div>
        <label htmlFor="action-entry-date" className="mb-1.5 block text-sm font-medium text-ink">
          Tarih
        </label>
        <input
          id="action-entry-date"
          type="date"
          value={actionDate}
          onChange={(event) => setActionDate(event.target.value)}
          className={`${INPUT} min-h-11`}
        />
      </div>

      <div>
        <label htmlFor="action-entry-note" className="mb-1.5 block text-sm font-medium text-ink">
          Kısa yansıtma <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
        </label>
        <textarea
          id="action-entry-note"
          rows={3}
          value={note}
          maxLength={ACTION_NOTE_MAX}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ne zamandır erteliyordun? Bu ilk adımı atmak senin için neden önemliydi?"
          className={INPUT}
        />
        {note.length > ACTION_NOTE_MAX - 150 && (
          <p className="mt-1 text-right text-xs tabular-nums text-ink-soft">
            {note.length} / {ACTION_NOTE_MAX}
          </p>
        )}
      </div>

      {categories && categories.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink">
            Kategori <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={activeCategoryId === null}
              onClick={() => setCategoryId(null)}
              className={`min-h-11 rounded-full border px-3.5 text-sm transition-colors ${
                activeCategoryId === null
                  ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                  : 'border-leaf-200 text-ink-soft hover:bg-paper'
              }`}
            >
              Yok
            </button>
            {categories.map((c) => {
              const selected = activeCategoryId === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCategoryId(c.id)}
                  className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors ${
                    selected
                      ? 'border-forest-800 bg-leaf-100 font-medium text-forest-900'
                      : 'border-leaf-200 text-ink-soft hover:bg-paper'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      {goals && goals.length > 0 && (
        <div>
          <label htmlFor="action-entry-goal" className="mb-1.5 block text-sm font-medium text-ink">
            İlgili Hedef <span className="font-normal text-ink-soft">(isteğe bağlı)</span>
          </label>
          <select
            id="action-entry-goal"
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
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="min-h-11 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200 disabled:opacity-50"
        >
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim() || !actionDate}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
        >
          {saving ? 'Kaydediliyor…' : entry ? 'Değişiklikleri Kaydet' : 'Adımı Kaydet'}
        </button>
      </div>
    </form>
  )
}

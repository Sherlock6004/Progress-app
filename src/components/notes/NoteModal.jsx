import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Modal from '../common/Modal.jsx'
import { getGoals, getProjects } from '../../db/goalService.js'
import {
  NOTE_CATEGORY_MAX,
  NOTE_CONTENT_MAX,
  NOTE_TITLE_MAX,
  NoteServiceError,
  createNote,
  updateNote,
} from '../../db/noteService.js'
import { TASK_STATUS, getTasksWithSubtasks } from '../../db/taskService.js'

const INPUT =
  'w-full rounded-lg border border-leaf-200 bg-white px-3 py-2.5 text-sm text-ink focus:border-forest-700 focus:outline-none'

export default function NoteModal({
  open,
  onClose,
  note = null,
  defaults = {},
}) {
  return (
    <Modal open={open} onClose={onClose} title={note ? 'Notu Düzenle' : 'Hızlı Not / Fikir'}>
      <NoteForm key={note?.id ?? 'new-note'} note={note} defaults={defaults} onClose={onClose} />
    </Modal>
  )
}

function NoteForm({ note, defaults, onClose }) {
  const titleRef = useRef(null)
  const goals = useLiveQuery(() => getGoals(), [])
  const projects = useLiveQuery(() => getProjects(), [])
  const activeTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.ACTIVE), [])
  const backlogTasks = useLiveQuery(() => getTasksWithSubtasks(TASK_STATUS.BACKLOG), [])

  const [title, setTitle] = useState(note?.title ?? defaults.title ?? '')
  const [content, setContent] = useState(note?.content ?? defaults.content ?? '')
  const [category, setCategory] = useState(note?.category ?? defaults.category ?? '')
  const [tagsText, setTagsText] = useState((note?.tags ?? defaults.tags ?? []).join(', '))
  const [pinned, setPinned] = useState(note?.pinned ?? false)
  const [archived, setArchived] = useState(note?.archived ?? false)
  const [linkedGoalId, setLinkedGoalId] = useState(note?.linkedGoalId ?? defaults.linkedGoalId ?? '')
  const [linkedProjectId, setLinkedProjectId] = useState(
    note?.linkedProjectId ?? defaults.linkedProjectId ?? ''
  )
  const [linkedTaskId, setLinkedTaskId] = useState(note?.linkedTaskId ?? defaults.linkedTaskId ?? '')
  const [dailyDate, setDailyDate] = useState(note?.dailyDate ?? defaults.dailyDate ?? '')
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

  const tasks = [...(activeTasks ?? []), ...(backlogTasks ?? [])]

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        title,
        content,
        category,
        tags: tagsText,
        pinned,
        archived,
        linkedGoalId: linkedGoalId || null,
        linkedProjectId: linkedProjectId || null,
        linkedTaskId: linkedTaskId || null,
        dailyDate: dailyDate || null,
      }
      if (note) await updateNote(note.id, payload)
      else await createNote(payload)
      onClose()
    } catch (err) {
      setError(err instanceof NoteServiceError ? err.message : 'Not kaydedilemedi.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="note-title" className="mb-1 block text-sm font-medium text-ink">
          Başlık
        </label>
        <input
          ref={titleRef}
          id="note-title"
          type="text"
          value={title}
          maxLength={NOTE_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Kısa başlık (boş bırakırsan ilk satır kullanılır)"
          className={INPUT}
        />
      </div>

      <div>
        <label htmlFor="note-content" className="mb-1 block text-sm font-medium text-ink">
          İçerik{' '}
          <span className="font-normal text-xs text-ink-soft">
            (Markdown: # başlık, - [ ] kontrol listesi)
          </span>
        </label>
        <textarea
          id="note-content"
          rows={5}
          value={content}
          maxLength={NOTE_CONTENT_MAX}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Aklındaki fikri, öğrenme notunu veya kontrol listesini yaz…"
          className={INPUT}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="note-cat" className="mb-1 block text-sm font-medium text-ink">
            Kategori
          </label>
          <input
            id="note-cat"
            type="text"
            value={category}
            maxLength={NOTE_CATEGORY_MAX}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Fikir, Kitap, Proje, Günlük…"
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="note-tags" className="mb-1 block text-sm font-medium text-ink">
            Etiketler <span className="font-normal text-xs text-ink-soft">(virgülle ayır)</span>
          </label>
          <input
            id="note-tags"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="yazilim, fikir, kitap"
            className={INPUT}
          />
        </div>
      </div>

      {/* Bağlantılar */}
      <details className="rounded-lg border border-leaf-200 bg-paper p-3">
        <summary className="cursor-pointer text-xs font-semibold text-forest-900">
          Bağlantılar (Hedef, Proje, Görev, Tarih)
        </summary>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <select
            value={linkedGoalId}
            onChange={(e) => setLinkedGoalId(e.target.value)}
            aria-label="Bağlı hedef"
            className={`${INPUT} min-h-11`}
          >
            <option value="">Hedef bağı yok</option>
            {(goals ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                Hedef: {g.title}
              </option>
            ))}
          </select>

          <select
            value={linkedProjectId}
            onChange={(e) => setLinkedProjectId(e.target.value)}
            aria-label="Bağlı proje"
            className={`${INPUT} min-h-11`}
          >
            <option value="">Proje bağı yok</option>
            {(projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                Proje: {p.title}
              </option>
            ))}
          </select>

          <select
            value={linkedTaskId}
            onChange={(e) => setLinkedTaskId(e.target.value)}
            aria-label="Bağlı görev"
            className={`${INPUT} min-h-11`}
          >
            <option value="">Görev bağı yok</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                Görev: {t.title}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dailyDate}
            onChange={(e) => setDailyDate(e.target.value)}
            aria-label="Bağlı gün"
            className={`${INPUT} min-h-11`}
          />
        </div>
      </details>

      <div className="flex flex-wrap gap-4">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-5 w-5 accent-forest-800"
          />
          Üste sabitle
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
            className="h-5 w-5 accent-forest-800"
          />
          Fikir Arşivi'ne al
        </label>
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
          disabled={saving || (!title.trim() && !content.trim())}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
        >
          {saving ? 'Kaydediliyor…' : note ? 'Güncelle' : 'Notu Kaydet'}
        </button>
      </div>
    </form>
  )
}

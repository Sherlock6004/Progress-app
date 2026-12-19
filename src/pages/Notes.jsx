import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Archive,
  Calendar,
  FolderKanban,
  Link2,
  Pin,
  Search,
  Target,
} from 'lucide-react'
import Modal from '../components/common/Modal.jsx'
import NoteModal from '../components/notes/NoteModal.jsx'
import { getGoals, getProjects } from '../db/goalService.js'
import { deleteNote, filterNotes, updateNote } from '../db/noteService.js'
import { db } from '../db/database.js'

function formatTimestamp(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })
}

// Hafif, güvenli Markdown / kontrol listesi çizici (dangerouslySetInnerHTML kullanmaz).
function NoteContentView({ note }) {
  const lines = (note.content || '').split('\n')

  async function toggleChecklistLine(lineIndex) {
    const updatedLines = lines.map((line, idx) => {
      if (idx !== lineIndex) return line
      if (/^\s*-\s*\[\s\]\s/.test(line)) return line.replace(/-\s*\[\s\]/, '- [x]')
      if (/^\s*-\s*\[[xX]\]\s/.test(line)) return line.replace(/-\s*\[[xX]\]/, '- [ ]')
      return line
    })
    await updateNote(note.id, { content: updatedLines.join('\n') })
  }

  return (
    <div className="mt-2 space-y-1 text-sm text-ink-soft">
      {lines.slice(0, 12).map((line, idx) => {
        const unchecked = line.match(/^\s*-\s*\[\s\]\s+(.*)$/)
        const checked = line.match(/^\s*-\s*\[[xX]\]\s+(.*)$/)
        if (unchecked || checked) {
          const isDone = Boolean(checked)
          const label = (checked ?? unchecked)[1]
          return (
            <button
              key={idx}
              type="button"
              onClick={() => toggleChecklistLine(idx)}
              className="flex w-full items-start gap-2 rounded py-0.5 text-left hover:bg-paper"
            >
              <span
                className={`mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded border ${
                  isDone ? 'border-forest-800 bg-forest-800' : 'border-forest-700 bg-white'
                }`}
              />
              <span className={`break-words ${isDone ? 'line-through opacity-70' : 'text-ink'}`}>
                {label}
              </span>
            </button>
          )
        }
        if (line.startsWith('# ')) {
          return (
            <p key={idx} className="font-semibold text-forest-900">
              {line.slice(2)}
            </p>
          )
        }
        if (!line.trim()) return <div key={idx} className="h-1" />
        return (
          <p key={idx} className="break-words">
            {line}
          </p>
        )
      })}
      {lines.length > 12 && (
        <p className="text-xs italic text-ink-soft">… (+{lines.length - 12} satır)</p>
      )}
    </div>
  )
}

export default function Notes({ onNavigate }) {
  const allNotes = useLiveQuery(() => db.notes.toArray(), [])
  const goals = useLiveQuery(() => getGoals(), [])
  const projects = useLiveQuery(() => getProjects(), [])
  const tasks = useLiveQuery(() => db.tasks.toArray(), [])

  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState('active') // 'active' | 'archived'
  const [pinnedOnly, setPinnedOnly] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingNote, setEditingNote] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  if (allNotes === undefined || goals === undefined || projects === undefined || tasks === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  const goalById = new Map(goals.map((g) => [g.id, g]))
  const projectById = new Map(projects.map((p) => [p.id, p]))
  const taskById = new Map(tasks.filter((t) => !t.isDeleted).map((t) => [t.id, t]))

  const categories = [...new Set(allNotes.map((n) => n.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'tr')
  )
  const tags = [...new Set(allNotes.flatMap((n) => n.tags ?? []))].sort((a, b) =>
    a.localeCompare(b, 'tr')
  )

  const activeCount = allNotes.filter((n) => !n.archived).length
  const archivedCount = allNotes.filter((n) => n.archived).length

  const visible = filterNotes(allNotes, {
    query,
    archived: viewMode === 'archived',
    pinnedOnly,
    category: categoryFilter,
    tag: tagFilter,
  })

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    await deleteNote(deleteTarget.id)
    setDeleteTarget(null)
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-forest-900">Notlar ve Fikirler</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Hızlı not al, fikirlerini etiketle ve hedeflerinle ilişkilendir.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingNote(null)
            setModalOpen(true)
          }}
          className="min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
        >
          + Yeni Not
        </button>
      </header>

      {/* Arama ve Sekmeler */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Başlık, içerik veya etiketlerde ara…"
            aria-label="Notlarda ara"
            className="min-h-11 w-full rounded-xl border border-leaf-200 bg-white pl-9 pr-3 text-sm focus:border-forest-700 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" className="flex flex-1 gap-1 rounded-xl bg-leaf-100 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'active'}
              onClick={() => setViewMode('active')}
              className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
                viewMode === 'active' ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
              }`}
            >
              Notlar ({activeCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'archived'}
              onClick={() => setViewMode('archived')}
              className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
                viewMode === 'archived' ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
              }`}
            >
              Fikir Arşivi ({archivedCount})
            </button>
          </div>

          <button
            type="button"
            aria-pressed={pinnedOnly}
            onClick={() => setPinnedOnly((v) => !v)}
            className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium transition-colors ${
              pinnedOnly
                ? 'border-forest-800 bg-leaf-100 text-forest-900'
                : 'border-leaf-200 bg-white text-ink-soft hover:bg-paper'
            }`}
          >
            <Pin className="h-4 w-4" />
            Sabitli
          </button>
        </div>

        {(categories.length > 0 || tags.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Kategori filtresi"
                className="min-h-11 rounded-lg border border-leaf-200 bg-white px-3 text-xs text-ink"
              >
                <option value="all">Tüm Kategoriler</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            {tags.length > 0 && (
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                aria-label="Etiket filtresi"
                className="min-h-11 rounded-lg border border-leaf-200 bg-white px-3 text-xs text-ink"
              >
                <option value="all">Tüm Etiketler</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <section className="rounded-xl border border-dashed border-leaf-200 bg-white/70 px-5 py-10 text-center">
          <h2 className="text-base font-semibold text-forest-900">
            {query ? 'Aramana uygun not bulunamadı' : viewMode === 'archived' ? 'Fikir Arşivi boş' : 'Henüz not eklenmedi'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-soft">
            Aklına gelen fikirleri, öğrenme notlarını veya kontrol listelerini anında kaydedip hedeflerine bağlayabilirsin.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((note) => {
            const linkedGoal = note.linkedGoalId ? goalById.get(note.linkedGoalId) : null
            const linkedProject = note.linkedProjectId ? projectById.get(note.linkedProjectId) : null
            const linkedTask = note.linkedTaskId ? taskById.get(note.linkedTaskId) : null

            return (
              <article
                key={note.id}
                className="flex flex-col rounded-xl border border-leaf-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {note.pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2 py-0.5 text-[11px] font-medium text-forest-900">
                          <Pin className="h-3 w-3" />
                          Sabitli
                        </span>
                      )}
                      {note.category && (
                        <span className="rounded-full border border-leaf-200 px-2 py-0.5 text-[11px] text-ink-soft">
                          {note.category}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 break-words text-base font-semibold text-forest-900">
                      {note.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => updateNote(note.id, { pinned: !note.pinned })}
                    aria-label={note.pinned ? 'Sabitlemeyi kaldır' : 'Üste sabitle'}
                    className={`-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                      note.pinned ? 'text-forest-800 bg-leaf-100/70' : 'text-ink-soft hover:bg-paper'
                    }`}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                </div>

                {note.content && <NoteContentView note={note} />}

                {/* Etiketler ve Bağlı Öğeler */}
                {(note.tags?.length > 0 || linkedGoal || linkedProject || linkedTask || note.dailyDate) && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(note.tags ?? []).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTagFilter(t)}
                        className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-forest-800 hover:bg-leaf-100"
                      >
                        #{t}
                      </button>
                    ))}
                    {linkedGoal && (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('goals', { goalId: linkedGoal.id })}
                        className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 text-[11px] font-medium text-forest-900"
                      >
                        <Target className="h-3 w-3" />
                        {linkedGoal.title}
                      </button>
                    )}
                    {linkedProject && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate?.('goals', { goalId: linkedProject.goalId ?? null })
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 text-[11px] font-medium text-forest-900"
                      >
                        <FolderKanban className="h-3 w-3" />
                        {linkedProject.title}
                      </button>
                    )}
                    {linkedTask && (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('tasks')}
                        className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2 py-0.5 text-[11px] font-medium text-forest-900"
                      >
                        <Link2 className="h-3 w-3" />
                        {linkedTask.title}
                      </button>
                    )}
                    {note.dailyDate && (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('daily', { date: note.dailyDate })}
                        className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2 py-0.5 text-[11px] font-medium text-forest-900"
                      >
                        <Calendar className="h-3 w-3" />
                        {note.dailyDate}
                      </button>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-leaf-100 pt-2">
                    <span className="text-[11px] text-ink-soft">
                      Güncelleme: {formatTimestamp(note.updatedAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(note)
                          setModalOpen(true)
                        }}
                        className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-forest-800 hover:bg-leaf-100"
                      >
                        Düzenle
                      </button>
                      <button
                        type="button"
                        onClick={() => updateNote(note.id, { archived: !note.archived })}
                        className="flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-paper"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {note.archived ? 'Çıkar' : 'Arşivle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(note)}
                        className="min-h-11 rounded-lg px-2.5 text-xs text-ink-soft hover:bg-red-50 hover:text-red-700"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <NoteModal open={modalOpen} onClose={() => setModalOpen(false)} note={editingNote} />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Not silinsin mi?"
      >
        <p className="text-sm text-ink-soft">
          "{deleteTarget?.title}" notu kalıcı olarak silinecek.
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

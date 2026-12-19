import { useState } from 'react'
import ProgressBar from '../common/ProgressBar.jsx'
import Modal from '../common/Modal.jsx'
import SubtaskItem from './SubtaskItem.jsx'
import {
  ERROR_CODES,
  TASK_STATUS,
  TaskServiceError,
  addSubtask,
  changeTaskStatus,
  setSubtaskProgress,
  setTaskWeightMode,
  softDeleteSubtask,
  softDeleteTask,
  updateSubtask,
} from '../../db/taskService.js'

const FALLBACK_CATEGORY = { name: 'Kategorisiz', color: '#94a3b8' }

// Lucide "graduation-cap" ikonunun SVG yolları. Paket eklememek için satır içi çiziyoruz.
function GraduationCapIcon({ className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
      <path d="M22 10v6" />
      <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
    </svg>
  )
}

const BTN =
  'min-h-11 rounded-lg px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50'
const BTN_PRIMARY = `${BTN} bg-forest-800 text-white hover:bg-forest-900`
const BTN_SOFT = `${BTN} bg-leaf-100 text-forest-900 hover:bg-leaf-200`

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Bu bileşen veritabanına dokunmaz: tüm işlemler taskService.js üzerinden yapılır.
// Veriyi (task + subtasks) üst bileşenden hazır alır; değişince useLiveQuery
// sayesinde üst bileşen yeniden çizilir ve kart kendiliğinden güncellenir.
export default function TaskCard({
  task,
  category,
  goal = null,
  project = null,
  defaultExpanded = false,
  onGoDashboard,
  onOpenGoal,
}) {
  const cat = category ?? FALLBACK_CATEGORY
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [error, setError] = useState(null)
  const [newTitle, setNewTitle] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const archived = task.status === TASK_STATUS.ARCHIVED
  const isCourse = task.type === 'course'
  // Ders kartlarında alt görev yerine "konu" denir.
  const itemWord = isCourse ? 'konu' : 'alt görev'
  const subtasks = task.subtasks ?? []
  const doneCount = subtasks.filter((s) => s.progress >= 100).length
  const isComplete = task.progress >= 100

  // Servis hatalarını yakalayıp kartın içinde gösterir. Başarılıysa true döner.
  async function run(action) {
    setError(null)
    try {
      await action()
      return true
    } catch (err) {
      if (err instanceof TaskServiceError) {
        setError({ code: err.code, message: err.message })
      } else {
        console.error(err)
        setError({ code: 'UNKNOWN', message: 'Beklenmeyen bir hata oluştu. Lütfen tekrar dene.' })
      }
      return false
    }
  }

  const move = (status) => run(() => changeTaskStatus(task.id, status))

  async function handleAddSubtask(event) {
    event.preventDefault()
    const title = newTitle.trim()
    if (!title) return
    const ok = await run(() => addSubtask(task.id, { title }))
    if (ok) setNewTitle('')
  }

  async function handleDelete() {
    setConfirmDelete(false)
    await run(() => softDeleteTask(task.id))
  }

  return (
    <article className="rounded-xl border border-leaf-200 bg-white p-4 shadow-sm">
      {/* Başlık alanı: tıklayınca alt görevleri aç/kapat.
          (Klavye için içteki ok düğmesi kullanılır; tıklaması üstteki div'e kabarcıklanır.) */}
      <div
        onClick={() => setExpanded((value) => !value)}
        className="flex cursor-pointer items-start gap-3"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{ backgroundColor: `${cat.color}1f`, color: cat.color }}
            >
              {cat.name}
            </span>
            {isCourse && (
              <span
                title="Üniversite dersi"
                className="inline-flex items-center gap-1 rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-forest-900"
              >
                <GraduationCapIcon className="h-3.5 w-3.5" />
                Ders
              </span>
            )}
            {goal && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenGoal?.(goal.id)
                }}
                className="inline-flex items-center rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-200"
              >
                Hedef: {goal.title}
              </button>
            )}
            {project && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenGoal?.(project.goalId ?? null)
                }}
                className="inline-flex items-center rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-leaf-100"
              >
                Proje: {project.title}
              </button>
            )}
          </div>
          <h3 className="mt-1.5 break-words text-base font-semibold text-forest-900">
            {task.title}
          </h3>
          <p className="mt-0.5 text-xs text-ink-soft">
            {subtasks.length === 0
              ? isCourse
                ? 'Konu yok'
                : 'Alt görev yok'
              : `${doneCount} / ${subtasks.length} ${itemWord} tamamlandı`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-2xl font-semibold tabular-nums" style={{ color: cat.color }}>
            %{task.progress}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${isCourse ? 'Konuları' : 'Alt görevleri'} ${expanded ? 'gizle' : 'göster'}`}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-leaf-100"
          >
            <svg
              viewBox="0 0 24 24"
              className={`h-5 w-5 transition-transform ${expanded ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-3">
        <ProgressBar value={task.progress} color={cat.color} label={`${task.title} ilerlemesi`} />
      </div>

      {archived && (
        <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-xs text-forest-900">
          {task.completedAt
            ? `Tamamlandı · ${formatDate(task.completedAt)}`
            : 'Tamamlanmadan arşivlendi'}
        </p>
      )}

      {!archived && isComplete && (
        <p className="mt-3 rounded-lg bg-leaf-100 px-3 py-2 text-xs text-forest-900">
          {isCourse ? 'Tüm konular tamamlandı' : 'Tüm alt görevler tamamlandı'}. "Tamamla ve
          Arşivle" ile {isCourse ? 'dersi' : 'görevi'} bitirebilirsin.
        </p>
      )}

      {expanded && (
        <div className="mt-4 space-y-3">
          {/* Eşit / özel ağırlık anahtarı */}
          <div className="flex items-start justify-between gap-3 rounded-lg bg-paper px-3 py-2.5">
            <div>
              <p className="text-sm font-medium text-ink">Özel ağırlık</p>
              <p className="text-xs text-ink-soft">
                {task.useCustomWeights
                  ? isCourse
                    ? 'Her konunun payını (vize, final, kredi gibi) kendin belirlersin.'
                    : 'Her alt görevin payını kendin belirlersin.'
                  : isCourse
                    ? 'Tüm konular eşit sayılır.'
                    : 'Tüm alt görevler eşit sayılır.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={task.useCustomWeights}
              aria-label="Özel ağırlık"
              disabled={archived}
              onClick={() => run(() => setTaskWeightMode(task.id, !task.useCustomWeights))}
              className="-my-2 -mr-1 flex h-11 w-12 shrink-0 items-center justify-center rounded-lg disabled:opacity-50"
            >
              <span
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  task.useCustomWeights ? 'bg-forest-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    task.useCustomWeights ? 'translate-x-5' : ''
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Alt görev listesi */}
          {subtasks.length === 0 ? (
            <p className="text-sm text-ink-soft">
              {isCourse
                ? 'Henüz konu yok. Dersin ilerlemesi, konu ekleyip öğrendikçe %’lerini artırdıkça otomatik hesaplanır.'
                : 'Henüz alt görev yok. İlerleme yüzdesi, alt görev ekleyip onları ilerlettikçe otomatik hesaplanır.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {subtasks.map((subtask) => (
                <SubtaskItem
                  key={subtask.id}
                  subtask={subtask}
                  useCustomWeights={task.useCustomWeights}
                  disabled={archived}
                  kind={isCourse ? 'topic' : 'subtask'}
                  color={cat.color}
                  onProgress={(id, value) => run(() => setSubtaskProgress(id, value))}
                  onUpdate={(id, changes) => run(() => updateSubtask(id, changes))}
                  onDelete={(id) => run(() => softDeleteSubtask(id))}
                />
              ))}
            </ul>
          )}

          {/* Yeni alt görev */}
          {!archived && (
            <form onSubmit={handleAddSubtask} className="flex gap-2">
              <input
                type="text"
                value={newTitle}
                maxLength={120}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder={isCourse ? 'Yeni konu ekle…' : 'Yeni alt görev ekle…'}
                aria-label={isCourse ? 'Yeni konu başlığı' : 'Yeni alt görev başlığı'}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-leaf-200 px-3 py-2 text-sm focus:border-forest-700 focus:outline-none"
              />
              <button type="submit" disabled={!newTitle.trim()} className={BTN_SOFT}>
                Ekle
              </button>
            </form>
          )}
        </div>
      )}

      {/* Hata / uyarı alanı */}
      {error && (
        <div
          role="alert"
          className={`mt-4 rounded-lg border px-3 py-2.5 text-sm ${
            error.code === ERROR_CODES.ACTIVE_LIMIT
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <p>{error.message}</p>
          {error.code === ERROR_CODES.ACTIVE_LIMIT && onGoDashboard && (
            <button
              type="button"
              onClick={onGoDashboard}
              className="mt-2 min-h-11 rounded-md bg-amber-100 px-3.5 py-2 text-xs font-medium hover:bg-amber-200"
            >
              Ana Panele git
            </button>
          )}
        </div>
      )}

      {/* Statü aksiyonları */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {task.status === TASK_STATUS.ACTIVE && (
          <button type="button" onClick={() => move(TASK_STATUS.BACKLOG)} className={BTN_SOFT}>
            Beklemeye Al
          </button>
        )}
        {task.status !== TASK_STATUS.ACTIVE && (
          <button type="button" onClick={() => move(TASK_STATUS.ACTIVE)} className={BTN_PRIMARY}>
            Aktifleştir
          </button>
        )}
        {task.status === TASK_STATUS.ARCHIVED ? (
          <button type="button" onClick={() => move(TASK_STATUS.BACKLOG)} className={BTN_SOFT}>
            Havuza Al
          </button>
        ) : (
          <button
            type="button"
            onClick={() => move(TASK_STATUS.ARCHIVED)}
            className={isComplete ? BTN_PRIMARY : BTN_SOFT}
          >
            {isComplete ? 'Tamamla ve Arşivle' : 'Arşivle'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="ml-auto min-h-11 min-w-11 rounded-lg px-3 text-sm text-ink-soft hover:bg-red-50 hover:text-red-700"
        >
          Sil
        </button>
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={isCourse ? 'Ders silinsin mi?' : 'Görev silinsin mi?'}>
        <p className="text-sm text-ink-soft">
          "{task.title}" ve bütün {isCourse ? 'konuları' : 'alt görevleri'} listelerden kaldırılacak.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmDelete(false)} className={BTN_SOFT}>
            Vazgeç
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className={`${BTN} bg-red-600 text-white hover:bg-red-700`}
          >
            Sil
          </button>
        </div>
      </Modal>
    </article>
  )
}

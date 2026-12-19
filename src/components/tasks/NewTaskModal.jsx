import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Modal from '../common/Modal.jsx'
import {
  MAX_ACTIVE_TASKS,
  TASK_STATUS,
  TASK_TYPE,
  TITLE_MAX,
  TaskServiceError,
  createCategory,
  createTask,
  getActiveTaskCount,
  getCategories,
  getUniversityCategory,
} from '../../db/taskService.js'

const SWATCHES = [
  '#2563eb', '#059669', '#d97706', '#7c3aed', '#0d9488',
  '#dc2626', '#4f46e5', '#db2777', '#65a30d', '#0891b2',
]

const INPUT =
  'w-full rounded-lg border border-leaf-200 px-3 py-2.5 text-sm focus:border-forest-700 focus:outline-none'

// Props:
//  - defaultStatus:   'active' | 'backlog' (slotlar doluysa otomatik havuza düşer)
//  - defaultType:     'standard' | 'course'
//  - lockCourseMode:  true ise modal "Yeni Ders Ekle" olur, tür 'course' sabitlenir
//                     ve kategori otomatik "Üniversite" olur (değiştirilemez).
//
// Modal kabuk, form ise ayrı bileşen: form modal kapalıyken hiç çizilmediği için
// her açılışta boş bir durumla başlar.
export default function NewTaskModal({
  open,
  onClose,
  defaultStatus = TASK_STATUS.BACKLOG,
  defaultType = TASK_TYPE.STANDARD,
  lockCourseMode = false,
}) {
  return (
    <Modal open={open} onClose={onClose} title={lockCourseMode ? 'Yeni Ders Ekle' : 'Yeni Görev'}>
      <NewTaskForm
        onClose={onClose}
        defaultStatus={defaultStatus}
        defaultType={defaultType}
        lockCourseMode={lockCourseMode}
      />
    </Modal>
  )
}

function NewTaskForm({ onClose, defaultStatus, defaultType, lockCourseMode }) {
  const categories = useLiveQuery(() => getCategories(), [])
  const activeCount = useLiveQuery(() => getActiveTaskCount(), [])
  const universityCategory = useLiveQuery(() => getUniversityCategory(), [])

  const type = lockCourseMode ? TASK_TYPE.COURSE : defaultType
  const isCourse = type === TASK_TYPE.COURSE

  const [title, setTitle] = useState('')
  const [pickedCategoryId, setPickedCategoryId] = useState(null)
  const [pickedStatus, setPickedStatus] = useState(null)
  const [useCustomWeights, setUseCustomWeights] = useState(false)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const [showNewCategory, setShowNewCategory] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryColor, setCategoryColor] = useState(SWATCHES[0])

  const slotsFull = activeCount !== undefined && activeCount >= MAX_ACTIVE_TASKS
  const status = slotsFull ? TASK_STATUS.BACKLOG : (pickedStatus ?? defaultStatus)

  // Ders modunda kategori kullanıcıya sorulmaz: her zaman Üniversite.
  // Normal modda kullanıcı seçmediyse ilk kategori varsayılan olur.
  const categoryId = lockCourseMode
    ? (universityCategory?.id ?? null)
    : (pickedCategoryId ?? categories?.[0]?.id ?? null)

  function showError(err) {
    if (err instanceof TaskServiceError) {
      setError(err.message)
    } else {
      console.error(err)
      setError('Beklenmeyen bir hata oluştu. Lütfen tekrar dene.')
    }
  }

  async function handleAddCategory() {
    setError(null)
    try {
      const created = await createCategory({ name: categoryName, color: categoryColor })
      setPickedCategoryId(created.id)
      setShowNewCategory(false)
      setCategoryName('')
    } catch (err) {
      showError(err)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await createTask({ title, categoryId, status, useCustomWeights, type })
      onClose()
    } catch (err) {
      showError(err)
      setSaving(false)
    }
  }

  if (categories === undefined || universityCategory === undefined) {
    return <p className="text-sm text-ink-soft">Yükleniyor…</p>
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Başlık */}
      <div>
        <label htmlFor="new-task-title" className="mb-1.5 block text-sm font-medium text-ink">
          {isCourse ? 'Ders Adı (Örn: Devre Analizi I)' : 'Başlık'}
        </label>
        <input
          id="new-task-title"
          type="text"
          value={title}
          maxLength={TITLE_MAX}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
          placeholder={isCourse ? 'Dersin adı' : 'Örn. Devre Analizi vize hazırlığı'}
          className={INPUT}
        />
      </div>

      {/* Kategori */}
      {lockCourseMode ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Kategori</p>
          {universityCategory ? (
            <span
              className="inline-flex items-center gap-2 rounded-full border border-forest-800 bg-leaf-100 px-3 py-1.5 text-sm font-medium text-forest-900"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: universityCategory.color }}
              />
              {universityCategory.name}
            </span>
          ) : (
            <p className="text-sm text-red-800">Üniversite sistem kategorisi bulunamadı.</p>
          )}
        </div>
      ) : (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink">Kategori</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const selected = c.id === categoryId
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPickedCategoryId(c.id)}
                  className={`flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors ${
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
            <button
              type="button"
              onClick={() => setShowNewCategory((value) => !value)}
              className="min-h-9 rounded-full border border-dashed border-forest-700 px-3 text-sm text-forest-800 hover:bg-leaf-100"
            >
              + Yeni kategori
            </button>
          </div>

          {showNewCategory && (
            <div className="mt-3 space-y-3 rounded-lg bg-paper p-3">
              <input
                type="text"
                value={categoryName}
                maxLength={40}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="Kategori adı"
                aria-label="Yeni kategori adı"
                className={INPUT}
              />
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kategori rengi">
                {SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={color === categoryColor}
                    aria-label={`Renk ${color}`}
                    onClick={() => setCategoryColor(color)}
                    className={`h-8 w-8 rounded-full ${
                      color === categoryColor ? 'ring-2 ring-forest-900 ring-offset-2' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddCategory}
                disabled={!categoryName.trim()}
                className="min-h-10 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
              >
                Kategoriyi ekle
              </button>
            </div>
          )}
        </fieldset>
      )}

      {/* Başlangıç durumu */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Başlangıç durumu</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label
            className={`flex items-start gap-2.5 rounded-lg border p-3 ${
              slotsFull ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
            } ${status === TASK_STATUS.ACTIVE ? 'border-forest-800 bg-leaf-100' : 'border-leaf-200'}`}
          >
            <input
              type="radio"
              name="status"
              checked={status === TASK_STATUS.ACTIVE}
              disabled={slotsFull}
              onChange={() => setPickedStatus(TASK_STATUS.ACTIVE)}
              className="mt-1"
            />
            <span className="text-sm">
              <span className="block font-medium text-ink">Aktif</span>
              <span className="block text-xs text-ink-soft">
                {slotsFull
                  ? `${MAX_ACTIVE_TASKS} slot dolu. Önce bir aktif görevi beklemeye al veya arşivle.`
                  : `Şimdi odaklanılacak (${activeCount ?? '…'} / ${MAX_ACTIVE_TASKS} slot dolu).`}
              </span>
            </span>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
              status === TASK_STATUS.BACKLOG ? 'border-forest-800 bg-leaf-100' : 'border-leaf-200'
            }`}
          >
            <input
              type="radio"
              name="status"
              checked={status === TASK_STATUS.BACKLOG}
              onChange={() => setPickedStatus(TASK_STATUS.BACKLOG)}
              className="mt-1"
            />
            <span className="text-sm">
              <span className="block font-medium text-ink">
                {isCourse ? 'Dönem Havuzu' : 'Bekleme Havuzu'}
              </span>
              <span className="block text-xs text-ink-soft">Sırası gelince aktifleştirirsin.</span>
            </span>
          </label>
        </div>
      </fieldset>

      {/* Ağırlık modu */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">İlerleme hesabı</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            {
              value: false,
              name: 'Eşit ağırlık',
              hint: isCourse ? 'Her konu aynı değerde.' : 'Her alt görev aynı değerde.',
            },
            {
              value: true,
              name: 'Özel ağırlık',
              hint: isCourse
                ? 'Konulara vize, final, kredi gibi farklı paylar ver.'
                : 'Zor işler daha çok pay alır.',
            },
          ].map((option) => (
            <label
              key={option.name}
              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
                useCustomWeights === option.value
                  ? 'border-forest-800 bg-leaf-100'
                  : 'border-leaf-200'
              }`}
            >
              <input
                type="radio"
                name="weights"
                checked={useCustomWeights === option.value}
                onChange={() => setUseCustomWeights(option.value)}
                className="mt-1"
              />
              <span className="text-sm">
                <span className="block font-medium text-ink">{option.name}</span>
                <span className="block text-xs text-ink-soft">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-10 rounded-lg bg-leaf-100 px-4 text-sm font-medium text-forest-900 hover:bg-leaf-200"
        >
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim() || !categoryId}
          className="min-h-10 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900 disabled:opacity-50"
        >
          {isCourse ? 'Dersi oluştur' : 'Görevi oluştur'}
        </button>
      </div>
    </form>
  )
}

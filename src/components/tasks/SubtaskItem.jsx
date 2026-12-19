import { useState } from 'react'

const QUICK_VALUES = [0, 25, 50, 75, 100]

// Aynı satır bileşeni hem "alt görev" hem de ders "konusu" için kullanılır;
// yalnızca erişilebilirlik etiketleri değişir.
const LABELS = {
  subtask: {
    title: 'Alt görev başlığı',
    progress: 'Alt görev ilerlemesi',
    weight: 'Alt görev ağırlığı',
    remove: 'Alt görevi sil',
  },
  topic: {
    title: 'Konu başlığı',
    progress: 'Konu ilerlemesi',
    weight: 'Konu ağırlığı',
    remove: 'Konuyu sil',
  },
}

// Bu bileşen veritabanını bilmez. Değişiklikleri üst bileşenin verdiği
// onProgress / onUpdate / onDelete fonksiyonlarıyla bildirir.
//
// "draft" (taslak) mantığı: kullanıcı yazarken/sürüklerken değer yalnızca bu
// bileşenin belleğinde durur; bırakınca (blur / pointerup) tek seferde kaydedilir.
// draft === null demek "ekranda veritabanındaki değer görünsün" demektir.

export default function SubtaskItem({
  subtask,
  useCustomWeights,
  disabled = false,
  kind = 'subtask',
  color = '#40916c',
  onProgress,
  onUpdate,
  onDelete,
}) {
  const labels = LABELS[kind] ?? LABELS.subtask
  const [titleDraft, setTitleDraft] = useState(null)
  const [weightDraft, setWeightDraft] = useState(null)
  const [progressDraft, setProgressDraft] = useState(null)

  const shownTitle = titleDraft ?? subtask.title
  const shownWeight = weightDraft ?? String(subtask.weight)
  const shownProgress = progressDraft ?? subtask.progress

  async function commitProgress() {
    if (progressDraft === null) return
    if (progressDraft !== subtask.progress) await onProgress(subtask.id, progressDraft)
    setProgressDraft(null)
  }

  async function commitTitle() {
    if (titleDraft === null) return
    const cleaned = titleDraft.trim()
    // Boş bırakılırsa eski başlığa dön, kaydetme.
    if (cleaned && cleaned !== subtask.title) await onUpdate(subtask.id, { title: cleaned })
    setTitleDraft(null)
  }

  async function commitWeight() {
    if (weightDraft === null) return
    const parsed = Number(weightDraft.replace(',', '.'))
    // Geçerli aralık kontrolünü servis yapar; hata mesajını üst bileşen gösterir.
    if (weightDraft.trim() !== '' && parsed !== subtask.weight) {
      await onUpdate(subtask.id, { weight: parsed })
    }
    setWeightDraft(null)
  }

  const blurOnEnter = (event) => {
    if (event.key === 'Enter') event.currentTarget.blur()
  }

  return (
    <li className="rounded-lg border border-leaf-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={shownTitle}
          maxLength={120}
          disabled={disabled}
          aria-label={labels.title}
          onChange={(event) => setTitleDraft(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={blurOnEnter}
          className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-ink hover:border-leaf-200 focus:border-forest-700 focus:outline-none disabled:hover:border-transparent"
        />
        <span
          className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums"
          style={{ color }}
        >
          %{shownProgress}
        </span>
        {!disabled && (
          <button
            type="button"
            onClick={() => onDelete(subtask.id)}
            aria-label={labels.remove}
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-red-50 hover:text-red-700"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={shownProgress}
        disabled={disabled}
        aria-label={labels.progress}
        onChange={(event) => setProgressDraft(Number(event.target.value))}
        onPointerUp={commitProgress}
        onKeyUp={commitProgress}
        onBlur={commitProgress}
        className="mt-1 h-11 w-full disabled:opacity-50"
        style={{ accentColor: color }}
      />

      {!disabled && (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {QUICK_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => onProgress(subtask.id, value)}
                className={`min-h-11 min-w-11 rounded-md px-2 text-xs font-medium transition-colors ${
                  subtask.progress === value
                    ? 'bg-forest-800 text-white'
                    : 'bg-leaf-100 text-forest-900 hover:bg-leaf-200'
                }`}
              >
                %{value}
              </button>
            ))}
          </div>

          {useCustomWeights && (
            <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-soft">
              Ağırlık
              <input
                type="number"
                inputMode="decimal"
                min={0.1}
                step={0.1}
                value={shownWeight}
                aria-label={labels.weight}
                onChange={(event) => setWeightDraft(event.target.value)}
                onBlur={commitWeight}
                onKeyDown={blurOnEnter}
                className="min-h-11 w-20 rounded-md border border-leaf-200 px-2 py-2 text-sm text-ink focus:border-forest-700 focus:outline-none"
              />
            </label>
          )}
        </div>
      )}
    </li>
  )
}

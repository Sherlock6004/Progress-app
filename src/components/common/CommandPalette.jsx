import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FilePlus2, Search, Sparkles, Plus } from 'lucide-react'
import Modal from './Modal.jsx'
import { globalSearch } from '../../services/dashboardService.js'

const KIND_LABELS = {
  goal: 'Hedef',
  project: 'Proje',
  task: 'Görev',
  course: 'Ders',
  habit: 'Alışkanlık',
  note: 'Not',
  action: 'İlk Adım',
  daily: 'Günlük',
}

export default function CommandPalette({ open, onClose, onNavigate, onQuickCapture }) {
  return (
    <Modal open={open} onClose={onClose} title="Hızlı Arama ve Komutlar">
      {open && (
        <CommandPaletteBody
          onClose={onClose}
          onNavigate={onNavigate}
          onQuickCapture={onQuickCapture}
        />
      )}
    </Modal>
  )
}

function CommandPaletteBody({ onClose, onNavigate, onQuickCapture }) {
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const trimmed = query.trim()
  const results = useLiveQuery(() => (trimmed ? globalSearch(trimmed) : []), [trimmed])

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: fine) and (min-width: 768px)').matches
    ) {
      inputRef.current?.focus()
    }
  }, [])

  function handleSelect(item) {
    onClose()
    if (item.kind === 'goal' || item.kind === 'project') {
      onNavigate?.('goals', { goalId: item.entityId })
    } else if (item.kind === 'daily') {
      onNavigate?.('daily', { date: item.entityId })
    } else {
      onNavigate?.(item.tab)
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hedef, görev, alışkanlık, not veya tarih ara…"
          aria-label="Tüm verilerde ara"
          className="min-h-11 w-full rounded-lg border border-leaf-200 bg-paper pl-9 pr-3 text-sm focus:border-forest-700 focus:outline-none"
        />
      </div>

      {!trimmed ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-ink-soft">Hızlı İşlemler</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onClose()
                onQuickCapture?.('note')
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-paper px-3 text-xs font-medium text-forest-900 hover:bg-leaf-100"
            >
              <FilePlus2 className="h-4 w-4" />
              Yeni Not / Fikir
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onQuickCapture?.('task')
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-paper px-3 text-xs font-medium text-forest-900 hover:bg-leaf-100"
            >
              <Plus className="h-4 w-4" />
              Yeni Görev
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onQuickCapture?.('action')
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-paper px-3 text-xs font-medium text-forest-900 hover:bg-leaf-100"
            >
              <Sparkles className="h-4 w-4" />
              İlk Adım Ekle
            </button>
          </div>
        </div>
      ) : results === undefined ? (
        <p className="text-xs text-ink-soft">Aranıyor…</p>
      ) : results.length === 0 ? (
        <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-3 py-6 text-center text-xs text-ink-soft">
          "{trimmed}" ile eşleşen kayıt bulunamadı.
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-leaf-100 overflow-y-auto rounded-lg border border-leaf-200">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleSelect(item)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-leaf-100/70"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-forest-900">{item.title}</p>
                  {item.subtitle && (
                    <p className="truncate text-xs text-ink-soft">{item.subtitle}</p>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                  {KIND_LABELS[item.kind] ?? item.kind}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

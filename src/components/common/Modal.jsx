import { useEffect, useRef } from 'react'

// Tarayıcının yerleşik <dialog> öğesini kullanır: Esc tuşu, odak yönetimi ve
// arka planın tıklanamaz olması hazır gelir. Mobilde alttan açılan panel,
// masaüstünde ortada kart olarak görünür.

export default function Modal({ open, onClose, title, children }) {
  const dialogRef = useRef(null)

  // open prop'u değişince dialog'u tarayıcı API'siyle aç/kapat.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  // Modal açıkken arkadaki sayfanın kaymasını engelle.
  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        // Esc: tarayıcının kendi kapatmasını durdur, kapatma kararını üst bileşene bırak.
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // Yalnızca boş arka plana (dialog'un kendisine) tıklanınca kapat.
        if (event.target === dialogRef.current) onClose()
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center bg-transparent p-0 text-ink open:flex md:items-center backdrop:bg-black/40"
    >
      <div
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl md:max-w-lg md:rounded-2xl"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-forest-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-2 text-ink-soft hover:bg-leaf-100"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  )
}

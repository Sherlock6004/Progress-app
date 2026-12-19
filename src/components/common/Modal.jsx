import { useEffect, useRef } from 'react'
import { pushBackEntry } from '../../utils/backStack.js'

// Tarayıcının yerleşik <dialog> öğesini kullanır: Esc tuşu, odak yönetimi ve
// arka planın tıklanamaz olması hazır gelir. Mobilde alttan açılan panel,
// masaüstünde ortada kart olarak görünür.
// Açıkken Android geri tuşu / tarayıcı geri hareketi önce bu modalı kapatır.

export default function Modal({ open, onClose, title, dismissible = true, children }) {
  const dialogRef = useRef(null)
  // Geri tuşu dinleyicisi her zaman en güncel onClose ve dismissible durumunu okur.
  const stateRef = useRef({ onClose, dismissible })
  useEffect(() => {
    stateRef.current = { onClose, dismissible }
  }, [onClose, dismissible])

  // open prop'u değişince dialog'u tarayıcı API'siyle aç/kapat.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  // Modal açıkken geçmişe tek bir kayıt ekle; geri tuşu modalı kapatsın.
  // İşlem sürerken (dismissible=false) geri tuşu modalı kapatmaz ve kaydı korur.
  useEffect(() => {
    if (!open) return undefined
    return pushBackEntry(() => {
      if (!stateRef.current.dismissible) return false
      stateRef.current.onClose?.()
      return true
    })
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

  function requestClose() {
    if (!dismissible) return
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        // Esc: tarayıcının kendi kapatmasını durdur, kapatma kararını üst bileşene bırak.
        event.preventDefault()
        requestClose()
      }}
      onClick={(event) => {
        // Yalnızca boş arka plana (dialog'un kendisine) tıklanınca kapat.
        if (event.target === dialogRef.current) requestClose()
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center overscroll-contain bg-transparent p-0 text-ink open:flex md:items-center backdrop:bg-black/40"
    >
      {/* Kısa ekranlarda ve sanal klavye açıkken içerik kendi içinde kayar;
          üstte durum çubuğu (safe-area) için pay bırakılır, kaydırma arkaya taşmaz. */}
      <div
        className="w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-5 shadow-xl md:max-w-lg md:rounded-2xl"
        style={{
          maxHeight: 'calc(100dvh - max(1.5rem, env(safe-area-inset-top)))',
          paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 break-words text-lg font-semibold text-forest-900">{title}</h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={!dismissible}
            aria-label="Kapat"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-leaf-100 disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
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

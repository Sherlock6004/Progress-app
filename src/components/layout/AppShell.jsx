import { useState } from 'react'
import DesktopSidebar from './DesktopSidebar.jsx'
import MobileBottomNav from './MobileBottomNav.jsx'
import BackupModal from '../backup/BackupModal.jsx'

export default function AppShell({ items, current, onNavigate, children }) {
  const [backupOpen, setBackupOpen] = useState(false)
  const currentItem = items.find((i) => i.key === current)

  return (
    <div className="min-h-screen">
      <DesktopSidebar items={items} current={current} onNavigate={onNavigate} />

      {/* md:pl-64 → masaüstünde sidebar genişliği kadar boşluk bırakır.
          pb-24 → mobilde içerik alt menünün altında kalmasın. */}
      <div className="md:pl-64 pb-24 md:pb-0">
        <header className="sticky top-0 z-10 flex items-center justify-between bg-paper/90 backdrop-blur border-b border-leaf-200 px-4 md:px-8 py-3">
          <div>
            <p className="text-xs text-ink-soft md:hidden">Progress</p>
            <h2 className="text-lg font-semibold text-forest-900">
              {currentItem?.label}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setBackupOpen(true)}
            className="rounded-lg border border-leaf-200 bg-white px-3 py-1.5 text-sm font-medium text-forest-900 transition-colors hover:bg-leaf-100"
          >
            Yedekle
          </button>
        </header>

        <main className="px-4 md:px-8 py-6 max-w-5xl">{children}</main>
      </div>

      <MobileBottomNav items={items} current={current} onNavigate={onNavigate} />

      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} />
    </div>
  )
}
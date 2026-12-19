import { useEffect, useState } from 'react'
import { FilePlus2, Search } from 'lucide-react'
import DesktopSidebar from './DesktopSidebar.jsx'
import MobileBottomNav from './MobileBottomNav.jsx'
import Modal from '../common/Modal.jsx'
import BackupModal from '../backup/BackupModal.jsx'
import CommandPalette from '../common/CommandPalette.jsx'
import NoteModal from '../notes/NoteModal.jsx'
import NewTaskModal from '../tasks/NewTaskModal.jsx'
import ActionEntryModal from '../actions/ActionEntryModal.jsx'
import { TASK_STATUS } from '../../db/taskService.js'

const MORE_KEYS = ['goals', 'notes', 'actions', 'university', 'analytics', 'settings']

export default function AppShell({ items, current, onNavigate, onDataRestored, children }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [quickModal, setQuickModal] = useState(null) // 'note' | 'task' | 'action' | null

  const currentItem = items.find((i) => i.key === current)
  const moreItems = MORE_KEYS.map((key) => items.find((i) => i.key === key)).filter(Boolean)

  // Masaüstü kısayolları: Ctrl/Cmd+K (Arama), Alt+N (Hızlı Not)
  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((v) => !v)
      } else if (event.altKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setQuickModal('note')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="min-h-screen">
      <DesktopSidebar
        items={items}
        current={current}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onNavigate={onNavigate}
      />

      <div
        className={`pb-safe-nav md:pb-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-64'
        }`}
      >
        <header
          className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-paper/90 backdrop-blur border-b border-leaf-200 px-4 md:px-8 pb-2"
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        >
          <div className="min-w-0">
            <p className="text-xs text-ink-soft md:hidden">Progress</p>
            <h2 className="truncate text-lg font-semibold text-forest-900">
              {currentItem?.label}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Ara (Ctrl+K)"
              className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-leaf-200 bg-white px-2.5 text-sm text-ink-soft transition-colors hover:bg-leaf-100 hover:text-forest-900 md:px-3"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs md:inline">Ara…</span>
              <kbd className="hidden rounded bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-soft lg:inline">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setQuickModal('note')}
              aria-label="Hızlı not ekle (Alt+N)"
              title="Hızlı Not (Alt+N)"
              className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-leaf-200 bg-white px-2.5 text-sm font-medium text-forest-900 transition-colors hover:bg-leaf-100"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs sm:inline">Not</span>
            </button>

            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              className="min-h-11 shrink-0 rounded-lg border border-leaf-200 bg-white px-3 text-sm font-medium text-forest-900 transition-colors hover:bg-leaf-100"
            >
              Yedekle
            </button>
          </div>
        </header>

        <main className="px-4 md:px-8 py-6 max-w-6xl">{children}</main>
      </div>

      <MobileBottomNav
        items={items}
        current={current}
        onNavigate={onNavigate}
        onOpenMore={() => setMoreOpen(true)}
      />

      {/* Mobil "Diğer" Çekmecesi */}
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Tüm Modüller">
        <div className="grid grid-cols-2 gap-2.5">
          {moreItems.map((item) => {
            const Icon = item.Icon
            const active = item.key === current
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  onNavigate(item.key)
                }}
                className={`flex min-h-14 items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'border-forest-800 bg-leaf-100 text-forest-900'
                    : 'border-leaf-200 bg-paper/70 text-ink hover:bg-leaf-100'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0 text-forest-800" />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}
        </div>
      </Modal>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
        onQuickCapture={(kind) => setQuickModal(kind)}
      />

      <BackupModal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        onRestored={onDataRestored}
      />

      <NoteModal open={quickModal === 'note'} onClose={() => setQuickModal(null)} />
      <NewTaskModal
        open={quickModal === 'task'}
        onClose={() => setQuickModal(null)}
        defaultStatus={TASK_STATUS.BACKLOG}
      />
      <ActionEntryModal open={quickModal === 'action'} onClose={() => setQuickModal(null)} />
    </div>
  )
}

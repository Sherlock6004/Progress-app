import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'

const GROUP_LABELS = {
  core: 'Temel',
  growth: 'Gelişim',
  knowledge: 'Bilgi ve Yaşam',
  system: 'Sistem',
}

const GROUP_ORDER = ['core', 'growth', 'knowledge', 'system']

export default function DesktopSidebar({
  items,
  current,
  collapsed,
  onToggleCollapse,
  onNavigate,
}) {
  return (
    <aside
      className={`md:flex hidden fixed inset-y-0 left-0 z-20 flex-col bg-forest-900 text-leaf-100 transition-[width] duration-200 ${
        collapsed ? 'w-[72px]' : 'w-64'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-5">
        {!collapsed && (
          <div className="min-w-0 pl-2">
            <p className="text-xl font-semibold tracking-tight text-white">Progress</p>
            <p className="mt-0.5 text-xs text-leaf-200/80">Kişisel Yaşam Sistemi</p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Kenar çubuğunu genişlet' : 'Kenar çubuğunu daralt'}
          title={collapsed ? 'Genişlet' : 'Daralt'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-leaf-200/80 hover:bg-forest-800 hover:text-white"
        >
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      </div>

      <nav aria-label="Yan menü" className="flex-1 overflow-y-auto px-2.5 py-4 space-y-4">
        {GROUP_ORDER.map((groupKey) => {
          const groupItems = items.filter((item) => item.group === groupKey)
          if (groupItems.length === 0) return null
          return (
            <div key={groupKey} className="space-y-1">
              {!collapsed && (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-leaf-200/55">
                  {GROUP_LABELS[groupKey]}
                </p>
              )}
              {groupItems.map((item) => {
                const active = item.key === current
                const Icon = item.Icon
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate(item.key)}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-left transition-colors ${
                      collapsed ? 'justify-center px-0' : ''
                    } ${
                      active
                        ? 'bg-forest-700 text-white font-medium'
                        : 'text-leaf-100/80 hover:bg-forest-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                )
              })}
            </div>
          )
        })}
      </nav>

      {!collapsed && (
        <div className="border-t border-white/10 px-6 py-3.5 text-xs text-leaf-200/60">
          PROGRESS 2.0 · Yerel Depolama
        </div>
      )}
    </aside>
  )
}

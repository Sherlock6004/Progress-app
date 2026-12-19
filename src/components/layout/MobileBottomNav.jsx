import { MoreHorizontal } from 'lucide-react'

const PRIMARY_MOBILE_KEYS = ['dashboard', 'daily', 'tasks', 'habits']

export default function MobileBottomNav({ items, current, onNavigate, onOpenMore }) {
  const primaryItems = PRIMARY_MOBILE_KEYS.map((key) => items.find((i) => i.key === key)).filter(Boolean)
  const isMoreActive = !PRIMARY_MOBILE_KEYS.includes(current)

  return (
    <nav
      aria-label="Ana menü"
      className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-leaf-200"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <ul className="grid grid-cols-5">
        {primaryItems.map((item) => {
          const active = item.key === current
          const Icon = item.Icon
          return (
            <li key={item.key} className="min-w-0">
              <button
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 w-full flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-medium leading-tight transition-colors ${
                  active ? 'text-forest-800' : 'text-ink-soft'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
              </button>
            </li>
          )
        })}

        <li className="min-w-0">
          <button
            type="button"
            onClick={onOpenMore}
            aria-label="Diğer modüller"
            className={`flex min-h-14 w-full flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-medium leading-tight transition-colors ${
              isMoreActive ? 'text-forest-800' : 'text-ink-soft'
            }`}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" strokeWidth={isMoreActive ? 2.2 : 1.8} aria-hidden="true" />
            <span className="max-w-full truncate">Diğer</span>
          </button>
        </li>
      </ul>
    </nav>
  )
}

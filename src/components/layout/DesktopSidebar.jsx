export default function DesktopSidebar({ items, current, onNavigate }) {
  return (
    <aside className="md:flex hidden fixed inset-y-0 left-0 w-64 flex-col bg-forest-900 text-leaf-100">
      <div className="px-6 py-6 border-b border-white/10">
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Progress
        </h1>
        <p className="text-xs text-leaf-200/80 mt-1">Kişisel Gelişim Takibi</p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {items.map((item) => {
          const active = item.key === current
          return (
            <button
              key={item.key}
              onClick={() => onNavigate(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-left transition-colors ${
                active
                  ? 'bg-forest-700 text-white'
                  : 'text-leaf-100/80 hover:bg-forest-800 hover:text-white'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={item.icon} />
              </svg>
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="px-6 py-4 text-xs text-leaf-200/60 border-t border-white/10">
        v0.1 — Faz 1
      </div>
    </aside>
  )
}
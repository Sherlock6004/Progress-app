const OPTIONS = [
  { days: 7, label: 'Son 7 Gün' },
  { days: 30, label: 'Son 30 Gün' },
]

export default function RangeSelector({ value, onChange }) {
  return (
    <div role="tablist" aria-label="Zaman aralığı" className="flex gap-1 rounded-xl bg-leaf-100 p-1">
      {OPTIONS.map((option) => (
        <button
          key={option.days}
          type="button"
          role="tab"
          aria-selected={value === option.days}
          onClick={() => onChange(option.days)}
          className={`min-h-11 rounded-lg px-3.5 text-sm font-medium transition-colors ${
            value === option.days ? 'bg-white text-forest-900 shadow-sm' : 'text-ink-soft'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

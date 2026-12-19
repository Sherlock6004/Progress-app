export default function KpiCard({ label, value, hint, children }) {
  return (
    <div className="rounded-xl border border-leaf-200 bg-white p-4">
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-forest-900">{value}</p>
      {children}
      {hint && <p className="mt-1.5 text-xs text-ink-soft">{hint}</p>}
    </div>
  )
}

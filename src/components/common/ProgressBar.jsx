// Kategori rengini alan, genişliği yumuşakça değişen ilerleme çubuğu.
// Dış kap (track) sabit genişlikte; içteki dolgunun width değeri CSS transition ile kayar.

export default function ProgressBar({ value = 0, color = '#40916c', size = 'md', label }) {
  const percent = Math.min(100, Math.max(0, Number(value) || 0))
  const height = size === 'sm' ? 'h-1.5' : 'h-2.5'

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={label}
      className={`w-full overflow-hidden rounded-full bg-leaf-100 ${height}`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${percent}%`, backgroundColor: color }}
      />
    </div>
  )
}

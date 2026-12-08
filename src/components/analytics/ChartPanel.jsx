// Grafikler için ortak kart: başlık, açıklama ve veri yoksa boş durum mesajı.
export default function ChartPanel({ title, description, empty = false, emptyText, children }) {
  return (
    <section className="rounded-xl border border-leaf-200 bg-white p-4">
      <h2 className="text-base font-semibold text-forest-900">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-ink-soft">{description}</p>}
      <div className="mt-4">
        {empty ? (
          <p className="rounded-lg border border-dashed border-leaf-200 bg-paper px-4 py-10 text-center text-sm text-ink-soft">
            {emptyText ?? 'Henüz veri yok.'}
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

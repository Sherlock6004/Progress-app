// Saf tarih yardımcıları. "Gün" her zaman kullanıcının YEREL saatine göre hesaplanır
// (gece yarısı yerel saatte döner); kayıtlar ise UTC ISO metni olarak saklanır.

const pad = (n) => String(n).padStart(2, '0')

// Date -> 'YYYY-MM-DD' (yerel gün). Geçersiz tarihte null döner.
export function localDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Verilen anın yerel gün başlangıcı (00:00).
export function startOfLocalDay(date = new Date()) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

// Gün ekler/çıkarır (yaz saati kaymalarına karşı setDate kullanır).
export function addDays(date, amount) {
  const d = new Date(date)
  d.setDate(d.getDate() + amount)
  return d
}

// Bugün dahil, geriye doğru `count` günün anahtarları (eskiden yeniye).
export function lastNDaysKeys(count, today = new Date()) {
  const end = startOfLocalDay(today)
  const keys = []
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    keys.push(localDateKey(addDays(end, -offset)))
  }
  return keys
}

// 'YYYY-MM-DD' -> 'dd.MM'
export function formatDayLabel(key) {
  const [, month, day] = key.split('-')
  return `${day}.${month}`
}

// Saf tarih yardımcıları. "Gün" her zaman kullanıcının YEREL saatine göre hesaplanır
// (gece yarısı yerel saatte döner); kayıtlar ise UTC ISO metni veya yerel 'YYYY-MM-DD' olarak saklanır.
// Günlük planlar, alışkanlık kayıtları ve seriler için ASLA toISOString().slice(0, 10) kullanılmaz.

const pad = (n) => String(n).padStart(2, '0')
const MS_PER_DAY = 86_400_000

// Date -> 'YYYY-MM-DD' (yerel gün). Geçersiz tarihte null döner.
export function localDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Bugünün yerel takvim anahtarı ('YYYY-MM-DD').
export function todayKey(now = new Date()) {
  return localDateKey(now)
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

// Gerçek takvim günü anahtarı doğrulaması ('YYYY-MM-DD').
// 30 Şubat, 31 Nisan, 13. ay gibi geçersiz tarihleri reddeder.
export function isValidCalendarDateKey(value) {
  if (typeof value !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

  const [yearStr, monthStr, dayStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)

  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false

  const utcDate = new Date(Date.UTC(year, month - 1, day))
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  )
}

// 'YYYY-MM-DD' -> yerel gece yarısı Date nesnesi. Geçersizse null döner.
export function parseCalendarDate(key) {
  if (!isValidCalendarDateKey(key)) return null
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day, 0, 0, 0, 0)
}

// 'YYYY-MM-DD' anahtarını yerel takvimde deltaDays kadar kaydırır (DST-güvenli).
export function shiftDateKey(key, deltaDays) {
  const base = parseCalendarDate(key)
  if (!base) return null
  base.setDate(base.getDate() + deltaDays)
  return localDateKey(base)
}

// İki 'YYYY-MM-DD' anahtarını karşılaştırır (-1, 0, 1).
export function compareDateKeys(a, b) {
  if (a === b) return 0
  return a < b ? -1 : 1
}

// İki takvim günü arasındaki tam gün farkı (toKey - fromKey). DST kaymalarından etkilenmez.
export function diffDateKeys(fromKey, toKey) {
  if (!isValidCalendarDateKey(fromKey) || !isValidCalendarDateKey(toKey)) return null
  const [fy, fm, fd] = fromKey.split('-').map(Number)
  const [ty, tm, td] = toKey.split('-').map(Number)
  const fromUtc = Date.UTC(fy, fm - 1, fd)
  const toUtc = Date.UTC(ty, tm - 1, td)
  return Math.round((toUtc - fromUtc) / MS_PER_DAY)
}

// 'YYYY-MM-DD' -> haftanın günü (0=Pazar, 1=Pazartesi ... 6=Cumartesi).
export function dayOfWeek(key) {
  const date = parseCalendarDate(key)
  return date ? date.getDay() : null
}

// Verilen günün ait olduğu haftanın başlangıç anahtarı (varsayılan Pazartesi=1).
export function startOfWeekKey(key, weekStartsOn = 1) {
  const dow = dayOfWeek(key)
  if (dow === null) return null
  const offset = (dow - weekStartsOn + 7) % 7
  return shiftDateKey(key, -offset)
}

// Belirli yıl ve ay (0..11) için Pazartesi-başlangıçlı takvim ızgarası döndürür.
// Her hücre: { dateKey, inMonth }
export function monthGridCells(year, monthIndex) {
  const firstOfMonth = new Date(year, monthIndex, 1)
  const firstKey = localDateKey(firstOfMonth)
  const gridStart = startOfWeekKey(firstKey, 1)
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const leadDays = (firstOfMonth.getDay() - 1 + 7) % 7
  const totalCells = Math.ceil((leadDays + daysInMonth) / 7) * 7

  const cells = []
  const monthPrefix = `${year}-${pad(monthIndex + 1)}-`
  for (let i = 0; i < totalCells; i += 1) {
    const key = shiftDateKey(gridStart, i)
    cells.push({ dateKey: key, inMonth: key.startsWith(monthPrefix) })
  }
  return cells
}

// 'YYYY-MM-DD' -> yerel tarih metni (saat dilimi kayması olmadan, ör. '19 Aralık 2026').
export function formatCalendarDate(key, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!isValidCalendarDateKey(key)) return key ?? ''
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('tr-TR', options)
}

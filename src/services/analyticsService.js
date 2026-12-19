// Analitik servisi: ekranda gösterilen bütün sayıları hesaplar.
//
// İki katman var:
//  1) SAF fonksiyonlar (veritabanı yok): aynı girdi -> aynı çıktı, kolay test edilir.
//  2) getAnalyticsOverview(): gerekli kayıtları Dexie'den ARALIK SORGULARIYLA çeker ve
//     saf fonksiyonlara verir. progressLogs/activityLogs tablolarında toArray() ile
//     tüm tablo okunmaz; yalnızca seçilen tarih aralığı ve son N kayıt okunur.
//
// Kurallar:
//  - Soft-delete edilmiş (isDeleted) görevler hiçbir metrikte/listede yer almaz;
//    silinen görevlerin progressLogs kayıtları da dışarıda bırakılır.
//  - Arşivlenmiş/tamamlanmış görevlerin GEÇMİŞ kayıtları görünür kalır.
//  - Hiçbir hesap NaN/Infinity üretmez; veri yoksa null ya da 0 döner.

import { db } from '../db/database.js'
import { GOAL_STATUS, computeGoalProgress } from '../db/goalService.js'
import { HABIT_LOG_STATUS, computeHabitStats } from '../db/habitService.js'
import { normalizeProgress } from '../utils/progressCalc.js'
import {
  addDays,
  formatDayLabel,
  lastNDaysKeys,
  localDateKey,
  startOfLocalDay,
} from '../utils/dateUtils.js'

export const RANGE_OPTIONS = Object.freeze([7, 30])
export const STREAK_LOOKBACK_DAYS = 365
export const FEED_LIMIT = 15

const UNKNOWN_CATEGORY = Object.freeze({ name: 'Bilinmeyen Kategori', color: '#94a3b8' })
const UNKNOWN_TASK_TITLE = 'Bilinmeyen Görev'

const finiteOr = (value, fallback = 0) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/* ================= SAF HESAPLAMA FONKSİYONLARI ================= */

// Görev/ders özeti ve "Genel Ortalama İlerleme".
// Ortalama YALNIZCA silinmemiş ve arşivlenmemiş (aktif + havuz) kayıtlardan hesaplanır.
// Tamamlanan/arşivlenenler ortalamaya girmez, ayrı sayılır.
export function computeTaskSummary(tasks) {
  const live = (tasks ?? []).filter((t) => t && !t.isDeleted)
  const ongoing = live.filter((t) => t.status !== 'archived')
  const archived = live.filter((t) => t.status === 'archived')
  const completed = archived.filter((t) => Boolean(t.completedAt))

  const total = ongoing.reduce((sum, t) => sum + normalizeProgress(t.progress), 0)

  return {
    ongoingCount: ongoing.length,
    averageProgress: ongoing.length > 0 ? Math.round(total / ongoing.length) : null,
    activeCount: ongoing.filter((t) => t.status === 'active').length,
    backlogCount: ongoing.filter((t) => t.status === 'backlog').length,
    completedCount: completed.length,
    archivedUncompletedCount: archived.length - completed.length,
  }
}

// Kategori bazlı dağılım: silinmemiş her kategori için, devam eden (aktif + havuz)
// görev/ders sayısı ve ortalama ilerleme. Görevi olmayan kategoride ortalama null'dır.
export function computeCategoryBreakdown(tasks, categories) {
  const live = (tasks ?? []).filter((t) => t && !t.isDeleted)

  return (categories ?? [])
    .filter((c) => c && !c.isDeleted)
    .map((category) => {
      const own = live.filter((t) => t.categoryId === category.id)
      const ongoing = own.filter((t) => t.status !== 'archived')
      const total = ongoing.reduce((sum, t) => sum + normalizeProgress(t.progress), 0)
      return {
        id: category.id,
        name: category.name,
        color: category.color,
        systemKey: category.systemKey ?? null,
        taskCount: ongoing.length,
        averageProgress: ongoing.length > 0 ? Math.round(total / ongoing.length) : null,
        completedCount: own.filter((t) => t.status === 'archived' && t.completedAt).length,
      }
    })
    .sort((a, b) => b.taskCount - a.taskCount || a.name.localeCompare(b.name, 'tr'))
}

// Kesintisiz günlük seri: eksik günler 0 ile doldurulur.
//  - activityCount : activityLogs'taki o günün işlem sayısı
//  - gain / loss   : o günün progressLogs farklarının (newProgress - previousProgress)
//                    pozitif toplamı / negatif toplamı (loss NEGATİF sayıdır)
//  - netChange     : gain + loss  (gerilemeler gizlenmez, grafik negatif değer alır)
//  - movements     : o günkü ilerleme kaydı sayısı
export function buildDailySeries({ rangeDays, today = new Date(), logs = [], activityRows = [] }) {
  const keys = lastNDaysKeys(rangeDays, today)
  const byDay = new Map(
    keys.map((key) => [
      key,
      {
        date: key,
        label: formatDayLabel(key),
        activityCount: 0,
        gain: 0,
        loss: 0,
        netChange: 0,
        movements: 0,
      },
    ])
  )

  for (const row of activityRows) {
    const day = row && byDay.get(row.date)
    if (day) day.activityCount += Math.max(0, finiteOr(row.actionCount))
  }

  for (const log of logs) {
    if (!log) continue
    const key = localDateKey(log.recordedAt)
    const day = key && byDay.get(key)
    if (!day) continue

    const delta = Number(log.newProgress) - Number(log.previousProgress)
    if (!Number.isFinite(delta)) continue
    if (delta >= 0) day.gain += delta
    else day.loss += delta
    day.movements += 1
  }

  return keys.map((key) => {
    const day = byDay.get(key)
    return { ...day, netChange: day.gain + day.loss }
  })
}

// Güncel seri: bugünden geriye kesintisiz aktif gün sayısı.
// Bugün henüz kayıt yoksa seri bozulmuş sayılmaz, dünden itibaren sayılır.
export function computeStreak(activeDateKeys, today = new Date()) {
  const active = activeDateKeys instanceof Set ? activeDateKeys : new Set(activeDateKeys)
  let cursor = startOfLocalDay(today)
  if (!active.has(localDateKey(cursor))) cursor = addDays(cursor, -1)

  let streak = 0
  while (streak < STREAK_LOOKBACK_DAYS && active.has(localDateKey(cursor))) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

// progressLogs -> arayüz akışı. Görev/kategori bulunamazsa güvenli etiketler kullanılır.
export function buildFeed(logs, tasksById, categoriesById) {
  return (logs ?? [])
    .filter(Boolean)
    .map((log) => {
      const task = tasksById.get(log.taskId) ?? null
      const usable = (c) => (c && !c.isDeleted ? c : null)
      const category =
        usable(categoriesById.get(log.categoryId)) ??
        usable(categoriesById.get(task?.categoryId)) ??
        null
      return {
        id: log.id,
        taskId: log.taskId,
        taskTitle: task?.title ?? UNKNOWN_TASK_TITLE,
        isCourse: task?.type === 'course',
        taskStatus: task?.status ?? null,
        categoryName: category?.name ?? UNKNOWN_CATEGORY.name,
        categoryColor: category?.color ?? UNKNOWN_CATEGORY.color,
        previousProgress: normalizeProgress(log.previousProgress),
        newProgress: normalizeProgress(log.newProgress),
        recordedAt: log.recordedAt,
      }
    })
}

/* ================= VERİTABANI KATMANI ================= */

// Tek çağrıda Analitik sayfasının ihtiyaç duyduğu her şeyi döndürür.
// useLiveQuery ile kullanılır: tasks/categories/progressLogs/activityLogs değişince yenilenir.
export async function getAnalyticsOverview(rangeDays = 7, now = new Date()) {
  const days = RANGE_OPTIONS.includes(rangeDays) ? rangeDays : RANGE_OPTIONS[0]
  const today = startOfLocalDay(now)
  const rangeStart = addDays(today, -(days - 1))
  const rangeEndExclusive = addDays(today, 1)
  const streakStart = addDays(today, -(STREAK_LOOKBACK_DAYS - 1))

  // Görev ve kategori tabloları küçüktür (onlarca/yüzlerce kayıt); tamamı okunur.
  const tasks = await db.tasks.toArray()
  const categories = await db.categories.toArray()

  const deletedTaskIds = new Set(tasks.filter((t) => t.isDeleted).map((t) => t.id))
  const liveTasks = tasks.filter((t) => !t.isDeleted)
  const notDeletedTask = (log) => !deletedTaskIds.has(log.taskId)

  // BÜYÜYEN tablolar: yalnızca gereken aralık okunur (recordedAt indeksi / date birincil anahtarı).
  const rangeLogs = await db.progressLogs
    .where('recordedAt')
    .between(rangeStart.toISOString(), rangeEndExclusive.toISOString(), true, false)
    .filter(notDeletedTask)
    .toArray()

  const activityRows = await db.activityLogs
    .where('date')
    .between(localDateKey(streakStart), localDateKey(today), true, true)
    .toArray()

  // Son 15 geçerli ilerleme kaydı: indeks sırasıyla sondan başlar, yeterince bulunca durur.
  const feedLogs = await db.progressLogs
    .orderBy('recordedAt')
    .reverse()
    .filter(notDeletedTask)
    .limit(FEED_LIMIT)
    .toArray()

  const series = buildDailySeries({ rangeDays: days, today, logs: rangeLogs, activityRows })

  const activeDateKeys = new Set(
    activityRows.filter((row) => finiteOr(row.actionCount) > 0).map((row) => row.date)
  )

  const tasksById = new Map(liveTasks.map((t) => [t.id, t]))
  // Silinmiş (isDeleted) kategoriler eşleştirme tablosuna HİÇ girmez: geçmiş kayıtlarda
  // adları/renkleri gösterilmez, güvenli varsayılan etiket kullanılır.
  const categoriesById = new Map(
    categories.filter((c) => !c.isDeleted).map((c) => [c.id, c])
  )
  const currentStreak = computeStreak(activeDateKeys, today)

  return {
    rangeDays: days,
    summary: computeTaskSummary(liveTasks),
    kpis: {
      activeDays: series.filter((d) => d.activityCount > 0).length,
      currentStreak,
      streakCapped: currentStreak >= STREAK_LOOKBACK_DAYS,
      totalMovements: series.reduce((sum, d) => sum + d.movements, 0),
    },
    series,
    hasActivity: series.some((d) => d.activityCount > 0),
    hasProgressChange: series.some((d) => d.movements > 0),
    categories: computeCategoryBreakdown(liveTasks, categories),
    feed: buildFeed(feedLogs, tasksById, categoriesById),
  }
}

/**
 * PROGRESS 2.0 ek analitik verisi: alışkanlık tutarlılığı, hedef ilerleme özeti
 * ve son N günün Günlük Yaşam (öncelik + alışkanlık) serisi.
 */
export async function getLifeAnalyticsOverview(rangeDays = 7, now = new Date()) {
  const days = RANGE_OPTIONS.includes(rangeDays) ? rangeDays : RANGE_OPTIONS[0]
  const refDate = localDateKey(now)
  const keys = lastNDaysKeys(days, now)
  const startKey = keys[0]

  const [goals, milestones, projects, tasks, habits, habitLogs, dailyPlans] = await Promise.all([
    db.goals.toArray(),
    db.milestones.toArray(),
    db.projects.toArray(),
    db.tasks.toArray(),
    db.habits.toArray(),
    db.habitLogs.toArray(),
    db.dailyPlans.where('date').between(startKey, refDate, true, true).toArray(),
  ])

  const liveTasks = tasks.filter((t) => !t.isDeleted)
  const logsByHabit = new Map()
  for (const log of habitLogs) {
    if (!logsByHabit.has(log.habitId)) logsByHabit.set(log.habitId, [])
    logsByHabit.get(log.habitId).push(log)
  }

  const activeHabits = habits.filter((h) => !h.archived)
  const habitConsistency = activeHabits.map((h) => {
    const stats = computeHabitStats(h, logsByHabit.get(h.id) ?? [], refDate)
    return {
      id: h.id,
      title: h.title,
      rate30d: stats.rate30d ?? 0,
      currentStreak: stats.currentStreak,
      bestStreak: stats.bestStreak,
      unit: stats.unit,
    }
  })

  const goalProgress = goals
    .filter((g) => g.status === GOAL_STATUS.ACTIVE || g.status === GOAL_STATUS.PAUSED)
    .map((g) => {
      const progress = computeGoalProgress(g, { milestones, projects, tasks: liveTasks })
      return {
        id: g.id,
        title: g.title,
        horizon: g.horizon,
        status: g.status,
        progress: progress ?? 0,
        hasMetrics: progress !== null,
      }
    })

  const planByDate = new Map(dailyPlans.map((p) => [p.date, p]))
  const habitDoneByDate = new Map()
  for (const log of habitLogs) {
    if (log.date >= startKey && log.date <= refDate && log.status === HABIT_LOG_STATUS.COMPLETED) {
      habitDoneByDate.set(log.date, (habitDoneByDate.get(log.date) ?? 0) + 1)
    }
  }

  const dailyLifeSeries = keys.map((key) => {
    const plan = planByDate.get(key)
    const prioritiesDone = (plan?.priorities ?? []).filter((p) => p.completed).length
    const habitsDone = habitDoneByDate.get(key) ?? 0
    return {
      date: key,
      label: formatDayLabel(key),
      prioritiesDone,
      habitsDone,
    }
  })

  return {
    habitConsistency,
    goalProgress,
    dailyLifeSeries,
    hasDailyLifeData: dailyLifeSeries.some((d) => d.prioritiesDone > 0 || d.habitsDone > 0),
  }
}

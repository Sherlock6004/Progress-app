// src/db/habitService.js
// Alışkanlıklar (habits) ve günlük kayıtları (habitLogs) servis katmanı.
// Sürdürülebilir, cezalandırıcı olmayan takip:
// - "skipped" (dinlenme / izin günü) seriyi bozmaz ve tutarlılık paydasından düşülür.
// - 30 günlük ve genel tutarlılık oranı güncel/en iyi seriyle birlikte öne çıkarılır.

import { db, newId, nowISO } from './database.js'
import {
  dayOfWeek,
  isValidCalendarDateKey,
  localDateKey,
  shiftDateKey,
  startOfWeekKey,
  todayKey,
} from '../utils/dateUtils.js'

export const HABIT_TITLE_MAX = 120
export const HABIT_DESC_MAX = 600
export const HABIT_CATEGORY_MAX = 40
export const HABIT_LOG_NOTE_MAX = 300

export const HABIT_FREQUENCY = Object.freeze({
  DAILY: 'daily',
  WEEKLY: 'weekly',
  CUSTOM: 'custom',
})
export const ALL_HABIT_FREQUENCIES = Object.freeze(Object.values(HABIT_FREQUENCY))

export const HABIT_LOG_STATUS = Object.freeze({
  COMPLETED: 'completed',
  SKIPPED: 'skipped',
})
export const ALL_HABIT_LOG_STATUSES = Object.freeze(Object.values(HABIT_LOG_STATUS))

export const HABIT_ERROR_CODES = Object.freeze({
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
})

export class HabitServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'HabitServiceError'
    this.code = code
  }
}

const fail = (code, message) => new HabitServiceError(code, message)
const resolveDb = (targetDb) => targetDb ?? db

function cleanTitle(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Alışkanlık adı boş olamaz.')
  if (text.length > HABIT_TITLE_MAX) {
    throw fail(
      HABIT_ERROR_CODES.INVALID_INPUT,
      `Alışkanlık adı en fazla ${HABIT_TITLE_MAX} karakter olabilir.`
    )
  }
  return text
}

function cleanOptionalText(value, max, label) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, `${label} metin olmalıdır.`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, `${label} en fazla ${max} karakter olabilir.`)
  }
  return text
}

function normalizeTargetDays(days) {
  if (!Array.isArray(days)) return []
  const unique = [...new Set(days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  return unique.sort((a, b) => a - b)
}

function normalizeSchedule({ frequencyType, targetDaysOfWeek, targetPerWeek }) {
  if (!ALL_HABIT_FREQUENCIES.includes(frequencyType)) {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Geçersiz sıklık türü.')
  }
  if (frequencyType === HABIT_FREQUENCY.DAILY) {
    return { frequencyType, targetDaysOfWeek: [0, 1, 2, 3, 4, 5, 6], targetPerWeek: 7 }
  }
  if (frequencyType === HABIT_FREQUENCY.CUSTOM) {
    const cleanedDays = normalizeTargetDays(targetDaysOfWeek)
    if (cleanedDays.length === 0) {
      throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Özel programda en az bir gün seçmelisin.')
    }
    return { frequencyType, targetDaysOfWeek: cleanedDays, targetPerWeek: cleanedDays.length }
  }
  const perWeek = Number(targetPerWeek)
  if (!Number.isInteger(perWeek) || perWeek < 1 || perWeek > 7) {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Haftalık hedef 1 ile 7 gün arasında olmalı.')
  }
  return { frequencyType, targetDaysOfWeek: [], targetPerWeek: perWeek }
}

/* ================= SAF ANALİTİK & PROGRAM FONKSİYONLARI ================= */

/**
 * Verilen yerel takvim gününde alışkanlığın planlı olup olmadığını döndürür.
 * Weekly alışkanlıklar haftanın herhangi bir gününde yapılabilir (true döner).
 */
export function isHabitScheduledOnDate(habit, dateKey) {
  if (!habit || habit.archived) return false
  if (!isValidCalendarDateKey(dateKey)) return false
  if (habit.frequencyType === HABIT_FREQUENCY.DAILY) return true
  if (habit.frequencyType === HABIT_FREQUENCY.WEEKLY) return true
  if (habit.frequencyType === HABIT_FREQUENCY.CUSTOM) {
    const dow = dayOfWeek(dateKey)
    return Array.isArray(habit.targetDaysOfWeek) && habit.targetDaysOfWeek.includes(dow)
  }
  return false
}

/**
 * Tek bir alışkanlık için tutarlılık (30 günlük & genel) ve seri (güncel & en iyi) hesaplar.
 * Tüm tarih işlemleri yerel 'YYYY-MM-DD' anahtarları üzerinden yapılır.
 */
export function computeHabitStats(habit, logs = [], refDateKey = todayKey()) {
  const byDate = new Map()
  for (const log of logs ?? []) {
    if (log && log.habitId === habit.id && isValidCalendarDateKey(log.date)) {
      byDate.set(log.date, log)
    }
  }

  const createdKey = habit.createdAt ? localDateKey(habit.createdAt) : refDateKey
  const logDates = [...byDate.keys()].sort()
  const earliestKey =
    logDates.length > 0 && logDates[0] < (createdKey || refDateKey)
      ? logDates[0]
      : createdKey || refDateKey
  const effectiveStart = earliestKey <= refDateKey ? earliestKey : refDateKey

  const completedTotal = [...byDate.values()].filter(
    (l) => l.status === HABIT_LOG_STATUS.COMPLETED
  ).length
  const skippedTotal = [...byDate.values()].filter(
    (l) => l.status === HABIT_LOG_STATUS.SKIPPED
  ).length

  if (habit.frequencyType === HABIT_FREQUENCY.WEEKLY) {
    const target = Math.max(1, Math.min(7, Number(habit.targetPerWeek) || 3))
    const currentWeekStart = startOfWeekKey(refDateKey, 1)
    const startWeek = startOfWeekKey(effectiveStart, 1)

    // Hafta başı -> tamamlanan gün sayısı
    const weekCounts = new Map()
    for (const [dKey, log] of byDate.entries()) {
      if (dKey > refDateKey) continue
      if (log.status !== HABIT_LOG_STATUS.COMPLETED) continue
      const wk = startOfWeekKey(dKey, 1)
      weekCounts.set(wk, (weekCounts.get(wk) ?? 0) + 1)
    }

    // Tüm haftaları dolaş (en çok 104 hafta geriye)
    const weeks = []
    let cursor = startWeek
    let guard = 0
    while (cursor <= currentWeekStart && guard < 104) {
      weeks.push(cursor)
      cursor = shiftDateKey(cursor, 7)
      guard += 1
    }

    // Güncel ve en iyi haftalık seri (mevcut hafta henüz bitmediyse geçen haftadan devam eder)
    let bestStreak = 0
    let run = 0
    for (const wk of weeks) {
      const done = (weekCounts.get(wk) ?? 0) >= target
      if (done) {
        run += 1
        if (run > bestStreak) bestStreak = run
      } else if (wk !== currentWeekStart) {
        run = 0
      }
    }

    let currentStreak = 0
    for (let i = weeks.length - 1; i >= 0; i -= 1) {
      const wk = weeks[i]
      const done = (weekCounts.get(wk) ?? 0) >= target
      if (done) {
        currentStreak += 1
      } else if (wk === currentWeekStart) {
        // Bu hafta devam ediyor, seriyi kırmaz
        continue
      } else {
        break
      }
    }

    // Son 30 gün (4 tam hafta + mevcut hafta payı): hedef bazlı tutarlılık oranı
    const window30Start = shiftDateKey(refDateKey, -29)
    let done30 = 0
    for (const [dKey, log] of byDate.entries()) {
      if (dKey >= window30Start && dKey <= refDateKey && log.status === HABIT_LOG_STATUS.COMPLETED) {
        done30 += 1
      }
    }
    const activeStart30 = effectiveStart > window30Start ? effectiveStart : window30Start
    let daysInWindow = 0
    let c30 = activeStart30
    while (c30 <= refDateKey && daysInWindow < 31) {
      daysInWindow += 1
      c30 = shiftDateKey(c30, 1)
    }
    const expected30 = Math.max(1, Math.round((daysInWindow / 7) * target))
    const rate30d = Math.min(100, Math.round((done30 / expected30) * 100))

    const totalExpected = Math.max(1, weeks.length * target)
    const rateOverall = Math.min(100, Math.round((completedTotal / totalExpected) * 100))

    return {
      unit: 'week',
      currentStreak,
      bestStreak,
      rate30d,
      rateOverall,
      completedTotal,
      skippedTotal,
      thisWeekCompleted: weekCounts.get(currentWeekStart) ?? 0,
      targetPerWeek: target,
    }
  }

  // DAILY veya CUSTOM (gün bazlı program)
  const scheduled = (dKey) => {
    if (habit.frequencyType === HABIT_FREQUENCY.DAILY) return true
    const dow = dayOfWeek(dKey)
    return Array.isArray(habit.targetDaysOfWeek) && habit.targetDaysOfWeek.includes(dow)
  }

  // 30 günlük pencere (effectiveStart ile sınırlı)
  const window30Start = shiftDateKey(refDateKey, -29)
  const effective30Start = effectiveStart > window30Start ? effectiveStart : window30Start
  let due30 = 0
  let done30 = 0
  for (let d = effective30Start; d <= refDateKey; d = shiftDateKey(d, 1)) {
    if (!scheduled(d)) continue
    const log = byDate.get(d)
    if (log?.status === HABIT_LOG_STATUS.SKIPPED) continue
    due30 += 1
    if (log?.status === HABIT_LOG_STATUS.COMPLETED) done30 += 1
  }
  const rate30d = due30 > 0 ? Math.round((done30 / due30) * 100) : null

  // Genel tutarlılık + en iyi seri (en çok 730 gün geriye taranır)
  const minLookback = shiftDateKey(refDateKey, -730)
  const scanStart = effectiveStart > minLookback ? effectiveStart : minLookback
  let dueOverall = 0
  let doneOverall = 0
  let bestStreak = 0
  let runningStreak = 0

  for (let d = scanStart; d <= refDateKey; d = shiftDateKey(d, 1)) {
    if (!scheduled(d)) continue
    const log = byDate.get(d)
    if (log?.status === HABIT_LOG_STATUS.SKIPPED) {
      // İzin günü seriyi kırmaz, paydaya da eklenmez
      continue
    }
    dueOverall += 1
    if (log?.status === HABIT_LOG_STATUS.COMPLETED) {
      doneOverall += 1
      runningStreak += 1
      if (runningStreak > bestStreak) bestStreak = runningStreak
    } else if (d !== refDateKey) {
      runningStreak = 0
    }
  }

  // Güncel seri: bugünden geriye doğru (bugün henüz yapılmadıysa dünden başlar; skipped atlanır)
  let currentStreak = 0
  for (let i = 0; i <= 730; i += 1) {
    const d = shiftDateKey(refDateKey, -i)
    if (d < scanStart && !byDate.has(d)) break
    if (!scheduled(d)) continue
    const log = byDate.get(d)
    if (log?.status === HABIT_LOG_STATUS.COMPLETED) {
      currentStreak += 1
    } else if (log?.status === HABIT_LOG_STATUS.SKIPPED) {
      continue
    } else if (d === refDateKey) {
      // Bugün henüz bitmedi; seriyi kırmaz
      continue
    } else {
      break
    }
  }

  const rateOverall = dueOverall > 0 ? Math.round((doneOverall / dueOverall) * 100) : null

  return {
    unit: 'day',
    currentStreak,
    bestStreak,
    rate30d,
    rateOverall,
    completedTotal,
    skippedTotal,
    thisWeekCompleted: 0,
    targetPerWeek: habit.targetPerWeek ?? 7,
  }
}

/* ================= OKUMA ================= */

export async function getHabits({ includeArchived = false } = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  const all = await database.habits.toArray()
  return all
    .filter((h) => includeArchived || !h.archived)
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.createdAt.localeCompare(b.createdAt))
}

export async function getHabitLogsForDate(dateKey, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.habitLogs.where('date').equals(dateKey).toArray()
}

export async function getHabitLogsByHabit(habitId, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.habitLogs.where('habitId').equals(habitId).toArray()
}

export async function getHabitsWithStats(refDateKey = todayKey(), { includeArchived = true } = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  const [habits, allLogs] = await Promise.all([
    getHabits({ includeArchived }, database),
    database.habitLogs.toArray(),
  ])
  const logsByHabit = new Map()
  for (const log of allLogs) {
    if (!logsByHabit.has(log.habitId)) logsByHabit.set(log.habitId, [])
    logsByHabit.get(log.habitId).push(log)
  }
  return habits.map((habit) => {
    const logs = logsByHabit.get(habit.id) ?? []
    const todayLog = logs.find((l) => l.date === refDateKey) ?? null
    return {
      ...habit,
      logs,
      todayLog,
      stats: computeHabitStats(habit, logs, refDateKey),
    }
  })
}

/* ================= YAZMA ================= */

export async function createHabit(
  {
    title,
    description = '',
    category = '',
    frequencyType = HABIT_FREQUENCY.DAILY,
    targetDaysOfWeek = [0, 1, 2, 3, 4, 5, 6],
    targetPerWeek = 7,
    goalId = null,
  },
  targetDb = null
) {
  const cleanedTitle = cleanTitle(title)
  const cleanedDesc = cleanOptionalText(description, HABIT_DESC_MAX, 'Açıklama')
  const cleanedCategory = cleanOptionalText(category, HABIT_CATEGORY_MAX, 'Kategori')
  const schedule = normalizeSchedule({ frequencyType, targetDaysOfWeek, targetPerWeek })
  const normalizedGoalId = goalId || null

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.habits, database.goals, async () => {
    if (normalizedGoalId) {
      const goal = await database.goals.get(normalizedGoalId)
      if (!goal) throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
    }
    const now = nowISO()
    const habit = {
      id: newId(),
      title: cleanedTitle,
      description: cleanedDesc,
      category: cleanedCategory,
      ...schedule,
      goalId: normalizedGoalId,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    await database.habits.add(habit)
    return habit
  })
}

export async function updateHabit(id, patch = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.habits, database.goals, async () => {
    const existing = await database.habits.get(id)
    if (!existing) throw fail(HABIT_ERROR_CODES.NOT_FOUND, 'Alışkanlık bulunamadı.')

    const changes = {}
    if (patch.title !== undefined) changes.title = cleanTitle(patch.title)
    if (patch.description !== undefined) {
      changes.description = cleanOptionalText(patch.description, HABIT_DESC_MAX, 'Açıklama')
    }
    if (patch.category !== undefined) {
      changes.category = cleanOptionalText(patch.category, HABIT_CATEGORY_MAX, 'Kategori')
    }
    if (
      patch.frequencyType !== undefined ||
      patch.targetDaysOfWeek !== undefined ||
      patch.targetPerWeek !== undefined
    ) {
      const schedule = normalizeSchedule({
        frequencyType: patch.frequencyType ?? existing.frequencyType,
        targetDaysOfWeek: patch.targetDaysOfWeek ?? existing.targetDaysOfWeek,
        targetPerWeek: patch.targetPerWeek ?? existing.targetPerWeek,
      })
      Object.assign(changes, schedule)
    }
    if (patch.goalId !== undefined) {
      const nextGoalId = patch.goalId || null
      if (nextGoalId) {
        const goal = await database.goals.get(nextGoalId)
        if (!goal) throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
      }
      changes.goalId = nextGoalId
    }
    if (patch.archived !== undefined) {
      changes.archived = Boolean(patch.archived)
    }

    changes.updatedAt = nowISO()
    await database.habits.update(id, changes)
    return database.habits.get(id)
  })
}

/**
 * Belirli gün için alışkanlık durumunu ayarlar:
 * - status: 'completed' | 'skipped' | null (null veya mevcutla aynı status -> kaydı temizler).
 */
export async function setHabitLog(habitId, dateKey, status, note = '', targetDb = null) {
  if (!isValidCalendarDateKey(dateKey)) {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Geçerli bir tarih seç (YYYY-AA-GG).')
  }
  if (status !== null && !ALL_HABIT_LOG_STATUSES.includes(status)) {
    throw fail(HABIT_ERROR_CODES.INVALID_INPUT, 'Geçersiz alışkanlık kayıt durumu.')
  }
  const cleanedNote = cleanOptionalText(note, HABIT_LOG_NOTE_MAX, 'Not')

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.habits, database.habitLogs, async () => {
    const habit = await database.habits.get(habitId)
    if (!habit) throw fail(HABIT_ERROR_CODES.NOT_FOUND, 'Alışkanlık bulunamadı.')

    const existing = await database.habitLogs.where('[habitId+date]').equals([habitId, dateKey]).first()
    if (status === null) {
      if (existing) await database.habitLogs.delete(existing.id)
      return null
    }
    if (existing) {
      if (existing.status === status && existing.note === cleanedNote) {
        await database.habitLogs.delete(existing.id)
        return null
      }
      await database.habitLogs.update(existing.id, { status, note: cleanedNote })
      return database.habitLogs.get(existing.id)
    }
    const log = {
      id: newId(),
      habitId,
      date: dateKey,
      status,
      note: cleanedNote,
      createdAt: nowISO(),
    }
    await database.habitLogs.add(log)
    return log
  })
}

/**
 * Alışkanlık silme: tek transaction içinde habit ve bağlı tüm habitLogs silinir.
 */
export async function deleteHabit(id, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.habits, database.habitLogs, async () => {
    const existing = await database.habits.get(id)
    if (!existing) throw fail(HABIT_ERROR_CODES.NOT_FOUND, 'Alışkanlık bulunamadı.')

    const logs = await database.habitLogs.where('habitId').equals(id).toArray()
    if (logs.length > 0) {
      await database.habitLogs.bulkDelete(logs.map((l) => l.id))
    }
    await database.habits.delete(id)
  })
}

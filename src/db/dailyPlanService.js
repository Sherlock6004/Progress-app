// src/db/dailyPlanService.js
// Günlük Yaşam (dailyPlans) servis katmanı.
// - Birincil anahtar yerel 'YYYY-MM-DD' tarihidir.
// - Günlük öncelikler mevcut bir Göreve (taskId) bağlanabilir; bu bağlantı görevi
//   kopyalamaz ve 3 aktif görev kuralını asla ihlal etmez.

import { db, newId, nowISO } from './database.js'
import { isValidCalendarDateKey } from '../utils/dateUtils.js'

export const PRIORITY_TEXT_MAX = 160
export const DAILY_NOTE_MAX = 4000
export const RECOMMENDED_MAX_PRIORITIES = 5
export const HARD_MAX_PRIORITIES = 10

export const DAILY_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'INVALID_INPUT',
  NOT_FOUND: 'NOT_FOUND',
})

export class DailyPlanError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DailyPlanError'
    this.code = code
  }
}

const fail = (code, message) => new DailyPlanError(code, message)
const resolveDb = (targetDb) => targetDb ?? db

function assertDateKey(dateKey) {
  if (!isValidCalendarDateKey(dateKey)) {
    throw fail(DAILY_ERROR_CODES.INVALID_INPUT, 'Geçersiz takvim tarihi (YYYY-AA-GG).')
  }
}

function cleanText(value, max, label) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw fail(DAILY_ERROR_CODES.INVALID_INPUT, `${label} metin olmalıdır.`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw fail(DAILY_ERROR_CODES.INVALID_INPUT, `${label} en fazla ${max} karakter olabilir.`)
  }
  return text
}

function createEmptyPlan(dateKey) {
  const now = nowISO()
  return {
    date: dateKey,
    priorities: [],
    focusNote: '',
    dailyNote: '',
    reflection: '',
    createdAt: now,
    updatedAt: now,
  }
}

/* ================= OKUMA ================= */

export async function getDailyPlan(dateKey, targetDb = null) {
  assertDateKey(dateKey)
  const database = resolveDb(targetDb)
  const plan = await database.dailyPlans.get(dateKey)
  return plan ?? null
}

// Takvim seçicisinde kayıtlı planı/yansıtması olan günleri işaretlemek için ay içi tarihler.
export async function getRecordedDatesInMonth(year, monthIndex, targetDb = null) {
  const pad = (n) => String(n).padStart(2, '0')
  const start = `${year}-${pad(monthIndex + 1)}-01`
  const end = `${year}-${pad(monthIndex + 1)}-31`
  const database = resolveDb(targetDb)
  const plans = await database.dailyPlans.where('date').between(start, end, true, true).toArray()
  return new Set(
    plans
      .filter(
        (p) =>
          (p.priorities && p.priorities.length > 0) ||
          p.focusNote?.trim() ||
          p.dailyNote?.trim() ||
          p.reflection?.trim()
      )
      .map((p) => p.date)
  )
}

/* ================= YAZMA ================= */

export async function saveDailyPlanFields(
  dateKey,
  { focusNote, dailyNote, reflection } = {},
  targetDb = null
) {
  assertDateKey(dateKey)
  const database = resolveDb(targetDb)

  return database.transaction('rw', database.dailyPlans, async () => {
    const existing = await database.dailyPlans.get(dateKey)
    const base = existing ?? createEmptyPlan(dateKey)
    const next = {
      ...base,
      focusNote:
        focusNote !== undefined ? cleanText(focusNote, DAILY_NOTE_MAX, 'Odak notu') : base.focusNote,
      dailyNote:
        dailyNote !== undefined ? cleanText(dailyNote, DAILY_NOTE_MAX, 'Günlük not') : base.dailyNote,
      reflection:
        reflection !== undefined
          ? cleanText(reflection, DAILY_NOTE_MAX, 'Gün sonu yansıtması')
          : base.reflection,
      updatedAt: nowISO(),
    }
    await database.dailyPlans.put(next)
    return next
  })
}

export async function addDailyPriority(
  dateKey,
  { text, taskId = null },
  targetDb = null
) {
  assertDateKey(dateKey)
  const cleanedText = cleanText(text, PRIORITY_TEXT_MAX, 'Öncelik')
  if (!cleanedText) {
    throw fail(DAILY_ERROR_CODES.INVALID_INPUT, 'Öncelik metni boş olamaz.')
  }

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.dailyPlans, database.tasks, async () => {
    const linkedTaskId = taskId || null
    if (linkedTaskId) {
      const task = await database.tasks.get(linkedTaskId)
      if (!task || task.isDeleted) {
        throw fail(DAILY_ERROR_CODES.INVALID_INPUT, 'Bağlanmak istenen görev bulunamadı.')
      }
    }

    const existing = await database.dailyPlans.get(dateKey)
    const base = existing ?? createEmptyPlan(dateKey)
    if (base.priorities.length >= HARD_MAX_PRIORITIES) {
      throw fail(
        DAILY_ERROR_CODES.INVALID_INPUT,
        `Bir güne en fazla ${HARD_MAX_PRIORITIES} öncelik eklenebilir.`
      )
    }

    const item = {
      id: newId(),
      text: cleanedText,
      taskId: linkedTaskId,
      completed: false,
    }
    const next = {
      ...base,
      priorities: [...base.priorities, item],
      updatedAt: nowISO(),
    }
    await database.dailyPlans.put(next)
    return next
  })
}

export async function toggleDailyPriority(dateKey, priorityId, targetDb = null) {
  assertDateKey(dateKey)
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.dailyPlans, async () => {
    const existing = await database.dailyPlans.get(dateKey)
    if (!existing) throw fail(DAILY_ERROR_CODES.NOT_FOUND, 'Günlük plan bulunamadı.')
    const found = existing.priorities.some((p) => p.id === priorityId)
    if (!found) throw fail(DAILY_ERROR_CODES.NOT_FOUND, 'Öncelik bulunamadı.')

    const next = {
      ...existing,
      priorities: existing.priorities.map((p) =>
        p.id === priorityId ? { ...p, completed: !p.completed } : p
      ),
      updatedAt: nowISO(),
    }
    await database.dailyPlans.put(next)
    return next
  })
}

export async function removeDailyPriority(dateKey, priorityId, targetDb = null) {
  assertDateKey(dateKey)
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.dailyPlans, async () => {
    const existing = await database.dailyPlans.get(dateKey)
    if (!existing) throw fail(DAILY_ERROR_CODES.NOT_FOUND, 'Günlük plan bulunamadı.')

    const next = {
      ...existing,
      priorities: existing.priorities.filter((p) => p.id !== priorityId),
      updatedAt: nowISO(),
    }
    await database.dailyPlans.put(next)
    return next
  })
}

/**
 * Günlük notu veya yansıtmayı tek tıkla Notlar ve Fikirler (notes) deposuna aktarır.
 */
export async function promoteDailyNoteToNotes(
  dateKey,
  { title, content, category = 'Günlük' },
  targetDb = null
) {
  assertDateKey(dateKey)
  const cleanedContent = cleanText(content, 20000, 'Not içeriği')
  if (!cleanedContent) {
    throw fail(DAILY_ERROR_CODES.INVALID_INPUT, 'Aktarılacak not içeriği boş olamaz.')
  }
  const cleanedTitle = cleanText(title, 120, 'Not başlığı') || `Günlük Not · ${dateKey}`
  const cleanedCategory = cleanText(category, 40, 'Kategori')

  const database = resolveDb(targetDb)
  const now = nowISO()
  const note = {
    id: newId(),
    title: cleanedTitle,
    content: cleanedContent,
    category: cleanedCategory,
    tags: ['gunluk'],
    pinned: false,
    archived: false,
    linkedGoalId: null,
    linkedProjectId: null,
    linkedTaskId: null,
    dailyDate: dateKey,
    createdAt: now,
    updatedAt: now,
  }
  await database.notes.add(note)
  return note
}

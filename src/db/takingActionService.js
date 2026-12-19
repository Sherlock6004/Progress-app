// src/db/takingActionService.js
// "Harekete Geçme" (Taking Action) servis katmanı.
// Görevlerden (tasks), aktif slot limitinden ve görev analitiğinden tamamen bağımsızdır:
// yalnızca takingActions tablosuna yazar; tasks/subtasks/progressLogs/activityLogs'a dokunmaz.

import { db, nowISO, withMeta } from './database.js'
import { isValidCalendarDateKey, localDateKey } from '../utils/dateUtils.js'

export const ACTION_TITLE_MAX = 120
export const ACTION_NOTE_MAX = 1000

export const ACTION_ERROR_CODES = Object.freeze({
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
})

export class TakingActionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'TakingActionError'
    this.code = code
  }
}

const fail = (code, message) => new TakingActionError(code, message)
const resolveDb = (targetDb) => targetDb ?? db

function bump(record, changes) {
  return {
    ...changes,
    updatedAt: nowISO(),
    revision: (record.revision ?? 0) + 1,
  }
}

function cleanActionTitle(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Başlık boş olamaz.')
  if (text.length > ACTION_TITLE_MAX) {
    throw fail(
      ACTION_ERROR_CODES.INVALID_INPUT,
      `Başlık en fazla ${ACTION_TITLE_MAX} karakter olabilir.`
    )
  }
  return text
}

function cleanActionNote(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Not metin olmalıdır.')
  }
  const text = value.trim()
  if (text.length > ACTION_NOTE_MAX) {
    throw fail(
      ACTION_ERROR_CODES.INVALID_INPUT,
      `Not en fazla ${ACTION_NOTE_MAX} karakter olabilir.`
    )
  }
  return text
}

function cleanActionDate(value) {
  if (value === undefined || value === null || value === '') {
    return localDateKey(new Date())
  }
  if (!isValidCalendarDateKey(value)) {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Geçerli bir tarih seç (YYYY-AA-GG).')
  }
  return value
}

async function resolveOptionalCategoryId(categoryId, database) {
  if (categoryId === undefined || categoryId === null || categoryId === '') return null
  if (typeof categoryId !== 'string') {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Geçersiz kategori seçimi.')
  }
  const category = await database.categories.get(categoryId)
  if (!category || category.isDeleted) {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Seçilen kategori bulunamadı.')
  }
  return category.id
}

async function resolveOptionalGoalId(goalId, database) {
  if (goalId === undefined || goalId === null || goalId === '') return null
  if (typeof goalId !== 'string') {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Geçersiz hedef seçimi.')
  }
  const goal = await database.goals.get(goalId)
  if (!goal) {
    throw fail(ACTION_ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
  }
  return goal.id
}

async function getLiveAction(id, database) {
  const entry = await database.takingActions.get(id)
  if (!entry || entry.isDeleted) {
    throw fail(ACTION_ERROR_CODES.NOT_FOUND, 'Kayıt bulunamadı.')
  }
  return entry
}

/* ---------- OKUMA ---------- */

// Silinmemiş kayıtları ters kronolojik sırada (en yeni tarih en üstte) döndürür.
export async function getTakingActions(targetDb = null) {
  const database = resolveDb(targetDb)
  const all = await database.takingActions.toArray()
  return all
    .filter((item) => !item.isDeleted)
    .sort(
      (a, b) =>
        b.actionDate.localeCompare(a.actionDate) || b.createdAt.localeCompare(a.createdAt)
    )
}

/* ---------- YAZMA ---------- */

export async function createTakingAction(
  { title, actionDate, note = '', categoryId = null, goalId = null },
  targetDb = null
) {
  const cleanedTitle = cleanActionTitle(title)
  const cleanedDate = cleanActionDate(actionDate)
  const cleanedNote = cleanActionNote(note)
  const database = resolveDb(targetDb)

  return database.transaction(
    'rw',
    [database.takingActions, database.categories, database.goals],
    async () => {
      const validCategoryId = await resolveOptionalCategoryId(categoryId, database)
      const validGoalId = await resolveOptionalGoalId(goalId, database)
      const entry = withMeta({
        title: cleanedTitle,
        actionDate: cleanedDate,
        note: cleanedNote,
        categoryId: validCategoryId,
        goalId: validGoalId,
        createdAt: nowISO(),
      })
      await database.takingActions.add(entry)
      return entry
    }
  )
}

export async function updateTakingAction(
  id,
  { title, actionDate, note, categoryId, goalId } = {},
  targetDb = null
) {
  const changes = {}
  if (title !== undefined) changes.title = cleanActionTitle(title)
  if (actionDate !== undefined) changes.actionDate = cleanActionDate(actionDate)
  if (note !== undefined) changes.note = cleanActionNote(note)

  const wantsCategoryUpdate = categoryId !== undefined
  const wantsGoalUpdate = goalId !== undefined
  if (Object.keys(changes).length === 0 && !wantsCategoryUpdate && !wantsGoalUpdate) return null

  const database = resolveDb(targetDb)
  return database.transaction(
    'rw',
    [database.takingActions, database.categories, database.goals],
    async () => {
      const existing = await getLiveAction(id, database)
      if (wantsCategoryUpdate) {
        changes.categoryId = await resolveOptionalCategoryId(categoryId, database)
      }
      if (wantsGoalUpdate) {
        changes.goalId = await resolveOptionalGoalId(goalId, database)
      }
      await database.takingActions.update(existing.id, bump(existing, changes))
      return database.takingActions.get(existing.id)
    }
  )
}

export async function softDeleteTakingAction(id, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.takingActions, async () => {
    const existing = await getLiveAction(id, database)
    await database.takingActions.update(existing.id, bump(existing, { isDeleted: true }))
  })
}
